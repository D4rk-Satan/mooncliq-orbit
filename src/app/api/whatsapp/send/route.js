import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { deductBalance } from '@/lib/billingUtils';
import { getMessageCost } from '@/lib/pricingConfig';
import { trackOutboundChat } from '@/lib/chatConversation';

export async function POST(req) {
  try {
    const session = await getAuthUser(req);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { to, type = 'template', templateName = 'hello_world', textBody, mediaUrl, fileName, category = 'UTILITY' } = await req.json();

    if (!to) {
      return NextResponse.json({ error: 'Recipient phone number is required' }, { status: 400 });
    }

    // 1. Fetch Organization's Own WhatsApp Credentials & Wallet Balance
    const org = await prisma.organization.findUnique({
      where: { id: session.organizationId },
      select: {
        id: true,
        walletBalance: true,
        whatsappAccessToken: true,
        whatsappPhoneNumberId: true
      }
    });

    if (!org) {
      return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
    }

    // Fallback to env credentials if org specific token is not yet connected (for local dev testing)
    const WHATSAPP_TOKEN = org.whatsappAccessToken || process.env.WHATSAPP_TOKEN;
    const PHONE_NUMBER_ID = org.whatsappPhoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID;

    if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
      return NextResponse.json({
        error: 'WhatsApp API is not configured for your organization. Please connect in Settings.'
      }, { status: 400 });
    }

    // 2. Check Wallet Balance dynamically via Strategy B
    const costPerMessage = getMessageCost(category);
    if (org.walletBalance < costPerMessage) {
      return NextResponse.json({
        error: `Insufficient wallet balance (Required: ₹${costPerMessage.toFixed(2)}, Available: ₹${org.walletBalance.toFixed(2)}). Please recharge.`
      }, { status: 402 });
    }

    // Format phone number clean
    const formattedTo = to.replace(/[^0-9]/g, '');

    // 3. Prepare payload
    let messageData = {
      messaging_product: 'whatsapp',
      to: formattedTo,
    };

    let savedBodyText = '';

    if (type === 'template') {
      messageData.type = 'template';
      messageData.template = {
        name: templateName,
        language: { code: 'en_US' }
      };
      savedBodyText = `[Template: ${templateName}]`;
    } else if (type === 'text') {
      messageData.type = 'text';
      messageData.text = { body: textBody };
      savedBodyText = textBody;
    } else if (type === 'image') {
      if (!mediaUrl) {
        return NextResponse.json({ error: 'mediaUrl is required for image messages' }, { status: 400 });
      }
      messageData.type = 'image';
      messageData.image = { link: mediaUrl, ...(textBody ? { caption: textBody } : {}) };
      savedBodyText = textBody ? `[Image] ${textBody}` : '[Image]';
    } else if (type === 'document') {
      if (!mediaUrl) {
        return NextResponse.json({ error: 'mediaUrl is required for document messages' }, { status: 400 });
      }
      messageData.type = 'document';
      messageData.document = { link: mediaUrl, filename: fileName || 'document.pdf', ...(textBody ? { caption: textBody } : {}) };
      savedBodyText = `[Document: ${fileName || 'document.pdf'}]`;
    }

    // 4. Send Message via Meta Graph API
    const response = await fetch(`https://graph.facebook.com/v19.0/${PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messageData),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("Meta API Send Error:", data);
      return NextResponse.json({
        error: data.error?.message || 'Failed to send message via WhatsApp',
        details: data
      }, { status: response.status });
    }

    const messageId = data.messages?.[0]?.id;

    // 5. Deduct Wallet Balance Atomically (Strategy B)
    if (costPerMessage > 0) {
      await deductBalance(
        org.id,
        costPerMessage,
        `WhatsApp ${category} sent to ${formattedTo}`,
        messageId
      );
    }

    // 6. Save in ChatMessage Table
    await prisma.chatMessage.create({
      data: {
        id: messageId || undefined,
        organizationId: org.id,
        direction: 'outbound',
        toPhone: formattedTo,
        fromPhone: PHONE_NUMBER_ID,
        body: savedBodyText,
        status: 'sent',
        cost: costPerMessage
      }
    });

    await trackOutboundChat({
      organizationId: org.id,
      phone: formattedTo,
      assignedToId: session.userId || session.id || null,
    });

    return NextResponse.json({
      success: true,
      messageId,
      cost: costPerMessage
    });

  } catch (error) {
    console.error('WhatsApp Send API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}