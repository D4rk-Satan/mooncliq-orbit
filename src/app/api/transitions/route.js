import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';
import { getAuthUser } from '../../../lib/auth';

export async function GET(request) {
  try {
    const session = await getAuthUser(request);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const blueprintId = searchParams.get('blueprintId');

    if (!blueprintId) {
      return NextResponse.json({ error: "Missing blueprintId" }, { status: 400 });
    }

    const bp = await prisma.blueprint.findFirst({
      where: { id: blueprintId, organizationId: session.organizationId },
      select: { id: true }
    });
    if (!bp) {
      return NextResponse.json({ error: "Blueprint not found" }, { status: 404 });
    }

    const transitions = await prisma.transition.findMany({
      where: { blueprintId },
      include: {
        fromStages: true,
        toStage: true
      }
    });

    return NextResponse.json(transitions);
  } catch (error) {
    console.error("Error fetching transitions:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const session = await getAuthUser(request);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const data = await request.json();
    const {
      name, fromStageIds, isGlobal, toStageId, blueprintId, requiredFields, necessaryFields, visibleFields,
      executionCriteria, customMessage, checklists, afterActions
    } = data;

    if (!name || !toStageId || !blueprintId) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const bp = await prisma.blueprint.findFirst({
      where: { id: blueprintId, organizationId: session.organizationId },
      select: { id: true }
    });
    if (!bp) {
      return NextResponse.json({ error: "Blueprint not found" }, { status: 404 });
    }

    const newTransition = await prisma.transition.create({
      data: {
        name,
        toStageId,
        blueprintId,
        requiredFields: requiredFields || [],
        necessaryFields: necessaryFields || [],
        visibleFields: visibleFields || [],
        isGlobal: isGlobal || false,
        executionCriteria: executionCriteria || null,
        customMessage: customMessage || null,
        checklists: checklists || [],
        afterActions: afterActions || null,
        fromStages: fromStageIds && fromStageIds.length > 0 ? {
          connect: fromStageIds.map(id => ({ id }))
        } : undefined
      }
    });

    return NextResponse.json(newTransition);
  } catch (error) {
    console.error("Error creating transition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: "Missing id" }, { status: 400 });
    }

    await prisma.transition.delete({
      where: { id }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting transition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
