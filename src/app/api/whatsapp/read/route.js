import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getAuthUser } from '@/lib/auth';
import { normalizeChatPhone } from '@/lib/chatConversation';

/**
 * POST /api/whatsapp/read
 * Marks a WhatsApp conversation as read by updating lastReadAt in ChatConversation.
 */
export async function POST(req) {
  try {
    const session = await getAuthUser(req);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { phone } = await req.json();
    const normalized = normalizeChatPhone(phone);
    if (!normalized) {
      return NextResponse.json({ error: 'Phone is required' }, { status: 400 });
    }

    const now = new Date();
    const conversation = await prisma.chatConversation.upsert({
      where: {
        organizationId_phone: {
          organizationId: session.organizationId,
          phone: normalized,
        },
      },
      update: {
        lastReadAt: now,
      },
      create: {
        organizationId: session.organizationId,
        phone: normalized,
        status: 'OPEN',
        lastReadAt: now,
      },
    });

    return NextResponse.json({ ok: true, lastReadAt: conversation.lastReadAt });
  } catch (error) {
    console.error('Error marking conversation as read:', error);
    return NextResponse.json({ error: 'Failed to mark conversation as read' }, { status: 500 });
  }
}
