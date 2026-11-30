import { NextResponse } from 'next/server';
import crypto from 'crypto';
import prisma from '@/lib/prisma';
import { addFundsToWallet } from '@/lib/billingUtils';

export async function POST(request) {
  try {
    const body = await request.text();
    const signature = request.headers.get('x-razorpay-signature');
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET || 'my_mooncliq_secret_123';

    if (!signature || !secret) {
      return NextResponse.json({ error: 'Missing signature or secret' }, { status: 400 });
    }

    // 1. Verify Razorpay HMAC-SHA256 Signature
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(body)
      .digest('hex');

    if (expectedSignature !== signature) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
    }

    // 2. Parse Razorpay Event Body
    const event = JSON.parse(body);

    // We only care about successful payments
    if (event.event === 'payment.captured') {
      const paymentEntity = event.payload.payment?.entity || event.payload.order?.entity;

      // Amount is in paise, convert to INR
      const amountINR = paymentEntity.amount / 100;

      // Extract organizationId from notes
      const organizationId = paymentEntity.notes?.organizationId;
      const referenceId = paymentEntity.id;

      if (!organizationId) {
        console.error('Webhook received but no organizationId found in notes', paymentEntity);
        return NextResponse.json({ error: 'Missing organization metadata' }, { status: 400 });
      }

      // 🛡️ IDEMPOTENCY GUARD: Check if this payment is already credited
      const existingTx = await prisma.walletTransaction.findFirst({
        where: { referenceId: referenceId }
      });

      if (existingTx) {
        console.log(`[Razorpay Webhook] Payment ${referenceId} was already processed. Ignoring duplicate event.`);
        return NextResponse.json({ success: true, message: 'Payment already processed' });
      }

      // 3. Add funds securely using existing billing engine
      await addFundsToWallet(
        organizationId,
        amountINR,
        'Razorpay Recharge',
        referenceId
      );

      return NextResponse.json({ success: true, message: 'Wallet updated via webhook' });
    }

    // Acknowledge other events
    return NextResponse.json({ success: true, message: 'Event ignored' });
  } catch (error) {
    console.error('Razorpay Webhook Error:', error);
    return NextResponse.json({ error: 'Webhook handler failed' }, { status: 500 });
  }
}