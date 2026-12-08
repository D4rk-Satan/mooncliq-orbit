import crypto from "crypto";
import { CognitoJwtVerifier } from "aws-jwt-verify";
import prisma from "./prisma";
import { getDefaultBlueprintData } from '@/utils/blueprintDefaults';

const INTERNAL_TOKEN_PREFIX = "orbit_internal_";

function getInternalSecret() {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) {
    throw new Error("INTERNAL_API_SECRET environment variable is not configured");
  }
  return secret;
}

/**
 * Mint a short-lived, org-scoped HMAC-SHA256 token for internal automation/cron runs.
 */
export function mintInternalOrgToken(organizationId, ttlMs = 5 * 60 * 1000) {
  if (!organizationId) return "";
  const payloadB64 = Buffer.from(
    JSON.stringify({ organizationId, exp: Date.now() + ttlMs }),
    "utf8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", getInternalSecret()).update(payloadB64).digest("base64url");
  return `${INTERNAL_TOKEN_PREFIX}${payloadB64}.${sig}`;
}

function verifyInternalOrgToken(token) {
  if (!token || !token.startsWith(INTERNAL_TOKEN_PREFIX)) return null;
  const raw = token.slice(INTERNAL_TOKEN_PREFIX.length);
  const parts = raw.split(".");
  if (parts.length !== 2) return null;

  const [payloadB64, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", getInternalSecret()).update(payloadB64).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  if (!parsed?.organizationId || !parsed?.exp || Date.now() > parsed.exp) {
    return null;
  }
  return parsed.organizationId;
}

// Simple in-memory cache for user profiles
// Next.js API routes run in a Node.js process, so this Map persists across requests for a while.
const userCache = new Map();
const CACHE_TTL_MS = 60 * 1000 * 5; // 5 minutes

export function clearUserCache(userId) {
  if (userId) userCache.delete(userId);
}

// Create verifier that expects valid access tokens
const verifier = CognitoJwtVerifier.create({
  userPoolId: process.env.NEXT_PUBLIC_AWS_USER_POOL_ID,
  tokenUse: "id", // Or "access", depending on what we pass from frontend
  clientId: process.env.NEXT_PUBLIC_AWS_USER_POOL_CLIENT_ID,
});

export async function getAuthUser(request) {
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader) {
      throw new Error("Missing Authorization header");
    }

    const token = authHeader.split(" ")[1];
    if (!token) {
      throw new Error("Malformed Authorization header");
    }

    // Check short-lived org-scoped internal automation token
    if (token.startsWith(INTERNAL_TOKEN_PREFIX)) {
      const orgId = verifyInternalOrgToken(token);
      if (!orgId) return null;
      const org = await prisma.organization.findUnique({ where: { id: orgId } });
      if (!org) return null;
      return {
        id: "system-automation",
        email: "automation@mooncliq.internal",
        name: "System Automation",
        organizationId: org.id,
        isSuperAdmin: true,
        organization: org,
        profile: { name: "Admin", canAccessSettings: true, permissions: {} },
      };
    }

    // Verify token
    const payload = await verifier.verify(token);
    const userId = payload.sub;
    const email = payload.email;

    // Check Cache First
    if (userCache.has(userId)) {
      const cached = userCache.get(userId);
      if (Date.now() - cached.timestamp < CACHE_TTL_MS) {
        if (cached.user?.isActive === false) return null;
        return cached.user;
      } else {
        userCache.delete(userId); // Expired
      }
    }

    // Check if user exists in database
    let user = await prisma.user.findUnique({

      where: { id: userId },
      include: { organization: true, profile: true }
    });
    if (user && user.isActive === false) return null;
    // --- NAYA MIGRATION LOGIC YAHAN SE SHURU ---
    if (!user && email) {
      // Check if user exists by email (Migrated User Case)
      const existingUserByEmail = await prisma.user.findUnique({
        where: { email: email }
      });

      if (existingUserByEmail) {
        // User migrated! Update their Cognito ID in database
        user = await prisma.user.update({
          where: { email: email },
          data: { id: userId },
          include: { organization: true, profile: true }
        });
      }
    }
    // --- NAYA MIGRATION LOGIC YAHAN KHATAM ---



    if (!user) {
      // 1. Check if user was invited to an existing organization
      if (email) {
        const pendingInvite = await prisma.invitation.findFirst({
          where: {
            email: email,
            status: { in: ['PENDING', 'ACCEPTED'] }
          },
          orderBy: { createdAt: 'desc' }
        });

        if (pendingInvite) {
          user = await prisma.user.create({
            data: {
              id: userId,
              email: email,
              name: pendingInvite.name || null,
              role: pendingInvite.role || null,
              reportsToId: pendingInvite.reportsToId || null,
              organizationId: pendingInvite.organizationId,
              profileId: pendingInvite.profileId,
              isActive: true
            },
            include: { organization: true, profile: true }
          });

          await prisma.invitation.update({
            where: { id: pendingInvite.id },
            data: { status: 'ACCEPTED' }
          });

          userCache.set(userId, { user, timestamp: Date.now() });
          return user;
        }
      }

      // 2. Auto-provisioning a brand new organization (Self-signup)
      const orgName = email ? `${email.split('@')[0]}'s Workspace` : 'My Workspace';

      const newOrg = await prisma.organization.create({
        data: {
          name: orgName,
        }
      });

      // 1.5 Create Admin Profile
      const adminProfile = await prisma.profile.create({
        data: {
          organizationId: newOrg.id,
          name: "Administrator",
          canAccessSettings: true,
          canManageUsers: true,
          canExportData: true,
          permissions: {
            "Lead": { "view": true, "create": true, "edit": true, "delete": true, "visibility": "public" },
            "Account": { "view": true, "create": true, "edit": true, "delete": true, "visibility": "public" },
            "Task": { "view": true, "create": true, "edit": true, "delete": true, "visibility": "public" },
            "Product": { "view": true, "create": true, "edit": true, "delete": true, "visibility": "public" }
          }
        }
      });

      // 2. Create User
      user = await prisma.user.create({
        data: {
          id: userId,
          email: email || '',
          organizationId: newOrg.id,
          profileId: adminProfile.id
        },
        include: { organization: true, profile: true }
      });

      // 3. Create Default Blueprint & Stages for their Kanban board
      // 3. Create Default Blueprint & Stages WITH FIELDS using the standard function
      const defaultBlueprint = await prisma.blueprint.create({
        data: {
          organizationId: newOrg.id,
          moduleType: 'Lead',
          name: 'Default Lead Pipeline',
          version: 1,
          ...getDefaultBlueprintData('Lead')
        },
        include: { fields: true, stages: true }
      });

    }

    // Save to Cache
    if (user) {
      userCache.set(userId, { user, timestamp: Date.now() });
    }

    return user;
  } catch (error) {
    console.error("Auth Error:", error);
    return null;
  }
}
