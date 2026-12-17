import { NextResponse } from 'next/server';
import prisma from '../../../../../lib/prisma';
import { getAuthUser } from '../../../../../lib/auth';
import { hasPermission } from '../../../../../lib/permissions';

export async function DELETE(request, context) {
  try {
    const user = await getAuthUser(request);
    if (!user?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;
    const record = await prisma.customRecord.findFirst({
      where: { id, organizationId: user.organizationId },
      select: { id: true, customModule: { select: { name: true } } }
    });
    if (!record) {
      return NextResponse.json({ error: 'Record not found' }, { status: 404 });
    }

    const modName = record.customModule?.name;
    if (modName && !hasPermission(user, modName, 'delete')) {
      return NextResponse.json({ error: `Forbidden: You do not have permission to delete ${modName}` }, { status: 403 });
    }

    await prisma.customRecord.delete({
      where: { id: record.id }
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("CustomRecord delete error:", err);
    return NextResponse.json({ error: "Failed to delete custom record" }, { status: 500 });
  }
}
