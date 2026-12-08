"use client";

import React, { useState, useEffect } from "react";
import Sidebar from "../../components/Sidebar";
import DynamicIntakeForm from "@/components/DynamicIntakeForm";
import dynamic from "next/dynamic";
const TaskIntakeForm = dynamic(() => import("@/components/TaskIntakeForm"), { ssr: false });

import SlideOverPanel from "../../components/SlideOverPanel";
import { useRouter } from "next/navigation";
import DynamicModuleView from "@/components/DynamicModuleView";
import EntityEditModal from "@/components/EntityEditModal";
import GlobalLoader from "../../components/ui/GlobalLoader";
import { hasPermission } from "../../lib/permissions";
import toast from "react-hot-toast";

export default function TaskPage() {
  const [tasks, setTasks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [blueprint, setBlueprint] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  const [tags, setTags] = useState([]);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [pendingTransition, setPendingTransition] = useState(null);

  const [selectedTask, setSelectedTask] = useState(null);
  const [taskToEdit, setTaskToEdit] = useState(null);
  const router = useRouter();

  useEffect(() => {
    checkAuth();
  }, []);

  const checkAuth = async () => {
    try {
      const { getCurrentUser } = await import('aws-amplify/auth');
      await getCurrentUser();
      fetchData();
    } catch (err) {
      router.push('/sign-in');
    }
  };

  const getAuthToken = async () => {
    const { fetchAuthSession } = await import('aws-amplify/auth');
    const { tokens } = await fetchAuthSession();
    return tokens.idToken.toString();
  };

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const token = await getAuthToken();
      const headers = { Authorization: `Bearer ${token}` };

      // Fetch User Profile
      const meRes = await fetch('/api/me', { headers });
      const meData = await meRes.json();
      setCurrentUser(meData);

      const bpRes = await fetch('/api/blueprint?moduleType=Task', { headers });
      const bpData = await bpRes.json();
      setBlueprint(bpData);

      const tagsRes = await fetch('/api/tags?moduleType=Task', { headers });
      if (tagsRes.ok) setTags(await tagsRes.json());

      const res = await fetch('/api/tasks', { headers });
      if (res.ok) {
        const data = await res.json();
        setTasks(data);
      } else {
        setTasks([]);
      }
    } catch (err) {
      console.error("Failed to load tasks", err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleTaskUpdate = (updatedTask) => {
    setTasks(prev => {
      // 1. Update completed/modified task
      let nextTasks = prev.map(t => t.id === updatedTask.id ? updatedTask : t);

      // 2. If a new recurring cycle task was auto-spawned, add it immediately to Pending!
      if (updatedTask.spawnedTask) {
        const spawned = updatedTask.spawnedTask;
        // Avoid duplicates if already present
        if (!nextTasks.some(t => t.id === spawned.id)) {
          nextTasks = [spawned, ...nextTasks];
        }
      }
      return nextTasks;
    });

    if (selectedTask && selectedTask.id === updatedTask.id) {
      setSelectedTask(updatedTask);
    }

    // 3. If recurring task was spawned, refresh tags & show toast notification
    if (updatedTask.spawnedTask) {
      const nextDueFormatted = updatedTask.spawnedTask.dueDateTime
        ? new Date(updatedTask.spawnedTask.dueDateTime).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
        : 'next cycle';

      toast.success(`Recurring task generated for ${nextDueFormatted}!`, {
        icon: '🔁',
        duration: 4500
      });

      // Quick fetch to sync newly created 'Recurring' tag in memory
      (async () => {
        try {
          const token = await getAuthToken();
          const tagsRes = await fetch('/api/tags?moduleType=Task', { headers: { Authorization: `Bearer ${token}` } });
          if (tagsRes.ok) setTags(await tagsRes.json());
        } catch (e) { }
      })();
    }
  };

  const handleTransition = async (taskId, toStageId, customData, transitionId) => {
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/tasks', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          taskId,
          stageId: toStageId,
          customData,
          transitionId
        })
      });
      if (res.ok) {
        const updated = await res.json();
        handleTaskUpdate(updated);
        setSelectedTask(null);
        setPendingTransition(null);
      } else {
        const err = await res.json();
        alert("Transition failed: " + err.error);
      }
    } catch (e) {
      console.error("Transition failed", e);
    }
  };

  const handleAddTask = async (newPayload) => {
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(newPayload)
      });
      if (res.ok) {
        const savedTask = await res.json();
        setTasks((prev) => [savedTask, ...prev]);
      } else {
        const err = await res.json();
        alert("Error: " + err.error);
      }
    } catch (err) {
      console.error("Failed to save task", err);
      alert("Failed to create task.");
    }
  };




  const isTaskCompleted = (task) => {
    if (!task) return false;
    const stageObj = blueprint?.stages?.find(s => s.id === (task.stageId || task.stage?.id));
    const stageName = (task.stage?.name || task.stageName || stageObj?.name || '').toLowerCase().trim();
    return stageName === 'completed';
  };

  const canUserDeleteTask = (task) => {
    if (!currentUser || !task) return false;

    // Boss Rule: Completed task CANNOT be deleted by anyone!
    if (isTaskCompleted(task)) return false;

    const isAdmin = Boolean(currentUser.profile?.canAccessSettings || currentUser.isSuperAdmin);
    const currentUserId = currentUser.id || '';
    const currentUserEmail = (currentUser.email || '').toLowerCase();
    const currentNick = (currentUser.profile?.nickname || '').toLowerCase();

    const taskAssignedBy = String(task.assignedBy || '').toLowerCase();
    const isCreator = taskAssignedBy && (
      taskAssignedBy === currentUserId.toLowerCase() ||
      taskAssignedBy === currentUserEmail ||
      taskAssignedBy === currentNick
    );

    return isAdmin || isCreator;
  };


  const handleDeleteTask = async (taskToDelete) => {

    // Permission Matrix Check: Only Admin or Creator can delete
    // 1. Completed check
    if (isTaskCompleted(taskToDelete)) {
      toast.error("Action Denied: Completed tasks are permanently locked and cannot be deleted.", {
        icon: '🔒',
        duration: 4000
      });
      return;
    }

    // 2. Permission Matrix Check: Only Admin or Creator can delete
    if (!canUserDeleteTask(taskToDelete)) {
      toast.error("Permission Denied: Only the Task Creator or Org Admin can delete this task.", {
        icon: '🔒',
        duration: 4000
      });
      return;
    }

    try {
      const token = await getAuthToken();
      const res = await fetch(`/api/tasks/${taskToDelete.id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      let data = {};
      try {
        data = await res.json();
      } catch (e) {
        // Not a JSON response
      }
      if (!res.ok) {
        alert(data.error || 'Failed to delete task');
        return;
      }
      setTasks(prev => prev.filter(t => t.id !== taskToDelete.id));
      if (selectedTask && selectedTask.id === taskToDelete.id) {
        setSelectedTask(null);
      }
    } catch (err) {
      console.error("Failed to delete task", err);
      alert('An error occurred while deleting the task.');
    }
  };

  // Navigation index & handlers for SlideOverPanel (< and > arrows)
  const selectedIndex = tasks.findIndex(t => t.id === selectedTask?.id);
  const hasPrev = selectedIndex > 0;
  const hasNext = selectedIndex !== -1 && selectedIndex < tasks.length - 1;

  const handleNext = () => {
    if (hasNext) setSelectedTask(tasks[selectedIndex + 1]);
  };

  const handlePrev = () => {
    if (hasPrev) setSelectedTask(tasks[selectedIndex - 1]);
  };

  return (
    <>

      <main className="dashboard-main">

        <div className="module-content" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {isLoading ? (
            <div className="p-8 text-center" style={{ margin: 'auto' }}>
              <GlobalLoader />
            </div>
          ) : (
            <DynamicModuleView
              moduleName="Task"
              records={tasks}
              blueprint={blueprint}
              tags={tags}
              supportKanban={true}
              onRecordClick={(task) => setSelectedTask(task)}
              onEditClick={
                hasPermission(currentUser, 'Task', 'edit') ? (task) => {
                  setTaskToEdit(task);
                  setIsEditModalOpen(true);
                } : null
              }
              renderHeaderActions={() => (
                hasPermission(currentUser, 'Task', 'create') ? (
                  <button className="btn-primary" onClick={() => setIsFormOpen(true)}>
                    + Add Task
                  </button>
                ) : null
              )}
              currentUser={currentUser}
              onDeleteClick={hasPermission(currentUser, 'Task', 'delete') ? handleDeleteTask : null}
            />
          )}
        </div>
      </main>

      <DynamicIntakeForm
        moduleType="Task"
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSave={handleAddTask}
      />


      {/* {isFormOpen && <TaskIntakeForm
        blueprint={blueprint}
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSave={handleAddTask}
      />} */}

      <SlideOverPanel
        isOpen={!!selectedTask}
        onClose={() => {
          setSelectedTask(null);
          setPendingTransition(null);
        }}
        lead={selectedTask}
        blueprint={blueprint}
        tags={tags}
        currentUser={currentUser}
        onTransition={handleTransition}
        onLeadUpdate={handleTaskUpdate}
        pendingTransition={pendingTransition}
        onEditClick={
          hasPermission(currentUser, 'Task', 'edit') ? () => {
            setSelectedTask(null);
            setTaskToEdit(selectedTask);
            setIsEditModalOpen(true);
          } : null
        }
        onDeleteClick={hasPermission(currentUser, 'Task', 'delete') ? handleDeleteTask : null}
        onNext={handleNext}
        onPrev={handlePrev}
        hasNext={hasNext}
        hasPrev={hasPrev}

      />

      <EntityEditModal
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false)
          setTaskToEdit(null);
        }}
        entity={taskToEdit}
        blueprint={blueprint}
        onUpdate={handleTaskUpdate}
        currentUser={currentUser}
        moduleName="Tasks"
      />

    </>
  );
}
