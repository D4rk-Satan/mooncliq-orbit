import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';
import { getAuthUser } from '../../../lib/auth';

export async function POST(request) {
  try {
    const session = await getAuthUser(request);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const data = await request.json();
    const { name, color, blueprintId } = data;

    const bp = await prisma.blueprint.findFirst({
      where: { id: blueprintId, organizationId: session.organizationId },
      select: { id: true, moduleType: true }
    });
    if (!bp) {
      return NextResponse.json({ error: 'Blueprint not found' }, { status: 404 });
    }

    // Get the highest orderIndex to append at the end
    const lastStage = await prisma.stage.findFirst({
      where: { blueprintId },
      orderBy: { orderIndex: 'desc' }
    });

    const nextOrder = lastStage ? lastStage.orderIndex + 1 : 1;

    const newStage = await prisma.stage.create({
      data: {
        blueprintId,
        name,
        color: color || '#e2e8f0',
        orderIndex: nextOrder,
        requiredFields: []
      }
    });

    const isCustomModule = !['Lead', 'Deal', 'Account', 'Product', 'Task'].includes(bp.moduleType);
    if (isCustomModule) {
      await prisma.customRecord.updateMany({
        where: {
          organizationId: session.organizationId,
          customModuleId: bp.moduleType,
          stageId: null
        },
        data: {
          blueprintId: bp.id,
          stageId: newStage.id
        }
      });
    }

    return NextResponse.json(newStage);
  } catch (error) {
    console.error("Error creating stage:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const session = await getAuthUser(request);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: "Stage ID is required" }, { status: 400 });
    }

    // Security Check: Prevent deleting system-locked stages & enforce org ownership
    const stageToDelete = await prisma.stage.findFirst({
      where: { id, blueprint: { organizationId: session.organizationId } }
    });
    if (!stageToDelete) {
      return NextResponse.json({ error: "Stage not found" }, { status: 404 });
    }

    if (stageToDelete.isSystem) {
      return NextResponse.json({ error: "System-locked stages cannot be deleted." }, { status: 403 });
    }


    // Check if there are leads in this stage before deleting
    const leadsInStage = await prisma.lead.count({
      where: { stageId: id }
    });

    if (leadsInStage > 0) {
      return NextResponse.json({
        error: "Cannot delete stage because there are leads currently in it."
      }, { status: 400 });
    }

    await prisma.stage.delete({
      where: { id }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting stage:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
