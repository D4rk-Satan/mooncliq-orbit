import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getAuthUser } from '@/lib/auth';

function normalizeKey(raw) {
  if (!raw) return '';
  const digits = String(raw).replace(/[^0-9]/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export async function GET(req) {
  try {
    const session = await getAuthUser(req);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const phone = searchParams.get('phone') || '';
    const accountId = searchParams.get('accountId') || '';
    const leadId = searchParams.get('leadId') || '';
    const orgId = session.organizationId;
    const phoneKey = normalizeKey(phone);

    // 1. Resolve Lead (by leadId or phone)
    let lead = null;
    if (leadId) {
      lead = await prisma.lead.findFirst({
        where: { id: leadId, organizationId: orgId },
        include: { stage: { select: { name: true, color: true } } },
      });
    }
    if (!lead && phoneKey) {
      const leads = await prisma.lead.findMany({
        where: {
          organizationId: orgId,
          OR: [
            { phone: { contains: phoneKey } },
            { alternatePhone: { contains: phoneKey } },
          ],
        },
        include: { stage: { select: { name: true, color: true } } },
        take: 1,
      });
      lead = leads[0] || null;
    }

    // 2. Resolve Account (by accountId, lead.companyName, or primaryContact phone)
    let account = null;
    if (accountId) {
      account = await prisma.account.findFirst({
        where: { id: accountId, organizationId: orgId },
        include: { stage: { select: { name: true, color: true } } },
      });
    }
    if (!account && lead?.companyName) {
      account = await prisma.account.findFirst({
        where: {
          organizationId: orgId,
          accountName: { equals: lead.companyName.trim(), mode: 'insensitive' },
        },
        include: { stage: { select: { name: true, color: true } } },
      });
    }
    if (!account && phoneKey) {
      account = await prisma.account.findFirst({
        where: {
          organizationId: orgId,
          primaryContact: { contains: phoneKey },
        },
        include: { stage: { select: { name: true, color: true } } },
      });
    }

    // 3. Fetch Related Deals
    const dealFilters = [];
    if (account?.accountName) {
      dealFilters.push({
        companyName: { equals: account.accountName.trim(), mode: 'insensitive' },
      });
    } else if (lead?.companyName) {
      dealFilters.push({
        companyName: { equals: lead.companyName.trim(), mode: 'insensitive' },
      });
    }
    if (lead?.id) {
      dealFilters.push({ convertedFromLead: lead.id });
    }
    if (phoneKey) {
      dealFilters.push({ primaryContact: { contains: phoneKey } });
    }

    const deals = dealFilters.length
      ? await prisma.deal.findMany({
          where: { organizationId: orgId, OR: dealFilters },
          include: { stage: { select: { name: true, color: true } } },
          orderBy: { createdAt: 'desc' },
          take: 20,
        })
      : [];

    // 4. Fetch Related Contacts / Persons (from Leads under the same company or matching phone)
    const contactFilters = [];
    const targetCompany = account?.accountName || lead?.companyName;
    if (targetCompany) {
      contactFilters.push({
        companyName: { equals: targetCompany.trim(), mode: 'insensitive' },
      });
    }
    if (phoneKey) {
      contactFilters.push({ phone: { contains: phoneKey } });
    }

    const contacts = contactFilters.length
      ? await prisma.lead.findMany({
          where: { organizationId: orgId, OR: contactFilters },
          include: { stage: { select: { name: true, color: true } } },
          orderBy: { updatedAt: 'desc' },
          take: 20,
        })
      : [];

    return NextResponse.json({ account, lead, deals, contacts });
  } catch (error) {
    console.error('WhatsApp Context Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
