import { NextResponse } from 'next/server';
import { dispatchAlert } from '@/lib/alertDispatcher';
import { sanitizeRecordFields, validateRecordFields } from '@/lib/fieldValidator';
import prisma from '@/lib/prisma';
import { getAuthUser } from '@/lib/auth';
import { getSubordinateUserIds, getUserIdentifiersList } from '@/lib/hierarchy';

async function enrichWithUserNames(recordsOrRecord) {
    const isArray = Array.isArray(recordsOrRecord);
    const records = isArray ? recordsOrRecord : [recordsOrRecord];
    
    const userIds = [...new Set(records.map(r => r.lastModifiedById).filter(Boolean))];
    if (userIds.length === 0) return recordsOrRecord;

    const users = await prisma.user.findMany({
        where: { id: { in: userIds } },
        include: { profile: true }
    });
    
    const userMap = {};
    users.forEach(u => {
        userMap[u.id] = u.profile?.nickname || u.email;
    });

    const mapped = records.map(r => ({
        ...r,
        lastModifiedByName: r.lastModifiedById ? userMap[r.lastModifiedById] : null
    }));

    return isArray ? mapped : mapped[0];
}

export async function GET(request) {
    try {
        const user = await getAuthUser(request);
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const searchParams = request.nextUrl.searchParams;
        const moduleId = searchParams.get('moduleId');

        if (!moduleId) {
            return NextResponse.json({ error: 'moduleId is required' }, { status: 400 });
        }

        const limit = Math.min(Math.max(Number(searchParams.get('limit')) || 200, 1), 500);
        let records = await prisma.customRecord.findMany({
            where: {
                organizationId: user.organizationId,
                customModuleId: moduleId
            },
            include: {
                stage: true // Include stage data for Kanban views
            },
            orderBy: {
                createdAt: 'desc'
            },
            take: limit
        });

        // Determine custom module name from database or user permissions
        const customMod = await prisma.customModule.findUnique({
            where: { id: moduleId },
            select: { name: true }
        });
        const modName = customMod?.name || moduleId;
        const modVisibility = user.profile?.permissions?.[modName]?.visibility || 'public';

        if (!user.profile?.canAccessSettings && (modVisibility === 'private' || modVisibility === 'hierarchy')) {
            const allowedIdentifiers = new Set([
                user.id,
                user.email,
                user.name,
                user.profile?.nickname,
                user.nickname
            ].filter(Boolean).map(val => String(val).trim().toLowerCase()));

            if (modVisibility === 'hierarchy') {
                const subIds = await getSubordinateUserIds(user.id, user.organizationId);
                if (subIds.length > 0) {
                    const subIdentifiers = await getUserIdentifiersList(subIds);
                    subIdentifiers.forEach(id => allowedIdentifiers.add(id));
                }
            }

            records = records.filter(r => {
                let customData = r.customData;
                if (typeof customData === 'string') {
                    try { customData = JSON.parse(customData); } catch (e) { customData = {}; }
                }

                const explicitOwner = String(r.owner || '').trim().toLowerCase();
                const customOwner = String(customData?.owner || '').trim().toLowerCase();
                const isCreator = r.lastModifiedById === user.id;

                const isAllowed = Boolean(
                    (explicitOwner && allowedIdentifiers.has(explicitOwner)) ||
                    (customOwner && allowedIdentifiers.has(customOwner))
                );

                return isCreator || isAllowed;
            });
        }

        const enrichedRecords = await enrichWithUserNames(records);
        return NextResponse.json(enrichedRecords);
    } catch (error) {
        console.error("Error fetching custom records:", error);
        return NextResponse.json({ error: 'Failed to fetch records' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const user = await getAuthUser(request);
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const data = await request.json();
        const { customModuleId, blueprintId, stageId, owner, customData, ...flatCustomData } = data;
        const finalCustomData = { ...(customData || {}), ...flatCustomData };

        if (!customModuleId) {
            return NextResponse.json({ error: 'Module ID is required' }, { status: 400 });
        }

        // Fetch module-level fields first; optionally fetch blueprint if blueprintId is provided
        const [moduleFields, blueprint] = await Promise.all([
            prisma.field.findMany({
                where: { organizationId: user.organizationId, moduleType: customModuleId },
                orderBy: { orderIndex: 'asc' }
            }),
            blueprintId
                ? prisma.blueprint.findFirst({
                    where: { id: blueprintId, organizationId: user.organizationId },
                    include: { fields: true }
                })
                : Promise.resolve(null)
        ]);

        const fieldsForValidation = moduleFields.length > 0 ? moduleFields : (blueprint?.fields || []);
        const validationInput = { ...finalCustomData, owner: owner || finalCustomData.owner || user.id };
        const sanitizedData = sanitizeRecordFields(fieldsForValidation, validationInput);
        const validation = validateRecordFields(fieldsForValidation, sanitizedData);
        if (!validation.valid) {
            return NextResponse.json({ error: validation.firstError, errors: validation.errors }, { status: 400 });
        }
        Object.assign(finalCustomData, sanitizedData);

        if (blueprint && blueprint.layoutConfig) {
            let layoutConfig = blueprint.layoutConfig;
            let layoutChanged = false;

            // Iterate over sections and fields to find autonumber fields
            if (layoutConfig.sections) {
                layoutConfig.sections.forEach(section => {
                    if (section.fields) {
                        section.fields.forEach(field => {
                            if (field.type === 'autonumber') {
                                const prefix = field.prefix || '';
                                const suffix = field.suffix || '';
                                const nextNum = field.nextNumber || 1;
                                
                                // Generate the autonumber value
                                const generatedValue = `${prefix}${nextNum}${suffix}`;
                                
                                // Insert into customData (overriding whatever client sent)
                                finalCustomData[field.name] = generatedValue;

                                // Increment the counter in the blueprint config
                                field.nextNumber = nextNum + 1;
                                layoutChanged = true;
                            }
                        });
                    }
                });
            }

            // Save the updated blueprint if sequences were incremented
            if (layoutChanged) {
                await prisma.blueprint.update({
                    where: { id: blueprintId },
                    data: { layoutConfig }
                });
            }
        }
        // --- AUTO-NUMBER LOGIC END ---

        const newRecord = await prisma.customRecord.create({
            data: {
                organizationId: user.organizationId,
                customModuleId,
                blueprintId: blueprint?.id || null,
                stageId: stageId || null,
                owner: owner || user.email,
                customData: finalCustomData, // Use the correctly extracted customData
                lastActivityDate: new Date(),
                lastModifiedById: user.id
            },
            include: {
                stage: true
            }
        });

        const enrichedNewRecord = await enrichWithUserNames(newRecord);
        const mod = await prisma.customModule.findUnique({ where: { id: customModuleId }, select: { name: true } });
        if (mod?.name) {
            await dispatchAlert({
                organizationId: user.organizationId,
                moduleType: mod.name,
                event: 'record.created',
                record: newRecord
            });
        }
        return NextResponse.json(enrichedNewRecord, { status: 201 });
    } catch (error) {
        console.error("Error creating custom record:", error);
        return NextResponse.json({ error: 'Failed to create record' }, { status: 500 });
    }
}

export async function PUT(request) {
    try {
        const user = await getAuthUser(request);
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const searchParams = request.nextUrl.searchParams;
        const id = searchParams.get('id');

        if (!id) {
            return NextResponse.json({ error: 'id is required' }, { status: 400 });
        }

        const data = await request.json();
        const { customData, stageId, owner } = data;

        // Fetch existing record to safely merge customData
        const existingRecord = await prisma.customRecord.findUnique({
            where: { id }
        });

        if (!existingRecord) {
            return NextResponse.json({ error: 'Record not found' }, { status: 404 });
        }

        // Merge the existing custom data with the new incoming custom data
        const mergedCustomData = {
            ...(existingRecord.customData || {}),
            ...(customData || {})
        };

        const updateData = {
            customData: mergedCustomData,
            lastActivityDate: new Date(),
            lastModifiedById: user.id
        };

        if (stageId) {
            const targetStage = await prisma.stage.findUnique({ where: { id: stageId }, select: { id: true } });
            if (!targetStage) {
                console.error('[PUT custom-record] Invalid stageId:', stageId);
                return NextResponse.json({ error: `Invalid target stage: ${stageId}` }, { status: 400 });
            }
            updateData.stageId = stageId;
        }
        if (owner) updateData.owner = owner;

        const updatedRecord = await prisma.customRecord.update({
            where: {
                id: id,
                organizationId: user.organizationId // Security check
            },
            data: updateData,
            include: { stage: true }
        });

        // Generate Audit Log for Custom Module record
        await prisma.auditLog.create({
            data: {
                organizationId: user.organizationId,
                moduleType: 'CustomRecord',
                recordId: id,
                userId: user.id,
                userEmail: user.email,
                actionType: stageId ? "StageChanged" : "Updated",
                details: stageId ? { stage: updatedRecord.stage?.name || 'Stage updated' } : { updated: true }
            }
        }).catch(e => console.warn('AuditLog error in custom record:', e.message));

        const enrichedUpdatedRecord = await enrichWithUserNames(updatedRecord);
        return NextResponse.json(enrichedUpdatedRecord);
    } catch (error) {
        console.error("Error updating custom record:", error);
        return NextResponse.json({ error: 'Failed to update record' }, { status: 500 });
    }
}

export async function PATCH(request) {
    return PUT(request);
}
