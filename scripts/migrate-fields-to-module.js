require('dotenv/config');
const { PrismaClient } = require('@prisma/client');
const { Pool } = require('pg');
const { PrismaPg } = require('@prisma/adapter-pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
});
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function main() {
    console.log('Starting idempotent backfill: Field (organizationId, moduleType) & ModuleLayout...');

    const blueprints = await prisma.blueprint.findMany({
        orderBy: [
            { isActive: 'desc' },
            { executionOrder: 'asc' },
            { version: 'asc' },
        ],
        select: {
            id: true,
            organizationId: true,
            moduleType: true,
            layoutConfig: true,
        },
    });

    // 1. Backfill Field.organizationId and Field.moduleType from its Blueprint
    let fieldsUpdated = 0;
    for (const bp of blueprints) {
        const res = await prisma.field.updateMany({
            where: {
                blueprintId: bp.id,
                OR: [
                    { organizationId: null },
                    { moduleType: null },
                ],
            },
            data: {
                organizationId: bp.organizationId,
                moduleType: bp.moduleType,
            },
        });
        fieldsUpdated += res.count;
    }

    // 2. Upsert ModuleLayout from the primary Blueprint per (organizationId, moduleType)
    const seenModules = new Set();
    let layoutsUpserted = 0;

    for (const bp of blueprints) {
        const key = `${bp.organizationId}::${bp.moduleType}`;
        if (seenModules.has(key)) continue;
        seenModules.add(key);

        await prisma.moduleLayout.upsert({
            where: {
                organizationId_moduleType: {
                    organizationId: bp.organizationId,
                    moduleType: bp.moduleType,
                },
            },
            update: {},
            create: {
                organizationId: bp.organizationId,
                moduleType: bp.moduleType,
                layoutConfig: bp.layoutConfig ?? {},
            },
        });
        layoutsUpserted += 1;
    }

    console.log(`Backfill complete. Fields updated: ${fieldsUpdated}, ModuleLayouts ensured: ${layoutsUpserted}`);
}

main()
    .catch((err) => {
        console.error('Backfill failed:', err);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
