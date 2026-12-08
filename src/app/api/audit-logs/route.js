import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getAuthUser } from '@/lib/auth';

/**
 * GET: Fetch paginated audit history for a specific record (Lead, Task, Deal, etc.)
 * Default limit = 10 records per page (Lazy-loaded on Activity Tab click)
 */
export async function GET(request) {
  try {
    const user = await getAuthUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const recordId = searchParams.get('recordId');
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '10', 10) || 10));

    if (!recordId) {
      return NextResponse.json({ error: "recordId is required" }, { status: 400 });
    }

    const skip = (page - 1) * limit;

    // Fetch total count and paginated logs in parallel (Universal across all modules)
    const [logs, totalCount] = await Promise.all([
      prisma.auditLog.findMany({
        where: {
          organizationId: user.organizationId,
          OR: [
            { recordId: String(recordId) },
            { leadId: String(recordId) }
          ]
        },
        orderBy: {
          createdAt: 'desc'
        },
        take: limit,
        skip: skip
      }),
      prisma.auditLog.count({
        where: {
          organizationId: user.organizationId,
          OR: [
            { recordId: String(recordId) },
            { leadId: String(recordId) }
          ]
        }
      })
    ]);

    // Resolve user IDs to Names / Nicknames for human-friendly timeline display
    const userIds = [...new Set(logs.map(l => l.userId).filter(Boolean))];
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, name: true, nickname: true, email: true, profile: { select: { nickname: true } } }
    });

    const userMap = {};
    users.forEach(u => {
      // ✅ Primary preference always goes to fresh u.nickname
      const currentName = u.nickname || u.profile?.nickname || u.name || u.email?.split('@')[0] || u.email;
      userMap[u.id] = currentName;
      if (u.email) userMap[u.email] = currentName;
    });

    const enrichedLogs = logs.map(l => {
      const isSystem = (l.userEmail && l.userEmail.includes('system')) || (l.actionType && l.actionType.toUpperCase().includes('AUTO')) || (!l.userId && !l.userEmail);
      return {
        id: l.id,
        actionType: l.actionType,
        details: l.details,
        createdAt: l.createdAt,
        authorName: isSystem ? "System Automation 🤖" : ((l.userId && userMap[l.userId]) || l.userEmail?.split('@')[0] || l.userEmail || "Team Member")
      };
    });

    return NextResponse.json({
      logs: enrichedLogs,
      totalCount,
      page,
      limit,
      hasMore: skip + logs.length < totalCount
    });

  } catch (error) {
    console.error("Error fetching audit logs:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

