import prisma from '@/lib/prisma';

/**
 * Send a WhatsApp task alert using the approved `crm_task_alert` Utility template.
 * Non-blocking: swallows errors so in-app notifications and task APIs never fail.
 */
export async function sendTaskWhatsAppAlert({ organizationId, targetUser, statusLabel, task, templateName }) {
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
          name: templateName || 'crm_task_alert',
          language: { code: 'en_US' },
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: String(statusLabel || 'Task Update') },
                { type: 'text', text: String(task?.taskName || 'Task') },
                { type: 'text', text: String(task?.priority || 'Medium') },
                { type: 'text', text: dueStr }
              ]
            }
          ]
        }
      })
    });
  } catch (err) {
    console.warn('[WhatsApp Task Alert] Failed to send:', err?.message || err);
  }
}
