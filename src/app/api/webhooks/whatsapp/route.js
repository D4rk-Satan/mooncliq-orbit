import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

// Meta Webhook Verification
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const VERIFY_TOKEN = process.env.META_WEBHOOK_VERIFY_TOKEN || "mooncliq_whatsapp_secret";

  if (mode && token) {
    if (mode === "subscribe" && token === VERIFY_TOKEN) {
      console.log("WEBHOOK_VERIFIED");
      return new NextResponse(challenge, { status: 200 });
    } else {
      return NextResponse.json({ error: 'Verification failed' }, { status: 403 });
    }
  }

  return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
}

// Receive Incoming Messages from Meta
export async function POST(request) {
  try {
    const body = await request.json();

    // Check if it's a WhatsApp API event
    if (body.object) {
      const entry = body.entry?.[0];
      const changes = entry?.changes?.[0]?.value;

      // 1. Check for incoming messages
      if (changes?.messages && changes.messages.length > 0) {
        const message = changes.messages[0];
        const phoneNumberId = changes.metadata?.phone_number_id;
        const from = message.from; // Customer's phone number
        const msgBody = message.text?.body || message.button?.text || (message.interactive ? '[Interactive Reply]' : '[Media Message]');

        console.log(`[Meta Webhook] Received message from ${from} to PhoneNumberId ${phoneNumberId}: "${msgBody}"`);

        // Map phoneNumberId to Organization
        let org = null;
        if (phoneNumberId) {
          org = await prisma.organization.findFirst({
            where: { whatsappPhoneNumberId: phoneNumberId }
          });
        }

        // Fallback: Default to first organization if only one exists in dev
        if (!org) {
          org = await prisma.organization.findFirst();
        }

        if (org) {
          // Format phone number clean
          const cleanPhone = from.replace(/[^0-9]/g, '');

          // Save incoming message in ChatMessage table
          await prisma.chatMessage.create({
            data: {
              organizationId: org.id,
              direction: 'inbound',
              toPhone: phoneNumberId || 'Mooncliq',
              fromPhone: cleanPhone,
              body: msgBody,
              status: 'delivered',
              cost: 0.00 // Customer replies are 100% free!
            }
          });

          // Check if this contact exists in Leads, if not optionally create/update last contact
          const existingLead = await prisma.lead.findFirst({
            where: {
              organizationId: org.id,
              phone: { contains: cleanPhone.slice(-10) }
            }
          });

          if (existingLead) {
            await prisma.lead.update({
              where: { id: existingLead.id },
              data: { updatedAt: new Date() }
            });
          }
        }
      }

      // 2. Check for message status updates (sent, delivered, read, failed)
      if (changes?.statuses && changes.statuses.length > 0) {
        const statusUpdate = changes.statuses[0];
        const messageId = statusUpdate.id;
        const status = statusUpdate.status; // 'sent' | 'delivered' | 'read' | 'failed'

        console.log(`[Meta Webhook] Status update for message ${messageId}: ${status}`);

        // Update status in ChatMessage table if reference exists
        try {
          const chatMsg = await prisma.chatMessage.findFirst({
            where: { id: messageId }
          });
          if (chatMsg) {
            await prisma.chatMessage.update({
              where: { id: chatMsg.id },
              data: { status }
            });
          }
        } catch (statusErr) {
          console.warn("Status update log skipped:", statusErr.message);
        }
      }
      
      // Return 200 OK to Meta
      return NextResponse.json({ status: 'success' }, { status: 200 });
    }

    return NextResponse.json({ error: 'Event not supported' }, { status: 404 });
  } catch (error) {
    console.error('WhatsApp Webhook Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
