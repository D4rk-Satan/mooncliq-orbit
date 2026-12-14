import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/**
 * Resolve the next escalation target using RBAC hierarchy (managerId / designations / fallback).
 */
async function resolveEscalationTarget(orgUsers, currentAssigneeId, config) {
  const currentUser = orgUsers.find((u) => u.id === currentAssigneeId) || null;

  if (config.escalationDirection === 'UPWARD') {
    if (currentUser?.managerId) {
      const mgr = orgUsers.find((u) => u.id === currentUser.managerId && u.id !== currentAssigneeId);
      if (mgr) return mgr;
    }
    const admin = orgUsers.find(
      (u) => u.id !== currentAssigneeId && ['CEO', 'ADMIN', 'OWNER'].includes(String(u.role || '').toUpperCase())
    );
    if (admin) return admin;
  }

  if (config.escalationDirection === 'DOWNWARD' && currentUser) {
    const subordinate = orgUsers.find((u) => u.managerId === currentUser.id && u.id !== currentAssigneeId);
    if (subordinate) return subordinate;
  }

  if (config.fallbackUserId && config.fallbackUserId !== currentAssigneeId) {
    const fallback = orgUsers.find((u) => u.id === config.fallbackUserId);
    if (fallback) return fallback;
  }

  return null;
}

/**
 * GET /api/cron/chat-sla
 * Runs every 2-5 minutes to auto-escalate unanswered WhatsApp chats.
 */
export async function GET(req) {
  try {
    const authHeader = req.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!prisma.chatSlaConfig || !prisma.chatConversation) {
      return NextResponse.json({ ok: true, escalated: 0, message: 'Models not migrated yet' });
    }

    const configs = await prisma.chatSlaConfig.findMany({
      where: { slaEnabled: true },
    });

    const now = new Date();
    let totalEscalated = 0;

    for (const config of configs) {
      if (config.businessHoursOnly) {
        const istHour = (now.getUTCHours() + 5 + (now.getUTCMinutes() + 30 >= 60 ? 1 : 0)) % 24;
        if (istHour < 9 || istHour >= 20) continue;
      }

      const cutoff = new Date(now.getTime() - config.responseTimeoutMinutes * 60 * 1000);

      const candidates = await prisma.chatConversation.findMany({
        where: {
          organizationId: config.organizationId,
          status: 'OPEN',
          lastInboundAt: { lte: cutoff },
          escalationCount: { lt: config.maxEscalations },
        },
      });

      if (candidates.length === 0) continue;

      const orgUsers = await prisma.user.findMany({
        where: { organizationId: config.organizationId },
        select: { id: true, name: true, email: true, role: true, managerId: true },
      });

      for (const conv of candidates) {
        // Skip if agent already replied after the last customer message
        if (conv.lastOutboundAt && conv.lastInboundAt && conv.lastOutboundAt >= conv.lastInboundAt) {
          continue;
        }
        // Skip if already escalated for this inbound message within the timeout window
        if (conv.escalatedAt && conv.escalatedAt >= cutoff) {
          continue;
        }

        const target = await resolveEscalationTarget(orgUsers, conv.assignedToId, config);
        if (!target) continue;

        const targetName = target.name || target.email;

        await prisma.chatConversation.update({
          where: { id: conv.id },
          data: {
            assignedToId: target.id,
            escalatedAt: now,
            escalationCount: { increment: 1 },
          },
        });

        await prisma.chatNote.create({
          data: {
            organizationId: config.organizationId,
            conversationId: conv.id,
            authorId: null,
            authorName: 'System',
            type: 'SYSTEM',
            body: `Auto-escalated to ${targetName} (No reply within ${config.responseTimeoutMinutes} mins).`,
          },
        });

        if (config.notifyOnEscalation && prisma.notification) {
          await prisma.notification.create({
            data: {
              userId: target.id,
              organizationId: config.organizationId,
              title: 'WhatsApp SLA Escalation',
              message: `Chat (${conv.phone}) auto-escalated to you after ${config.responseTimeoutMinutes}m without reply.`,
              type: 'CHAT_SLA_ESCALATION',
              isRead: false,
            },
          }).catch(() => {});
        }

        totalEscalated++;
      }
    }

    return NextResponse.json({ ok: true, escalated: totalEscalated });
  } catch (error) {
    console.error('GET /api/cron/chat-sla error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
