import prisma from '@/lib/prisma';

/**
 * Normalize a phone number to its last 10 digits for consistent thread matching.
 */
export function normalizeChatPhone(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/**
 * Pick the next user in Round Robin order for an organization, if enabled.
 */
async function pickRoundRobinAssignee(organizationId) {
  try {
    if (!prisma.chatSlaConfig) return null;
    const config = await prisma.chatSlaConfig.findUnique({
      where: { organizationId },
      select: { autoAssignMode: true, lastAssignedUserId: true },
    });
    if (config?.autoAssignMode !== 'ROUND_ROBIN') return null;

    const users = await prisma.user.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (users.length === 0) return null;

    const lastIdx = config.lastAssignedUserId
      ? users.findIndex((u) => u.id === config.lastAssignedUserId)
      : -1;
    const nextUser = users[(lastIdx + 1) % users.length];

    await prisma.chatSlaConfig.update({
      where: { organizationId },
      data: { lastAssignedUserId: nextUser.id },
    });

    return nextUser.id;
  } catch {
    return null;
  }
}

/**
 * Safely record an inbound customer message on ChatConversation.
 * Never throws so live WhatsApp webhooks are never blocked.
 */
export async function trackInboundChat({ organizationId, phone, leadId = null, assignedToId = null }) {
  try {
    const normalized = normalizeChatPhone(phone);
    if (!organizationId || !normalized || !prisma.chatConversation) return null;

    const now = new Date();
    const existing = await prisma.chatConversation.findUnique({
      where: { organizationId_phone: { organizationId, phone: normalized } },
    });

    let resolvedAssignee = assignedToId;
    if (!resolvedAssignee && !existing?.assignedToId) {
      resolvedAssignee = await pickRoundRobinAssignee(organizationId);
    }

    if (existing) {
      return await prisma.chatConversation.update({
        where: { id: existing.id },
        data: {
          lastInboundAt: now,
          status: 'OPEN',
          ...(leadId && !existing.leadId ? { leadId } : {}),
          ...(resolvedAssignee && !existing.assignedToId ? { assignedToId: resolvedAssignee } : {}),
        },
      });
    }

    return await prisma.chatConversation.create({
      data: {
        organizationId,
        phone: normalized,
        leadId,
        assignedToId: resolvedAssignee,
        status: 'OPEN',
        lastInboundAt: now,
      },
    });
  } catch (err) {
    console.warn('[ChatConversation] trackInboundChat warning:', err?.message);
    return null;
  }
}

/**
 * Safely record an outbound agent reply on ChatConversation and reset SLA escalation counter.
 * Never throws so live WhatsApp sending is never blocked.
 */
export async function trackOutboundChat({ organizationId, phone, assignedToId = null }) {
  try {
    const normalized = normalizeChatPhone(phone);
    if (!organizationId || !normalized || !prisma.chatConversation) return null;

    const now = new Date();
    return await prisma.chatConversation.upsert({
      where: { organizationId_phone: { organizationId, phone: normalized } },
      update: {
        lastOutboundAt: now,
        escalationCount: 0,
        ...(assignedToId ? { assignedToId } : {}),
      },
      create: {
        organizationId,
        phone: normalized,
        assignedToId,
        status: 'OPEN',
        lastOutboundAt: now,
      },
    });
  } catch (err) {
    console.warn('[ChatConversation] trackOutboundChat warning:', err?.message);
    return null;
  }
}
