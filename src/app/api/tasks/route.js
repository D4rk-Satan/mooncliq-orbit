import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';
import { getAuthUser } from '../../../lib/auth';
import { executeBiDirectionalSync } from '../../../lib/syncLookups';
import { executeBackendWorkflows } from '../../../utils/workflowEngine';
import { withPermission } from '../../../lib/rbac';
import { scheduleTaskDueCheck, scheduleTaskAlert } from '../../../lib/delayScheduler';
import { getSubordinateUserIds, getUserIdentifiersList } from '../../../lib/hierarchy';
import { sendTaskWhatsAppAlert } from '../../../lib/whatsappTaskAlert';

export const POST = withPermission('Task', 'create', async (request, user) => {
  try {

    const body = await request.json();
    const { taskName, startDateTime, dueDateTime, endDateTime, repeat, alert, notes, customData, blueprintId, owner, priority, relatedModule, relatedRecordId, taskAutomation } = body;

    if (!taskName || !blueprintId) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    // Validation: Start Date must be before Due Date
    if (startDateTime && dueDateTime) {
      if (new Date(startDateTime) > new Date(dueDateTime)) {
        return NextResponse.json({ error: "Start Date cannot be after Due Date" }, { status: 400 });
      }
    }

    // Verify blueprintId belongs to user's organization
    const validBlueprint = await prisma.blueprint.findFirst({
      where: { id: blueprintId, organizationId: user.organizationId, moduleType: 'Task' }
    });
    if (!validBlueprint) {
      return NextResponse.json({ error: "Invalid or unauthorized blueprintId" }, { status: 403 });
    }

    // Find the initial stage for this blueprint (Order Index 0)
    let initialStage = await prisma.stage.findFirst({
      where: { blueprintId, orderIndex: 0 }
    });

    // Fallback if no orderIndex 0 exists
    if (!initialStage) {
      initialStage = await prisma.stage.findFirst({
        where: { blueprintId }
      });
    }

    if (!initialStage) {
      initialStage = await prisma.stage.create({
        data: {
          name: 'Default',
          blueprintId,
          orderIndex: 0,
          color: '#e2e8f0'
        }
      });
    }

    const task = await prisma.task.create({
      data: {
        organizationId: user.organizationId,
        blueprintId,
        stageId: initialStage.id,
        taskName,
        startDateTime: startDateTime ? new Date(startDateTime) : null,
        dueDateTime: dueDateTime ? new Date(dueDateTime) : null,
        endDateTime: endDateTime ? new Date(endDateTime) : null,
        repeat,
        alert,
        notes,
        owner, // Auto-saving owner
        assignedBy: user.id, // Automatically tracking who created the task
        priority,
        relatedModule,
        relatedRecordId,
        taskAutomation: taskAutomation || null,
        customData: customData || {}
      }
    });

    // Create Audit Log for Task Creation
    await prisma.auditLog.create({
      data: {
        organizationId: user.organizationId,
        moduleType: 'Task',
        recordId: task.id,
        userId: user.id,
        userEmail: user.email,
        actionType: 'TASK_CREATED',
        details: { taskName: task.taskName, priority: task.priority, stageId: task.stageId }
      }
    });


    await executeBiDirectionalSync(user.organizationId, 'Task', task, blueprintId);

    // Execute Backend Workflows (Async)
    executeBackendWorkflows(user.organizationId, 'Task', 'Created', task);

    // Lock Exact-Time Delay Trigger for Due Date
    scheduleTaskDueCheck(task);
    scheduleTaskAlert(task);

    // Priority-based Bell Notification on Task Create -> Assigned To
    if (task.owner) {
      const ownerUser = await prisma.user.findFirst({
        where: {
          organizationId: user.organizationId,
          OR: [
            { id: task.owner },
            { email: { equals: task.owner, mode: 'insensitive' } },
            { nickname: { equals: task.owner, mode: 'insensitive' } },
            { name: { equals: task.owner, mode: 'insensitive' } }
          ]
        },
        select: { email: true, whatsappNumber: true, whatsappAlertsEnabled: true }
      });
      if (ownerUser?.email) {
        await prisma.notification.create({
          data: {
            organizationId: user.organizationId,
            userEmail: ownerUser.email,
            title: `New ${task.priority || 'Medium'} Task Assigned`,
            message: task.taskName,
            type: 'TASK_ASSIGNED',
            actionUrl: '/task'
          }
        }).catch(() => {});
        await sendTaskWhatsAppAlert({
          organizationId: user.organizationId,
          targetUser: ownerUser,
          statusLabel: 'New Task Assigned',
          task,
          event: 'record.created'
        });
      }
    }

    // ✅ Attach creator nickname immediately so UI doesn't show undefined or mismatch before page reload
    const creatorNick = user.nickname || user.name || user.email?.split('@')[0] || user.email;
    const enrichedTask = {
      ...task,
      assignedByName: creatorNick
    };

    return NextResponse.json(enrichedTask);
  } catch (error) {
    console.error("Error creating task:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
});

export const GET = withPermission('Task', 'view', async (request, user) => {
  try {
    const { searchParams } = new URL(request.url);
    const limitParam = parseInt(searchParams.get('limit') || '200', 10);
    const take = Math.min(500, Math.max(1, isNaN(limitParam) ? 200 : limitParam));
    const cursorId = searchParams.get('cursor') || undefined;

    const taskVisibility = user.profile?.permissions?.Task?.visibility || 'public';
    const whereClause = { organizationId: user.organizationId };

    if (!user.profile?.canAccessSettings && (taskVisibility === 'private' || taskVisibility === 'hierarchy')) {
      const allowedIdentifiers = new Set([
        user.id,
        user.email,
        user.name,
        user.profile?.nickname,
        user.nickname
      ].filter(Boolean).map(val => String(val).trim().toLowerCase()));

      let subordinateUserIds = [];
      if (taskVisibility === 'hierarchy') {
        subordinateUserIds = await getSubordinateUserIds(user.id, user.organizationId);
        if (subordinateUserIds.length > 0) {
          const subIdentifiers = await getUserIdentifiersList(subordinateUserIds);
          subIdentifiers.forEach(id => allowedIdentifiers.add(id));
        }
      }

      const assignedByIds = [user.id, ...subordinateUserIds].filter(Boolean);
      const ownerList = Array.from(allowedIdentifiers);

      whereClause.OR = [
        { assignedBy: { in: assignedByIds } },
        ...(ownerList.length > 0 ? [{ owner: { in: ownerList, mode: 'insensitive' } }] : [])
      ];
    }

    const tasks = await prisma.task.findMany({
      where: whereClause,
      include: { stage: true },
      orderBy: { createdAt: 'desc' },
      take,
      ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {})
    });

    // --- ENRICH WITH HUMAN NICKNAMES (assignedByName & lastModifiedByName) ---
    const userIds = [...new Set([
      ...tasks.map(t => t.assignedBy).filter(Boolean),
      ...tasks.map(t => t.lastModifiedById).filter(Boolean)
    ])];

    let userMap = {};
    if (userIds.length > 0) {
      const dbUsers = await prisma.user.findMany({
        where: { id: { in: userIds } },
        include: { profile: true }
      });
      dbUsers.forEach(u => {
        userMap[u.id] = u.nickname || u.profile?.nickname || u.name || u.email;
        if (u.email) userMap[u.email.toLowerCase()] = userMap[u.id];
        if (u.name) userMap[u.name.toLowerCase()] = userMap[u.id];
      });
    }
    const enrichedTasks = tasks.map(t => ({
      ...t,
      assignedByName: userMap[t.assignedBy] || t.assignedBy,
      lastModifiedByName: userMap[t.lastModifiedById] || null
    }));

    return NextResponse.json(enrichedTasks);


  } catch (error) {
    console.error("Error fetching tasks:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
});

export const PATCH = withPermission('Task', 'edit', async (request, user) => {
  try {


    const data = await request.json();
    const { taskId, stageId, customData, tags, transitionId, ...standardFields } = data;

    if (!taskId) return NextResponse.json({ error: "Missing taskId" }, { status: 400 });

    // Fetch existing task to check permissions & stage
    const existingTask = await prisma.task.findUnique({
      where: { id: taskId, organizationId: user.organizationId },
      include: { stage: true }
    });
    if (!existingTask) return NextResponse.json({ error: "Task not found" }, { status: 404 });

    // Enforce Permission Matrix: Admin & Creator can edit; Assignee & Others are strictly Read-only
    // Enforce Permission Matrix: Admin & Creator can edit; Assignee & Others are strictly Read-only
    const isAdmin = Boolean(user.profile?.canAccessSettings || user.isSuperAdmin);
    const userNick = (user.nickname || user.profile?.nickname || '').toLowerCase();
    const userEmail = (user.email || '').toLowerCase();
    const userName = (user.name || '').toLowerCase();
    const taskAssignedBy = String(existingTask.assignedBy || '').toLowerCase();
    const isCreator = Boolean(
      taskAssignedBy && (
        taskAssignedBy === user.id.toLowerCase() ||
        taskAssignedBy === userEmail ||
        taskAssignedBy === userNick ||
        taskAssignedBy === userName
      )
    );

    const taskOwner = String(existingTask.owner || '').toLowerCase();
    const isOwner = Boolean(
      taskOwner && (
        taskOwner === user.id.toLowerCase() ||
        taskOwner === userEmail ||
        taskOwner === userNick ||
        taskOwner === userName
      )
    );

    // If not Admin, Creator, or Owner, deny all edits
    if (!isAdmin && !isCreator && !isOwner) {
      return NextResponse.json({
        error: "Permission Denied: You do not have access to modify this task"
      }, { status: 403 });
    }

    // If not Admin and not Creator, only stage transitions, notes, comments, or tags can be touched
    if (!isAdmin && !isCreator) {
      const allowedKeys = ['stageId', 'notes', 'comments', 'transitionId', 'tags'];
      const attemptedKeys = Object.keys(standardFields).filter(k => !allowedKeys.includes(k));
      if (attemptedKeys.length > 0 || (customData !== undefined && !stageId && !transitionId)) {

        return NextResponse.json({
          error: "Permission Denied: Only Org Admin or Creator can edit this task"
        }, { status: 403 });
      }
    }

    const WRITABLE_TASK_FIELDS = [
      'taskName', 'dueDateTime', 'endDateTime',
      'repeat', 'alert', 'notes', 'comments', 'owner', 'priority',
      'relatedModule', 'relatedRecordId', 'taskAutomation'
    ];
    let updateData = {};
    for (const key of WRITABLE_TASK_FIELDS) {
      if (standardFields[key] !== undefined) {
        updateData[key] = standardFields[key];
      }
    }
    if (stageId) updateData.stageId = stageId;
    if (customData) {
      updateData.customData = customData;
      if (customData.dueDateTime && !updateData.dueDateTime) updateData.dueDateTime = customData.dueDateTime;
      if (customData.startDateTime && !updateData.startDateTime) updateData.startDateTime = customData.startDateTime;
    }

    // Save tags inside customData for Tasks
    if (tags !== undefined) {
      let currentCustom = {};
      try {
        currentCustom = typeof updateData.customData === 'string'
          ? JSON.parse(updateData.customData || '{}')
          : (updateData.customData || {});
      } catch (e) { currentCustom = {}; }
      updateData.customData = { ...currentCustom, tags };
    }

    // Format dates correctly for Prisma
    if (updateData.startDateTime) updateData.startDateTime = new Date(updateData.startDateTime);
    if (updateData.dueDateTime) updateData.dueDateTime = new Date(updateData.dueDateTime);
    if (updateData.endDateTime) updateData.endDateTime = new Date(updateData.endDateTime);

    // Validation: Start Date must be before Due Date (for Updates)
    if (updateData.startDateTime || updateData.dueDateTime) {
      const taskDates = await prisma.task.findFirst({
        where: { id: taskId, organizationId: user.organizationId },
        select: { startDateTime: true, dueDateTime: true }
      });
      if (taskDates) {
        const finalStartDate = updateData.startDateTime || taskDates.startDateTime;
        const finalDueDate = updateData.dueDateTime || taskDates.dueDateTime;
        if (finalStartDate && finalDueDate && new Date(finalStartDate) > new Date(finalDueDate)) {
          return NextResponse.json({ error: "Start Date cannot be after Due Date" }, { status: 400 });
        }
      }
    }

    // Auto-reset Overdue -> Pending if dueDateTime is updated to a future time
    if (updateData.dueDateTime && new Date(updateData.dueDateTime) > new Date()) {
      if (existingTask.stage?.name?.toLowerCase() === 'overdue' && !updateData.stageId) {
        const pendingStage = await prisma.stage.findFirst({
          where: { blueprintId: existingTask.blueprintId, name: { equals: 'Pending', mode: 'insensitive' } }
        });
        if (pendingStage) {
          updateData.stageId = pendingStage.id;
          updateData.completionSource = null;
        }
      }
    }

    // Auto-fill End Date & Completion Source if stage is changed manually
    let isTransitioningToCompleted = false;
    if (updateData.stageId) {
      const newStage = await prisma.stage.findFirst({
        where: { id: updateData.stageId, blueprintId: existingTask.blueprintId }
      });
      if (!newStage) {
        return NextResponse.json({ error: "Invalid stageId for this blueprint" }, { status: 400 });
      }
      const prevStageName = existingTask.stage?.name?.toLowerCase() || '';

      // Whenever a user updates the stage manually, set completionSource = 'Manual'


      if (newStage && newStage.name === 'Completed') {
        updateData.endDateTime = new Date();
        updateData.completionSource = 'Manual';
        // Only trigger repeat spawn if it was NOT already completed before
        if (prevStageName !== 'completed') {
          isTransitioningToCompleted = true;
        }
      } else if (newStage && prevStageName === 'completed') {
        // Reopening from Completed -> clear endDateTime and completionSource
        updateData.endDateTime = null;
        updateData.completionSource = null;
      }
    }


    const isCommentOnlyUpdate = Object.keys(updateData).length === 1 && 'comments' in updateData;

    if (!isCommentOnlyUpdate) {
      updateData.lastModifiedById = user.id;
      updateData.lastActivityDate = new Date();
    }

    const updatedTask = await prisma.$transaction(async (tx) => {
      let taskResult;

      if (isTransitioningToCompleted && updateData.stageId) {
        // Atomic CAS to prevent duplicate recurring task spawns on concurrent completions
        const cas = await tx.task.updateMany({
          where: {
            id: taskId,
            organizationId: user.organizationId,
            stageId: { not: updateData.stageId }
          },
          data: updateData
        });
        if (cas.count === 0) {
          isTransitioningToCompleted = false;
        }
        taskResult = await tx.task.findUnique({
          where: { id: taskId },
          include: { stage: true }
        });
      } else {
        taskResult = await tx.task.update({
          where: { id: taskId },
          data: updateData,
          include: { stage: true }
        });
      }

      if (!isCommentOnlyUpdate) {
        const SKIP_AUDIT_KEYS = new Set(['comments', 'lastModifiedById', 'lastActivityDate', 'customData']);
        const normalizeVal = (v) => {
          if (v === null || v === undefined || v === '') return '';
          if (v instanceof Date) return v.toISOString();
          const d = new Date(v);
          if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) && !isNaN(d.getTime())) {
            return d.toISOString();
          }
          return String(v);
        };

        const auditDetails = {};
        for (const [key, val] of Object.entries(updateData)) {
          if (SKIP_AUDIT_KEYS.has(key)) continue;
          if (normalizeVal(existingTask[key]) !== normalizeVal(val)) {
            auditDetails[key] = val;
          }
        }

        if (updateData.customData && typeof updateData.customData === 'object') {
          let oldCustom = {};
          try {
            oldCustom = typeof existingTask.customData === 'string'
              ? JSON.parse(existingTask.customData || '{}')
              : (existingTask.customData || {});
          } catch (e) { oldCustom = {}; }

          for (const [cKey, cVal] of Object.entries(updateData.customData)) {
            if (cKey === 'notified') continue;
            const oldCVal = oldCustom[cKey];
            const oldStr = typeof oldCVal === 'object' ? JSON.stringify(oldCVal ?? '') : normalizeVal(oldCVal);
            const newStr = typeof cVal === 'object' ? JSON.stringify(cVal ?? '') : normalizeVal(cVal);
            if (oldStr !== newStr) {
              auditDetails[cKey] = cVal;
            }
          }
        }

        if (Object.keys(auditDetails).length > 0) {
          await tx.auditLog.create({
            data: {
              organizationId: user.organizationId,
              moduleType: 'Task',
              recordId: taskId,
              userId: user.id,
              userEmail: user.email,
              actionType: 'TASK_UPDATED',
              details: auditDetails
            }
          });
        }
      }

      return taskResult;
    });

    if (typeof executeBackendWorkflows === "function") {
      executeBackendWorkflows(user.organizationId, 'Task', 'Edited', updatedTask);
    }

    // Re-lock Exact-Time Delay Trigger if Due Date was changed or updated
    scheduleTaskDueCheck(updatedTask);
    scheduleTaskAlert(updatedTask);

    // Notify Assigned To & Assigned By when task is Completed
    if (isTransitioningToCompleted) {
      const rawRecipients = Array.from(new Set([updatedTask.owner, updatedTask.assignedBy].filter(Boolean)));
      const matchedUsers = await prisma.user.findMany({
        where: {
          organizationId: user.organizationId,
          OR: rawRecipients.flatMap(r => [
            { id: r },
            { email: { equals: r, mode: 'insensitive' } },
            { nickname: { equals: r, mode: 'insensitive' } },
            { name: { equals: r, mode: 'insensitive' } }
          ])
        },
        select: { email: true, whatsappNumber: true, whatsappAlertsEnabled: true }
      });
      const seenEmails = new Set();
      for (const matchedUser of matchedUsers) {
        if (!matchedUser?.email || seenEmails.has(matchedUser.email)) continue;
        seenEmails.add(matchedUser.email);
        await prisma.notification.create({
          data: {
            organizationId: user.organizationId,
            userEmail: matchedUser.email,
            title: 'Task Completed',
            message: updatedTask.taskName,
            type: 'TASK_COMPLETED',
            actionUrl: '/task'
          }
        }).catch(() => {});
        await sendTaskWhatsAppAlert({
          organizationId: user.organizationId,
          targetUser: matchedUser,
          statusLabel: 'Completed',
          task: updatedTask,
          event: 'task.completed'
        });
      }
    }

    // 🔁 RECURRING TASK GENERATOR: If completed and has repeat configured
    let spawnedTask = null;
    const repeatRule = (updatedTask.repeat || existingTask.repeat || '').toLowerCase().trim();

    if (isTransitioningToCompleted && repeatRule && repeatRule !== 'none') {
      try {
        const calculateNextDate = (baseDate, rule) => {
          if (!baseDate) return null;
          const d = new Date(baseDate);
          if (isNaN(d.getTime())) return null;

          if (rule === 'daily') d.setDate(d.getDate() + 1);
          else if (rule === 'weekly') d.setDate(d.getDate() + 7);
          else if (rule === 'monthly') d.setMonth(d.getMonth() + 1);
          else if (rule === 'yearly') d.setFullYear(d.getFullYear() + 1);
          return d;
        };

        const nextStart = calculateNextDate(existingTask.startDateTime || new Date(), repeatRule);
        const nextDue = calculateNextDate(existingTask.dueDateTime || new Date(), repeatRule);

        // Find or create 'Recurring' tag for this organization
        let recurringTag = await prisma.tag.findFirst({
          where: {
            organizationId: user.organizationId,
            moduleType: 'Task',
            name: { equals: 'Recurring', mode: 'insensitive' }
          }
        });

        if (!recurringTag) {
          recurringTag = await prisma.tag.create({
            data: {
              organizationId: user.organizationId,
              moduleType: 'Task',
              name: 'Recurring',
              color: '#6366f1' // Professional indigo
            }
          });
        }

        // Prepare existing tags + append Recurring tag ID
        let childCustom = {};
        try {
          childCustom = typeof existingTask.customData === 'string'
            ? JSON.parse(existingTask.customData || '{}')
            : (existingTask.customData || {});
        } catch (e) { childCustom = {}; }

        const existingTagIds = Array.isArray(childCustom.tags) ? childCustom.tags : [];
        const nextTags = Array.from(new Set([...existingTagIds, recurringTag.id]));
        childCustom.tags = nextTags;

        // Initial stage (Pending / orderIndex 0)
        let initialStage = await prisma.stage.findFirst({
          where: { blueprintId: existingTask.blueprintId, orderIndex: 0 }
        });
        if (!initialStage) {
          initialStage = await prisma.stage.findFirst({
            where: { blueprintId: existingTask.blueprintId, name: 'Pending' }
          });
        }

        if (initialStage && nextDue) {
          spawnedTask = await prisma.task.create({
            data: {
              organizationId: user.organizationId,
              blueprintId: existingTask.blueprintId,
              stageId: initialStage.id,
              taskName: existingTask.taskName,
              startDateTime: nextStart,
              dueDateTime: nextDue,
              repeat: existingTask.repeat,
              alert: existingTask.alert,
              notes: existingTask.notes,
              owner: existingTask.owner,
              assignedBy: existingTask.assignedBy || user.id,
              priority: existingTask.priority,
              relatedModule: existingTask.relatedModule,
              relatedRecordId: existingTask.relatedRecordId,
              taskAutomation: existingTask.taskAutomation,
              customData: childCustom
            },
            include: { stage: true }
          });

          // Schedule exact due check for new task
          scheduleTaskDueCheck(spawnedTask);
          scheduleTaskAlert(spawnedTask);

          // Audit log for recurring spawn
          await prisma.auditLog.create({
            data: {
              organizationId: user.organizationId,
              moduleType: 'Task',
              recordId: spawnedTask.id,
              userId: user.id,
              userEmail: user.email,
              actionType: 'TASK_RECURRED',
              details: {
                parentTaskId: existingTask.id,
                taskName: spawnedTask.taskName,
                repeatRule: existingTask.repeat,
                nextDue: nextDue
              }
            }
          });
        }
      } catch (err) {
        console.error("Failed to auto-spawn recurring task:", err);
      }
    }

    const creatorNick = user.nickname || user.name || user.email?.split('@')[0] || user.email;
    return NextResponse.json({
      ...updatedTask,
      lastModifiedByName: creatorNick,
      spawnedTask: spawnedTask || null
    });

  } catch (error) {
    console.error("Error updating Task:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
});
