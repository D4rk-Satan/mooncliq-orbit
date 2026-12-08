import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';
import { getAuthUser } from '../../../lib/auth';
import { validatePermissions } from '../../../types/rbac';

export async function GET(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    let profiles = await prisma.profile.findMany({
      where: { organizationId: user.organizationId },
      orderBy: { name: 'asc' }
    });

    // AUTO-INJECT: Har organization me "Standard User" profile ensure karo (Non-deletable & Non-editable)
    const hasStandardUser = profiles.some(p => p.name?.toLowerCase() === 'standard user');
    if (!hasStandardUser) {
      try {
        const stdProfile = await prisma.profile.create({
          data: {
            organizationId: user.organizationId,
            name: 'Standard User',
            canAccessSettings: false,
            canManageUsers: false,
            canExportData: false,
            permissions: {
              Lead: { view: true, create: true, edit: true, delete: true, export: true, visibility: 'public' },
              Deal: { view: true, create: true, edit: true, delete: true, export: true, visibility: 'public' },
              Account: { view: true, create: true, edit: true, delete: true, export: true, visibility: 'public' },
              Task: { view: true, create: true, edit: true, delete: true, export: true, visibility: 'public' },
              Product: { view: true, create: true, edit: true, delete: true, export: true, visibility: 'public' },
              Whatsapp: { view: true, create: true, edit: true, delete: false, export: true, visibility: 'public' },
              Campaigns: { view: true, create: true, edit: true, delete: false, export: true, visibility: 'public' }
            }
          }
        });
        profiles.push(stdProfile);
      } catch (err) {
        console.error('Error auto-creating Standard User profile:', err);
      }
    }

    return NextResponse.json(profiles);
  } catch (error) {
    console.error("Failed to fetch profiles:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!user.profile?.canAccessSettings) {
       return NextResponse.json({ error: "Forbidden: Requires Settings Access" }, { status: 403 });
    }

    const data = await request.json();
    const { name, canAccessSettings, canManageUsers, canExportData, permissions } = data;

    if (permissions) {
      const validation = validatePermissions(permissions);
      if (!validation.success) {
        return NextResponse.json({ error: "Invalid permissions format", details: validation.error.format() }, { status: 400 });
      }
    }

    const newProfile = await prisma.profile.create({
      data: {
        organizationId: user.organizationId,
        name: name || 'New Profile',
        canAccessSettings: canAccessSettings || false,
        canManageUsers: canManageUsers || false,
        canExportData: canExportData || false,
        permissions: permissions || {
            "Lead": { "read": true, "create": false, "update": false, "delete": false },
            "Account": { "read": true, "create": false, "update": false, "delete": false },
            "Task": { "read": true, "create": false, "update": false, "delete": false },
            "Product": { "read": true, "create": false, "update": false, "delete": false }
        }
      }
    });

    return NextResponse.json(newProfile);
  } catch (error) {
    console.error("Error creating profile:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!user.profile?.canAccessSettings) {
       return NextResponse.json({ error: "Forbidden: Requires Settings Access" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const data = await request.json();

    if (data.permissions) {
      const validation = validatePermissions(data.permissions);
      if (!validation.success) {
        return NextResponse.json({ error: "Invalid permissions format", details: validation.error.format() }, { status: 400 });
      }
    }
    
    // Verify ownership
    const existing = await prisma.profile.findUnique({ where: { id }});
    if (!existing || existing.organizationId !== user.organizationId) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const updated = await prisma.profile.update({
      where: { id },
      data: {
        name: data.name,
        canAccessSettings: data.canAccessSettings,
        canManageUsers: data.canManageUsers,
        canExportData: data.canExportData,
        permissions: data.permissions
      }
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating profile:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!user.profile?.canAccessSettings) {
       return NextResponse.json({ error: "Forbidden: Requires Settings Access" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const targetProfileId = searchParams.get('targetProfileId');

    const existing = await prisma.profile.findUnique({ where: { id }});
    if (!existing || existing.organizationId !== user.organizationId) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Check if in use
    const usersCount = await prisma.user.count({ where: { profileId: id }});
    if (usersCount > 0) {
        if (!targetProfileId || targetProfileId === id) {
            return NextResponse.json({ error: "Cannot delete profile that is assigned to users" }, { status: 400 });
        }
        const targetProfile = await prisma.profile.findFirst({
            where: { id: targetProfileId, organizationId: user.organizationId }
        });
        if (!targetProfile) {
            return NextResponse.json({ error: "Target profile not found" }, { status: 404 });
        }
        await prisma.$transaction([
            prisma.user.updateMany({ where: { profileId: id, organizationId: user.organizationId }, data: { profileId: targetProfileId } }),
            prisma.profile.delete({ where: { id } })
        ]);
        return NextResponse.json({ success: true, migratedUsers: usersCount });
    }

    await prisma.profile.delete({ where: { id }});

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting profile:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
