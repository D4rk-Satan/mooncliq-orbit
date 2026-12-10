import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getAuthUser } from '@/lib/auth';

export async function POST(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!user.profile?.canAccessSettings) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { whatsappNumber, targetName } = await request.json();
    const to = String(whatsappNumber || '').replace(/\D/g, '');
    if (!to || to.length < 10) {
      return NextResponse.json({ error: 'Please enter a valid WhatsApp number' }, { status: 400 });
    }

    const org = await prisma.organization.findUnique({
      where: { id: user.organizationId },
      select: { whatsappPhoneNumberId: true, whatsappAccessToken: true }
    });

    if (!org?.whatsappPhoneNumberId || !org?.whatsappAccessToken) {
      return NextResponse.json({ error: 'WhatsApp is not connected for your organization yet.' }, { status: 400 });
    }

    const res = await fetch(`https://graph.facebook.com/v21.0/${org.whatsappPhoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${org.whatsappAccessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: 'test_reminder',
          language: { code: 'en_US' },
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: targetName || user.nickname || user.name || 'Team Member' }
              ]
            }
          ]
        }
      })
    });

    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json({ error: data?.error?.message || 'Failed to send WhatsApp test message' }, { status: 400 });
    }

    return NextResponse.json({ success: true, messageId: data?.messages?.[0]?.id || null });
  } catch (error) {
    console.error('WhatsApp test-alert error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
