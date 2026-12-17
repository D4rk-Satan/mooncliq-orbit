import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { getAuthUser } from '../../../../lib/auth';

export async function POST(request) {
  try {
    const session = await getAuthUser(request);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const data = await request.json();
    const { updates } = data; // updates = [{ id: 'stage1', orderIndex: 0 }, { id: 'stage2', orderIndex: 1 }]

    if (!Array.isArray(updates) || updates.length > 200) {
      return NextResponse.json({ error: "Invalid updates array" }, { status: 400 });
    }

    const stageIds = updates.map(u => u.id).filter(Boolean);
    const ownedCount = await prisma.stage.count({
      where: { id: { in: stageIds }, blueprint: { organizationId: session.organizationId } }
    });
    if (ownedCount !== stageIds.length) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Prisma doesn't have a bulk update with different values per row, so we use a transaction
    const updatePromises = updates.map(update =>
      prisma.stage.update({
        where: { id: update.id },
        data: { orderIndex: update.orderIndex }
      })
    );

    await prisma.$transaction(updatePromises);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error reordering stages:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
