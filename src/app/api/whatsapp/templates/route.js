import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getAuthUser } from '@/lib/auth';

const META_API_VERSION = 'v19.0';

/**
 * Resolve organization's WhatsApp WABA ID and Access Token.
 */
async function getOrgWhatsAppCredentials(organizationId) {
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: {
      whatsappWabaId: true,
      whatsappAccessToken: true,
      disabledTemplates: true,
    },
  });

  const wabaId = org?.whatsappWabaId || process.env.WHATSAPP_WABA_ID;
  const accessToken = org?.whatsappAccessToken || process.env.WHATSAPP_TOKEN;
  const disabledTemplates = Array.isArray(org?.disabledTemplates) ? org.disabledTemplates : [];

  return { wabaId, accessToken, disabledTemplates };
}

/**
 * Count {{1}}, {{2}} positional variables in a template body string.
 */
function extractVariableCount(text) {
  if (!text) return 0;
  const matches = text.match(/\{\{(\d+)\}\}/g);
  if (!matches) return 0;
  const nums = matches.map((m) => parseInt(m.replace(/\D/g, ''), 10)).filter(Boolean);
  return nums.length > 0 ? Math.max(...nums) : 0;
}

/**
 * GET /api/whatsapp/templates
 * Fetches message templates from Meta Graph API for the organization's WABA.
 */
export async function GET(req) {
  try {
    const session = await getAuthUser(req);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!session.isSuperAdmin && !session.profile?.canAccessSettings && session.profile?.name !== 'Admin') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { wabaId, accessToken, disabledTemplates } = await getOrgWhatsAppCredentials(session.organizationId);
    const disabledSet = new Set(disabledTemplates);
    if (!wabaId || !accessToken) {
      return NextResponse.json(
        { error: 'WhatsApp Business Account (WABA ID / Token) is not configured for this organization.' },
        { status: 400 }
      );
    }

    const url = `https://graph.facebook.com/${META_API_VERSION}/${wabaId}/message_templates?fields=id,name,status,category,language,components,rejected_reason&limit=100`;
    const metaRes = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });

    const data = await metaRes.json();
    if (!metaRes.ok) {
      return NextResponse.json(
        { error: data.error?.message || 'Failed to fetch templates from Meta', details: data },
        { status: metaRes.status }
      );
    }

    const templates = (data.data || []).map((tpl) => {
      const components = Array.isArray(tpl.components) ? tpl.components : [];
      const bodyComp = components.find((c) => c.type === 'BODY');
      const headerComp = components.find((c) => c.type === 'HEADER');
      const footerComp = components.find((c) => c.type === 'FOOTER');
      const buttonsComp = components.find((c) => c.type === 'BUTTONS');

      const bodyText = bodyComp?.text || '';
      return {
        id: tpl.id,
        name: tpl.name,
        status: tpl.status, // APPROVED | PENDING | REJECTED
        category: tpl.category, // UTILITY | MARKETING | AUTHENTICATION
        language: tpl.language,
        header: headerComp || null,
        bodyText,
        footerText: footerComp?.text || '',
        buttons: buttonsComp?.buttons || [],
        variableCount: extractVariableCount(bodyText),
        rejectedReason: tpl.rejected_reason || null,
        isActive: !disabledSet.has(tpl.name),
      };
    });

    return NextResponse.json({ templates });
  } catch (error) {
    console.error('Fetch Meta Templates Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST /api/whatsapp/templates
 * Creates & submits a new WhatsApp message template to Meta for approval.
 */
export async function POST(req) {
  try {
    const session = await getAuthUser(req);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!session.isSuperAdmin && !session.profile?.canAccessSettings && session.profile?.name !== 'Admin') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { wabaId, accessToken, disabledTemplates } = await getOrgWhatsAppCredentials(session.organizationId);
    const disabledSet = new Set(disabledTemplates);
    if (!wabaId || !accessToken) {
      return NextResponse.json(
        { error: 'WhatsApp Business Account (WABA ID / Token) is not configured.' },
        { status: 400 }
      );
    }

    const {
      name,
      category = 'UTILITY',
      language = 'en_US',
      headerType = 'NONE',
      headerText = '',
      bodyText,
      sampleValues = [],
      footerText = '',
      buttons = [],
    } = await req.json();

    if (!name || !bodyText) {
      return NextResponse.json({ error: 'Template name and bodyText are required' }, { status: 400 });
    }

    // Meta strictly allows only lowercase alphanumeric + underscores in template names
    const sanitizedName = String(name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');

    if (!sanitizedName) {
      return NextResponse.json({ error: 'Invalid template name' }, { status: 400 });
    }

    const normalizedCategory = ['UTILITY', 'MARKETING', 'AUTHENTICATION'].includes(String(category).toUpperCase())
      ? String(category).toUpperCase()
      : 'UTILITY';

    const components = [];

    if (headerType === 'TEXT' && headerText.trim()) {
      components.push({
        type: 'HEADER',
        format: 'TEXT',
        text: headerText.trim(),
      });
    } else if (['IMAGE', 'DOCUMENT', 'VIDEO'].includes(headerType)) {
      components.push({
        type: 'HEADER',
        format: headerType,
      });
    }

    // Build BODY component (with mandatory example values when {{n}} variables exist)
    const varCount = extractVariableCount(bodyText);
    const bodyComponent = {
      type: 'BODY',
      text: bodyText.trim(),
    };

    if (varCount > 0) {
      const examples = Array.from({ length: varCount }, (_, i) => {
        const val = sampleValues[i];
        return val && String(val).trim() ? String(val).trim() : `Sample${i + 1}`;
      });
      bodyComponent.example = { body_text: [examples] };
    }
    components.push(bodyComponent);

    if (footerText.trim()) {
      components.push({
        type: 'FOOTER',
        text: footerText.trim(),
      });
    }

    if (Array.isArray(buttons) && buttons.length > 0) {
      components.push({
        type: 'BUTTONS',
        buttons: buttons.slice(0, 3),
      });
    }

    const url = `https://graph.facebook.com/${META_API_VERSION}/${wabaId}/message_templates`;
    const metaRes = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: sanitizedName,
        category: normalizedCategory,
        language,
        components,
      }),
    });

    const data = await metaRes.json();
    if (!metaRes.ok) {
      return NextResponse.json(
        { error: data.error?.error_user_msg || data.error?.message || 'Meta rejected template submission', details: data },
        { status: metaRes.status }
      );
    }

    return NextResponse.json({
      success: true,
      id: data.id,
      name: sanitizedName,
      status: data.status || 'PENDING',
      category: data.category || normalizedCategory,
    });
  } catch (error) {
    console.error('Create Meta Template Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(req) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!user.profile?.canAccessSettings) {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const name = req.nextUrl.searchParams.get('name');
    if (!name) return NextResponse.json({ error: 'Template name is required' }, { status: 400 });

    const [activeAlertsCount, activeCampaignsCount] = await Promise.all([
      prisma.alertRule.count({
        where: { organizationId: user.organizationId, templateName: name, isActive: true }
      }),
      prisma.campaign.count({
        where: {
          organizationId: user.organizationId,
          OR: [
            { name: name },
            { templateBody: { contains: name } }
          ],
          status: { in: ['RUNNING', 'SCHEDULED', 'ACTIVE', 'PENDING'] }
        }
      })
    ]);

    if (activeAlertsCount > 0 || activeCampaignsCount > 0) {
      return NextResponse.json(
        { error: 'Cannot delete template: currently in use by an active Campaign or Alert Rule.' },
        { status: 400 }
      );
    }

    const org = await prisma.organization.findUnique({
      where: { id: user.organizationId },
      select: { whatsappWabaId: true, whatsappAccessToken: true }
    });

    if (org?.whatsappWabaId && org?.whatsappAccessToken) {
      const metaRes = await fetch(
        `https://graph.facebook.com/v21.0/${org.whatsappWabaId}/message_templates?name=${encodeURIComponent(name)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${org.whatsappAccessToken}` }
        }
      );
      if (!metaRes.ok) {
        const errData = await metaRes.json().catch(() => ({}));
        console.warn('[Template Delete] Meta API warning:', errData?.error?.message || metaRes.status);
      }
    }

    if (prisma.whatsAppTemplate) {
      await prisma.whatsAppTemplate.deleteMany({
        where: { organizationId: user.organizationId, name }
      }).catch(() => {});
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting template:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * PATCH /api/whatsapp/templates
 * Toggles a template's active/inactive status for the organization.
 */
export async function PATCH(req) {
  try {
    const session = await getAuthUser(req);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!session.isSuperAdmin && !session.profile?.canAccessSettings && session.profile?.name !== 'Admin') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { name, isActive } = await req.json();
    if (!name || typeof isActive !== 'boolean') {
      return NextResponse.json({ error: 'Template name and isActive boolean are required' }, { status: 400 });
    }

    const org = await prisma.organization.findUnique({
      where: { id: session.organizationId },
      select: { disabledTemplates: true },
    });

    const current = Array.isArray(org?.disabledTemplates) ? org.disabledTemplates : [];
    const nextDisabled = isActive
      ? current.filter((t) => t !== name)
      : Array.from(new Set([...current, name]));

    await prisma.organization.update({
      where: { id: session.organizationId },
      data: { disabledTemplates: nextDisabled },
    });

    return NextResponse.json({ success: true, name, isActive });
  } catch (error) {
    console.error('Error toggling template status:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
