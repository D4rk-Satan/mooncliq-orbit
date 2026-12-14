import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getAuthUser } from '@/lib/auth';
import { normalizeChatPhone } from '@/lib/chatConversation';

/**
 * POST /api/whatsapp/transfer
 * Transfers a WhatsApp conversation to another user in the organization,
 * resets the SLA escalation timer, logs a system event + optional handover note,
 * and sends an In-App notification to the new assignee.
 */
export async function POST(req) {
  try {
    const session = await getAuthUser(req);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { phone, targetUserId, handoverNote } = await req.json();
    const normalized = normalizeChatPhone(phone);
    if (!normalized || !targetUserId) {
      return NextResponse.json({ error: 'Phone and targetUserId are required' }, { status: 400 });
    }

    const targetUser = await prisma.user.findFirst({
      where: { id: targetUserId, organizationId: session.organizationId },
      select: { id: true, name: true, email: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: 'Target user not found in organization' }, { status: 404 });
    }

    const actorName = session.nickname || session.name || session.email || 'Agent';
    const targetName = targetUser.name || targetUser.email;

    const conversation = await prisma.chatConversation.upsert({
      where: {
        organizationId_phone: {
          organizationId: session.organizationId,
          phone: normalized,
        },
      },
      update: {
        assignedToId: targetUser.id,
        escalatedAt: null,
        escalationCount: 0,
        status: 'OPEN',
      },
      create: {
        organizationId: session.organizationId,
        phone: normalized,
        assignedToId: targetUser.id,
        status: 'OPEN',
      },
    });

    await prisma.chatNote.create({
      data: {
        organizationId: session.organizationId,
        conversationId: conversation.id,
        authorId: null,
        authorName: 'System',
        type: 'SYSTEM',
        body: `Chat transferred from ${actorName} to ${targetName} (SLA timer reset).`,
      },
    });

    if (handoverNote && handoverNote.trim()) {
      await prisma.chatNote.create({
        data: {
          organizationId: session.organizationId,
          conversationId: conversation.id,
          authorId: session.userId || session.id || null,
          authorName: actorName,
          type: 'NOTE',
          body: `Handover Note: ${handoverNote.trim()}`,
        },
      });
    }

    if (prisma.notification) {
      await prisma.notification.create({
        data: {
          userId: targetUser.id,
          organizationId: session.organizationId,
          title: 'WhatsApp Chat Transferred',
          message: `${actorName} transferred chat (${normalized}) to you.`,
          type: 'CHAT_TRANSFER',
          isRead: false,
        },
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      assignedToId: targetUser.id,
      assignedToName: targetName,
    });
  } catch (error) {
    console.error('POST /api/whatsapp/transfer error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
