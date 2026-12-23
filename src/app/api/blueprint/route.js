import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';
import { getAuthUser } from '../../../lib/auth';
import { getDefaultBlueprintData } from '@/utils/blueprintDefaults';


export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const moduleType = searchParams.get('moduleType') || 'Lead';

  try {
    const user = await getAuthUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (moduleType === 'ALL') {
      const standardModules = ['Lead', 'Deal', 'Account', 'Product', 'Task'];
      let blueprints = await prisma.blueprint.findMany({
        where: { organizationId: user.organizationId },
        orderBy: { updatedAt: 'desc' },
        include: { fields: true, stages: true }
      });

      const existingTypes = blueprints.map(b => b.moduleType);
      const missingModules = standardModules.filter(m => !existingTypes.includes(m));

      if (missingModules.length > 0) {
        for (const mod of missingModules) {
          const newBp = await prisma.blueprint.create({
            data: {
              organizationId: user.organizationId,
              moduleType: mod,
              name: `Default ${mod} Pipeline`,
              version: 1,
              ...getDefaultBlueprintData(mod)
            },
            include: { fields: true, stages: true }
          });
          blueprints.push(newBp);
        }
      }
      return NextResponse.json(blueprints);
    }

    let blueprint = await prisma.blueprint.findFirst({
      where: {
        moduleType,
        organizationId: user.organizationId
      },

      include: {
        fields: {
          orderBy: { orderIndex: 'asc' }
        },
        stages: {
          orderBy: { orderIndex: 'asc' }
        },
        transitions: {
          include: { fromStages: true }
        }
      }
    });

    const isCustomModule = !['Lead', 'Deal', 'Account', 'Product', 'Task', 'ALL'].includes(moduleType);
    const isDecoupledModule = isCustomModule || ['Account', 'Product', 'Lead', 'Deal', 'Task'].includes(moduleType);
    if (blueprint && isDecoupledModule) {
      const [moduleFields, moduleLayout] = await Promise.all([
        prisma.field.findMany({
          where: { organizationId: user.organizationId, moduleType },
          orderBy: { orderIndex: 'asc' }
        }),
        prisma.moduleLayout.findUnique({
          where: {
            organizationId_moduleType: {
              organizationId: user.organizationId,
              moduleType
            }
          }
        })
      ]);
      if (moduleFields.length > 0) {
        blueprint.fields = moduleFields;
      }
      if (moduleLayout?.layoutConfig !== undefined && moduleLayout?.layoutConfig !== null) {
        blueprint.layoutConfig = moduleLayout.layoutConfig;
      }
    }

    if (!blueprint && isDecoupledModule) {
      const [moduleFields, moduleLayout] = await Promise.all([
        prisma.field.findMany({
          where: { organizationId: user.organizationId, moduleType },
          orderBy: { orderIndex: 'asc' }
        }),
        prisma.moduleLayout.findUnique({
          where: {
            organizationId_moduleType: {
              organizationId: user.organizationId,
              moduleType
            }
          }
        })
      ]);
      return NextResponse.json({
        id: null,
        organizationId: user.organizationId,
        moduleType,
        isActive: false,
        fields: moduleFields,
        layoutConfig: moduleLayout?.layoutConfig ?? {},
        stages: [],
        transitions: []
      });
    }

    if (!blueprint) {
      // Auto-initialize default blueprint if it doesn't exist (standard modules only)
      blueprint = await prisma.blueprint.create({
        data: {
          organizationId: user.organizationId,
          moduleType,
          name: `Default ${moduleType} Pipeline`,
          version: 1,
          ...getDefaultBlueprintData(moduleType)
        },
        include: {
          fields: true,
          stages: true,
          transitions: {
            include: { fromStages: true }
          }
        }
      });
    }

    const includeInactive = searchParams.get('includeInactive') === '1';
    if (blueprint && blueprint.isActive === false && !includeInactive) {
      return NextResponse.json({ ...blueprint, transitions: [] });
    }
    return NextResponse.json(blueprint);
  } catch (error) {
    console.error("Failed to fetch blueprint:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const data = await request.json();
    const { id, isActive, entryCriteria } = data;

    if (!id) return NextResponse.json({ error: "Blueprint ID is required" }, { status: 400 });

    // Hum check kar rahe hain ki data me kya aaya hai, us hisab se update karenge
    const updateData = {};
    if (isActive !== undefined) updateData.isActive = isActive;
    if (entryCriteria !== undefined) updateData.entryCriteria = entryCriteria;

    const updatedBlueprint = await prisma.blueprint.update({
      where: { id, organizationId: user.organizationId },
      data: updateData
    });

    return NextResponse.json(updatedBlueprint);
  } catch (error) {
    console.error("Failed to update blueprint:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}



export async function POST(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const data = await request.json();
    const { name, moduleType, targetField } = data;

    if (!name || !moduleType || !targetField) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const newBlueprint = await prisma.blueprint.create({
      data: {
        organizationId: user.organizationId,
        moduleType,
        name,
        targetField,
        version: 1,
        ...getDefaultBlueprintData(moduleType)
      },
      include: {
        stages: { orderBy: { orderIndex: 'asc' } }
      }
    });

    const isCustomModule = !['Lead', 'Deal', 'Account', 'Product', 'Task'].includes(moduleType);
    if (isCustomModule && newBlueprint.stages?.length > 0) {
      await prisma.customRecord.updateMany({
        where: {
          organizationId: user.organizationId,
          customModuleId: moduleType,
          stageId: null
        },
        data: {
          blueprintId: newBlueprint.id,
          stageId: newBlueprint.stages[0].id
        }
      });
    }

    return NextResponse.json(newBlueprint);
  } catch (error) {
    console.error("Failed to create blueprint:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const user = await getAuthUser(request);
    if (!user?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Blueprint ID is required' }, { status: 400 });
    }

    const bp = await prisma.blueprint.findFirst({
      where: { id, organizationId: user.organizationId },
      include: {
        stages: { select: { id: true } },
        _count: { select: { fields: true } }
      }
    });
    if (!bp) {
      return NextResponse.json({ error: 'Blueprint not found' }, { status: 404 });
    }
    if (bp.isActive) {
      return NextResponse.json({ error: 'Deactivate this blueprint before deleting it.' }, { status: 400 });
    }
    const isStandardModule = false;
    if (isStandardModule && bp._count.fields > 0) {
      return NextResponse.json({ error: 'Cannot delete primary blueprint with form fields.' }, { status: 400 });
    }

    const stageIds = bp.stages.map(s => s.id);
    if (stageIds.length > 0) {
      const [leadsCnt, dealsCnt, tasksCnt, customCnt] = await Promise.all([
        prisma.lead.count({ where: { organizationId: user.organizationId, stageId: { in: stageIds } } }),
        prisma.deal.count({ where: { organizationId: user.organizationId, stageId: { in: stageIds } } }),
        prisma.task.count({ where: { organizationId: user.organizationId, stageId: { in: stageIds } } }),
        prisma.customRecord.count({ where: { organizationId: user.organizationId, stageId: { in: stageIds } } })
      ]);
      if (leadsCnt + dealsCnt + tasksCnt + customCnt > 0) {
        return NextResponse.json({ error: 'Cannot delete: records exist in this blueprint\'s stages.' }, { status: 400 });
      }
    }

    await prisma.blueprint.delete({ where: { id: bp.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete blueprint:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

