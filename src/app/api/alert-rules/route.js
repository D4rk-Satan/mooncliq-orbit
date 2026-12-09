import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getAuthUser } from '@/lib/auth';

export async function GET(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!user.profile?.canAccessSettings) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const rules = await prisma.alertRule.findMany({
      where: { organizationId: user.organizationId },
      orderBy: { createdAt: 'desc' }
    });

    return NextResponse.json(rules);
  } catch (error) {
    console.error('Error fetching alert rules:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!user.profile?.canAccessSettings) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const {
      name,
      moduleType,
      event,
      conditions = {},
      frequency = {},
      recipients = {},
      channels = ['in_app'],
      templateName = null,
      variableMappings = {},
      webhookUrl = null,
      isActive = true
    } = body;

    if (!name || !moduleType || !event) {
      return NextResponse.json({ error: 'Name, moduleType, and event are required' }, { status: 400 });
    }

    const rule = await prisma.alertRule.create({
      data: {
        organizationId: user.organizationId,
        name: String(name).trim(),
        moduleType: String(moduleType),
        event: String(event),
        conditions,
        frequency,
        recipients,
        channels,
        templateName: templateName || null,
        variableMappings,
        webhookUrl: webhookUrl || null,
        isActive: Boolean(isActive)
      }
    });

    return NextResponse.json(rule);
  } catch (error) {
    console.error('Error creating alert rule:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!user.profile?.canAccessSettings) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const { id, ...updates } = body;
    if (!id) return NextResponse.json({ error: 'Rule id is required' }, { status: 400 });

    const existing = await prisma.alertRule.findFirst({
      where: { id, organizationId: user.organizationId }
    });
    if (!existing) return NextResponse.json({ error: 'Alert rule not found' }, { status: 404 });

    const allowed = [
      'name', 'moduleType', 'event', 'conditions', 'frequency',
      'recipients', 'channels', 'templateName', 'variableMappings', 'webhookUrl', 'isActive'
    ];
    const data = {};
    for (const key of allowed) {
      if (updates[key] !== undefined) data[key] = updates[key];
    }

    const updated = await prisma.alertRule.update({
      where: { id },
      data
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error('Error updating alert rule:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!user.profile?.canAccessSettings) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const id = request.nextUrl.searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Rule id is required' }, { status: 400 });

    const existing = await prisma.alertRule.findFirst({
      where: { id, organizationId: user.organizationId }
    });
    if (!existing) return NextResponse.json({ error: 'Alert rule not found' }, { status: 404 });

    await prisma.alertRule.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting alert rule:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
