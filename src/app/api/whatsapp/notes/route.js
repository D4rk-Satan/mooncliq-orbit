import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getAuthUser } from '@/lib/auth';
import { normalizeChatPhone } from '@/lib/chatConversation';

/**
 * POST /api/whatsapp/notes
 * Adds an internal team note to a WhatsApp conversation (never sent to customer).
 */
export async function POST(req) {
  try {
    const session = await getAuthUser(req);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { phone, body } = await req.json();
    const normalized = normalizeChatPhone(phone);
    if (!normalized || !body?.trim()) {
      return NextResponse.json({ error: 'Phone and note body are required' }, { status: 400 });
    }

    const conversation = await prisma.chatConversation.upsert({
      where: {
        organizationId_phone: {
          organizationId: session.organizationId,
          phone: normalized,
        },
      },
      update: {},
      create: {
        organizationId: session.organizationId,
        phone: normalized,
        status: 'OPEN',
      },
    });

    const note = await prisma.chatNote.create({
      data: {
        organizationId: session.organizationId,
        conversationId: conversation.id,
        authorId: session.userId || session.id || null,
        authorName: session.nickname || session.name || session.email || 'Team Member',
        type: 'NOTE',
        body: body.trim(),
      },
    });

    return NextResponse.json({ success: true, note });
  } catch (error) {
    console.error('POST /api/whatsapp/notes error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
