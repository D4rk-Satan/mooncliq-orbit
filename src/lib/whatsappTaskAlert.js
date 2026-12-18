import prisma from '@/lib/prisma';

/**
 * Send a WhatsApp task alert using the approved `crm_task_alert` Utility template.
 * Non-blocking: swallows errors so in-app notifications and task APIs never fail.
 */
export async function sendTaskWhatsAppAlert({ organizationId, targetUser, statusLabel, task, templateName, event }) {
  try {
    if (!targetUser?.whatsappAlertsEnabled || !targetUser?.whatsappNumber) return;

    const to = String(targetUser.whatsappNumber).replace(/\D/g, '');
    if (!to || to.length < 10) return;

    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { whatsappPhoneNumberId: true, whatsappAccessToken: true }
    });

    if (!org?.whatsappPhoneNumberId || !org?.whatsappAccessToken) return;

    const dueStr = task?.dueDateTime
      ? new Date(task.dueDateTime).toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true
        })
      : 'No due date';

    const eventFilter = event
      ? (event === 'task.completed' ? { in: ['task.completed', 'record.updated'] } : event)
      : undefined;

    let resolvedTemplateName = templateName;
    if (!resolvedTemplateName && prisma.alertRule) {
      const activeRule = await prisma.alertRule.findFirst({
        where: {
          organizationId,
          moduleType: { in: ['Task', 'task'] },
          isActive: true,
          templateName: { not: null },
          ...(eventFilter ? { event: eventFilter } : {}),
        },
        orderBy: { updatedAt: 'desc' },
        select: { templateName: true, channels: true, variableMappings: true },
      });
      if (activeRule?.templateName && Array.isArray(activeRule.channels) && activeRule.channels.includes('whatsapp')) {
        resolvedTemplateName = activeRule.templateName;
      }
    }

    let bodyParameters = [
      { type: 'text', text: String(statusLabel || 'Task Update') },
      { type: 'text', text: String(task?.taskName || 'Task') },
      { type: 'text', text: String(task?.priority || 'Medium') },
      { type: 'text', text: dueStr }
    ];

    if (resolvedTemplateName && !templateName) {
      const activeRuleForMap = await prisma.alertRule?.findFirst({
        where: { organizationId, moduleType: { in: ['Task', 'task'] }, isActive: true, templateName: resolvedTemplateName, ...(eventFilter ? { event: eventFilter } : {}) },
        orderBy: { updatedAt: 'desc' },
        select: { variableMappings: true },
      });
      const mappings = activeRuleForMap?.variableMappings || {};
      const sortedKeys = Object.keys(mappings).sort((a, b) => Number(a) - Number(b));
      if (sortedKeys.length > 0) {
        bodyParameters = await Promise.all(sortedKeys.map(async (k) => {
          const key = mappings[k];
          let val = task?.[key] ?? task?.customData?.[key];
          if (key === 'assignedBy' && val && /^[0-9a-f-]{36}$/i.test(String(val))) {
            const assigner = await prisma.user.findUnique({
              where: { id: String(val) },
              select: { nickname: true, name: true, email: true },
            });
            val = assigner?.nickname || assigner?.name || assigner?.email || val;
          }
          if (key === 'statusLabel' || key === 'status') val = val || statusLabel;
          if (key === 'dueDateTime') val = dueStr;
          return { type: 'text', text: String(val || task?.taskName || '-') };
        }));
      }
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
          name: resolvedTemplateName || 'crm_task_alert',
          language: { code: 'en_US' },
          components: [
            {
              type: 'body',
              parameters: bodyParameters
            }
          ]
        }
      })
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('[WhatsApp Task Alert] Meta API error:', res.status, resolvedTemplateName, errBody);
    }
  } catch (err) {
    console.warn('[WhatsApp Task Alert] Failed to send:', err?.message || err);
  }
}
