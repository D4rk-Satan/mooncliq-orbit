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
    const { name, label, type, options, blueprintId, moduleType, isRequired, targetModule, targetDisplayField, isMultiSelect, isBiDirectional, mappings, relatedListLabel, isPublic, filters, subformFields, sectionName, sectionOrder } = data;

    if (!blueprintId && !moduleType) {
      return NextResponse.json({ error: 'Blueprint ID or Module Type is required' }, { status: 400 });
    }

    let bp = null;
    if (blueprintId) {
      bp = await prisma.blueprint.findFirst({
        where: { id: blueprintId, organizationId: session.organizationId },
        select: { id: true, moduleType: true }
      });
      if (!bp) {
        return NextResponse.json({ error: 'Blueprint not found' }, { status: 404 });
      }
    }

    const resolvedModuleType = moduleType || bp?.moduleType;

    // Get the highest orderIndex to append at the end
    const lastField = await prisma.field.findFirst({
      where: blueprintId
        ? { blueprintId }
        : { organizationId: session.organizationId, moduleType: resolvedModuleType },
      orderBy: { orderIndex: 'desc' }
    });
    
    const nextOrder = lastField ? lastField.orderIndex + 1 : 1;

    const newField = await prisma.field.create({
      data: {
        blueprintId: blueprintId || null,
        organizationId: session.organizationId,
        moduleType: resolvedModuleType,
        name,
        label,
        type,
        options: options || [],
        isRequired: isRequired || false,
        orderIndex: nextOrder,
        targetModule: targetModule || null,
        targetDisplayField: targetDisplayField || null,
        isMultiSelect: isMultiSelect || false,
        isBiDirectional: isBiDirectional || false,
        relatedListLabel: relatedListLabel || null,
        isPublic: isPublic !== undefined ? isPublic : true,
        filters: filters || null,
        mappings: mappings || null,
        subformFields: subformFields || null,
        sectionName: sectionName || "General Information",
        sectionOrder: sectionOrder || 0
      }
    });

    if (isBiDirectional && targetModule) {
      const currentBlueprint = await prisma.blueprint.findUnique({ where: { id: blueprintId } });
      const targetBp = await prisma.blueprint.findFirst({
        where: {
          organizationId: currentBlueprint.organizationId,
          moduleType: targetModule
        }
      });

      if (targetBp) {
        const reverseName = `related_${currentBlueprint.moduleType.toLowerCase()}s_${Date.now()}`;
        const reverseLabel = `Related ${currentBlueprint.moduleType}s`;
        
        const lastReverseField = await prisma.field.findFirst({
          where: { blueprintId: targetBp.id },
          orderBy: { orderIndex: 'desc' }
        });
        const nextReverseOrder = lastReverseField ? lastReverseField.orderIndex + 1 : 1;

        const reverseField = await prisma.field.create({
          data: {
            blueprintId: targetBp.id,
            name: reverseName,
            label: reverseLabel,
            type: 'lookup',
            targetModule: currentBlueprint.moduleType,
            targetDisplayField: 'name',
            isMultiSelect: true,
            isBiDirectional: true,
            options: [{ reverseOf: newField.id }]
          }
        });

        await prisma.field.update({
          where: { id: newField.id },
          data: {
            options: [...(options || []), { reverseOf: reverseField.id }]
          }
        });
      }
    }

    return NextResponse.json(newField);
  } catch (error) {
    console.error("Error creating field:", error);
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
      return NextResponse.json({ error: "Field ID is required" }, { status: 400 });
    }

    const existing = await prisma.field.findFirst({
      where: { id, blueprint: { organizationId: session.organizationId } },
      select: { id: true, isSystemField: true }
    });
    if (!existing) {
      return NextResponse.json({ error: "Field not found" }, { status: 404 });
    }
    if (existing.isSystemField) {
      return NextResponse.json({ error: "System fields cannot be deleted" }, { status: 403 });
    }

    await prisma.field.delete({
      where: { id: existing.id }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting field:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

async function updateFieldHandler(request) {
  try {
    const session = await getAuthUser(request);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const data = await request.json();
    const { id, isRequired, label, options } = data;

    if (!id) {
      return NextResponse.json({ error: "Field ID is required" }, { status: 400 });
    }

    const existing = await prisma.field.findFirst({
      where: { id, blueprint: { organizationId: session.organizationId } },
      select: { id: true }
    });
    if (!existing) {
      return NextResponse.json({ error: "Field not found" }, { status: 404 });
    }

    const updateData = {};
    if (typeof isRequired === 'boolean') updateData.isRequired = isRequired;
    if (typeof label === 'string' && label.trim()) updateData.label = label.trim();
    if (Array.isArray(options)) updateData.options = options;

    const updatedField = await prisma.field.update({
      where: { id: existing.id },
      data: updateData
    });

    return NextResponse.json(updatedField);
  } catch (error) {
    console.error("Error updating field:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(request) {
  return updateFieldHandler(request);
}
