import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { normalizeChatPhone } from '@/lib/chatConversation';

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const rawPhone = searchParams.get('phone');

    if (!rawPhone) {
      return NextResponse.json({ error: 'Phone number is required' }, { status: 400 });
    }

    // Database me phone number bina '+' ke save hota hai (e.g. 917016309253)
    const phone = rawPhone.replace(/[^0-9]/g, '');

    // Fetch messages where this phone number is either sender or receiver
    const messages = await prisma.chatMessage.findMany({
      where: {
        OR: [
          { toPhone: phone },
          { fromPhone: phone }
        ]
      },
      orderBy: {
        createdAt: 'asc' // Sabse purana message upar, naya message neeche
      }
    });

    let notes = [];
    let conversation = null;
    try {
      if (prisma.chatConversation) {
        const normPhone = normalizeChatPhone(phone);
        const orgId = messages[0]?.organizationId;
        conversation = orgId
          ? await prisma.chatConversation.findUnique({
              where: {
                organizationId_phone: {
                  organizationId: orgId,
                  phone: normPhone,
                },
              },
              include: {
                notes: { orderBy: { createdAt: 'asc' } },
              },
            })
          : null;
        if (!conversation) {
          conversation = await prisma.chatConversation.findFirst({
            where: { phone: normPhone },
            include: {
              notes: { orderBy: { createdAt: 'asc' } },
            },
          });
        }
        notes = conversation?.notes || [];
        if (conversation) {
          await prisma.chatConversation.update({
            where: { id: conversation.id },
            data: { lastReadAt: new Date() },
          }).catch(() => {});
        }
      }
    } catch (err) {
      console.warn('Fetch ChatNotes warning:', err?.message);
    }

    return NextResponse.json({ messages, notes, conversation });
  } catch (error) {
    console.error('Fetch Messages Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
