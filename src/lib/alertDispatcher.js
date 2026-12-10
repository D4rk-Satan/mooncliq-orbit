import prisma from '@/lib/prisma';

/**
 * Generic Module-Agnostic Alert Dispatcher (In-App, WhatsApp, Webhook).
 * Non-blocking: never throws or breaks the caller API.
 */
export async function dispatchAlert({ organizationId, moduleType, event, record }) {
  try {
    if (!organizationId || !moduleType || !event || !record) return;

    const rules = await prisma.alertRule.findMany({
      where: {
        organizationId,
        moduleType,
        event,
        isActive: true
      }
    });

    if (!rules || rules.length === 0) return;

    let customData = {};
    try {
      customData = typeof record.customData === 'string'
        ? JSON.parse(record.customData || '{}')
        : (record.customData || {});
    } catch (e) { customData = {}; }

    const getFieldVal = (field) => {
      if (!field) return '';
      if (record[field] !== undefined && record[field] !== null) return record[field];
      if (customData[field] !== undefined && customData[field] !== null) return customData[field];
      return '';
    };

    const recordTitle =
      record.taskName ||
      record.dealName ||
      record.companyName ||
      (record.firstName ? `${record.firstName} ${record.lastName || ''}`.trim() : '') ||
      record.name ||
      record.id;

    for (const rule of rules) {
      try {
        // 1. Evaluate optional conditions (supports multi-condition AND/OR + legacy single condition)
        const cond = rule.conditions || {};
        const condRules = Array.isArray(cond.rules)
          ? cond.rules.filter(c => c.field)
          : (cond.field ? [{ field: cond.field, value: cond.value }] : []);
        if (condRules.length > 0) {
          const matchType = (cond.matchType || 'AND').toUpperCase();
          const checkOne = (c) => {
            const actual = String(getFieldVal(c.field)).toLowerCase().trim();
            const expected = String(c.value || '').toLowerCase().trim();
            return actual === expected;
          };
          const passed = matchType === 'OR' ? condRules.some(checkOne) : condRules.every(checkOne);
          if (!passed) continue;
        }

        // 2. Resolve recipients
        const recCfg = rule.recipients || {};
        const role = recCfg.role || 'owner';
        const specificIds = Array.isArray(recCfg.userIds) ? recCfg.userIds : [];

        const rawIdentifiers = [];
        if (role === 'owner' || role === 'both') {
          if (record.owner) rawIdentifiers.push(record.owner);
        }
        if (role === 'assignedBy' || role === 'both') {
          if (record.assignedBy) rawIdentifiers.push(record.assignedBy);
        }

        let targetUsers = [];
        if (role === 'all_users') {
          targetUsers = await prisma.user.findMany({
            where: { organizationId, isActive: true },
            select: { id: true, email: true, name: true, nickname: true, whatsappNumber: true, whatsappAlertsEnabled: true }
          });
        } else {
          const orConditions = [];
          for (const idf of rawIdentifiers) {
            orConditions.push(
              { id: idf },
              { email: { equals: idf, mode: 'insensitive' } },
              { nickname: { equals: idf, mode: 'insensitive' } },
              { name: { equals: idf, mode: 'insensitive' } }
            );
          }
          if (specificIds.length > 0) {
            orConditions.push({ id: { in: specificIds } });
          }
          if (orConditions.length > 0) {
            targetUsers = await prisma.user.findMany({
              where: { organizationId, isActive: true, OR: orConditions },
              select: { id: true, email: true, name: true, nickname: true, whatsappNumber: true, whatsappAlertsEnabled: true }
            });
          }
        }

        const channels = Array.isArray(rule.channels) ? rule.channels : ['in_app'];

        // 3. In-App Bell Adapter
        if (channels.includes('in_app')) {
          const seenEmails = new Set();
          for (const u of targetUsers) {
            if (!u?.email || seenEmails.has(u.email)) continue;
            seenEmails.add(u.email);
            await prisma.notification.create({
              data: {
                organizationId,
                userEmail: u.email,
                title: `${rule.name}`,
                message: `${moduleType}: ${recordTitle}`,
                type: 'ALERT_RULE',
                actionUrl: moduleType === 'Task' ? '/task' : `/${moduleType.toLowerCase()}`
              }
            }).catch(() => {});
          }
        }

        // 4. WhatsApp Adapter
        if (channels.includes('whatsapp') && rule.templateName) {
          const org = await prisma.organization.findUnique({
            where: { id: organizationId },
            select: { whatsappPhoneNumberId: true, whatsappAccessToken: true }
          });
          if (org?.whatsappPhoneNumberId && org?.whatsappAccessToken) {
            const mappings = rule.variableMappings || {};
            const sortedKeys = Object.keys(mappings).sort((a, b) => Number(a) - Number(b));
            const parameters = sortedKeys.map(k => ({
              type: 'text',
              text: String(getFieldVal(mappings[k]) || recordTitle || '-')
            }));

            for (const u of targetUsers) {
              if (!u?.whatsappAlertsEnabled || !u?.whatsappNumber) continue;
              const to = String(u.whatsappNumber).replace(/\D/g, '');
              if (!to || to.length < 10) continue;

              await fetch(`https://graph.facebook.com/v21.0/${org.whatsappPhoneNumberId}/messages`, {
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
                    name: rule.templateName,
                    language: { code: 'en_US' },
                    ...(parameters.length > 0 ? { components: [{ type: 'body', parameters }] } : {})
                  }
                })
              }).catch(() => {});
            }
          }
        }

        // 5. Webhook / 3rd-Party Adapter
        if (channels.includes('webhook') && rule.webhookUrl) {
          await fetch(rule.webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ruleName: rule.name,
              moduleType,
              event,
              recordId: record.id,
              title: recordTitle,
              record
            })
          }).catch(() => {});
        }
      } catch (ruleErr) {
        console.warn(`[AlertDispatcher] Rule ${rule.id} error:`, ruleErr?.message || ruleErr);
      }
    }
  } catch (err) {
    console.warn('[AlertDispatcher] Error:', err?.message || err);
  }
}
