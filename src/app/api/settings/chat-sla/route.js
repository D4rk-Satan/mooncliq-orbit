import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getAuthUser } from '@/lib/auth';

const DEFAULT_CONFIG = {
  slaEnabled: false,
  responseTimeoutMinutes: 30,
  escalationDirection: 'UPWARD',
  fallbackUserId: null,
  maxEscalations: 2,
  businessHoursOnly: false,
  notifyOnEscalation: true,
  autoAssignMode: 'NONE',
};

export async function GET(req) {
  try {
    const session = await getAuthUser(req);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!prisma.chatSlaConfig) {
      return NextResponse.json(DEFAULT_CONFIG);
    }

    const config = await prisma.chatSlaConfig.findUnique({
      where: { organizationId: session.organizationId },
    });

    return NextResponse.json(config || DEFAULT_CONFIG);
  } catch (error) {
    console.error('GET /api/settings/chat-sla error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(req) {
  try {
    const session = await getAuthUser(req);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const responseTimeoutMinutes = Math.max(2, Math.min(1440, Number(body.responseTimeoutMinutes) || 30));
    const maxEscalations = Math.max(1, Math.min(5, Number(body.maxEscalations) || 2));
    const allowedDirections = ['UPWARD', 'DOWNWARD', 'FALLBACK'];
    const escalationDirection = allowedDirections.includes(body.escalationDirection)
      ? body.escalationDirection
      : 'UPWARD';

    const data = {
      slaEnabled: Boolean(body.slaEnabled),
      responseTimeoutMinutes,
      escalationDirection,
      fallbackUserId: body.fallbackUserId || null,
      maxEscalations,
      businessHoursOnly: Boolean(body.businessHoursOnly),
      notifyOnEscalation: body.notifyOnEscalation !== false,
      autoAssignMode: body.autoAssignMode === 'ROUND_ROBIN' ? 'ROUND_ROBIN' : 'NONE',
    };

    const updated = await prisma.chatSlaConfig.upsert({
      where: { organizationId: session.organizationId },
      update: data,
      create: {
        organizationId: session.organizationId,
        ...data,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error('PUT /api/settings/chat-sla error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
