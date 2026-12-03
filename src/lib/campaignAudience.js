import prisma from '@/lib/prisma';

const PHONE_KEYS = ['phone', 'mobile', 'whatsapp', 'contactnumber', 'primarycontact', 'whatsappnumber', 'contact'];
const NAME_KEYS = ['name', 'fullname', 'firstname', 'title', 'patientname', 'studentname', 'clientname', 'companyname'];

function cleanDigits(raw) {
  if (!raw) return '';
  return String(raw).replace(/[^0-9]/g, '');
}

/**
 * Extract first matching value from a JSON object by case-insensitive key priority.
 */
function pickFromJson(jsonObj, candidateKeys) {
  if (!jsonObj || typeof jsonObj !== 'object') return '';
  const entries = Object.entries(jsonObj);
  for (const target of candidateKeys) {
    const found = entries.find(([k, v]) => k.toLowerCase() === target && v !== null && v !== undefined && String(v).trim() !== '');
    if (found) return String(found[1]).trim();
  }
  return '';
}

/**
 * Evaluate a single filter condition in-memory (used for CustomRecord JSONB and fallback checks).
 */
function matchesFilterInMemory(recordObj, filter) {
  const { field, operator = 'equals', value } = filter;
  if (!field || !value) return true;

  if (field === 'tag') {
    const tags = Array.isArray(recordObj.tags) ? recordObj.tags : [];
    return tags.some((t) => String(t?.name || t).toLowerCase() === String(value).toLowerCase());
  }

  const rawVal = recordObj[field] ?? recordObj.customData?.[field] ?? '';
  const left = String(rawVal).toLowerCase();
  const right = String(value).toLowerCase();

  if (operator === 'contains') return left.includes(right);
  if (operator === 'not_equals') return left !== right;
  return left === right;
}

/**
 * Build Prisma where clause for standard relational models (Lead, Account, Deal).
 */
function buildPrismaFilter(organizationId, customFilters, { supportsTags = true } = {}) {
  const where = { organizationId, AND: [], OR: [] };

  if (Array.isArray(customFilters)) {
    customFilters.forEach((f, idx) => {
      if (!f.field || !f.value) return;

      let condition = null;
      if (f.field === 'tag') {
        if (!supportsTags) return;
        condition = { tags: { some: { name: { equals: f.value, mode: 'insensitive' } } } };
      } else if (f.operator === 'contains') {
        condition = { [f.field]: { contains: f.value, mode: 'insensitive' } };
      } else if (f.operator === 'not_equals') {
        condition = { [f.field]: { not: f.value } };
      } else {
        condition = { [f.field]: f.value };
      }

      if (!condition) return;
      if (idx === 0 || f.logic === 'AND') {
        where.AND.push(condition);
      } else if (f.logic === 'OR') {
        where.OR.push(condition);
      }
    });
  }

  if (where.AND.length === 0) delete where.AND;
  if (where.OR.length === 0) delete where.OR;
  return where;
}

/**
 * Resolve, normalize, and deduplicate target recipients across Standard & Custom Modules.
 * @param {string} organizationId
 * @param {string} targetModule - 'Lead' | 'Account' | 'Deal' | 'custom:<customModuleId>'
 * @param {Array} customFilters
 */
export async function resolveTargetAudience(organizationId, targetModule = 'Lead', customFilters = []) {
  let rawItems = [];

  if (targetModule === 'Account') {
    const where = buildPrismaFilter(organizationId, customFilters, { supportsTags: false });
    const accounts = await prisma.account.findMany({
      where,
      select: { id: true, accountName: true, contactPerson: true, primaryContact: true, customData: true },
    });
    rawItems = accounts.map((a) => ({
      id: a.id,
      name: a.contactPerson || a.accountName || 'Customer',
      rawPhone: a.primaryContact || pickFromJson(a.customData, PHONE_KEYS),
    }));
  } else if (targetModule === 'Deal') {
    const where = buildPrismaFilter(organizationId, customFilters, { supportsTags: true });
    const deals = await prisma.deal.findMany({
      where,
      select: { id: true, dealName: true, companyName: true, primaryContact: true, alternatePhone: true, customData: true },
    });
    rawItems = deals.map((d) => ({
      id: d.id,
      name: d.dealName || d.companyName || 'Customer',
      rawPhone: d.primaryContact || d.alternatePhone || pickFromJson(d.customData, PHONE_KEYS),
    }));
  } else if (String(targetModule).startsWith('custom:')) {
    const customModuleId = String(targetModule).replace('custom:', '').trim();
    const records = await prisma.customRecord.findMany({
      where: { organizationId, customModuleId },
      include: { tags: { select: { name: true } } },
    });

    const filtered = Array.isArray(customFilters) && customFilters.length > 0
      ? records.filter((rec) => {
          let result = true;
          customFilters.forEach((f, idx) => {
            if (!f.field || !f.value) return;
            const matched = matchesFilterInMemory(rec, f);
            result = idx === 0 || f.logic === 'AND' ? result && matched : result || matched;
          });
          return result;
        })
      : records;

    rawItems = filtered.map((rec) => ({
      id: rec.id,
      name: pickFromJson(rec.customData, NAME_KEYS) || 'Customer',
      rawPhone: pickFromJson(rec.customData, PHONE_KEYS),
    }));
  } else {
    // Default: Lead
    const where = buildPrismaFilter(organizationId, customFilters, { supportsTags: true });
    const leads = await prisma.lead.findMany({
      where,
      select: { id: true, fullName: true, firstName: true, lastName: true, phone: true, alternatePhone: true, customData: true },
    });
    rawItems = leads.map((l) => ({
      id: l.id,
      name: l.fullName || [l.firstName, l.lastName].filter(Boolean).join(' ').trim() || 'Customer',
      rawPhone: l.phone || l.alternatePhone || pickFromJson(l.customData, PHONE_KEYS),
    }));
  }

  const optOuts = await prisma.whatsAppOptOut.findMany({
    where: { organizationId },
    select: { phone: true },
  });
  const optedOutSet = new Set(optOuts.map((o) => cleanDigits(o.phone).slice(-10)).filter(Boolean));

  const totalRecords = rawItems.length;
  let invalidSkipped = 0;
  let duplicatesRemoved = 0;
  let optedOutSkipped = 0;
  const seenKeys = new Set();
  const validRecipients = [];

  for (const item of rawItems) {
    const digits = cleanDigits(item.rawPhone);
    if (digits.length < 10) {
      invalidSkipped++;
      continue;
    }
    const dedupeKey = digits.slice(-10);
    if (optedOutSet.has(dedupeKey)) {
      optedOutSkipped++;
      continue;
    }
    if (seenKeys.has(dedupeKey)) {
      duplicatesRemoved++;
      continue;
    }
    seenKeys.add(dedupeKey);
    validRecipients.push({
      id: item.id,
      name: item.name,
      phone: digits,
    });
  }

  return {
    totalRecords,
    validCount: validRecipients.length,
    invalidSkipped,
    duplicatesRemoved,
    optedOutSkipped,
    validRecipients,
  };
}
