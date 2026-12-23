import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { getAuthUser } from '../../../../lib/auth';

export async function PUT(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { blueprintId, moduleType, layoutConfig, fields } = await request.json();

    if (!blueprintId && !moduleType) {
      return NextResponse.json({ error: "Blueprint ID or Module Type is required" }, { status: 400 });
    }

    let bp = null;
    if (blueprintId) {
      bp = await prisma.blueprint.findFirst({ where: { id: blueprintId, organizationId: user.organizationId } });
      if (!bp) return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const resolvedModuleType = moduleType || bp?.moduleType;

    // Update layoutConfig on Blueprint (if blueprintId exists) and ModuleLayout (always)
    if (layoutConfig) {
      if (blueprintId) {
        await prisma.blueprint.update({
          where: { id: blueprintId },
          data: { layoutConfig }
        });
      }
      if (resolvedModuleType) {
        await prisma.moduleLayout.upsert({
          where: {
            organizationId_moduleType: {
              organizationId: user.organizationId,
              moduleType: resolvedModuleType
            }
          },
          update: { layoutConfig },
          create: {
            organizationId: user.organizationId,
            moduleType: resolvedModuleType,
            layoutConfig
          }
        });
      }
    }

    // Update fields (if provided) — scoped to blueprintId or moduleType
    if (fields && fields.length > 0) {
      await Promise.all(fields.map(f =>
        prisma.field.updateMany({
          where: blueprintId
            ? { id: f.id, blueprintId }
            : { id: f.id, organizationId: user.organizationId, moduleType: resolvedModuleType },
          data: { sectionName: f.sectionName, sectionOrder: f.sectionOrder, orderIndex: f.orderIndex, isRequired: f.isRequired, isHidden: f.isHidden }
        })
      ));
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to update layout:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
