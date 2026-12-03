import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

// Yeh token aap kuch bhi set kar sakte hain, bas Meta me setup karte waqt yahi token daalna hoga
const VERIFY_TOKEN = 'mooncliq_whatsapp_secret_123';

// 1. GET request - Meta isse call karta hai aapke webhook ko verify karne ke liye
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log('WEBHOOK_VERIFIED');
    return new NextResponse(challenge, { status: 200 });
  } else {
    return new NextResponse('Forbidden', { status: 403 });
  }
}

// 2. POST request - Meta ispar customers ke naye messages bhejta hai
export async function POST(req) {
  try {
    const body = await req.json();

    if (body.object === 'whatsapp_business_account') {
      for (const entry of body.entry) {
        for (const change of entry.changes) {
          
          // Meta bhejta hai ki kis Phone ID par message aaya hai
          const phoneNumberId = change.value.metadata?.phone_number_id;

          if (change.value.messages) {
            const message = change.value.messages[0];
            const senderPhone = message.from;
            const messageText = message.text?.body || '[Non-text message]';

            // 1. Ek default Organization dhoondhte hain (Local DB ke liye)
            const org = await prisma.organization.findFirst({
              where: { whatsappPhoneNumberId: phoneNumberId }
            }) || await prisma.organization.findFirst(); // Agar Phone ID se nahi mili toh pehli Org le lo

            if (org) {
              // 2. Message ko Database (ChatMessage table) me save kar do
              await prisma.chatMessage.create({
                data: {
                  organizationId: org.id,
                  direction: 'inbound', // Customer ne bheja hai isliye inbound
                  toPhone: phoneNumberId || 'system',
                  fromPhone: senderPhone,
                  body: messageText,
                  status: 'received',
                }
              });
              console.log(`✅ Message saved in DB from: ${senderPhone}`);
            } else {
              console.log('⚠️ Organization not found in DB!');
            }
          }

          // 3. Handle Meta Delivery Statuses (sent -> delivered -> read -> failed)
          if (Array.isArray(change.value.statuses)) {
            const STATUS_RANK = { sent: 1, delivered: 2, read: 3, failed: 4 };

            for (const st of change.value.statuses) {
              const wamid = st.id;
              const nextStatus = st.status;
              if (!wamid || !nextStatus) continue;

              const existing = await prisma.chatMessage.findUnique({
                where: { id: wamid },
                select: { id: true, status: true, body: true, campaignId: true },
              });

              if (!existing) continue;

              const currentRank = STATUS_RANK[existing.status] || 0;
              const nextRank = STATUS_RANK[nextStatus] || 0;
              if (nextRank <= currentRank) continue;

              const errObj = Array.isArray(st.errors) ? st.errors[0] : null;
              const errDetail = errObj
                ? `${errObj.code || ''} ${errObj.title || errObj.message || 'Delivery failed'}`.trim()
                : '';

              await prisma.chatMessage.update({
                where: { id: wamid },
                data: {
                  status: nextStatus,
                  ...(nextStatus === 'failed' && errDetail && !existing.body.includes('[Meta Error:')
                    ? { body: `${existing.body} [Meta Error: ${errDetail}]` }
                    : {}),
                },
              });

              // Sync async failure back to Campaign counters if applicable
              if (nextStatus === 'failed' && existing.campaignId && existing.status !== 'failed') {
                await prisma.campaign.update({
                  where: { id: existing.campaignId },
                  data: {
                    failedCount: { increment: 1 },
                    ...(existing.status === 'sent' ? { successCount: { decrement: 1 } } : {}),
                  },
                });
              }
            }
          }

          // 4. Handle WhatsApp Coexistence Echoes (messages sent from mobile WhatsApp Business App)
          const echoes = change.value?.message_echoes || (change.field === 'smb_message_echoes' ? change.value?.messages : null);
          if (Array.isArray(echoes) && echoes.length > 0) {
            const org = await prisma.organization.findFirst({
              where: { whatsappPhoneNumberId: phoneNumberId }
            }) || await prisma.organization.findFirst();

            if (org) {
              for (const echo of echoes) {
                const recipientPhone = String(echo.to || '').replace(/[^0-9]/g, '');
                if (!recipientPhone) continue;

                const echoBody = echo.text?.body || `[${echo.type || 'media'} via Business App]`;
                const echoId = echo.id || undefined;

                if (echoId) {
                  const exists = await prisma.chatMessage.findUnique({ where: { id: echoId }, select: { id: true } });
                  if (exists) continue;
                }

                await prisma.chatMessage.create({
                  data: {
                    ...(echoId ? { id: echoId } : {}),
                    organizationId: org.id,
                    direction: 'outbound',
                    toPhone: recipientPhone,
                    fromPhone: phoneNumberId || String(echo.from || 'business_app'),
                    body: echoBody,
                    status: 'sent',
                    cost: 0,
                  }
                });
              }
            }
          }

          // 5. Handle Meta Marketing Opt-In / Opt-Out Preferences (user_preferences)
          const userPrefs = change.value?.user_preferences;
          if (Array.isArray(userPrefs) && userPrefs.length > 0) {
            const org = await prisma.organization.findFirst({
              where: { whatsappPhoneNumberId: phoneNumberId }
            }) || await prisma.organization.findFirst();

            if (org) {
              for (const pref of userPrefs) {
                const digits = String(pref.wa_id || '').replace(/[^0-9]/g, '');
                if (digits.length < 10) continue;
                const phoneKey = digits.slice(-10);
                const action = String(pref.value || '').toLowerCase();

                if (action === 'stop') {
                  await prisma.whatsAppOptOut.upsert({
                    where: { organizationId_phone: { organizationId: org.id, phone: phoneKey } },
                    update: { reason: pref.detail || pref.category || 'stop' },
                    create: {
                      organizationId: org.id,
                      phone: phoneKey,
                      reason: pref.detail || pref.category || 'stop',
                    },
                  });
                } else if (action === 'resume') {
                  await prisma.whatsAppOptOut.deleteMany({
                    where: { organizationId: org.id, phone: phoneKey },
                  });
                }
              }
            }
          }
        }
      }
      return NextResponse.json({ success: true }, { status: 200 });
    } else {
      return NextResponse.json({ success: false }, { status: 404 });
    }
  } catch (error) {
    console.error('Webhook Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
