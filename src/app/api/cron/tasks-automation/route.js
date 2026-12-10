import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { runScriptInLambda } from '../../../../lib/lambdaExecutor';
import { sendTaskWhatsAppAlert } from '@/lib/whatsappTaskAlert';
import { dispatchAlert } from '@/lib/alertDispatcher';

export const dynamic = 'force-dynamic';

function appendSystemNote(existingNotes, noteText) {
    let notesArray = [];
    if (existingNotes) {
        if (Array.isArray(existingNotes)) {
            notesArray = [...existingNotes];
        } else if (typeof existingNotes === 'string') {
            try {
                const parsed = JSON.parse(existingNotes);
                if (Array.isArray(parsed)) {
                    notesArray = parsed;
                } else {
                    notesArray = [{ id: 'legacy-1', text: String(existingNotes), author: 'System Note', createdAt: new Date().toISOString() }];
                }
            } catch (e) {
                notesArray = [{ id: 'legacy-1', text: String(existingNotes), author: 'System Note', createdAt: new Date().toISOString() }];
            }
        }
    }
    notesArray.push({
        id: `sys_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        text: noteText,
        author: 'System Automation',
        createdAt: new Date().toISOString()
    });
    return JSON.stringify(notesArray);
}

export async function GET(request) {
    try {

        const expectedSecret = process.env.CRON_SECRET;
        if (!expectedSecret) {
            // 4. Run Scheduled AlertRules (schedule.tick across all modules)
        const scheduledAlertRules = await prisma.alertRule.findMany({
            where: { isActive: true, event: 'schedule.tick' }
        });

        for (const rule of scheduledAlertRules) {
            try {
                const freq = rule.frequency || {};
                const startAt = freq.scheduleStartAt ? new Date(freq.scheduleStartAt) : null;
                if (startAt && now < startAt) continue;

                const maxRuns = Number(freq.scheduleMaxRuns) || 0;
                const runsCount = Number(freq.runsCount) || 0;
                if (maxRuns > 0 && runsCount >= maxRuns) continue;

                const lastRunAt = freq.lastRunAt ? new Date(freq.lastRunAt) : null;
                const interval = freq.scheduleInterval || 'daily';
                let dueToRun = false;

                if (interval === 'minutes') {
                    const mins = Number(freq.scheduleEveryMins) || 30;
                    dueToRun = !lastRunAt || (now.getTime() - lastRunAt.getTime()) >= mins * 60000;
                } else if (interval === 'daily') {
                    dueToRun = !lastRunAt || (now.getTime() - lastRunAt.getTime()) >= 24 * 60 * 60000;
                } else if (interval === 'weekly') {
                    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
                    const todayName = dayNames[now.getDay()];
                    const allowedDays = Array.isArray(freq.scheduleDays) ? freq.scheduleDays : [];
                    dueToRun = allowedDays.includes(todayName) && (!lastRunAt || (now.getTime() - lastRunAt.getTime()) >= 20 * 60 * 60000);
                } else if (interval === 'monthly') {
                    const targetDay = Number(freq.scheduleMonthDay) || 1;
                    dueToRun = now.getDate() === targetDay && (!lastRunAt || (now.getTime() - lastRunAt.getTime()) >= 24 * 60 * 60000);
                }

                if (!dueToRun) continue;

                await dispatchAlert({
                    organizationId: rule.organizationId,
                    moduleType: rule.moduleType,
                    event: 'schedule.tick',
                    record: { id: rule.id, name: rule.name }
                });

                await prisma.alertRule.update({
                    where: { id: rule.id },
                    data: {
                        frequency: {
                            ...freq,
                            lastRunAt: now.toISOString(),
                            runsCount: runsCount + 1
                        }
                    }
                });
            } catch (ruleErr) {
                console.error(`Error running scheduled alert rule ${rule.id}:`, ruleErr);
            }
        }

        return NextResponse.json({ error: 'Server misconfigured: CRON_SECRET missing' }, { status: 500 });
        }

        const authHeader = request.headers.get('authorization') || '';
        const cronSecretHeader = request.headers.get('x-cron-secret') || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : '';

        const cryptoMod = await import('crypto');
        const safeCompare = (a, b) => {
            if (!a || !b) return false;
            const bufA = Buffer.from(a, 'utf8');
            const bufB = Buffer.from(b, 'utf8');
            if (bufA.length !== bufB.length) return false;
            return cryptoMod.timingSafeEqual(bufA, bufB);
        };

        const isAuthorized = safeCompare(cronSecretHeader, expectedSecret) || safeCompare(token, expectedSecret);

        if (!isAuthorized) {
            // 4. Run Scheduled AlertRules (schedule.tick across all modules)
        const scheduledAlertRules = await prisma.alertRule.findMany({
            where: { isActive: true, event: 'schedule.tick' }
        });

        for (const rule of scheduledAlertRules) {
            try {
                const freq = rule.frequency || {};
                const startAt = freq.scheduleStartAt ? new Date(freq.scheduleStartAt) : null;
                if (startAt && now < startAt) continue;

                const maxRuns = Number(freq.scheduleMaxRuns) || 0;
                const runsCount = Number(freq.runsCount) || 0;
                if (maxRuns > 0 && runsCount >= maxRuns) continue;

                const lastRunAt = freq.lastRunAt ? new Date(freq.lastRunAt) : null;
                const interval = freq.scheduleInterval || 'daily';
                let dueToRun = false;

                if (interval === 'minutes') {
                    const mins = Number(freq.scheduleEveryMins) || 30;
                    dueToRun = !lastRunAt || (now.getTime() - lastRunAt.getTime()) >= mins * 60000;
                } else if (interval === 'daily') {
                    dueToRun = !lastRunAt || (now.getTime() - lastRunAt.getTime()) >= 24 * 60 * 60000;
                } else if (interval === 'weekly') {
                    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
                    const todayName = dayNames[now.getDay()];
                    const allowedDays = Array.isArray(freq.scheduleDays) ? freq.scheduleDays : [];
                    dueToRun = allowedDays.includes(todayName) && (!lastRunAt || (now.getTime() - lastRunAt.getTime()) >= 20 * 60 * 60000);
                } else if (interval === 'monthly') {
                    const targetDay = Number(freq.scheduleMonthDay) || 1;
                    dueToRun = now.getDate() === targetDay && (!lastRunAt || (now.getTime() - lastRunAt.getTime()) >= 24 * 60 * 60000);
                }

                if (!dueToRun) continue;

                await dispatchAlert({
                    organizationId: rule.organizationId,
                    moduleType: rule.moduleType,
                    event: 'schedule.tick',
                    record: { id: rule.id, name: rule.name }
                });

                await prisma.alertRule.update({
                    where: { id: rule.id },
                    data: {
                        frequency: {
                            ...freq,
                            lastRunAt: now.toISOString(),
                            runsCount: runsCount + 1
                        }
                    }
                });
            } catch (ruleErr) {
                console.error(`Error running scheduled alert rule ${rule.id}:`, ruleErr);
            }
        }

        return NextResponse.json({ error: 'Unauthorized: Invalid Cron Secret' }, { status: 401 });
        }

        const now = new Date();
        const results = {
            timestamp: now.toISOString(),
            tasksMarkedOverdue: 0,
            tasksAutomated: 0,
            scheduledWorkflowsRun: 0,
            errors: []
        };

        // 2. Task Lifecycle Automation & Overdue Transition:
        // Find all tasks where: Due Date & Time < now AND Status != Completed AND Status != Overdue
        const candidateTasks = await prisma.task.findMany({
            where: {
                dueDateTime: {
                    lt: now
                },
                stage: {
                    name: {
                        notIn: ['Completed', 'Overdue']
                    }
                }
            },
            include: {
                stage: true,
                blueprint: {
                    include: {
                        stages: true
                    }
                }
            }
        });

        for (const task of candidateTasks) {
            try {
                const hasRelated = Boolean(task.relatedModule && task.relatedModule.trim().toLowerCase() !== 'none');
                const hasAutomation = Boolean(task.taskAutomation && task.taskAutomation.trim().toLowerCase() !== 'none');

                // Case-2: Related Module == selected AND Task Automation == selected
                if (hasRelated && hasAutomation) {
                    const specificWorkflow = await prisma.workflowRule.findFirst({
                        where: {
                            organizationId: task.organizationId,
                            name: task.taskAutomation,
                            isActive: true
                        }
                    });

                    if (specificWorkflow && specificWorkflow.code) {
                        console.log(`[Cron Engine] Running Task Automation "${specificWorkflow.name}" for Task ${task.id}`);
                        await runScriptInLambda(specificWorkflow.code, {
                            record: task,
                            event: 'DueTimeReached',
                            taskAutomation: task.taskAutomation
                        });

                        // Re-fetch task to check if the script updated the stage
                        const updatedTask = await prisma.task.findUnique({
                            where: { id: task.id },
                            include: { stage: true }
                        });

                        // Safety Fallback: If script did NOT update the stage, auto-complete to prevent infinite loops
                        if (updatedTask && updatedTask.stageId === task.stageId) {
                            const completedStage = task.blueprint?.stages?.find(s => s.name?.toLowerCase() === 'completed');
                            if (completedStage) {
                                await prisma.task.update({
                                    where: { id: task.id },
                                    data: {
                                        stageId: completedStage.id,
                                        endDateTime: now,
                                        completionSource: 'Automatic',

                                    }
                                });

                                // Audit Log for Cron Auto-Completed
                                await prisma.auditLog.create({
                                    data: {
                                        organizationId: task.organizationId,
                                        moduleType: 'Task',
                                        recordId: task.id,
                                        userEmail: 'system@automation',
                                        actionType: 'AUTOMATED_COMPLETED',
                                        details: { stage: 'Completed', automation: task.taskAutomation }
                                    }
                                }).catch(e => console.warn('AuditLog cron error:', e.message));
                            }
                        } else if (updatedTask && !updatedTask.completionSource) {
                            // If script moved stage, ensure completionSource is marked Automatic
                            await prisma.task.update({
                                where: { id: task.id },
                                data: { completionSource: 'Automatic' }
                            });
                        }

                        results.tasksAutomated += 1;
                    } else {
                        // Fallback if automation script missing: move to Overdue
                        const overdueStage = task.blueprint?.stages?.find(s => s.name?.toLowerCase() === 'overdue');
                        if (overdueStage && overdueStage.id !== task.stageId) {
                            await prisma.task.update({
                                where: { id: task.id },
                                data: {
                                    stageId: overdueStage.id,
                                    completionSource: 'Automatic',
                                    lastActivityDate: now,

                                }
                            });

                            // Audit Log for Cron Auto-Overdue
                            await prisma.auditLog.create({
                                data: {
                                    organizationId: task.organizationId,
                                    moduleType: 'Task',
                                    recordId: task.id,
                                    userEmail: 'system@automation',
                                    actionType: 'AUTOMATED_OVERDUE',
                                    details: { stage: 'Overdue', reason: 'Automation not found' }
                                }
                            }).catch(e => console.warn('AuditLog cron error:', e.message));

                            results.tasksMarkedOverdue += 1;
                        }
                    }
                }
                // Case-1 (none/none), Case-3 (selected/none), Case-4 (none/selected):
                // All move to Overdue with completionSource = 'Automatic'
                else {
                    const overdueStage = task.blueprint?.stages?.find(s => s.name?.toLowerCase() === 'overdue');
                    if (overdueStage && overdueStage.id !== task.stageId) {
                        await prisma.task.update({
                            where: { id: task.id },
                            data: {
                                stageId: overdueStage.id,
                                completionSource: null,
                                lastActivityDate: now,

                            }
                        });

                        // Audit Log for Cron Auto-Overdue
                        await prisma.auditLog.create({
                            data: {
                                organizationId: task.organizationId,
                                moduleType: 'Task',
                                recordId: task.id,
                                userEmail: 'system@automation',
                                actionType: 'AUTOMATED_OVERDUE',
                                details: { stage: 'Overdue', reason: 'Due date passed' }
                            }
                        }).catch(e => console.warn('AuditLog cron error:', e.message));

                        results.tasksMarkedOverdue += 1;
                    }
                }

                // 2B. Priority-Based Dynamic Bell Notifications (Low / Medium / High) -> Assigned To
                if (task.owner && task.dueDateTime && task.stage?.name?.toLowerCase() !== 'completed') {
                    const ownerUser = await prisma.user.findFirst({
                        where: {
                            organizationId: task.organizationId,
                            OR: [
                                { id: task.owner },
                                { email: { equals: task.owner, mode: 'insensitive' } },
                                { nickname: { equals: task.owner, mode: 'insensitive' } },
                                { name: { equals: task.owner, mode: 'insensitive' } }
                            ]
                        },
                        select: { email: true, whatsappNumber: true, whatsappAlertsEnabled: true }
                    });
                    if (!ownerUser?.email) continue;

                    const PRIORITY_NOTIFICATION_RULES = {
                        low: { beforeDueMins: 10, onDue: false, repeatMins: 0 },
                        medium: { beforeDueMins: 10, onDue: true, repeatMins: 0 },
                        high: { beforeDueMins: 10, onDue: true, repeatMins: 30 }
                    };
                    const pKey = String(task.priority || 'medium').toLowerCase();
                    const rule = PRIORITY_NOTIFICATION_RULES[pKey] || PRIORITY_NOTIFICATION_RULES.medium;
                    const dueMs = new Date(task.dueDateTime).getTime();
                    const nowMs = now.getTime();
                    const preDueMs = dueMs - rule.beforeDueMins * 60000;

                    let cData = {};
                    try {
                        cData = typeof task.customData === 'string' ? JSON.parse(task.customData || '{}') : (task.customData || {});
                    } catch (e) { cData = {}; }
                    const notified = { ...(cData.notified || {}) };
                    let notifiedChanged = false;

                    // 1. 10 mins before due
                    if (!notified.preDue && nowMs >= preDueMs && nowMs < dueMs) {
                        await prisma.notification.create({
                            data: {
                                organizationId: task.organizationId,
                                userEmail: ownerUser.email,
                                title: `Task Due Soon (${task.priority || 'Medium'})`,
                                message: `${task.taskName} is due in ${rule.beforeDueMins} mins`,
                                type: 'TASK_REMINDER',
                                actionUrl: '/task'
                            }
                        }).catch(() => { });
                        notified.preDue = true;
                        notifiedChanged = true;
                        await sendTaskWhatsAppAlert({
                            organizationId: task.organizationId,
                            targetUser: ownerUser,
                            statusLabel: `Due in ${rule.beforeDueMins} mins`,
                            task
                        });
                    }

                    // 2. On Due / Overdue
                    if (rule.onDue && !notified.onDue && nowMs >= dueMs) {
                        await prisma.notification.create({
                            data: {
                                organizationId: task.organizationId,
                                userEmail: ownerUser.email,
                                title: `Task Due / Overdue (${task.priority || 'Medium'})`,
                                message: task.taskName,
                                type: 'TASK_OVERDUE',
                                actionUrl: '/task'
                            }
                        }).catch(() => { });
                        notified.onDue = true;
                        notified.lastRepeatAt = now.toISOString();
                        notifiedChanged = true;
                        await sendTaskWhatsAppAlert({
                            organizationId: task.organizationId,
                            targetUser: ownerUser,
                            statusLabel: 'Overdue',
                            task
                        });
                    }

                    // 3. High Priority Repeat every 30 mins until Completed
                    if (rule.repeatMins > 0 && nowMs >= dueMs && notified.onDue) {
                        const lastRepMs = notified.lastRepeatAt ? new Date(notified.lastRepeatAt).getTime() : 0;
                        if (!lastRepMs || (nowMs - lastRepMs) >= rule.repeatMins * 60000) {
                            await prisma.notification.create({
                                data: {
                                    organizationId: task.organizationId,
                                    userEmail: ownerUser.email,
                                    title: `High Priority Task Reminder`,
                                    message: `${task.taskName} is still pending`,
                                    type: 'TASK_REMINDER',
                                    actionUrl: '/task'
                                }
                            }).catch(() => { });
                            notified.lastRepeatAt = now.toISOString();
                            notifiedChanged = true;
                            await sendTaskWhatsAppAlert({
                                organizationId: task.organizationId,
                                targetUser: ownerUser,
                                statusLabel: 'High Priority Reminder',
                                task
                            });
                        }
                    }

                    if (notifiedChanged) {
                        await prisma.task.update({
                            where: { id: task.id },
                            data: { customData: { ...cData, notified } }
                        }).catch(() => { });
                    }
                }
            } catch (err) {
                console.error(`Error processing task ${task.id} in cron:`, err);
                results.errors.push(`Task ${task.id}: ${err.message}`);
            }
        }

        // 3. Run Scheduled Workflows (Hourly / Daily)
        const currentHour = now.getUTCHours();
        const currentMinute = now.getUTCMinutes();

        const scheduledWorkflows = await prisma.workflowRule.findMany({
            where: {
                isActive: true,
                triggerCategory: 'Scheduled'
            }
        });

        for (const wf of scheduledWorkflows) {
            try {
                let shouldRun = false;

                if (wf.triggerEvent === 'Hourly') {
                    shouldRun = true;
                } else if (wf.triggerEvent === 'Daily') {
                    // Runs once daily in the 00:00 UTC window (0-15 mins)
                    if (currentHour === 0 && currentMinute < 15) {
                        shouldRun = true;
                    }
                } else {
                    // Custom / fallback run
                    shouldRun = true;
                }

                if (shouldRun && wf.code) {
                    await runScriptInLambda(wf.code, {
                        event: 'Scheduled',
                        organizationId: wf.organizationId,
                        scheduledAt: now.toISOString(),
                        workflowName: wf.name
                    });
                    results.scheduledWorkflowsRun += 1;
                }
            } catch (wfErr) {
                console.error(`Error running scheduled workflow ${wf.id}:`, wfErr);
                results.errors.push(`Workflow ${wf.name}: ${wfErr.message}`);
            }
        }

        // 4. Run Scheduled AlertRules (schedule.tick across all modules)
        const scheduledAlertRules = await prisma.alertRule.findMany({
            where: { isActive: true, event: 'schedule.tick' }
        });

        for (const rule of scheduledAlertRules) {
            try {
                const freq = rule.frequency || {};
                const startAt = freq.scheduleStartAt ? new Date(freq.scheduleStartAt) : null;
                if (startAt && now < startAt) continue;

                const maxRuns = Number(freq.scheduleMaxRuns) || 0;
                const runsCount = Number(freq.runsCount) || 0;
                if (maxRuns > 0 && runsCount >= maxRuns) continue;

                const lastRunAt = freq.lastRunAt ? new Date(freq.lastRunAt) : null;
                const interval = freq.scheduleInterval || 'daily';
                let dueToRun = false;

                if (interval === 'minutes') {
                    const mins = Number(freq.scheduleEveryMins) || 30;
                    dueToRun = !lastRunAt || (now.getTime() - lastRunAt.getTime()) >= mins * 60000;
                } else if (interval === 'daily') {
                    dueToRun = !lastRunAt || (now.getTime() - lastRunAt.getTime()) >= 24 * 60 * 60000;
                } else if (interval === 'weekly') {
                    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
                    const todayName = dayNames[now.getDay()];
                    const allowedDays = Array.isArray(freq.scheduleDays) ? freq.scheduleDays : [];
                    dueToRun = allowedDays.includes(todayName) && (!lastRunAt || (now.getTime() - lastRunAt.getTime()) >= 20 * 60 * 60000);
                } else if (interval === 'monthly') {
                    const targetDay = Number(freq.scheduleMonthDay) || 1;
                    dueToRun = now.getDate() === targetDay && (!lastRunAt || (now.getTime() - lastRunAt.getTime()) >= 24 * 60 * 60000);
                }

                if (!dueToRun) continue;

                await dispatchAlert({
                    organizationId: rule.organizationId,
                    moduleType: rule.moduleType,
                    event: 'schedule.tick',
                    record: { id: rule.id, name: rule.name }
                });

                await prisma.alertRule.update({
                    where: { id: rule.id },
                    data: {
                        frequency: {
                            ...freq,
                            lastRunAt: now.toISOString(),
                            runsCount: runsCount + 1
                        }
                    }
                });
            } catch (ruleErr) {
                console.error(`Error running scheduled alert rule ${rule.id}:`, ruleErr);
            }
        }

        return NextResponse.json({
            success: true,
            ...results
        });
    } catch (error) {
        console.error('Fatal error in tasks-automation cron route:', error);
        // 4. Run Scheduled AlertRules (schedule.tick across all modules)
        const scheduledAlertRules = await prisma.alertRule.findMany({
            where: { isActive: true, event: 'schedule.tick' }
        });

        for (const rule of scheduledAlertRules) {
            try {
                const freq = rule.frequency || {};
                const startAt = freq.scheduleStartAt ? new Date(freq.scheduleStartAt) : null;
                if (startAt && now < startAt) continue;

                const maxRuns = Number(freq.scheduleMaxRuns) || 0;
                const runsCount = Number(freq.runsCount) || 0;
                if (maxRuns > 0 && runsCount >= maxRuns) continue;

                const lastRunAt = freq.lastRunAt ? new Date(freq.lastRunAt) : null;
                const interval = freq.scheduleInterval || 'daily';
                let dueToRun = false;

                if (interval === 'minutes') {
                    const mins = Number(freq.scheduleEveryMins) || 30;
                    dueToRun = !lastRunAt || (now.getTime() - lastRunAt.getTime()) >= mins * 60000;
                } else if (interval === 'daily') {
                    dueToRun = !lastRunAt || (now.getTime() - lastRunAt.getTime()) >= 24 * 60 * 60000;
                } else if (interval === 'weekly') {
                    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
                    const todayName = dayNames[now.getDay()];
                    const allowedDays = Array.isArray(freq.scheduleDays) ? freq.scheduleDays : [];
                    dueToRun = allowedDays.includes(todayName) && (!lastRunAt || (now.getTime() - lastRunAt.getTime()) >= 20 * 60 * 60000);
                } else if (interval === 'monthly') {
                    const targetDay = Number(freq.scheduleMonthDay) || 1;
                    dueToRun = now.getDate() === targetDay && (!lastRunAt || (now.getTime() - lastRunAt.getTime()) >= 24 * 60 * 60000);
                }

                if (!dueToRun) continue;

                await dispatchAlert({
                    organizationId: rule.organizationId,
                    moduleType: rule.moduleType,
                    event: 'schedule.tick',
                    record: { id: rule.id, name: rule.name }
                });

                await prisma.alertRule.update({
                    where: { id: rule.id },
                    data: {
                        frequency: {
                            ...freq,
                            lastRunAt: now.toISOString(),
                            runsCount: runsCount + 1
                        }
                    }
                });
            } catch (ruleErr) {
                console.error(`Error running scheduled alert rule ${rule.id}:`, ruleErr);
            }
        }

        return NextResponse.json({ error: 'Internal Server Error', details: error.message }, { status: 500 });
    }
}
