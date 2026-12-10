import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getAuthUser } from '@/lib/auth';

export async function GET(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const workflows = await prisma.workflowRule.findMany({
      where: { organizationId: user.organizationId },
      orderBy: { createdAt: 'desc' }
    });

    return NextResponse.json(workflows);
  } catch (error) {
    console.error('Error fetching workflows:', error);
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
    const { name, moduleType, recordEvent, triggerCategory, triggerEvent, targetFields, code, isActive } = body;
    if (!name || !moduleType) {
      return NextResponse.json({ error: 'Name and moduleType are required' }, { status: 400 });
    }

    const created = await prisma.workflowRule.create({
      data: {
        organizationId: user.organizationId,
        name: String(name).trim(),
        moduleType: String(moduleType),
        recordEvent: recordEvent || 'Created',
        triggerCategory: triggerCategory || 'Record',
        triggerEvent: triggerEvent || 'Created',
        targetFields: Array.isArray(targetFields) ? targetFields : [],
        code: code || '',
        isActive: isActive !== undefined ? Boolean(isActive) : true
      }
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error('Error creating workflow:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!user.profile?.canAccessSettings) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const id = request.nextUrl.searchParams.get('id');
    const body = await request.json();
    const targetId = id || body.id;
    if (!targetId) return NextResponse.json({ error: 'Workflow id is required' }, { status: 400 });

    const existing = await prisma.workflowRule.findFirst({
      where: { id: targetId, organizationId: user.organizationId }
    });
    if (!existing) return NextResponse.json({ error: 'Workflow not found' }, { status: 404 });

    const allowed = ['name', 'moduleType', 'recordEvent', 'triggerCategory', 'triggerEvent', 'targetFields', 'code', 'isActive'];
    const data = {};
    for (const key of allowed) {
      if (body[key] !== undefined) data[key] = body[key];
    }

    const updated = await prisma.workflowRule.update({
      where: { id: targetId },
      data
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error('Error updating workflow:', error);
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
    if (!id) return NextResponse.json({ error: 'Workflow id is required' }, { status: 400 });

    const existing = await prisma.workflowRule.findFirst({
      where: { id, organizationId: user.organizationId }
    });
    if (!existing) return NextResponse.json({ error: 'Workflow not found' }, { status: 404 });

    await prisma.workflowRule.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting workflow:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
