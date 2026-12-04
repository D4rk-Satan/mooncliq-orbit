import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import prisma from '@/lib/prisma';

export async function POST(req) {
  try {
    const session = await getAuthUser(req);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { action, method = 'VOICE', code, pin } = await req.json();

    const org = await prisma.organization.findUnique({
      where: { id: session.organizationId },
      select: {
        whatsappAccessToken: true,
        whatsappPhoneNumberId: true,
      },
    });

    if (!org?.whatsappAccessToken || !org?.whatsappPhoneNumberId) {
      return NextResponse.json(
        { error: 'WhatsApp is not connected for your organization.' },
        { status: 400 }
      );
    }

    const phoneId = org.whatsappPhoneNumberId;
    const token = org.whatsappAccessToken;

    // 1. Request OTP via SMS or VOICE
    if (action === 'request_code') {
      const codeMethod = method === 'SMS' ? 'SMS' : 'VOICE';
      const metaRes = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/request_code`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          code_method: codeMethod,
          language: 'en_US',
        }),
      });
      const data = await metaRes.json();
      if (!metaRes.ok) {
        return NextResponse.json(
          { error: data.error?.message || 'Failed to request OTP from Meta', details: data },
          { status: metaRes.status }
        );
      }
      return NextResponse.json({ success: true, message: `OTP requested via ${codeMethod}` });
    }

    // 2. Verify OTP and Register Phone Number on Cloud API
    if (action === 'verify_code') {
      if (!code || String(code).trim().length < 4) {
        return NextResponse.json({ error: 'Valid OTP code is required.' }, { status: 400 });
      }

      const verifyRes = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/verify_code`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ code: String(code).trim() }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        return NextResponse.json(
          { error: verifyData.error?.message || 'OTP verification failed', details: verifyData },
          { status: verifyRes.status }
        );
      }

      // Immediately register on Cloud API so status turns Offline -> Connected
      const regRes = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/register`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          pin: (pin && String(pin).trim()) || process.env.META_DEFAULT_2FA_PIN || '000000',
        }),
      });
      const regData = await regRes.json();
      if (!regRes.ok) {
        return NextResponse.json(
          {
            error: regData.error?.message || 'OTP verified, but Cloud API registration failed',
            details: regData,
          },
          { status: regRes.status }
        );
      }

      return NextResponse.json({
        success: true,
        message: 'Phone number verified and registered on WhatsApp Cloud API!',
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('[WhatsApp Verify Phone] Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
