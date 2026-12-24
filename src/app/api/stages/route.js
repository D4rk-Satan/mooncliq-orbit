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
    const { color, blueprintId } = data;
    const name = (data.name || '').trim();

    if (!name) {
      return NextResponse.json({ error: 'Stage name cannot be empty.' }, { status: 400 });
    }
    if (name.length > 50) {
      return NextResponse.json({ error: 'Stage name must be 50 characters or less.' }, { status: 400 });
    }

    const bp = await prisma.blueprint.findFirst({
      where: { id: blueprintId, organizationId: session.organizationId },
      select: { id: true, moduleType: true }
    });
    if (!bp) {
      return NextResponse.json({ error: 'Blueprint not found' }, { status: 404 });
    }

    const duplicate = await prisma.stage.findFirst({
      where: { blueprintId, name: { equals: name, mode: 'insensitive' } },
      select: { id: true }
    });
    if (duplicate) {
      return NextResponse.json({ error: 'A stage with this name already exists.' }, { status: 400 });
    }

    // Get the highest orderIndex to append at the end
    const lastStage = await prisma.stage.findFirst({
      where: { blueprintId },
      orderBy: { orderIndex: 'desc' }
    });

    const nextOrder = lastStage ? lastStage.orderIndex + 1 : 1;

    const stagePalette = ['#2563eb', '#d97706', '#059669', '#db2777', '#7c3aed', '#dc2626', '#0891b2', '#4f46e5', '#ea580c', '#0d9488', '#65a30d', '#475569'];
    const autoColor = stagePalette[(nextOrder - 1) % stagePalette.length];

    const newStage = await prisma.stage.create({
      data: {
        blueprintId,
        name,
        color: color || autoColor,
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

export async function PATCH(request) {
  try {
    const session = await getAuthUser(request);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { id, isActive, moveToStageId, name } = await request.json();
    if (!id || (typeof isActive !== 'boolean' && typeof name !== 'string')) {
      return NextResponse.json({ error: 'Stage ID and isActive or name are required' }, { status: 400 });
    }

    const stage = await prisma.stage.findFirst({
      where: { id, blueprint: { organizationId: session.organizationId } },
      select: { id: true, blueprintId: true }
    });
    if (!stage) {
      return NextResponse.json({ error: 'Stage not found' }, { status: 404 });
    }

    const updateData = {};

    if (typeof name === 'string') {
      const trimmed = name.trim();
      if (!trimmed) {
        return NextResponse.json({ error: 'Stage name cannot be empty.' }, { status: 400 });
      }
      if (trimmed.length > 25) {
        return NextResponse.json({ error: 'Stage name must be 50 characters or less.' }, { status: 400 });
      }
      const duplicate = await prisma.stage.findFirst({
        where: {
          blueprintId: stage.blueprintId,
          id: { not: id },
          name: { equals: trimmed, mode: 'insensitive' }
        },
        select: { id: true }
      });
      if (duplicate) {
        return NextResponse.json({ error: 'A stage with this name already exists.' }, { status: 400 });
      }
      updateData.name = trimmed;
    }

    if (typeof isActive === 'boolean') {
      if (!isActive) {
        const activeCount = await prisma.stage.count({
          where: { blueprintId: stage.blueprintId, isActive: true }
        });
        if (activeCount <= 1) {
          return NextResponse.json({ error: 'At least one active stage is required.' }, { status: 400 });
        }
        if (moveToStageId && moveToStageId !== id) {
          await Promise.all([
            prisma.lead.updateMany({ where: { organizationId: session.organizationId, stageId: id }, data: { stageId: moveToStageId } }),
            prisma.deal.updateMany({ where: { organizationId: session.organizationId, stageId: id }, data: { stageId: moveToStageId } }),
            prisma.task.updateMany({ where: { organizationId: session.organizationId, stageId: id }, data: { stageId: moveToStageId } }),
            prisma.customRecord.updateMany({ where: { organizationId: session.organizationId, stageId: id }, data: { stageId: moveToStageId } }),
          ]);
        } else if (!moveToStageId) {
          const [leadsCnt, dealsCnt, tasksCnt, customCnt] = await Promise.all([
            prisma.lead.count({ where: { organizationId: session.organizationId, stageId: id } }),
            prisma.deal.count({ where: { organizationId: session.organizationId, stageId: id } }),
            prisma.task.count({ where: { organizationId: session.organizationId, stageId: id } }),
            prisma.customRecord.count({ where: { organizationId: session.organizationId, stageId: id } }),
          ]);
          const totalRecords = leadsCnt + dealsCnt + tasksCnt + customCnt;
          if (totalRecords > 0) {
            return NextResponse.json(
              { requiresMove: true, recordCount: totalRecords, error: `This stage has ${totalRecords} record(s). Please select a stage to move them to.` },
              { status: 409 }
            );
          }
        }
      }
      updateData.isActive = isActive;
    }

    const updated = await prisma.stage.update({
      where: { id },
      data: updateData
    });
    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating stage:", error);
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

    if (stageToDelete.isActive !== false) {
      const activeCount = await prisma.stage.count({
        where: { blueprintId: stageToDelete.blueprintId, isActive: true }
      });
      if (activeCount <= 1) {
        return NextResponse.json({ error: "At least one active stage is required." }, { status: 400 });
      }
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
