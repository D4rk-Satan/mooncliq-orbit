import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getAuthUser } from '@/lib/auth';
import { getSubordinateUserIds } from '@/lib/hierarchy';

/**
 * Normalize phone number to digits only, and extract last 10 digits for fuzzy CRM matching.
 */
function normalizePhone(raw) {
  if (!raw) return { digits: '', key: '' };
  const digits = String(raw).replace(/[^0-9]/g, '');
  if (!digits) return { digits: '', key: '' };
  const key = digits.length >= 10 ? digits.slice(-10) : digits;
  return { digits, key };
}

/**
 * Build 1-2 character initials from a display name.
 */
function getInitials(name, fallback = '?') {
  if (!name) return fallback;
  const parts = String(name).trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

export async function GET(req) {
  try {
    const session = await getAuthUser(req);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const orgId = session.organizationId;

    // Collect current user's identifiers for "My Chats" ownership matching
    const myIdentifiers = new Set(
      [
        session.id,
        session.email,
        session.name,
        session.nickname,
        session.profile?.nickname,
      ]
        .filter(Boolean)
        .map((v) => String(v).trim().toLowerCase())
    );

    const isAdmin = Boolean(
      session.profile?.name === 'Admin' ||
      session.role === 'Admin' ||
      session.profile?.canAccessSettings ||
      session.isSuperAdmin
    );

    let allowedUserIds = null;
    if (!isAdmin) {
      const subIds = await getSubordinateUserIds(session.id, orgId);
      allowedUserIds = new Set([session.id, ...subIds]);
    }

    // Fetch messages, leads, and accounts in parallel
    const [messages, leads, accounts] = await Promise.all([
      prisma.chatMessage.findMany({
        where: { organizationId: orgId },
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
      prisma.lead.findMany({
        where: { organizationId: orgId },
        include: { stage: { select: { name: true, color: true } } },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.account.findMany({
        where: { organizationId: orgId },
        select: {
          id: true,
          accountName: true,
          primaryContact: true,
          contactPerson: true,
          owner: true,
          annualRevenue: true,
          stage: { select: { name: true } },
        },
      }),
    ]);

    // Index accounts by lowercase accountName and normalized primaryContact
    const accountByName = new Map();
    const accountByPhone = new Map();
    for (const acc of accounts) {
      if (acc.accountName) {
        accountByName.set(acc.accountName.trim().toLowerCase(), acc);
      }
      const { key } = normalizePhone(acc.primaryContact);
      if (key) {
        accountByPhone.set(key, acc);
      }
    }

    // Index leads by normalized phone key (last 10 digits)
    const leadByPhone = new Map();
    for (const lead of leads) {
      const primary = normalizePhone(lead.phone);
      const alt = normalizePhone(lead.alternatePhone);
      if (primary.key && !leadByPhone.has(primary.key)) {
        leadByPhone.set(primary.key, lead);
      }
      if (alt.key && !leadByPhone.has(alt.key)) {
        leadByPhone.set(alt.key, lead);
      }
    }

    const conversationMap = new Map();

    // 1. Seed conversations from actual ChatMessage history (most recent first)
    for (const msg of messages) {
      const rawCustomerPhone = msg.direction === 'inbound' ? msg.fromPhone : msg.toPhone;
      const { digits, key } = normalizePhone(rawCustomerPhone);
      if (!key || conversationMap.has(key)) continue;

      const matchedLead = leadByPhone.get(key);
      const matchedAccount =
        (matchedLead?.companyName &&
          accountByName.get(matchedLead.companyName.trim().toLowerCase())) ||
        accountByPhone.get(key) ||
        null;

      const leadName =
        matchedLead?.fullName ||
        [matchedLead?.firstName, matchedLead?.lastName].filter(Boolean).join(' ').trim() ||
        matchedAccount?.contactPerson ||
        `+${digits}`;

      const ownerStr = matchedLead?.owner || matchedAccount?.owner || '';
      const isMyLead = ownerStr ? myIdentifiers.has(String(ownerStr).trim().toLowerCase()) : isAdmin;

      conversationMap.set(key, {
        id: matchedLead?.id || `wa_${key}`,
        phone: digits,
        name: leadName,
        avatar: getInitials(leadName, '#'),
        stage: matchedLead?.stage?.name || matchedAccount?.stage?.name || 'WhatsApp',
        stageColor: matchedLead?.stage?.color || '#10b981',
        companyName: matchedLead?.companyName || matchedAccount?.accountName || null,
        accountId: matchedAccount?.id || null,
        leadId: matchedLead?.id || null,
        owner: ownerStr || null,
        isMyLead,
        isInCrm: Boolean(matchedLead || matchedAccount),
        lastMsg: msg.body,
        lastMsgDirection: msg.direction,
        lastMsgStatus: msg.status,
        lastMsgTime: msg.createdAt,
        hasChatHistory: true,
      });
    }

    // 2. Append CRM Leads with phone numbers that don't have chat history yet
    for (const lead of leads) {
      const { digits, key } = normalizePhone(lead.phone || lead.alternatePhone);
      if (!key || conversationMap.has(key)) continue;

      const matchedAccount =
        (lead.companyName && accountByName.get(lead.companyName.trim().toLowerCase())) ||
        accountByPhone.get(key) ||
        null;

      const leadName =
        lead.fullName ||
        [lead.firstName, lead.lastName].filter(Boolean).join(' ').trim() ||
        `+${digits}`;

      const ownerStr = lead.owner || '';
      const isMyLead = ownerStr ? myIdentifiers.has(String(ownerStr).trim().toLowerCase()) : false;

      conversationMap.set(key, {
        id: lead.id,
        phone: digits,
        name: leadName,
        avatar: getInitials(leadName, 'L'),
        stage: lead.stage?.name || 'Lead',
        stageColor: lead.stage?.color || '#3b82f6',
        companyName: lead.companyName || matchedAccount?.accountName || null,
        accountId: matchedAccount?.id || null,
        leadId: lead.id,
        owner: ownerStr || null,
        isMyLead,
        isInCrm: true,
        lastMsg: 'No messages yet — start a conversation',
        lastMsgDirection: null,
        lastMsgStatus: null,
        lastMsgTime: lead.updatedAt,
        hasChatHistory: false,
      });
    }

    const rawConversations = Array.from(conversationMap.values());

    // Enrich with Shared Inbox metadata (assignedTo, status, 24h window) safely
    let chatConvMap = new Map();
    let userMap = new Map();
    try {
      if (prisma.chatConversation) {
        const [chatConvs, orgUsers] = await Promise.all([
          prisma.chatConversation.findMany({ where: { organizationId: orgId } }),
          prisma.user.findMany({
            where: { organizationId: orgId },
            select: { id: true, name: true, email: true },
          }),
        ]);
        for (const u of orgUsers) userMap.set(u.id, u.name || u.email);
        for (const c of chatConvs) chatConvMap.set(c.phone, c);
      }
    } catch {}

    const conversations = rawConversations.map((conv) => {
      const { key } = normalizePhone(conv.phone);
      const cc = chatConvMap.get(key);
      const latestInbound = messages.find(
        (m) => m.direction === 'inbound' && normalizePhone(m.fromPhone).key === key
      );
      const lastOutTime = cc?.lastOutboundAt ? new Date(cc.lastOutboundAt).getTime() : 0;
      const lastReadTime = cc?.lastReadAt ? new Date(cc.lastReadAt).getTime() : 0;
      const readCutoff = Math.max(lastOutTime, lastReadTime);
      const unreadCount = messages.filter(
        (m) =>
          m.direction === 'inbound' &&
          normalizePhone(m.fromPhone).key === key &&
          new Date(m.createdAt).getTime() > readCutoff
      ).length;
      return {
        ...conv,
        assignedToId: cc?.assignedToId || null,
        assignedToName: cc?.assignedToId ? userMap.get(cc.assignedToId) || null : null,
        chatStatus: cc?.status || 'OPEN',
        lastInboundAt: cc?.lastInboundAt || latestInbound?.createdAt || null,
        lastOutboundAt: cc?.lastOutboundAt || null,
        escalationCount: cc?.escalationCount || 0,
        unread: unreadCount,
      };
    });

    const visibleConversations = isAdmin
      ? conversations
      : conversations.filter(
          (c) => !c.assignedToId || allowedUserIds.has(c.assignedToId) || c.isMyLead
        );

    return NextResponse.json({ conversations: visibleConversations });
  } catch (error) {
    console.error('Fetch WhatsApp Conversations Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
