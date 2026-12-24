"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "../../components/Sidebar";
import DynamicField from "../../components/FieldRegistry";
import AlertsSettingsView from "../../components/AlertsSettingsView";
import ChatSlaSettingsCard from "../../components/ChatSlaSettingsCard";
import CampaignsView from "../campaigns/CampaignsView";
import { ReactFlow, Controls, Background, MarkerType, applyNodeChanges, applyEdgeChanges, addEdge, Handle, Position } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import dagre from 'dagre';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import WorkflowBuilder from '../../components/WorkflowBuilder';
import LayoutBuilder from '../../components/LayoutBuilder';
import ClientScriptBuilder from '../../components/ClientScriptBuilder';
import WalletDashboard from '../../components/WalletDashboard';
import FormSkeleton from "../../components/skeletons/FormSkeleton";
import ConfirmModal from "../../components/ConfirmModal";
import TaskAutomationBuilder from '../../components/TaskAutomationBuilder';
import ProfileSettingsView from '../../components/ProfileSettingsView';
import {
  Factory, Shirt, Scissors, Package, Warehouse, Truck, Box, Wrench,
  Hammer, Settings, Ruler, Scale, ClipboardList, Tags, PenTool,
  HardHat, Droplet, Zap, Flame, Ship, Train, Sprout, Barcode,
  Receipt, ShieldCheck, Fan, Archive, Layers, Briefcase, Activity,
  Search, Sliders, Code2, Users, CreditCard, MessageSquare, ChevronRight, ArrowLeft, Bell, GitBranch,
  FileText
} from 'lucide-react';
import GlobalLoader from "../../components/ui/GlobalLoader";
import ComingSoonView from "../../components/ui/ComingSoonView";
import toast from 'react-hot-toast';



const StartNode = ({ data }) => (
  <div style={{ padding: '10px 20px', borderRadius: '8px', background: '#4f46e5', color: 'white', fontWeight: 'bold', fontSize: '14px', border: '2px solid #3730a3', boxShadow: '0 4px 6px rgba(0,0,0,0.1)' }}>
    {data.label}
    <Handle type="source" position={Position.Bottom} style={{ background: '#fff' }} />
  </div>
);

const StageNode = ({ data }) => (
  <div style={{ padding: '10px 20px', borderRadius: '8px', background: 'white', color: '#1e293b', fontWeight: 'bold', fontSize: '14px', border: `2px ${data.isActive === false ? 'dashed' : 'solid'} ${data.color || '#e2e8f0'}`, boxShadow: '0 2px 4px rgba(0,0,0,0.05)', minWidth: '150px', textAlign: 'center', opacity: data.isActive === false ? 0.45 : 1 }}>
    <Handle type="target" position={Position.Top} style={{ background: '#94a3b8' }} />
    {data.label}
    <Handle type="source" position={Position.Bottom} style={{ background: '#94a3b8' }} />
  </div>
);

const nodeTypes = { start: StartNode, stage: StageNode };

const getLayoutedElements = (nodes, edges) => {
  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({ rankdir: 'TB', nodesep: 50, ranksep: 80 });

  nodes.forEach((node) => {
    dagreGraph.setNode(node.id, { width: 200, height: 60 });
  });
  edges.forEach((edge) => {
    dagreGraph.setEdge(edge.source, edge.target);
  });
  dagre.layout(dagreGraph);

  const newNodes = nodes.map((node) => {
    const nodeWithPosition = dagreGraph.node(node.id);
    return {
      ...node,
      position: {
        x: nodeWithPosition.x - 100,
        y: nodeWithPosition.y - 30,
      },
    };
  });
  return { nodes: newNodes, edges };
};

const ICON_MAP = {
  Factory: Factory, Shirt: Shirt, Scissors: Scissors, Package: Package,
  Warehouse: Warehouse, Truck: Truck, Box: Box, Wrench: Wrench,
  Hammer: Hammer, Settings: Settings, Ruler: Ruler, Scale: Scale,
  ClipboardList: ClipboardList, Tags: Tags, PenTool: PenTool,
  HardHat: HardHat, Droplet: Droplet, Zap: Zap, Flame: Flame,
  Ship: Ship, Train: Train, Sprout: Sprout, Barcode: Barcode,
  Receipt: Receipt, ShieldCheck: ShieldCheck, Fan: Fan,
  Archive: Archive, Layers: Layers, Briefcase: Briefcase, Activity: Activity
};


export default function SettingsPage() {
  const [blueprint, setBlueprint] = useState(null);
  const [currentView, setCurrentView] = useState("hub");
  const [nodes, setNodes] = useState([]);
  const [orgUsers, setOrgUsers] = useState([]);
  const [pendingInvites, setPendingInvites] = useState([]);
  const [edges, setEdges] = useState([]);
  const [activeModules, setActiveModules] = useState(["Lead", "Deal", "Account", "Task", "Products"]);
  const onNodesChange = useCallback((changes) => setNodes((nds) => applyNodeChanges(changes, nds)), []);
  const onEdgesChange = useCallback((changes) => setEdges((eds) => applyEdgeChanges(changes, eds)), []);
  const router = useRouter();

  useEffect(() => {
    const checkSettingsAuth = async () => {
      try {
        const { fetchAuthSession } = await import('aws-amplify/auth');
        const { tokens } = await fetchAuthSession();
        if (!tokens) {
          router.push('/sign-in');
          return;
        }
        const res = await fetch('/api/me', { headers: { Authorization: `Bearer ${tokens.idToken.toString()}` } });
        if (res.ok) {
          const userData = await res.json();
          if (!userData?.profile?.canAccessSettings) {
            router.push('/'); // Redirect unauthorized user to dashboard
          } else {
            const defaultModules = ["Lead", "Deal", "Account", "Task", "Products"];
            if (Array.isArray(userData.organization?.activeModules)) {
              setActiveModules(userData.organization.activeModules);
            } else {
              setActiveModules(defaultModules);
            }
          }
        }
      } catch (err) {
        console.error("Auth check failed:", err);
      }
    };
    checkSettingsAuth();
  }, [router]);

  const fetchUsersAndInvites = async () => {
    try {
      const token = await getAuthToken(); // NAYA: Token nikala
      // 1. Fetch Active Users
      const usersRes = await fetch('/api/users', { headers: { Authorization: `Bearer ${token}` } });
      if (usersRes.ok) setOrgUsers(await usersRes.json());

      // 2. Fetch Pending Invites
      const invitesRes = await fetch('/api/invitations', { headers: { Authorization: `Bearer ${token}` } });
      if (invitesRes.ok) setPendingInvites(await invitesRes.json());
    } catch (err) {
      console.error("Failed to fetch users data", err);
    }
  };

  // Jab user 'Users' ya 'Profiles' view me ho tab users fetch honge
  useEffect(() => {
    if (['users', 'profiles'].includes(currentView)) {
      fetchUsersAndInvites();
    }
  }, [currentView]);

  const handleRevokeAccess = async (targetUser) => {
    try {
      const token = await getAuthToken();

      // 1. Pehle check karo ki user ke paas records hain ya nahi
      const checkRes = await fetch(`/api/users?checkRecords=${targetUser.id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (!checkRes.ok) {
        toast.error("Failed to check user records.");
        return;
      }

      const stats = await checkRes.json();

      // 2. Agar user ke paas records hain (> 0), to Reassign Modal open karo
      if (stats.totalRecords > 0) {
        setReassignModal({
          isOpen: true,
          user: targetUser,
          stats: stats,
          newOwnerId: '',
          isSubmitting: false
        });
        return;
      }

      // 3. Agar 0 records hain, to seedha confirm karke revoke kar do
      if (!window.confirm(`Are you sure you want to revoke access for ${targetUser.name || targetUser.email}?`)) {
        return;
      }

      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ userId: targetUser.id, isActive: false })
      });

      if (res.ok) {
        toast.success("Access Revoked Successfully!");
        fetchUsersAndInvites();
      } else {
        const data = await res.json();
        toast.error(data.error || "Failed to revoke access");
      }
    } catch (error) {
      console.error(error);
      toast.error("An error occurred while revoking access.");
    }
  };

  // Reassign Modal Submit Handler
  const handleConfirmReassignAndRevoke = async () => {
    if (!reassignModal.newOwnerId) {
      toast.error("Please select a new owner to reassign records.");
      return;
    }

    setReassignModal(prev => ({ ...prev, isSubmitting: true }));
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          userId: reassignModal.user.id,
          isActive: false,
          reassignToUserId: reassignModal.newOwnerId
        })
      });

      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || "Records reassigned and access revoked successfully!");
        setReassignModal({ isOpen: false, user: null, stats: null, newOwnerId: '', isSubmitting: false });
        fetchUsersAndInvites();
      } else {
        toast.error(data.error || "Failed to reassign records.");
        setReassignModal(prev => ({ ...prev, isSubmitting: false }));
      }
    } catch (err) {
      console.error(err);
      toast.error("Something went wrong.");
      setReassignModal(prev => ({ ...prev, isSubmitting: false }));
    }
  };



  useEffect(() => {
    if (currentView === 'blueprint' && blueprint) {
      const initialNodes = [{ id: 'start-node', type: 'start', data: { label: 'Start: Entry Criteria' } }];
      const initialEdges = [];
      const sortedStages = [...blueprint.stages].sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));

      if (sortedStages.length > 0) {
        initialEdges.push({ id: 'edge-start', source: 'start-node', target: sortedStages[0].id, label: 'Matches Criteria', style: { stroke: '#4f46e5', strokeWidth: 3 }, animated: true });
      }

      sortedStages.forEach(stage => {
        initialNodes.push({ id: stage.id, type: 'stage', data: { label: stage.name, color: stage.color, ...stage } });
      });

      const edgePalette = [
        { bg: '#eff6ff', border: '#3b82f6', text: '#1d4ed8' },
        { bg: '#fef3c7', border: '#d97706', text: '#b45309' },
        { bg: '#ecfdf5', border: '#10b981', text: '#047857' },
        { bg: '#fdf2f8', border: '#ec4899', text: '#be185d' },
        { bg: '#f5f3ff', border: '#8b5cf6', text: '#6d28d9' },
        { bg: '#ecfeff', border: '#06b6d4', text: '#0e7490' },
        { bg: '#fff7ed', border: '#f97316', text: '#c2410c' }
      ];

      blueprint.transitions.forEach((rule, ruleIdx) => {
        const c = edgePalette[ruleIdx % edgePalette.length];
        if (rule.fromStages && rule.fromStages.length > 0) {
          rule.fromStages.forEach(fromStage => {
            initialEdges.push({
              id: `${rule.id}-${fromStage.id}`,
              source: fromStage.id,
              target: rule.toStageId,
              label: rule.name || 'Rule',
              data: { ruleId: rule.id }, // Asli ID yahan chupa di
              style: { stroke: c.border, strokeWidth: 2 },
              labelStyle: { fill: c.text, fontWeight: 500, fontSize: 11 },
              labelBgStyle: { fill: c.bg, stroke: c.border, strokeWidth: 1.2 },
              markerEnd: { type: MarkerType.ArrowClosed, color: c.border },
              animated: true
            });
          });
        }
      });


      const layouted = getLayoutedElements(initialNodes, initialEdges);
      setNodes(layouted.nodes);
      setEdges(layouted.edges);
    }
  }, [blueprint, currentView]);

  const [selectedCanvasItem, setSelectedCanvasItem] = useState(null);

  const onNodeClick = useCallback((event, node) => {
    if (node.type === 'start') {
      setSelectedCanvasItem({ type: 'start', data: node.data });
      // Database se aayi saved settings form me daal do
      setEntryCriteriaForm(blueprint?.entryCriteria || { type: 'always', conditions: [] });
    } else {
      setSelectedCanvasItem({ type: 'node', data: node });
    }
  }, [blueprint]);


  const onEdgeClick = useCallback((event, edge) => {
    setSelectedCanvasItem({ type: 'edge', data: edge });
    if (edge?.data?.ruleId && blueprint?.transitions) {
      const existingRule = blueprint.transitions.find(t => t.id === edge.data.ruleId);
      if (existingRule) {
        openRuleModal(existingRule);
      }
    }
  }, [blueprint]);

  const onConnect = useCallback((params) => {
    if (!params?.source || !params?.target || params.source === params.target || params.source === 'start' || params.target === 'start') {
      return;
    }
    setEdges((eds) =>
      addEdge(
        {
          ...params,
          id: 'temp-new-edge',
          animated: true,
          label: 'New Transition',
          style: { stroke: '#6366f1', strokeWidth: 2, strokeDasharray: '5 5' }
        },
        eds.filter((e) => e.id !== 'temp-new-edge')
      )
    );
    setSelectedCanvasItem({ type: 'new_edge', data: params });
    openRuleModal();
    setTimeout(() => {
      setSelectedRule((prev) => ({
        ...prev,
        fromStageIds: [params.source],
        toStageId: params.target
      }));
    }, 0);
  }, []);

  const [isLoading, setIsLoading] = useState(true);
  const [targetBlueprintFields, setTargetBlueprintFields] = useState([]);
  const [selectedModule, setSelectedModule] = useState("Lead");
  const [isLayoutDirty, setIsLayoutDirty] = useState(false);
  const [isProfileDirty, setIsProfileDirty] = useState(false);
  const [shakeTrigger, setShakeTrigger] = useState(0);
  const [customModules, setCustomModules] = useState([]);
  const [showCustomModuleModal, setShowCustomModuleModal] = useState(false);
  const [newCustomModule, setNewCustomModule] = useState({ id: null, name: '', icon: 'Box' });
  const [entryCriteriaForm, setEntryCriteriaForm] = useState({ type: 'always', conditions: [] });
  const [isSavingEntry, setIsSavingEntry] = useState(false);

  const [confirmState, setConfirmState] = useState({ isOpen: false, title: '', message: '', onConfirm: () => { } });
  const [deactivateStageModal, setDeactivateStageModal] = useState(null);
  const [editingStage, setEditingStage] = useState(null);

  const showConfirm = (title, message, onConfirm, isDestructive = true, confirmText = 'Delete', cancelText = 'Cancel') => {
    setConfirmState({
      isOpen: true,
      title,
      message,
      isDestructive,
      confirmText,
      cancelText,
      onConfirm: () => {
        onConfirm();
        setConfirmState(prev => ({ ...prev, isOpen: false }));
      },
      onCancel: () => setConfirmState(prev => ({ ...prev, isOpen: false }))
    });
  };

  const [activeFeature, setActiveFeature] = useState(null);
  const [hubSearchQuery, setHubSearchQuery] = useState('');

  // New Field State
  const [newField, setNewField] = useState({ name: "", label: "", type: "text", options: "", targetModule: "Account", isMultiSelect: false, isBiDirectional: false, targetDisplayField: "name", isPublic: true, relatedListLabel: "", filters: [] });
  const [isAddingField, setIsAddingField] = useState(false);

  // New Stage State
  const [newStage, setNewStage] = useState({ name: "", color: "#fde68a" });
  const [isAddingStage, setIsAddingStage] = useState(false);
  const [blueprintSearch, setBlueprintSearch] = useState('');
  const [allBlueprintsList, setAllBlueprintsList] = useState([]);

  const fetchBlueprintsList = async () => {
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/blueprint?moduleType=ALL', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setAllBlueprintsList(data);
      }
    } catch (error) {
      console.error("Failed to fetch blueprints list:", error);
    }
  };

  useEffect(() => {
    fetchBlueprintsList();
  }, []);

  const [createBlueprintModal, setCreateBlueprintModal] = useState({ isOpen: false, name: '', module: 'Lead', targetField: 'Lead Status' });
  const [reorderModal, setReorderModal] = useState({
    isOpen: false,
    module: 'Lead',
    blueprints: [
      { id: 1, name: 'Enterprise Lead Flow' },
      { id: 2, name: 'VIP Partner Flow' },
      { id: 3, name: 'Default Lead Flow' }
    ]
  });

  // Fetch Custom Modules on page load
  useEffect(() => {
    async function fetchCustomModules() {
      try {
        const token = await getAuthToken();
        const res = await fetch('/api/custom-modules?all=true', {
          headers: { 'Authorization': `Bearer ${token}` }
        });

        if (res.ok) {
          const data = await res.json();
          setCustomModules(data);
        }
      } catch (err) {
        console.error("Error fetching custom modules:", err);
      }
    }
    fetchCustomModules();
  }, []);


  const moveBlueprintUp = (index) => {
    if (index === 0) return;
    const newList = [...reorderModal.blueprints];
    const temp = newList[index - 1];
    newList[index - 1] = newList[index];
    newList[index] = temp;
    setReorderModal({ ...reorderModal, blueprints: newList });
  };

  const moveBlueprintDown = (index) => {
    if (index === reorderModal.blueprints.length - 1) return;
    const newList = [...reorderModal.blueprints];
    const temp = newList[index + 1];
    newList[index + 1] = newList[index];
    newList[index] = temp;
    setReorderModal({ ...reorderModal, blueprints: newList });
  };

  // Rules Manager State
  const [selectedRule, setSelectedRule] = useState(null);
  const [activeRuleTab, setActiveRuleTab] = useState('before');
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [isFieldMenuOpen, setIsFieldMenuOpen] = useState(false);
  const addMenuRef = useRef(null);


  useEffect(() => {
    function handleClickOutside(event) {
      if (addMenuRef.current && !addMenuRef.current.contains(event.target)) {
        setIsAddMenuOpen(false);
        setIsFieldMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);

    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);
  const [tagBuilder, setTagBuilder] = useState({ isOpen: false, name: '', color: '#ef4444' });
  const [fieldUpdateBuilder, setFieldUpdateBuilder] = useState({ isOpen: false, field: '', value: '' });
  const [createRecordBuilder, setCreateRecordBuilder] = useState({ isOpen: false, targetModule: 'Task', autoLink: true, mappings: [] });
  useEffect(() => {
    if (createRecordBuilder.isOpen && createRecordBuilder.targetModule) {
      const fetchTargetBlueprint = async () => {
        try {
          const token = await getAuthToken();
          const res = await fetch(`/api/blueprint?moduleType=${createRecordBuilder.targetModule}`, {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (res.ok) {
            const data = await res.json();
            setTargetBlueprintFields(data.fields || []);
          }
        } catch (err) {
          console.error(err);
        }
      };
      fetchTargetBlueprint();
    }
  }, [createRecordBuilder.isOpen, createRecordBuilder.targetModule]);

  // Prevent navigation when layout or profile settings are dirty
  useEffect(() => {
    const isAnyDirty = isLayoutDirty || isProfileDirty;
    const handleGlobalClick = (e) => {
      if (isAnyDirty) {
        // If clicking on any link or button that navigates away or switches tabs
        const targetLink = e.target.closest('a, button');
        // Ignore clicks inside the floating action pill or inside the current active form
        if (targetLink && (targetLink.closest('[style*="translateX(-50%)"]') || targetLink.closest('form') || targetLink.closest('[type="file"]'))) {
          return;
        }
        if (targetLink) {
          e.preventDefault();
          e.stopPropagation();
          setShakeTrigger(prev => prev + 1);
        }
      }
    };

    const handleBeforeUnload = (e) => {
      if (isAnyDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    document.addEventListener('click', handleGlobalClick, { capture: true });
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      document.removeEventListener('click', handleGlobalClick, { capture: true });
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isLayoutDirty, isProfileDirty]);


  const tagColors = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#0ea5e9', '#8b5cf6', '#ec4899', '#64748b', '#84cc16'];

  // Tag Manager State
  const [tags, setTags] = useState([]);
  const [isAddingTag, setIsAddingTag] = useState(false);
  const [newTag, setNewTag] = useState({ name: "", color: "#ef4444", customColor: false });
  const [tagSearchQuery, setTagSearchQuery] = useState('');
  const [isStageDropdownOpen, setIsStageDropdownOpen] = useState(false);
  // selectedRule schema: { id, name, toStageId, fromStageIds: [], isGlobal: boolean, requiredFields: [], necessaryFields: [] }

  useEffect(() => {
    fetchBlueprint();
    fetchTags();
    fetchProfiles();
  }, [selectedModule, currentView]);

  const getAuthToken = async () => {
    const { fetchAuthSession } = await import('aws-amplify/auth');
    const { tokens } = await fetchAuthSession();
    return tokens.idToken.toString();
  };

  const [targetBlueprint, setTargetBlueprint] = useState(null);

  useEffect(() => {
    if (newField.targetModule && newField.targetModule !== selectedModule) {
      const fetchTarget = async () => {
        try {
          const token = await getAuthToken();
          const res = await fetch(`/api/blueprint?moduleType=${newField.targetModule}`, {
            headers: { Authorization: `Bearer ${token}` }
          });
          const data = await res.json();
          if (res.ok) setTargetBlueprint(data);
        } catch (e) {
          console.error(e);
        }
      };
      fetchTarget();
    } else {
      setTargetBlueprint(blueprint);
    }
  }, [newField.targetModule, selectedModule, blueprint]);

  const getNativeFields = (moduleType) => {
    if (moduleType === 'Lead' || moduleType === 'Deal') return [{ name: 'firstName', label: 'First Name' }, { name: 'lastName', label: 'Last Name' }, { name: 'email', label: 'Email' }, { name: 'phone', label: 'Phone' }, { name: 'owner', label: 'Owner' }];
    if (moduleType === 'Account') return [{ name: 'companyName', label: 'Company Name' }, { name: 'email', label: 'Email' }, { name: 'gstNo', label: 'GST No' }, { name: 'website', label: 'Website' }, { name: 'address', label: 'Address' }, { name: 'contactPerson', label: 'Contact Person' }];
    if (moduleType === 'Task') return [{ name: 'taskName', label: 'Task Name' }, { name: 'startDateTime', label: 'Start Date/Time' }, { name: 'dueDateTime', label: 'Due Date/Time' }, { name: 'endDateTime', label: 'End Date/Time' }];
    if (moduleType === 'Product') return [{ name: 'name', label: 'Product Name' }, { name: 'sku', label: 'SKU' }];
    return [{ name: 'name', label: 'Name / Default' }];
  };


  const [profiles, setProfiles] = useState([]);
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [rolesSubTab, setRolesSubTab] = useState('tree'); // 'tree' | 'profiles'
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteData, setInviteData] = useState({ name: '', nickname: '', email: '', role: '', reportsToId: '', profileId: '' });
  const [nickCheckStatus, setNickCheckStatus] = useState(null); // 'checking' | 'available' | 'taken'
  const [isNickManuallyEdited, setIsNickManuallyEdited] = useState(false);
  const [designations, setDesignations] = useState([]);
  const [isDesignationModalOpen, setIsDesignationModalOpen] = useState(false);
  const [newDesignationName, setNewDesignationName] = useState('');
  const [editingDesignation, setEditingDesignation] = useState(null);
  const [reassignModal, setReassignModal] = useState({
    isOpen: false,
    user: null,
    stats: null,
    newOwnerId: '',
    isSubmitting: false
  });
  const [transferModal, setTransferModal] = useState({
    isOpen: false,
    targetUserId: '',
    reassignRecords: true,
    isSubmitting: false
  });
  const [inviteStatus, setInviteStatus] = useState(null);
  const [editingMember, setEditingMember] = useState(null);
  const [editMemberStatus, setEditMemberStatus] = useState(null);
  const [editNickStatus, setEditNickStatus] = useState(null); // 'checking' | 'available' | 'taken'
  const [isUploadingEditAvatar, setIsUploadingEditAvatar] = useState(false);

  // Edit Member: Debounced Nickname check
  useEffect(() => {
    if (!editingMember?.nickname || editingMember.nickname.trim().length < 2) {
      setEditNickStatus(null);
      return;
    }
    // Agar wahi nickname hai jo pehle se user ka hai to check skip karein
    const original = orgUsers.find(u => u.id === editingMember.id);
    if (original?.nickname?.toLowerCase() === editingMember.nickname.trim().toLowerCase()) {
      setEditNickStatus(null);
      return;
    }
    setEditNickStatus('checking');
    const timer = setTimeout(async () => {
      try {
        const token = await getAuthToken();
        const res = await fetch(`/api/auth/check-nickname?nickname=${encodeURIComponent(editingMember.nickname.trim())}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        setEditNickStatus(data.available ? 'available' : 'taken');
      } catch (err) {
        setEditNickStatus(null);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [editingMember?.nickname]);


  const handleEditMemberPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !editingMember) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error("File size must be less than 5MB");
      return;
    }

    setIsUploadingEditAvatar(true);
    try {
      let fileToUpload = file;
      try {
        const imageCompression = (await import('browser-image-compression')).default;
        fileToUpload = await imageCompression(file, { maxSizeMB: 0.5, maxWidthOrHeight: 1024, useWebWorker: true });
      } catch (compErr) {
        console.warn("Compression skipped", compErr);
      }

      const res = await fetch(`/api/upload-url?file=${encodeURIComponent(fileToUpload.name || file.name)}&fileType=${encodeURIComponent(fileToUpload.type || file.type)}&folder=avatars`);
      const data = await res.json();
      if (data.uploadUrl) {
        await fetch(data.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': fileToUpload.type || file.type },
          body: fileToUpload
        });
        setEditingMember(prev => ({ ...prev, avatarUrl: data.fileUrl }));
        toast.success("Photo uploaded!");
      }
    } catch (err) {
      toast.error("Failed to upload photo");
    } finally {
      setIsUploadingEditAvatar(false);
      e.target.value = '';
    }
  };

  const fetchDesignations = async () => {
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/designations', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setDesignations(data.designations || []);
      }
    } catch (e) {
      console.error("Failed to load designations:", e);
    }
  };

  useEffect(() => {
    fetchDesignations();
  }, []);

  // Nickname Debounced Unique Check
  useEffect(() => {
    if (!inviteData.nickname || inviteData.nickname.trim().length < 2) {
      setNickCheckStatus(null);
      return;
    }
    setNickCheckStatus('checking');
    const timer = setTimeout(async () => {
      try {
        const token = await getAuthToken();
        const res = await fetch(`/api/auth/check-nickname?nickname=${encodeURIComponent(inviteData.nickname.trim())}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        setNickCheckStatus(data.available ? 'available' : 'taken');
      } catch (err) {
        setNickCheckStatus(null);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [inviteData.nickname]);

  // Full Name type karte hi Nickname auto-prefill (slugify)
  const handleFullNameChange = (val) => {
    const updated = { ...inviteData, name: val };
    // Agar manually edit nahi hua ya nickname blank hai ya purane name se match karta hai, toh auto generate karein
    if (!isNickManuallyEdited || !inviteData.nickname) {
      const slug = val.toLowerCase().replace(/[^a-z0-9]/g, '.').replace(/\.+/g, '.').replace(/^\.|\.$/g, '');
      updated.nickname = slug;
    }
    setInviteData(updated);
  };

  const openInviteModal = (customData = {}) => {
    // Default first non-CEO designation or first available designation
    const defaultRole = designations.find(d => d.name.toLowerCase() !== 'ceo')?.name || designations[0]?.name || 'Junior Associate';
    setInviteData({
      name: '',
      nickname: '',
      email: '',
      role: defaultRole,
      reportsToId: '',
      profileId: '',
      ...customData
    });
    setNickCheckStatus(null);
    setIsNickManuallyEdited(false);
    setInviteStatus(null);
    setIsInviteModalOpen(true);
  };





  const fetchBlueprint = async (modOverride) => {
    const targetModule = modOverride || selectedModule;
    setIsLoading(true);
    try {
      const token = await getAuthToken();
      const res = await fetch(`/api/blueprint?moduleType=${targetModule}&includeInactive=1`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) {
        setBlueprint({ error: data.error });
      } else {
        setBlueprint(data);
      }
    } catch (err) {
      console.error("Failed to load blueprint", err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchProfiles = async () => {
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/profiles', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setProfiles(await res.json());
      }
    } catch (err) {
      console.error("Failed to load profiles", err);
    }
  };

  const fetchTags = async () => {
    try {
      const token = await getAuthToken();
      const res = await fetch(`/api/tags?moduleType=${selectedModule}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setTags(await res.json());
      }
    } catch (err) {
      console.error("Failed to load tags", err);
    }
  };


  const handleInviteUser = async (e) => {
    e.preventDefault();
    if (!inviteData.name?.trim()) {
      toast.error("Full Name is mandatory.");
      return;
    }
    if (!inviteData.nickname?.trim()) {
      toast.error("Nickname is mandatory.");
      return;
    }
    if (nickCheckStatus === 'taken') {
      toast.error("This nickname is already taken in your organization.");
      return;
    }
    if (!inviteData.email || !inviteData.profileId) {
      toast.error("Email and Security Profile are required.");
      return;
    }

    setInviteStatus('sending');
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          name: inviteData.name.trim(),
          nickname: inviteData.nickname.trim().toLowerCase(),
          email: inviteData.email.trim(),
          role: inviteData.role || null,
          reportsToId: inviteData.reportsToId || null,
          profileId: inviteData.profileId
        })
      });

      const data = await res.json();
      if (res.ok) {
        setInviteStatus('success');
        toast.success("Invitation sent successfully!");
        fetchUsersAndInvites();
        setTimeout(() => {
          setIsInviteModalOpen(false);
          setInviteData({ name: '', nickname: '', email: '', role: '', reportsToId: '', profileId: '' });
          setNickCheckStatus(null);
          setIsNickManuallyEdited(false);
          setInviteStatus(null);
        }, 1200);
      } else {
        setInviteStatus(`Error: ${data.error || 'Failed to send invite'}`);
        toast.error(data.error || "Failed to send invite");
      }
    } catch (err) {
      setInviteStatus(`Error: ${err.message}`);
      toast.error(err.message);
    }
  };


  const handleAddDesignation = async () => {
    if (!newDesignationName.trim()) {
      toast.error("Designation name is required.");
      return;
    }
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/designations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: newDesignationName.trim() })
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(`Designation "${newDesignationName.trim()}" added!`);
        setNewDesignationName('');
        fetchDesignations();
        setInviteData(prev => ({ ...prev, role: newDesignationName.trim() }));
      } else {
        toast.error(data.error || "Failed to add designation.");
      }
    } catch (err) {
      toast.error("Failed to add designation.");
    }
  };

  const handleUpdateDesignation = async (oldName, newName) => {
    if (!newName.trim() || oldName === newName.trim()) {
      setEditingDesignation(null);
      return;
    }
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/designations', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ oldName, newName: newName.trim() })
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || "Designation updated!");
        setEditingDesignation(null);
        fetchDesignations();
        fetchUsersAndInvites();
      } else {
        toast.error(data.error || "Failed to update designation.");
      }
    } catch (err) {
      toast.error("Failed to update designation.");
    }
  };

  const handleDeleteDesignation = async (name) => {
    if (!window.confirm(`Are you sure you want to delete designation "${name}"?`)) return;
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/designations', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name })
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || "Designation deleted!");
        fetchDesignations();
      } else {
        toast.error(data.error || "Failed to delete designation.");
      }
    } catch (err) {
      toast.error("Failed to delete designation.");
    }
  };

  const handleUpdateMember = async (e) => {
    e.preventDefault();
    if (!editingMember) return;
    setEditMemberStatus('saving');
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          userId: editingMember.id,
          name: editingMember.name ? editingMember.name.trim() : null,
          nickname: editingMember.nickname ? editingMember.nickname.trim().toLowerCase() : null,
          avatarUrl: editingMember.avatarUrl || null,
          role: editingMember.role,
          reportsToId: editingMember.reportsToId || null,
          profileId: editingMember.profileId,
          whatsappNumber: editingMember.whatsappNumber || null,
          whatsappAlertsEnabled: Boolean(editingMember.whatsappNumber && editingMember.whatsappAlertsEnabled)
        })
      });
      if (res.ok) {
        setEditMemberStatus('success');
        toast.success("Team member updated successfully!");
        fetchUsersAndInvites();
        setTimeout(() => {
          setEditingMember(null);
          setEditMemberStatus(null);
          setEditNickStatus(null);
        }, 1000);
      } else {
        const data = await res.json();
        const errMsg = data.error || 'Failed to update member';
        setEditMemberStatus(`Error: ${errMsg}`);
        toast.error(errMsg);
      }
    } catch (err) {
      setEditMemberStatus(`Error: ${err.message}`);
      toast.error(err.message);
    }
  };


  // --- Transfer Superadmin Ownership Handler ---
  const handleConfirmTransferOwnership = async () => {
    if (!transferModal.targetUserId) {
      toast.error("Please select an active team member to transfer ownership.");
      return;
    }
    setTransferModal(prev => ({ ...prev, isSubmitting: true }));
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/users/transfer-ownership', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          targetUserId: transferModal.targetUserId,
          reassignRecords: transferModal.reassignRecords
        })
      });

      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || "Ownership transferred successfully!");
        setTransferModal({
          isOpen: false,
          targetUserId: '',
          reassignRecords: true,
          isSubmitting: false
        });
        setTimeout(() => {
          window.location.href = '/dashboard';
        }, 1500);
      } else {
        toast.error(data.error || "Failed to transfer ownership.");
        setTransferModal(prev => ({ ...prev, isSubmitting: false }));
      }
    } catch (err) {
      toast.error(err.message || "Failed to transfer ownership.");
      setTransferModal(prev => ({ ...prev, isSubmitting: false }));
    }
  };

  // --- Field Handlers ---
  const handleAddField = async (e) => {
    e.preventDefault();
    if (!newField.label || !newField.type) return;

    const name = newField.label.toLowerCase().replace(/[^a-z0-9]/g, ' ').split(' ').map((w, i) => i === 0 ? w : w.charAt(0).toUpperCase() + w.slice(1)).join('');

    try {
      const token = await getAuthToken();
      const payload = {
        name,
        label: newField.label,
        type: newField.type,
        options: newField.type === 'select' && newField.options ? newField.options.split(',').map(s => s.trim()).filter(Boolean) : [],
        targetModule: newField.type === 'lookup' ? newField.targetModule : null,
        targetDisplayField: newField.type === 'lookup' ? newField.targetDisplayField : null,
        isMultiSelect: newField.type === 'lookup' ? newField.isMultiSelect : false,
        isBiDirectional: newField.type === 'lookup' ? newField.isBiDirectional : false,
        relatedListLabel: newField.type === 'lookup' ? newField.relatedListLabel : null,
        isPublic: newField.type === 'lookup' ? (newField.isPublic !== false) : true,
        filters: newField.type === 'lookup' ? (newField.filters || []) : [],
        mappings: newField.type === 'lookup' ? (newField.mappings || []) : [],
        subformFields: newField.type === 'subform' ? (newField.subformFields || []) : null,
        blueprintId: blueprint?.id || null,
        moduleType: blueprint?.moduleType || selectedModule
      };

      const res = await fetch('/api/fields', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        setNewField({ name: "", label: "", type: "text", options: "", targetModule: "Account", isMultiSelect: false, isBiDirectional: false });
        setIsAddingField(false);
        fetchBlueprint();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteField = (id) => {
    showConfirm("Delete Field", "Are you sure you want to delete this field? This action cannot be undone.", async () => {
      try {
        const res = await fetch(`/api/fields?id=${id}`, { method: 'DELETE' });
        if (res.ok) fetchBlueprint();
      } catch (err) {
        console.error(err);
      }
    });
  };

  // --- Stage Handlers ---
  const handleAddStage = async (e) => {
    e.preventDefault();
    try {
      const token = await getAuthToken();
      const payload = {
        ...newStage,
        blueprintId: blueprint.id
      };

      const res = await fetch('/api/stages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        setNewStage({ name: "", color: "#fde68a" });
        setIsAddingStage(false);
        fetchBlueprint();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteStage = (id) => {
    showConfirm("Delete Stage", "Are you sure you want to delete this stage? This action cannot be undone.", async () => {
      try {
        const token = await getAuthToken();
        const res = await fetch(`/api/stages?id=${id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          toast.error(data.error || "Failed to delete stage.");
        } else {
          toast.success("Stage deleted");
          fetchBlueprint();
        }
      } catch (err) {
        console.error(err);
      }
    });
  };

  const handleAddTag = async (e) => {
    e.preventDefault();
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/tags', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ ...newTag, moduleType: selectedModule })
      });
      if (res.ok) {
        setNewTag({ name: "", color: "#ef4444", customColor: false });
        setIsAddingTag(false);
        fetchTags();
        toast.success('Tag added');
      } else {
        const errData = await res.json().catch(() => ({}));
        toast.error(errData.error || 'Failed to add tag');
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to add tag');
    }
  };

  const handleDeleteTag = (id) => {
    showConfirm("Delete Tag", "Are you sure you want to delete this tag? It will be removed from all associated records.", async () => {
      try {
        const token = await getAuthToken();
        const res = await fetch(`/api/tags?id=${id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          fetchTags();
          toast.success('Tag deleted');
        } else {
          const errData = await res.json().catch(() => ({}));
          toast.error(errData.error || 'Failed to delete tag');
        }
      } catch (err) {
        console.error(err);
        toast.error('Failed to delete tag');
      }
    });
  };

  const handleToggleTagStatus = async (tagId, currentStatus) => {
    // Optimistic UI update
    setTags(prev => prev.map(t => t.id === tagId ? { ...t, isActive: !currentStatus } : t));

    try {
      const token = await getAuthToken();
      const res = await fetch('/api/tags', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ id: tagId, isActive: !currentStatus })
      });
      if (!res.ok) {
        setTags(prev => prev.map(t => t.id === tagId ? { ...t, isActive: currentStatus } : t));
        alert("Failed to update tag status");
      }
    } catch (err) {
      console.error(err);
      setTags(prev => prev.map(t => t.id === tagId ? { ...t, isActive: currentStatus } : t));
    }
  };

  const handleSaveProfile = async () => {

    if (!selectedProfile?.name?.trim()) {
      toast.error("Profile Name is mandatory.");
      return;
    }
    try {
      const token = await getAuthToken();
      const method = selectedProfile.id ? 'PUT' : 'POST';
      const url = selectedProfile.id ? `/api/profiles?id=${selectedProfile.id}` : '/api/profiles';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(selectedProfile)
      });

      if (res.ok) {
        setIsProfileModalOpen(false);
        fetchProfiles();
      } else {
        const data = await res.json();
        alert(data.error || "Failed to save profile");
      }
    } catch (err) {
      console.error("Failed to save profile:", err);
    }
  };

  const [deleteProfileModal, setDeleteProfileModal] = useState({
    isOpen: false,
    profile: null,
    targetProfileId: '',
    isDeleting: false,
    error: ''
  });

  const handleDeleteProfile = (id) => {
    const profileObj = profiles.find(p => p.id === id) || { id, name: 'this profile' };
    const eligibleTargets = profiles.filter(
      p => p.id !== id && !p.canAccessSettings && p.name?.toLowerCase() !== 'superadmin'
    );
    setDeleteProfileModal({
      isOpen: true,
      profile: profileObj,
      targetProfileId: '',
      isDeleting: false,
      error: ''
    });
  };

  const confirmDeleteProfile = async () => {
    if (!deleteProfileModal.profile?.id) return;
    if (!deleteProfileModal.targetProfileId) {
      setDeleteProfileModal(prev => ({ ...prev, error: 'Please select a target access level first.' }));
      return;
    }
    setDeleteProfileModal(prev => ({ ...prev, isDeleting: true, error: '' }));
    try {
      const token = await getAuthToken();
      const targetQuery = deleteProfileModal.targetProfileId
        ? `&targetProfileId=${encodeURIComponent(deleteProfileModal.targetProfileId)}`
        : '';
      const res = await fetch(`/api/profiles?id=${deleteProfileModal.profile.id}${targetQuery}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' });
        fetchProfiles();
      } else {
        const data = await res.json();
        setDeleteProfileModal(prev => ({ ...prev, isDeleting: false, error: data.error || 'Failed to delete profile' }));
      }
    } catch (err) {
      console.error(err);
      setDeleteProfileModal(prev => ({ ...prev, isDeleting: false, error: 'An error occurred while deleting profile' }));
    }
  };

  const [stageOrderBackup, setStageOrderBackup] = useState(null);

  const handleDragEnd = (result) => {
    if (!result.destination || result.source.index === result.destination.index) return;

    if (!stageOrderBackup) {
      setStageOrderBackup(blueprint.stages);
    }

    const items = Array.from(blueprint.stages);
    const [reorderedItem] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, reorderedItem);

    const updatedItems = items.map((stage, index) => ({
      ...stage,
      orderIndex: index
    }));

    setBlueprint({ ...blueprint, stages: updatedItems });
  };

  const handleSaveStageOrder = async () => {
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/stages/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          updates: (blueprint?.stages || []).map(s => ({ id: s.id, orderIndex: s.orderIndex }))
        })
      });
      if (res.ok) {
        setStageOrderBackup(null);
        toast.success('Stage order saved');
      } else {
        toast.error('Failed to save stage order');
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to save stage order');
    }
  };

  const handleDiscardStageOrder = () => {
    if (stageOrderBackup) {
      setBlueprint(prev => ({ ...prev, stages: stageOrderBackup }));
      setStageOrderBackup(null);
    }
  };

  // --- Rule Handlers ---
  const openRuleModal = (existingRule = null) => {
    setActiveRuleTab('before');
    setIsAddMenuOpen(false);
    if (existingRule) {
      setSelectedRule({
        id: existingRule.id,
        name: existingRule.name,
        toStageId: existingRule.toStageId,
        fromStageIds: existingRule.fromStages?.map(s => s.id) || [],
        isGlobal: existingRule.isGlobal,
        requiredFields: existingRule.requiredFields || [],
        necessaryFields: existingRule.necessaryFields || [],
        visibleFields: existingRule.visibleFields || [],
        executionCriteria: existingRule.executionCriteria || { type: 'all', conditions: [] },
        customMessage: existingRule.customMessage || "",
        hasCustomMessage: !!existingRule.customMessage,
        checklists: existingRule.checklists || [],
        afterActions: existingRule.afterActions || { emails: [], calls: [], fieldUpdates: [], createRecords: [], webhooks: [], customActions: [], tags: [] }
      });
    } else {
      setSelectedRule({
        id: null,
        name: "",
        toStageId: "",
        fromStageIds: [],
        isGlobal: false,
        requiredFields: [],
        necessaryFields: [],
        visibleFields: [],
        executionCriteria: { type: 'all', conditions: [] },
        customMessage: "",
        hasCustomMessage: false,
        checklists: [],
        afterActions: { emails: [], calls: [], fieldUpdates: [], createRecords: [], webhooks: [], customActions: [], tags: [] }
      });
    }
  };

  const handleSaveRule = async () => {
    if (!selectedRule.name || !selectedRule.toStageId) {
      alert("Button Name and Destination Stage are required");
      return;
    }

    try {
      const token = await getAuthToken();
      if (selectedRule.id) {
        await fetch(`/api/transitions?id=${selectedRule.id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      }

      const res = await fetch('/api/transitions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          blueprintId: blueprint.id,
          name: selectedRule.name,
          toStageId: selectedRule.toStageId,
          fromStageIds: selectedRule.fromStageIds,
          isGlobal: selectedRule.isGlobal,
          visibleFields: selectedRule.visibleFields,
          requiredFields: selectedRule.requiredFields,
          necessaryFields: selectedRule.necessaryFields,
          executionCriteria: selectedRule.executionCriteria,
          customMessage: selectedRule.hasCustomMessage ? selectedRule.customMessage : null,
          checklists: selectedRule.checklists,
          afterActions: selectedRule.afterActions
        })
      });

      if (res.ok) {
        setSelectedRule(null);
        fetchBlueprint();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteRule = () => {
    if (!selectedRule.id) return;
    showConfirm("Delete Rule", "Are you sure you want to remove this rule?", async () => {
      try {
        const token = await getAuthToken();
        const res = await fetch(`/api/transitions?id=${selectedRule.id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          setSelectedRule(null);
          fetchBlueprint();
        }
      } catch (err) {
        console.error(err);
      }
    });
  };

  const toggleArrayItem = (array, item) => {
    if (array.includes(item)) return array.filter(i => i !== item);
    return [...array, item];
  };

  const handleToggleModule = async (moduleName) => {
    const isCurrentlyActive = activeModules.includes(moduleName);
    const newActiveModules = isCurrentlyActive
      ? activeModules.filter(m => m !== moduleName)
      : [...activeModules, moduleName];

    // Optimistic UI Update
    setActiveModules(newActiveModules);

    try {
      const token = await getAuthToken();
      const res = await fetch('/api/settings/modules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ activeModules: newActiveModules })
      });
      if (!res.ok) {
        // Revert on failure
        setActiveModules(activeModules);
        alert("Failed to update module settings.");
      } else {
        // Force reload to update Sidebar globally
        try { localStorage.removeItem('mooncliq_bootstrap_cache'); } catch (e) { }
        window.location.reload();
      }
    } catch (err) {
      console.error(err);
      setActiveModules(activeModules);
    }
  };

  const handleToggleCustomModule = async (customModuleId, currentStatus) => {
    // Optimistic Update
    setCustomModules(prev => prev.map(m => m.id === customModuleId ? { ...m, isActive: !currentStatus } : m));

    try {
      const token = await getAuthToken();
      const res = await fetch('/api/custom-modules/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ customModuleId, isActive: !currentStatus })
      });
      if (!res.ok) {
        // Revert
        setCustomModules(prev => prev.map(m => m.id === customModuleId ? { ...m, isActive: currentStatus } : m));
        alert("Failed to update custom module status.");
      } else {
        try { localStorage.removeItem('mooncliq_bootstrap_cache'); } catch (e) { }
        window.location.reload();
      }
    } catch (err) {
      console.error(err);
      setCustomModules(prev => prev.map(m => m.id === customModuleId ? { ...m, isActive: currentStatus } : m));
    }
  };



  const renderModuleSelector = () => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
      <span style={{ fontSize: '0.875rem', fontWeight: 500, color: '#64748b' }}>Configure Module:</span>
      <select
        value={selectedModule}
        onChange={(e) => setSelectedModule(e.target.value)}
        style={{
          padding: '0.5rem 1rem',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          backgroundColor: 'white',
          fontWeight: 600,
          color: 'var(--primary)',
          fontSize: '1rem',
          cursor: 'pointer',
          outline: 'none'
        }}
      >
        <option value="Lead">Lead</option>
        <option value="Deal">Deal</option>
        <option value="Account">Account</option>
        <option value="Product">Product</option>
        <option value="Task">Task</option>
        {/* Custom Modules ko dropdown me dikhane ka loop */}
        {customModules.map((mod) => (
          <option key={mod.id} value={mod.id}>
            {mod.name}
          </option>
        ))}

      </select>
    </div>
  );

  return (
    <>

      <main className="dashboard-main" style={{ height: '100vh', overflowY: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <header className="dashboard-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem 2rem', background: '#ffffff', borderBottom: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: '#eff6ff', color: '#3b82f6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Settings size={20} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>Settings Hub</h1>
            </div>
          </div>

          {/* 🚀 Return to Dashboard Button */}
          <button
            onClick={() => router.push('/dashboard')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '0.55rem 1.1rem',
              borderRadius: '8px',
              background: '#ffffff',
              color: '#0f172a',
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: 'pointer',
              boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
              transition: 'all 0.15s ease'
            }}
            onMouseEnter={e => {
              e.currentTarget.style.backgroundColor = '#f8fafc';
              e.currentTarget.style.borderColor = '#94a3b8';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.backgroundColor = '#ffffff';
              e.currentTarget.style.borderColor = '#cbd5e1';
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
            <span>Return to Dashboard</span>
          </button>
        </header>


        <div className="module-content" style={{ padding: currentView === 'hub' ? '1.5rem 2rem' : '0', maxWidth: '100%', overflowY: currentView === 'hub' ? 'auto' : 'hidden', flex: 1, display: 'flex' }}>
          {isLoading ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <GlobalLoader />
            </div>
          ) : !blueprint || blueprint.error ? (
            <div style={{ padding: '2rem' }}>Failed to load blueprint: {blueprint?.error || "Unknown error"}</div>
          ) : currentView === 'hub' ? (
            <div style={{ maxWidth: '1400px', margin: '0 auto', width: '100%' }}>
              {/* Clean Enterprise Subheader & Search */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2rem', gap: '1.5rem', flexWrap: 'wrap' }}>
                <div>
                  <h2 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', margin: '0 0 0.35rem 0' }}>Settings</h2>
                  <p style={{ margin: 0, fontSize: '0.9rem', color: '#64748b' }}>Configure customization, workflow automation, and organization access.</p>
                </div>
                <div style={{ position: 'relative', minWidth: '320px' }}>
                  <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                  <input
                    type="text"
                    placeholder="Search settings..."
                    value={hubSearchQuery}
                    onChange={(e) => setHubSearchQuery(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.6rem 1rem 0.6rem 2.4rem',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.875rem',
                      color: '#0f172a',
                      background: '#ffffff',
                      outline: 'none',
                      transition: 'all 0.15s'
                    }}
                    onFocus={e => e.target.style.borderColor = '#3b82f6'}
                    onBlur={e => e.target.style.borderColor = '#cbd5e1'}
                  />
                </div>
              </div>

              {/* Categorized Clean Hub Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1.5rem' }}>

                {/* Section 1: Customization & UI */}
                {(!hubSearchQuery || ['layout', 'form', 'custom', 'modules', 'tags', 'blueprint', 'stages', 'process', 'flow'].some(k => k.includes(hubSearchQuery.toLowerCase()))) && (
                  <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', padding: '1.5rem', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f1f5f9' }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Sliders size={18} />
                      </div>
                      <div>
                        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>Customization & UI</h3>
                        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Form fields, module layouts & tags</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <button
                        onClick={() => { setActiveFeature('layout-builder'); setCurrentView('module-list'); }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#2563eb'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>Form Layout Builder</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>

                      <button
                        onClick={() => { setActiveFeature(null); setCurrentView('custom-modules'); }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#2563eb'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>Custom Modules</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>

                      <button
                        onClick={() => { setActiveFeature('tags'); setCurrentView('tags'); }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#2563eb'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>Manage Tags</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>

                      <button
                        onClick={() => { setActiveFeature('blueprint'); setCurrentView('blueprint-list'); }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#2563eb'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>Stages &amp; Process Flow</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Section 2: Automation & Logic */}
                {(!hubSearchQuery || ['webhook', 'script', 'task', 'automation', 'automations', 'cron', 'rules', 'reminders'].some(k => k.includes(hubSearchQuery.toLowerCase()))) && (
                  <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', padding: '1.5rem', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f1f5f9' }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: '#f5f3ff', color: '#7c3aed', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Code2 size={18} />
                      </div>
                      <div>
                        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>Automation & Logic</h3>
                        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Auto actions &amp; scheduled reminders</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <button
                        onClick={() => setCurrentView('workflows')}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#7c3aed'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>Automations</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>

                      <button
                        onClick={() => setCurrentView('client-scripts')}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#7c3aed'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>Form Rules</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>

                      <button
                        onClick={() => setCurrentView('task-automation')}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#7c3aed'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>Task Reminders &amp; Auto-Actions</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Section 3: Users & Access Control */}
                {(!hubSearchQuery || ['role', 'profile', 'user', 'team', 'invite', 'rbac', 'access', 'org', 'members'].some(k => k.includes(hubSearchQuery.toLowerCase()))) && (
                  <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', padding: '1.5rem', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f1f5f9' }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: '#ecfdf5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Users size={18} />
                      </div>
                      <div>
                        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>Users & Control</h3>
                        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Roles, permissions & team invites</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <button
                        onClick={() => setCurrentView('profiles')}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#059669'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>Access Levels &amp; Team Structure</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>

                      <button
                        onClick={() => setCurrentView('users')}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#059669'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>Team Members</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>

                      <button
                        onClick={() => setCurrentView('profile-settings')}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#059669'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>Organization Profile</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Section 4: WhatsApp & Routing */}
                {(!hubSearchQuery || ['billing', 'wallet', 'api', 'whatsapp', 'payment', 'chat', 'assignment', 'routing', 'sla', 'round robin'].some(k => k.includes(hubSearchQuery.toLowerCase()))) && (
                  <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', padding: '1.5rem', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f1f5f9' }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: '#fffbeb', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <CreditCard size={18} />
                      </div>
                      <div>
                        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>WhatsApp &amp; Billing</h3>
                        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Balance, WhatsApp connection &amp; chat assignment</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <button
                        onClick={() => setCurrentView('billing')}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#d97706'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>Wallet &amp; Message Credits</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>
                      <button
                        onClick={() => setCurrentView('chat-routing')}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#d97706'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>Chat Assignment</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>

                      <button
                        onClick={() => router.push('/settings/whatsapp')}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#d97706'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>WhatsApp API Setup</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>

                      <button
                        onClick={() => { setActiveFeature(null); setCurrentView('whatsapp-templates'); }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#d97706'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>WhatsApp Templates</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>
                    </div>
                  </div>
                )}

                {(!hubSearchQuery || ['notification', 'notifications', 'alert', 'alerts', 'whatsapp'].some(k => k.includes(hubSearchQuery.toLowerCase()))) && (
                  <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', padding: '1.5rem', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f1f5f9' }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: '#eff6ff', color: '#2ceb25ff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Bell size={18} />
                      </div>
                      <div>
                        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>Notifications</h3>
                        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>In-app &amp; WhatsApp alert rules</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <button
                        onClick={() => setCurrentView('alerts')}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.65rem 0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '0.9rem', borderRadius: '6px', fontWeight: 500, transition: 'all 0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.color = '#54f32cff'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                      >
                        <span>Alerts</span>
                        <ChevronRight size={15} color="#94a3b8" />
                      </button>
                    </div>
                  </div>
                )}

              </div>
            </div>
          ) : (
            <div style={{ flex: 1, display: 'flex', height: '100%', overflow: 'hidden', background: '#f8fafc' }}>
              {/* Sleek Settings Navigation Sidebar (260px) */}
              <aside style={{
                width: '260px',
                flexShrink: 0,
                background: '#ffffff',
                borderRight: '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                height: '100%'
              }}>
                {/* Back to Hub Header */}
                <div style={{ padding: '1rem', borderBottom: '1px solid #f1f5f9' }}>
                  <button
                    onClick={() => {
                      if (isLayoutDirty) {
                        setShakeTrigger(prev => prev + 1);
                        return;
                      }
                      setCurrentView('hub');
                      setActiveFeature(null);
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      background: '#f8fafc',
                      color: '#475569',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      transition: 'all 0.15s'
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = '#eff6ff';
                      e.currentTarget.style.borderColor = '#bfdbfe';
                      e.currentTarget.style.color = '#2563eb';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = '#f8fafc';
                      e.currentTarget.style.borderColor = '#e2e8f0';
                      e.currentTarget.style.color = '#475569';
                    }}
                  >
                    <ArrowLeft size={16} />
                    <span>All Settings Hub</span>
                  </button>
                </div>

                {/* Sidebar Navigation Items */}
                <div style={{ flex: 1, overflowY: 'auto', padding: '1rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                  {/* Category 1: Customization */}
                  <div>
                    <div style={{ padding: '0 0.5rem 0.35rem', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Customization
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <button
                        onClick={() => { setActiveFeature('layout-builder'); setCurrentView('module-list'); }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '0.55rem 0.75rem',
                          borderRadius: '6px',
                          border: 'none',
                          fontSize: '0.875rem',
                          fontWeight: (activeFeature === 'layout-builder' && ['module-list', 'layout-builder'].includes(currentView)) ? 600 : 500,
                          color: (activeFeature === 'layout-builder' && ['module-list', 'layout-builder'].includes(currentView)) ? '#2563eb' : '#475569',
                          background: (activeFeature === 'layout-builder' && ['module-list', 'layout-builder'].includes(currentView)) ? '#eff6ff' : 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.15s'
                        }}
                      >
                        <Sliders size={16} />
                        <span>Layout Builder</span>
                      </button>

                      <button
                        onClick={() => { setActiveFeature(null); setCurrentView('custom-modules'); }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '0.55rem 0.75rem',
                          borderRadius: '6px',
                          border: 'none',
                          fontSize: '0.875rem',
                          fontWeight: currentView === 'custom-modules' ? 600 : 500,
                          color: currentView === 'custom-modules' ? '#2563eb' : '#475569',
                          background: currentView === 'custom-modules' ? '#eff6ff' : 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.15s'
                        }}
                      >
                        <Box size={16} />
                        <span>Custom Modules</span>
                      </button>

                      <button
                        onClick={() => { setActiveFeature('tags'); setCurrentView('tags'); }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '0.55rem 0.75rem',
                          borderRadius: '6px',
                          border: 'none',
                          fontSize: '0.875rem',
                          fontWeight: (activeFeature === 'tags' || currentView === 'tags') ? 600 : 500,
                          color: (activeFeature === 'tags' || currentView === 'tags') ? '#2563eb' : '#475569',
                          background: (activeFeature === 'tags' || currentView === 'tags') ? '#eff6ff' : 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.15s'
                        }}
                      >
                        <Tags size={16} />
                        <span>Manage Tags</span>
                      </button>

                      <button
                        onClick={() => { setActiveFeature('blueprint'); setCurrentView('blueprint-list'); }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '0.55rem 0.75rem',
                          borderRadius: '6px',
                          border: 'none',
                          fontSize: '0.875rem',
                          fontWeight: ['blueprint', 'blueprint-list'].includes(currentView) ? 600 : 500,
                          color: ['blueprint', 'blueprint-list'].includes(currentView) ? '#2563eb' : '#475569',
                          background: ['blueprint', 'blueprint-list'].includes(currentView) ? '#eff6ff' : 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.15s'
                        }}
                      >
                        <Layers size={16} />
                        <span>Stages &amp; Process Flow</span>
                      </button>
                    </div>
                  </div>

                  {/* Category 2: Automation */}
                  <div>
                    <div style={{ padding: '0 0.5rem 0.35rem', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Automation
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <button
                        onClick={() => setCurrentView('workflows')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '0.55rem 0.75rem',
                          borderRadius: '6px',
                          border: 'none',
                          fontSize: '0.875rem',
                          fontWeight: currentView === 'workflows' ? 600 : 500,
                          color: currentView === 'workflows' ? '#7c3aed' : '#475569',
                          background: currentView === 'workflows' ? '#f5f3ff' : 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.15s'
                        }}
                      >
                        <Zap size={16} />
                        <span>Automations</span>
                      </button>

                      <button
                        onClick={() => setCurrentView('client-scripts')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '0.55rem 0.75rem',
                          borderRadius: '6px',
                          border: 'none',
                          fontSize: '0.875rem',
                          fontWeight: currentView === 'client-scripts' ? 600 : 500,
                          color: currentView === 'client-scripts' ? '#7c3aed' : '#475569',
                          background: currentView === 'client-scripts' ? '#f5f3ff' : 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.15s'
                        }}
                      >
                        <Code2 size={16} />
                        <span>Form Rules</span>
                      </button>

                      <button
                        onClick={() => setCurrentView('task-automation')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '0.55rem 0.75rem',
                          borderRadius: '6px',
                          border: 'none',
                          fontSize: '0.875rem',
                          fontWeight: currentView === 'task-automation' ? 600 : 500,
                          color: currentView === 'task-automation' ? '#7c3aed' : '#475569',
                          background: currentView === 'task-automation' ? '#f5f3ff' : 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.15s'
                        }}
                      >
                        <ClipboardList size={16} />
                        <span>Task Reminders &amp; Auto-Actions</span>
                      </button>
                    </div>
                  </div>

                  {/* Category 3: Access & Control */}
                  <div>
                    <div style={{ padding: '0 0.5rem 0.35rem', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Access & Control
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <button
                        onClick={() => setCurrentView('profiles')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '0.55rem 0.75rem',
                          borderRadius: '6px',
                          border: 'none',
                          fontSize: '0.875rem',
                          fontWeight: currentView === 'profiles' ? 600 : 500,
                          color: currentView === 'profiles' ? '#059669' : '#475569',
                          background: currentView === 'profiles' ? '#ecfdf5' : 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.15s'
                        }}
                      >
                        <ShieldCheck size={16} />
                        <span>Access Levels &amp; Team Structure</span>
                      </button>

                      <button
                        onClick={() => setCurrentView('users')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '0.55rem 0.75rem',
                          borderRadius: '6px',
                          border: 'none',
                          fontSize: '0.875rem',
                          fontWeight: currentView === 'users' ? 600 : 500,
                          color: currentView === 'users' ? '#059669' : '#475569',
                          background: currentView === 'users' ? '#ecfdf5' : 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.15s'
                        }}
                      >
                        <Users size={16} />
                        <span>Team Members</span>
                      </button>

                      <button
                        onClick={() => setCurrentView('profile-settings')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '0.55rem 0.75rem',
                          borderRadius: '6px',
                          border: 'none',
                          fontSize: '0.875rem',
                          fontWeight: currentView === 'profile-settings' ? 600 : 500,
                          color: currentView === 'profile-settings' ? '#059669' : '#475569',
                          background: currentView === 'profile-settings' ? '#ecfdf5' : 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.15s'
                        }}
                      >
                        <Settings size={16} />
                        <span>Organization Profile</span>
                      </button>
                      {/* Category 4: WhatsApp & Routing */}
                      <div>
                        <div style={{ padding: '0 0.5rem 0.35rem', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          WhatsApp & Routing
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <button
                            onClick={() => setCurrentView('billing')}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              padding: '0.55rem 0.75rem',
                              borderRadius: '6px',
                              border: 'none',
                              fontSize: '0.875rem',
                              fontWeight: currentView === 'billing' ? 600 : 500,
                              color: currentView === 'billing' ? '#d97706' : '#475569',
                              background: currentView === 'billing' ? '#fffbeb' : 'transparent',
                              cursor: 'pointer',
                              textAlign: 'left',
                              transition: 'all 0.15s'
                            }}
                          >
                            <CreditCard size={16} />
                            <span>Wallet &amp; Message Credits</span>
                          </button>
                          <button
                            onClick={() => setCurrentView('chat-routing')}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              padding: '0.55rem 0.75rem',
                              borderRadius: '6px',
                              border: 'none',
                              fontSize: '0.875rem',
                              fontWeight: currentView === 'chat-routing' ? 600 : 500,
                              color: currentView === 'chat-routing' ? '#d97706' : '#475569',
                              background: currentView === 'chat-routing' ? '#fffbeb' : 'transparent',
                              cursor: 'pointer',
                              textAlign: 'left',
                              transition: 'all 0.15s'
                            }}
                          >
                            <GitBranch size={16} />
                            <span>Chat Assignment</span>
                          </button>
                          <button
                            onClick={() => { setActiveFeature(null); setCurrentView('whatsapp-templates'); }}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              padding: '0.55rem 0.75rem',
                              borderRadius: '6px',
                              border: 'none',
                              fontSize: '0.875rem',
                              fontWeight: currentView === 'whatsapp-templates' ? 600 : 500,
                              color: currentView === 'whatsapp-templates' ? '#d97706' : '#475569',
                              background: currentView === 'whatsapp-templates' ? '#fffbeb' : 'transparent',
                              cursor: 'pointer',
                              textAlign: 'left',
                              transition: 'all 0.15s'
                            }}
                          >
                            <FileText size={16} />
                            <span>WhatsApp Templates</span>
                          </button>
                          <button
                            onClick={() => router.push('/settings/whatsapp')}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              padding: '0.55rem 0.75rem',
                              borderRadius: '6px',
                              border: 'none',
                              fontSize: '0.875rem',
                              fontWeight: 500,
                              color: '#475569',
                              background: 'transparent',
                              cursor: 'pointer',
                              textAlign: 'left',
                              transition: 'all 0.15s'
                            }}
                            onMouseEnter={e => {
                              e.currentTarget.style.backgroundColor = '#fffbeb';
                              e.currentTarget.style.color = '#d97706';
                            }}
                            onMouseLeave={e => {
                              e.currentTarget.style.backgroundColor = 'transparent';
                              e.currentTarget.style.color = '#475569';
                            }}
                          >
                            <MessageSquare size={16} />
                            <span>WhatsApp API Setup</span>
                          </button>
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#94a3b8', padding: '0.25rem 0.75rem', marginBottom: '0.25rem' }}>
                          Notifications
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <button
                            onClick={() => setCurrentView('alerts')}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              padding: '0.55rem 0.75rem',
                              borderRadius: '6px',
                              border: 'none',
                              fontSize: '0.875rem',
                              fontWeight: currentView === 'alerts' ? 600 : 500,
                              color: currentView === 'alerts' ? '#25eb2cff' : '#475569',
                              background: currentView === 'alerts' ? '#eff6ff' : 'transparent',
                              cursor: 'pointer',
                              textAlign: 'left',
                              transition: 'all 0.15s'
                            }}
                          >
                            <Bell size={16} />
                            <span>Alerts</span>
                          </button>
                        </div>
                      </div>

                    </div>
                  </div>
                </div>
              </aside>

              {/* Main Content Workspace Canvas */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
                {/* Content Header Bar with Breadcrumb */}
                <div style={{
                  height: '56px',
                  background: '#ffffff',
                  borderBottom: '1px solid #e2e8f0',
                  padding: '0 1.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexShrink: 0
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.875rem' }}>
                    <span style={{ color: '#64748b' }}>Settings</span>
                    <span style={{ color: '#cbd5e1' }}>/</span>
                    <span style={{ color: '#0f172a', fontWeight: 600 }}>
                      {currentView === 'module-list' && (
                        activeFeature === 'layout-builder' ? 'Form Layout Builder' :
                          activeFeature === 'tags' ? 'Manage Tags' :
                            activeFeature === 'blueprint' ? 'Blueprint Engine' :
                              'Select Module'
                      )}
                      {currentView === 'blueprint' && `Blueprint: ${customModules.find(m => m.id === selectedModule)?.name || selectedModule}`}
                      {currentView === 'blueprint-list' && "Blueprints"}
                      {currentView === 'fields' && "Modules and Fields"}
                      {currentView === 'tags' && `Tag Definitions: ${selectedModule}`}
                      {currentView === 'users' && "Users & Invitations"}
                      {currentView === 'workflows' && "Webhook Engine"}
                      {currentView === 'client-scripts' && "Custom Scripts"}
                      {currentView === 'task-automation' && "Task Automation"}
                      {currentView === 'layout-builder' && `Layout Builder: ${selectedModule}`}
                      {currentView === 'billing' && "Billing & Wallet"}
                      {currentView === 'alerts' && "Notifications & Alerts"}
                      {currentView === 'chat-routing' && "Chat Routing"}
                      {currentView === 'custom-modules' && "Custom Modules"}
                      {currentView === 'profile-settings' && "Organization Profile"}
                      {currentView === 'profiles' && "Roles & Profiles"}
                    </span>
                  </div>

                  {/* Contextual back button if inside deep sub-view */}
                  {['layout-builder', 'blueprint'].includes(currentView) && (
                    <button
                      onClick={() => {
                        if (isLayoutDirty) {
                          setShakeTrigger(prev => prev + 1);
                          return;
                        }
                        if (currentView === 'layout-builder') {
                          setCurrentView('module-list');
                        } else if (currentView === 'blueprint') {
                          setCurrentView('blueprint-list');
                        }
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '0.4rem 0.8rem',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        color: '#475569',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      <ArrowLeft size={14} />
                      <span>Back to {currentView === 'blueprint' ? 'Blueprints' : 'Modules'}</span>
                    </button>
                  )}
                </div>

                {/* Sub-view Content Body */}
                <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem 2rem', background: '#f8fafc' }}>


                  {/* ================= MODULE TOGGLES VIEW ================= */}
                  {currentView === 'module-toggles' && (
                    <div style={{ padding: '2rem', maxWidth: '800px', margin: '0 auto' }}>
                      <div style={{ marginBottom: '2rem' }}>
                        <h2 style={{ fontSize: '1.5rem', fontWeight: 600, color: '#0f172a', marginBottom: '0.5rem' }}>Modules & Features</h2>
                        <p style={{ color: '#64748b' }}>Turn on/off specific CRM modules for your organization. Data is preserved even if disabled.</p>
                      </div>

                      <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden', marginBottom: '2rem' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                          <thead style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                            <tr>
                              <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>System Module</th>
                              <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600, width: '150px', textAlign: 'right' }}>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {['Lead', 'Deal', 'Account', 'Task', 'Products'].map((mod, idx, arr) => {
                              const isActive = activeModules.includes(mod);
                              return (
                                <tr key={mod} style={{ borderBottom: idx === arr.length - 1 ? 'none' : '1px solid #e2e8f0', transition: 'background-color 0.2s' }} onMouseEnter={e => e.currentTarget.style.backgroundColor = '#f8fafc'} onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}>
                                  <td style={{ padding: '1rem', color: '#0f172a', fontWeight: 600 }}>{mod}</td>
                                  <td style={{ padding: '1rem', textAlign: 'right' }}>
                                    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', cursor: 'pointer' }}>
                                      <input type="checkbox" style={{ display: 'none' }} checked={isActive} onChange={() => handleToggleModule(mod)} />
                                      <span style={{ marginRight: '0.5rem', fontSize: '0.85rem', color: isActive ? '#10b981' : '#94a3b8', fontWeight: 500 }}>{isActive ? 'Active' : 'Disabled'}</span>
                                      <div style={{ position: 'relative', width: '36px', height: '20px', backgroundColor: isActive ? '#10b981' : '#e2e8f0', borderRadius: '10px', transition: 'background-color 0.2s' }}>
                                        <div style={{ position: 'absolute', top: '2px', left: isActive ? '18px' : '2px', width: '16px', height: '16px', backgroundColor: 'white', borderRadius: '50%', transition: 'all 0.2s', boxShadow: '0 1px 2px rgba(0,0,0,0.1)' }}></div>
                                      </div>
                                    </label>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {customModules.length > 0 && (
                        <>
                          <div style={{ marginBottom: '1rem' }}>
                            <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#0f172a' }}>Custom Modules</h2>
                          </div>
                          <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                              <thead style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                                <tr>
                                  <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Module Name</th>
                                  <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600, width: '150px', textAlign: 'right' }}>Status</th>
                                </tr>
                              </thead>
                              <tbody>
                                {customModules.map((mod, idx, arr) => {
                                  const isActive = mod.isActive;
                                  return (
                                    <tr key={mod.id} style={{ borderBottom: idx === arr.length - 1 ? 'none' : '1px solid #e2e8f0', transition: 'background-color 0.2s' }} onMouseEnter={e => e.currentTarget.style.backgroundColor = '#f8fafc'} onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}>
                                      <td style={{ padding: '1rem', color: '#0f172a', fontWeight: 600 }}>{mod.name}</td>
                                      <td style={{ padding: '1rem', textAlign: 'right' }}>
                                        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', cursor: 'pointer' }}>
                                          <input type="checkbox" style={{ display: 'none' }} checked={isActive} onChange={() => handleToggleCustomModule(mod.id, isActive)} />
                                          <span style={{ marginRight: '0.5rem', fontSize: '0.85rem', color: isActive ? '#10b981' : '#94a3b8', fontWeight: 500 }}>{isActive ? 'Active' : 'Disabled'}</span>
                                          <div style={{ position: 'relative', width: '36px', height: '20px', backgroundColor: isActive ? '#10b981' : '#e2e8f0', borderRadius: '10px', transition: 'background-color 0.2s' }}>
                                            <div style={{ position: 'absolute', top: '2px', left: isActive ? '18px' : '2px', width: '16px', height: '16px', backgroundColor: 'white', borderRadius: '50%', transition: 'all 0.2s', boxShadow: '0 1px 2px rgba(0,0,0,0.1)' }}></div>
                                          </div>
                                        </label>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                          {deleteProfileModal.isOpen && (() => {
                            const eligibleTargets = profiles.filter(
                              p => p.id !== deleteProfileModal.profile?.id && !p.canAccessSettings && p.name?.toLowerCase() !== 'superadmin'
                            );
                            return (
                              <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(2px)' }}>
                                <div style={{ background: 'white', borderRadius: '12px', width: '100%', maxWidth: '440px', padding: '1.5rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', border: '1px solid #e2e8f0' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                                    <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>Delete Profile</h3>
                                    <button
                                      onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                      style={{ background: 'none', border: 'none', fontSize: '1.1rem', cursor: 'pointer', color: '#64748b' }}
                                    >
                                      ✕
                                    </button>
                                  </div>
                                  <p style={{ margin: '0 0 1rem 0', fontSize: '0.9rem', color: '#475569' }}>
                                    Are you sure you want to delete <strong>{deleteProfileModal.profile?.name}</strong>?
                                  </p>

                                  {eligibleTargets.length === 0 ? (
                                    <div style={{ padding: '0.75rem', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                      No other non-SuperAdmin profile is available to reassign users. Please create another profile first.
                                    </div>
                                  ) : (
                                    <div style={{ marginBottom: '1rem' }}>
                                      <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '0.4rem' }}>
                                        Reassign existing users to:
                                      </label>
                                      <select
                                        value={deleteProfileModal.targetProfileId}
                                        onChange={(e) => setDeleteProfileModal(prev => ({ ...prev, targetProfileId: e.target.value }))}
                                        style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', color: '#0f172a', background: 'white' }}
                                      >
                                        {eligibleTargets.map(p => (
                                          <option key={p.id} value={p.id}>{p.name}</option>
                                        ))}
                                      </select>
                                    </div>
                                  )}

                                  {deleteProfileModal.error && (
                                    <div style={{ padding: '0.6rem 0.75rem', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                      {deleteProfileModal.error}
                                    </div>
                                  )}

                                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                                    <button
                                      onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                      style={{ padding: '0.5rem 1rem', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', cursor: 'pointer', color: '#334155', fontWeight: 500 }}
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      onClick={confirmDeleteProfile}
                                      disabled={deleteProfileModal.isDeleting || eligibleTargets.length === 0}
                                      style={{
                                        padding: '0.5rem 1rem',
                                        background: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? '#fca5a5' : '#dc2626',
                                        border: 'none',
                                        borderRadius: '6px',
                                        cursor: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? 'not-allowed' : 'pointer',
                                        color: 'white',
                                        fontWeight: 600
                                      }}
                                    >
                                      {deleteProfileModal.isDeleting ? 'Deleting...' : 'Delete & Reassign'}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}

                        </>
                      )}
                    </div>
                  )}

                  {/* ================= CUSTOM MODULES VIEW ================= */}
                  {currentView === 'custom-modules' && (
                    <div style={{ padding: '2rem', maxWidth: '800px', margin: '0 auto' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
                        <h2 style={{ fontSize: '1.5rem', fontWeight: 600, color: '#0f172a' }}>Custom Modules</h2>
                        <button
                          onClick={() => setShowCustomModuleModal(true)}
                          style={{ backgroundColor: '#0f172a', color: 'white', padding: '0.5rem 1rem', borderRadius: '6px', border: 'none', cursor: 'pointer' }}
                        >
                          + Create Module
                        </button>
                      </div>

                      {/* List of existing custom modules */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        {customModules.length === 0 ? (
                          <p style={{ color: '#64748b' }}>No custom modules yet. Create one to get started!</p>
                        ) : (
                          <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                              <thead style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                                <tr>
                                  <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Module Name</th>
                                  <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Last Modified</th>
                                  <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Status</th>
                                  <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600, textAlign: 'right' }}>Action</th>
                                </tr>
                              </thead>
                              <tbody>
                                {customModules.map((mod, idx) => {
                                  const IconComponent = ICON_MAP[mod.icon] || ICON_MAP['Box'];
                                  return (
                                    <tr key={mod.id} style={{ borderBottom: idx === customModules.length - 1 ? 'none' : '1px solid #e2e8f0', transition: 'background-color 0.2s' }} onMouseEnter={e => e.currentTarget.style.backgroundColor = '#f8fafc'} onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}>
                                      <td style={{ padding: '1rem', color: '#0f172a', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                        <div style={{ background: '#e0e7ff', color: '#4f46e5', padding: '0.35rem', borderRadius: '6px' }}>
                                          <IconComponent size={16} strokeWidth={2} />
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                                          <span>{mod.name}</span>
                                          <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 400 }}>Singular: {mod.singularName}</span>
                                        </div>
                                      </td>
                                      <td style={{ padding: '1rem', color: '#475569', fontSize: '0.9rem' }}>
                                        {mod.updatedAt ? new Date(mod.updatedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                                      </td>
                                      <td style={{ padding: '1rem' }}>
                                        <label
                                          onClick={() => handleToggleCustomModule(mod.id, mod.isActive !== false)}
                                          style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}
                                        >
                                          <div style={{ position: 'relative', width: '36px', height: '20px', backgroundColor: mod.isActive !== false ? '#10b981' : '#cbd5e1', borderRadius: '10px' }}>
                                            <div style={{ position: 'absolute', top: '2px', left: mod.isActive !== false ? '18px' : '2px', width: '16px', height: '16px', backgroundColor: 'white', borderRadius: '50%', transition: 'all 0.2s' }}></div>
                                          </div>
                                          <span style={{ marginLeft: '0.5rem', fontSize: '0.85rem', color: '#475569', fontWeight: 500 }}>{mod.isActive !== false ? 'Active' : 'Inactive'}</span>
                                        </label>
                                      </td>
                                      <td style={{ padding: '1rem', textAlign: 'right' }}>
                                        <button
                                          onClick={() => {
                                            setNewCustomModule({ id: mod.id, name: mod.name, icon: mod.icon });
                                            setShowCustomModuleModal(true);
                                          }}
                                          style={{ padding: '0.4rem 0.8rem', backgroundColor: 'transparent', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer', marginRight: '0.5rem', fontSize: '0.85rem', color: '#0f172a' }}
                                        >
                                          Edit
                                        </button>
                                        <button
                                          onClick={() => { setSelectedModule(mod.id); setCurrentView('blueprint'); }}
                                          style={{ padding: '0.4rem 0.8rem', backgroundColor: '#0f172a', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.85rem', marginRight: '0.5rem' }}
                                        >
                                          Edit Layout
                                        </button>
                                        <button
                                          onClick={() => {
                                            showConfirm(
                                              `Delete "${mod.name}"`,
                                              'All records in this module will be permanently deleted. Continue?',
                                              async () => {
                                                try {
                                                  const token = await getAuthToken();
                                                  const res = await fetch(`/api/custom-modules?id=${mod.id}`, {
                                                    method: 'DELETE',
                                                    headers: { Authorization: `Bearer ${token}` }
                                                  });
                                                  if (res.ok) {
                                                    setCustomModules(prev => prev.filter(m => m.id !== mod.id));
                                                    try { localStorage.removeItem('mooncliq_bootstrap_cache'); } catch { }
                                                    toast.success(`"${mod.name}" deleted`);
                                                  } else {
                                                    const err = await res.json().catch(() => ({}));
                                                    toast.error(err.error || 'Failed to delete module');
                                                  }
                                                } catch {
                                                  toast.error('Failed to delete module');
                                                }
                                              }
                                            );
                                          }}
                                          style={{ padding: '0.4rem 0.8rem', backgroundColor: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', borderRadius: '4px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 500 }}
                                        >
                                          Delete
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>

                      {/* CREATE MODULE MODAL */}
                      {showCustomModuleModal && (
                        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
                          <div style={{ backgroundColor: 'white', padding: '2rem', borderRadius: '12px', width: '400px' }}>
                            <h3 style={{ marginBottom: '1rem' }}>Create New Module</h3>

                            <label style={{ display: 'block', marginBottom: '0.5rem' }}>Module Name (e.g. Properties)</label>
                            <input
                              type="text"
                              value={newCustomModule.name}
                              onChange={(e) => setNewCustomModule({ ...newCustomModule, name: e.target.value })}
                              style={{ width: '100%', padding: '0.5rem', marginBottom: '1rem', border: '1px solid #ccc', borderRadius: '4px' }}
                            />

                            <label style={{ display: 'block', marginBottom: '0.5rem', marginTop: '1rem' }}>Select Icon</label>
                            <div style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(6, 1fr)', // 1 row me 6 icons dikhenge
                              gap: '0.5rem',
                              marginBottom: '1.5rem',
                              maxHeight: '160px', // Scrollable box
                              overflowY: 'auto',
                              padding: '0.75rem',
                              border: '1px solid #e2e8f0',
                              borderRadius: '6px',
                              backgroundColor: '#f8fafc'
                            }}>
                              {Object.keys(ICON_MAP).map(iconKey => {
                                const IconComponent = ICON_MAP[iconKey];
                                const isSelected = newCustomModule.icon === iconKey;
                                return (
                                  <div
                                    key={iconKey}
                                    onClick={() => setNewCustomModule({ ...newCustomModule, icon: iconKey })}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      padding: '0.5rem',
                                      cursor: 'pointer',
                                      borderRadius: '6px',
                                      backgroundColor: isSelected ? '#fff' : 'transparent',
                                      border: isSelected ? '2px solid #3b82f6' : '2px solid transparent',
                                      boxShadow: isSelected ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                                      transition: 'all 0.2s'
                                    }}
                                    title={iconKey} // Hover karne par naam dikhega
                                  >
                                    <IconComponent size={22} color={isSelected ? '#3b82f6' : '#64748b'} strokeWidth={isSelected ? 2.5 : 2} />
                                  </div>
                                );
                              })}
                            </div>



                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
                              <button onClick={() => {
                                setShowCustomModuleModal(false);
                                setNewCustomModule({ id: null, name: '', icon: 'Box' });
                              }} style={{ padding: '0.5rem 1rem', background: 'none', border: 'none', cursor: 'pointer' }}>Cancel</button>
                              <button
                                onClick={async () => {
                                  const token = await getAuthToken();
                                  const method = newCustomModule.id ? 'PUT' : 'POST';

                                  const res = await fetch('/api/custom-modules', {
                                    method: method,
                                    headers: {
                                      'Content-Type': 'application/json',
                                      'Authorization': `Bearer ${token}`
                                    },
                                    body: JSON.stringify({
                                      id: newCustomModule.id,
                                      name: newCustomModule.name,
                                      singularName: newCustomModule.name,
                                      icon: newCustomModule.icon
                                    })
                                  });

                                  if (res.ok) {
                                    const savedMod = await res.json();
                                    if (newCustomModule.id) {
                                      // Update list if edited
                                      setCustomModules(customModules.map(m => m.id === savedMod.id ? savedMod : m));
                                    } else {
                                      // Add to list if new
                                      setCustomModules([savedMod, ...customModules]);
                                    }
                                    setShowCustomModuleModal(false);
                                    setNewCustomModule({ id: null, name: '', icon: 'Box' });
                                    try { localStorage.removeItem('mooncliq_bootstrap_cache'); } catch (e) { }
                                  }
                                }}
                                style={{ padding: '0.5rem 1rem', backgroundColor: '#0f172a', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}


                  {/* MODULE LIST TAB */}
                  {currentView === 'module-list' && (
                    <div>
                      <p style={{ color: '#475569', marginBottom: '1.5rem', fontSize: '0.95rem' }}>Select a module to customize its form layout.</p>

                      <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                          <thead style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                            <tr>
                              <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Module Name</th>
                              <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Last Modified</th>
                              <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Status</th>
                              <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600, textAlign: 'right' }}>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {[
                              { id: 'Lead', name: 'Lead', isCustom: false },
                              { id: 'Deal', name: 'Deal', isCustom: false },
                              { id: 'Account', name: 'Account', isCustom: false },
                              { id: 'Product', name: 'Product', isCustom: false },
                              { id: 'Task', name: 'Task', isCustom: false },
                              ...customModules.map(m => ({ id: m.id, name: m.name, isCustom: true, isActive: m.isActive }))
                            ].map((mod, idx, arr) => {
                              const isModActive = mod.isCustom
                                ? mod.isActive !== false
                                : activeModules.includes(mod.id === 'Product' ? 'Products' : mod.id);

                              return (
                                <tr key={mod.id} style={{ borderBottom: idx === arr.length - 1 ? 'none' : '1px solid #e2e8f0', transition: 'background-color 0.2s' }} onMouseEnter={e => e.currentTarget.style.backgroundColor = '#f8fafc'} onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}>
                                  <td style={{ padding: '1rem', color: '#0f172a', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <div style={{ background: '#eff6ff', color: '#2563eb', padding: '0.4rem', borderRadius: '6px' }}>
                                      <Layers size={16} />
                                    </div>
                                    <div>
                                      <div>{mod.name}</div>
                                      {mod.isCustom && <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 500 }}>Custom Module</span>}
                                    </div>
                                  </td>
                                  <td style={{ padding: '1rem', color: '#475569', fontSize: '0.875rem' }}>Configured</td>
                                  <td style={{ padding: '1rem' }}>
                                    <label style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer', gap: '8px' }}>
                                      <input
                                        type="checkbox"
                                        style={{ display: 'none' }}
                                        checked={isModActive}
                                        onChange={() => {
                                          if (mod.isCustom) {
                                            handleToggleCustomModule(mod.id, isModActive);
                                          } else {
                                            handleToggleModule(mod.id === 'Product' ? 'Products' : mod.id);
                                          }
                                        }}
                                      />
                                      <div style={{ position: 'relative', width: '36px', height: '20px', backgroundColor: isModActive ? '#10b981' : '#cbd5e1', borderRadius: '10px', transition: 'background-color 0.2s' }}>
                                        <div style={{ position: 'absolute', top: '2px', left: isModActive ? '18px' : '2px', width: '16px', height: '16px', backgroundColor: 'white', borderRadius: '50%', transition: 'all 0.2s', boxShadow: '0 1px 2px rgba(0,0,0,0.1)' }}></div>
                                      </div>
                                      <span style={{ fontSize: '0.85rem', color: isModActive ? '#10b981' : '#94a3b8', fontWeight: 600 }}>
                                        {isModActive ? 'Active' : 'Disabled'}
                                      </span>
                                    </label>
                                  </td>
                                  <td style={{ padding: '1rem', textAlign: 'right' }}>
                                    <button
                                      onClick={() => { setSelectedModule(mod.id); setCurrentView(activeFeature); }}
                                      style={{ padding: '0.45rem 1rem', backgroundColor: '#ffffff', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)', transition: 'all 0.15s' }}
                                      onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f8fafc'; e.currentTarget.style.borderColor = '#94a3b8'; }}
                                      onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#ffffff'; e.currentTarget.style.borderColor = '#cbd5e1'; }}
                                    >
                                      Customize
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}

                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* BLUEPRINT LIST TAB (NEW UI) */}
                  {currentView === 'blueprint-list' && (
                    <div>
                      {/* Top Action Bar */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                        <div style={{ position: 'relative', width: '300px' }}>
                          <svg style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                          <input type="text" placeholder="Search" value={blueprintSearch} onChange={(e) => setBlueprintSearch(e.target.value)} style={{ width: '100%', padding: '0.5rem 1rem 0.5rem 2rem', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '0.9rem', outline: 'none' }} />
                        </div>
                        <div style={{ display: 'flex', gap: '1rem' }}>
                          <button onClick={() => {
                            const leadBlueprints = allBlueprintsList.filter(bp => bp.moduleType === 'Lead').sort((a, b) => (a.executionOrder || 0) - (b.executionOrder || 0));
                            setReorderModal({ isOpen: true, module: 'Lead', blueprints: leadBlueprints });
                          }} style={{ padding: '0.5rem 1rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', color: '#475569', borderRadius: '6px', cursor: 'pointer', fontWeight: 500, fontSize: '0.9rem' }} onMouseEnter={e => e.target.style.backgroundColor = '#f1f5f9'} onMouseLeave={e => e.target.style.backgroundColor = '#f8fafc'}>Reorder Blueprints</button>

                          <button onClick={() => setCreateBlueprintModal({ isOpen: true, name: '', module: 'Lead', targetField: 'Lead Status' })} style={{ padding: '0.5rem 1rem', backgroundColor: '#4f46e5', border: 'none', color: 'white', borderRadius: '6px', cursor: 'pointer', fontWeight: 500, fontSize: '0.9rem' }} onMouseEnter={e => e.target.style.backgroundColor = '#4338ca'} onMouseLeave={e => e.target.style.backgroundColor = '#4f46e5'}>+ Create Blueprint</button>
                        </div>
                      </div>

                      {/* Table */}
                      <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden', backgroundColor: 'white' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                          <thead style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                            <tr>
                              <th style={{ padding: '1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Blueprint Name</th>
                              <th style={{ padding: '1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Modules </th>
                              <th style={{ padding: '1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Field</th>
                              <th style={{ padding: '1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Last Modified</th>
                              <th style={{ padding: '1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600, textAlign: 'left' }}>Status </th>
                            </tr>
                          </thead>
                          <tbody>
                            {allBlueprintsList
                              .filter(bp => blueprintSearch.length >= 3 ?
                                (bp.name.toLowerCase().includes(blueprintSearch.toLowerCase()) || bp.moduleType.toLowerCase().includes(blueprintSearch.toLowerCase())) : true)
                              .map((bp) => (
                                <tr key={bp.id} style={{ borderBottom: '1px solid #e2e8f0', transition: 'background-color 0.2s' }} onMouseEnter={e => e.currentTarget.style.backgroundColor = '#f8fafc'} onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}>
                                  {/* 1. Clickable Name (Jispar click karke canvas khulega) */}
                                  <td
                                    style={{ padding: '1rem', color: '#4f46e5', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer', textDecoration: 'underline' }}
                                    onClick={() => { setSelectedModule(bp.moduleType); fetchBlueprint(bp.moduleType); setCurrentView('blueprint'); }}
                                  >
                                    {bp.name}
                                  </td>

                                  <td style={{ padding: '1rem', color: '#64748b', fontSize: '0.9rem' }}>{customModules.find(m => m.id === bp.moduleType)?.name || bp.moduleType}</td>

                                  <td style={{ padding: '1rem', color: '#64748b', fontSize: '0.9rem' }}>{bp.targetField || 'N/A'}</td>

                                  <td style={{ padding: '1rem', color: '#64748b', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    {(() => {
                                      const modName = bp.lastModifiedBy || 'System';
                                      const initials = modName.slice(0, 2).toUpperCase();
                                      return (
                                        <>
                                          <div style={{ width: '24px', height: '24px', backgroundColor: '#e2e8f0', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.65rem', fontWeight: 'bold', color: '#475569' }}>{initials}</div>
                                          <span>{modName}</span>
                                        </>
                                      );
                                    })()}
                                  </td>

                                  {/* 2. Green Toggle Switch (Active/Inactive ke liye) aur "Edit Flow" button delete ho gaya */}
                                  <td style={{ padding: '1rem', textAlign: 'left' }}>
                                    <label style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
                                      <input
                                        type="checkbox"
                                        style={{ display: 'none' }}
                                        checked={bp.isActive}
                                        onChange={async () => {
                                          try {
                                            const token = await getAuthToken();
                                            const res = await fetch('/api/blueprint', {
                                              method: 'PUT',
                                              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                                              body: JSON.stringify({ id: bp.id, isActive: !bp.isActive })
                                            });
                                            if (res.ok) fetchBlueprintsList();
                                          } catch (error) { console.error(error); }
                                        }}
                                      />
                                      <div style={{ position: 'relative', width: '36px', height: '20px', backgroundColor: bp.isActive ? '#10b981' : '#cbd5e1', borderRadius: '10px', transition: 'background-color 0.2s' }}>
                                        <div style={{ position: 'absolute', top: '2px', left: bp.isActive ? '18px' : '2px', width: '16px', height: '16px', backgroundColor: 'white', borderRadius: '50%', transition: 'all 0.2s' }}></div>
                                      </div>
                                    </label>
                                    <button
                                      type="button"
                                      title="Delete blueprint"
                                      onClick={() => {
                                        showConfirm(
                                          `Delete "${bp.name}"`,
                                          'Are you sure you want to delete this blueprint? This cannot be undone.',
                                          async () => {
                                            try {
                                              const token = await getAuthToken();
                                              const res = await fetch(`/api/blueprint?id=${bp.id}`, {
                                                method: 'DELETE',
                                                headers: { 'Authorization': `Bearer ${token}` }
                                              });
                                              if (res.ok) {
                                                toast.success('Blueprint deleted');
                                                fetchBlueprintsList();
                                              } else {
                                                const err = await res.json().catch(() => ({}));
                                                toast.error(err.error || 'Failed to delete blueprint');
                                              }
                                            } catch {
                                              toast.error('Failed to delete blueprint');
                                            }
                                          }
                                        );
                                      }}
                                      style={{ marginLeft: '0.75rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '6px', borderRadius: '6px', background: '#fef2f2', border: '1px solid #fecaca', color: '#ef4444', cursor: 'pointer', verticalAlign: 'middle' }}
                                    >
                                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6" /></svg>
                                    </button>
                                  </td>

                                </tr>
                              ))}
                          </tbody>

                        </table>
                      </div>
                    </div>
                  )}


                  {/* WORKFLOWS TAB */}
                  {currentView === 'workflows' && (
                    <WorkflowBuilder />
                  )}

                  {/* CLIENT SCRIPTS TAB */}
                  {currentView === 'client-scripts' && (
                    <ClientScriptBuilder />
                  )}

                  {/* TASK AUTOMATION TAB */}
                  {currentView === 'task-automation' && (
                    <TaskAutomationBuilder />
                  )}

                  {/* USERS TAB */}
                  {currentView === 'users' && (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
                        <div>
                          <h2 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '0.25rem' }}>Users in Organization</h2>
                          <p className="text-muted" style={{ margin: 0, fontSize: '0.9rem' }}>Manage active members, roles and organization ownership.</p>
                        </div>
                        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                          <button
                            type="button"
                            onClick={() => setTransferModal(prev => ({ ...prev, isOpen: true }))}
                            style={{
                              padding: '0.5rem 1rem',
                              background: '#f8fafc',
                              color: '#4338ca',
                              border: '1px solid #c7d2fe',
                              borderRadius: '6px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.45rem',
                              fontSize: '0.85rem'
                            }}
                          >
                            👑 Transfer Ownership
                          </button>
                          <button onClick={() => openInviteModal()} style={{ padding: '0.5rem 1rem', background: '#3b82f6', color: 'white', border: 'none', borderRadius: '6px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
                            Invite User
                          </button>
                        </div>
                      </div>

                      <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                          <thead style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                            <tr>
                              <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Team Member</th>
                              <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Role</th>
                              <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Reports To (Manager)</th>
                              <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Security Profile</th>
                              <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Status</th>
                              <th style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: '#64748b', fontWeight: 600, textAlign: 'right' }}>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {/* 1. Asli Active Users Dikhayenge (Including Super Admin) */}
                            {orgUsers.map(user => {
                              const isSuperAdmin = user.profile?.canAccessSettings || ['administrator', 'admin', 'superadmin', 'super admin'].includes(user.profile?.name?.toLowerCase());
                              const managerName = user.reportsTo?.name || user.reportsTo?.nickname || user.reportsTo?.email?.split('@')[0] || (user.reportsTo?.email ? user.reportsTo.email : null);

                              return (
                                <tr key={user.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                                  <td style={{ padding: '1rem', color: '#0f172a', fontWeight: 500 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                      {/* User Avatar Circle */}
                                      <div style={{
                                        width: '36px',
                                        height: '36px',
                                        borderRadius: '50%',
                                        backgroundColor: '#e2e8f0',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        overflow: 'hidden',
                                        flexShrink: 0,
                                        border: '1px solid #cbd5e1'
                                      }}>
                                        {user.avatarUrl ? (
                                          <img src={user.avatarUrl} alt={user.name || 'User'} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                        ) : (
                                          <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#475569' }}>
                                            {(user.name || user.nickname || user.email || 'U').charAt(0).toUpperCase()}
                                          </span>
                                        )}
                                      </div>
                                      {/* User Details */}
                                      <div>
                                        <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                          <span>{user.name || user.nickname || user.email?.split('@')[0]}</span>
                                          {isSuperAdmin && (
                                            <span style={{ fontSize: '0.68rem', backgroundColor: '#e0e7ff', color: '#3730a3', padding: '0.15rem 0.5rem', borderRadius: '12px', fontWeight: 600 }}>
                                              SuperAdmin
                                            </span>
                                          )}
                                        </div>
                                        <div style={{ fontSize: '0.75rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '6px', marginTop: '1px' }}>
                                          {user.nickname && (
                                            <span style={{ color: '#0369a1', fontWeight: 600, background: '#f0f9ff', padding: '1px 5px', borderRadius: '4px', fontSize: '0.72rem' }}>
                                              @{user.nickname}
                                            </span>
                                          )}
                                          <span>{user.email}</span>
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td style={{ padding: '1rem' }}>
                                    <span style={{ backgroundColor: '#f1f5f9', padding: '0.25rem 0.6rem', borderRadius: '4px', fontSize: '0.8rem', color: '#334155', fontWeight: 600 }}>
                                      {user.role || 'Member'}
                                    </span>
                                  </td>
                                  <td style={{ padding: '1rem' }}>
                                    {managerName ? (
                                      <div>
                                        <div style={{ fontSize: '0.85rem', fontWeight: 500, color: '#0f172a' }}>{managerName}</div>
                                        {user.reportsTo?.role && <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{user.reportsTo.role}</div>}
                                      </div>
                                    ) : (
                                      <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>— (Top Level)</span>
                                    )}
                                  </td>
                                  <td style={{ padding: '1rem' }}>
                                    <span style={{ backgroundColor: isSuperAdmin ? '#ecfdf5' : '#f8fafc', border: '1px solid #e2e8f0', padding: '0.25rem 0.5rem', borderRadius: '4px', fontSize: '0.8rem', color: isSuperAdmin ? '#047857' : '#475569', fontWeight: 600 }}>
                                      {user.profile?.name || 'No Role'}
                                    </span>
                                  </td>
                                  <td style={{ padding: '1rem' }}>
                                    <span style={{ color: '#10b981', fontWeight: 600, fontSize: '0.85rem' }}>● Active</span>
                                  </td>
                                  <td style={{ padding: '1rem', textAlign: 'right' }}>
                                    <div style={{ display: 'inline-flex', gap: '0.5rem', alignItems: 'center' }}>
                                      <button
                                        onClick={() => setEditingMember({
                                          id: user.id,
                                          name: user.name || '',
                                          nickname: user.nickname || '',
                                          avatarUrl: user.avatarUrl || '',
                                          role: user.role || '',
                                          reportsToId: user.reportsToId || '',
                                          profileId: user.profileId || '',
                                          whatsappNumber: user.whatsappNumber || '',
                                          whatsappAlertsEnabled: Boolean(user.whatsappAlertsEnabled)
                                        })}
                                        style={{
                                          background: '#ffffff',
                                          border: '1px solid #cbd5e1',
                                          color: '#334155',
                                          padding: '0.25rem 0.65rem',
                                          borderRadius: '4px',
                                          fontSize: '0.8rem',
                                          cursor: 'pointer',
                                          fontWeight: 600
                                        }}
                                      >
                                        Edit
                                      </button>
                                      {!isSuperAdmin && (
                                        <button
                                          onClick={() => handleRevokeAccess(user)}
                                          style={{ background: 'none', border: '1px solid #ef4444', color: '#ef4444', padding: '0.25rem 0.65rem', borderRadius: '4px', fontSize: '0.8rem', cursor: 'pointer', fontWeight: 600 }}
                                        >
                                          Revoke
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}

                            {/* 2. Pending Invites Dikhayenge */}
                            {pendingInvites.map(invite => {
                              const manager = orgUsers.find(u => u.id === invite.reportsToId);
                              const managerLabel = manager?.name || manager?.nickname || manager?.email?.split('@')[0];

                              return (
                                <tr key={invite.id} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fdf8f6' }}>
                                  <td style={{ padding: '1rem', color: '#0f172a', fontWeight: 500 }}>
                                    <div>
                                      <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#0f172a' }}>
                                        {invite.name || invite.email?.split('@')[0]}
                                        <span style={{ marginLeft: '0.4rem', fontSize: '0.75rem', color: '#d97706', fontWeight: 500 }}>(Invited)</span>
                                      </div>
                                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{invite.email}</div>
                                    </div>
                                  </td>
                                  <td style={{ padding: '1rem' }}>
                                    <span style={{ backgroundColor: '#fffbeb', border: '1px solid #fde68a', padding: '0.25rem 0.6rem', borderRadius: '4px', fontSize: '0.8rem', color: '#b45309', fontWeight: 600 }}>
                                      {invite.role || 'Member'}
                                    </span>
                                  </td>
                                  <td style={{ padding: '1rem' }}>
                                    {managerLabel ? (
                                      <span style={{ fontSize: '0.85rem', color: '#0f172a' }}>{managerLabel}</span>
                                    ) : (
                                      <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>— (Top Level)</span>
                                    )}
                                  </td>
                                  <td style={{ padding: '1rem' }}>
                                    <span style={{ backgroundColor: '#f1f5f9', padding: '0.25rem 0.5rem', borderRadius: '4px', fontSize: '0.8rem', color: '#475569', fontWeight: 600 }}>
                                      {invite.profile?.name || 'Pending'}
                                    </span>
                                  </td>
                                  <td style={{ padding: '1rem' }}>
                                    <span style={{ color: '#f59e0b', fontWeight: 600, fontSize: '0.85rem' }}>○ Pending</span>
                                  </td>
                                  <td style={{ padding: '1rem', textAlign: 'right' }}>
                                    <div style={{ display: 'inline-flex', gap: '0.5rem', alignItems: 'center' }}>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const inviteUrl = `${window.location.origin}/invite/${invite.token}`;
                                          navigator.clipboard.writeText(inviteUrl);
                                          alert("Invite link copied to clipboard!\n" + inviteUrl);
                                        }}
                                        style={{
                                          backgroundColor: '#2563eb',
                                          border: 'none',
                                          color: '#ffffff',
                                          padding: '0.25rem 0.75rem',
                                          borderRadius: '4px',
                                          fontSize: '0.8rem',
                                          cursor: 'pointer',
                                          fontWeight: 600
                                        }}
                                      >
                                        Copy Link
                                      </button>

                                      <button
                                        type="button"
                                        onClick={async () => {
                                          if (!window.confirm("Are you sure you want to revoke this pending invite?")) return;
                                          try {
                                            const token = await getAuthToken();
                                            const res = await fetch('/api/invitations/revoke', {
                                              method: 'POST',
                                              headers: {
                                                'Content-Type': 'application/json',
                                                'Authorization': `Bearer ${token}`
                                              },
                                              body: JSON.stringify({ inviteId: invite.id })
                                            });
                                            if (res.ok) {
                                              alert("Pending Invitation Revoked!");
                                              setPendingInvites(prev => prev.filter(i => i.id !== invite.id));
                                            } else {
                                              const errorData = await res.json();
                                              alert(errorData.error || "Failed to revoke invitation");
                                            }
                                          } catch (e) {
                                            alert("Error revoking invite");
                                          }
                                        }}
                                        style={{ background: 'none', border: '1px solid #ef4444', color: '#ef4444', padding: '0.25rem 0.75rem', borderRadius: '4px', fontSize: '0.8rem', cursor: 'pointer', fontWeight: 600 }}
                                      >
                                        Revoke Invite
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}

                            {orgUsers.length === 0 && pendingInvites.length === 0 && (
                              <tr><td colSpan="6" style={{ padding: '1rem', textAlign: 'center', color: '#64748b' }}>No users found.</td></tr>
                            )}
                          </tbody>

                        </table>
                      </div>
                    </div>
                  )}

                  {/* BLUEPRINT TAB */}
                  {currentView === 'blueprint' && (
                    <div>
                      <div style={{ marginBottom: '2rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                          <h2 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Visual Blueprint Canvas</h2>
                          <button className="btn-primary" style={{ padding: '0.4rem 1rem', fontSize: '0.9rem' }} onClick={() => {
                            if (!isAddingStage) {
                              const palette = ['#2563eb', '#d97706', '#059669', '#db2777', '#7c3aed', '#dc2626', '#0891b2', '#4f46e5', '#ea580c', '#0d9488', '#65a30d', '#475569'];
                              const used = new Set((blueprint?.stages || []).map(s => (s.color || '').toLowerCase()));
                              const nextColor = palette.find(c => !used.has(c)) || palette[(blueprint?.stages?.length || 0) % palette.length];
                              setNewStage(prev => ({ ...prev, color: nextColor }));
                            }
                            setIsAddingStage(!isAddingStage);
                          }}>
                            {isAddingStage ? 'Cancel' : '+ Add Stage'}
                          </button>
                        </div>

                        {isAddingStage && (
                          <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
                            <div style={{ background: 'white', borderRadius: '12px', padding: '1.5rem', width: '100%', maxWidth: '400px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
                              <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>Add New Stage</h3>
                              <input
                                autoFocus
                                type="text"
                                maxLength={50}
                                placeholder="Enter stage name"
                                className="form-input bg-white"
                                style={{ width: '100%', marginBottom: '1.25rem' }}
                                value={newStage.name}
                                onChange={e => setNewStage({ ...newStage, name: e.target.value })}
                              />
                              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                                <button
                                  type="button"
                                  onClick={() => { setIsAddingStage(false); setNewStage(prev => ({ ...prev, name: '' })); }}
                                  style={{ padding: '0.5rem 1rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: 'white', color: '#475569', fontWeight: 600, cursor: 'pointer' }}
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  className="btn-primary"
                                  onClick={(e) => {
                                    const trimmed = (newStage.name || '').trim();
                                    if (!trimmed) { toast.error('Stage name cannot be empty.'); return; }
                                    if (trimmed.length > 25) { toast.error('Stage name must be 25 characters or less.'); return; }
                                    const dup = (blueprint?.stages || []).some(s => s.name.toLowerCase() === trimmed.toLowerCase());
                                    if (dup) { toast.error('A stage with this name already exists.'); return; }
                                    handleAddStage(e);
                                  }}
                                >
                                  Save Stage
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        <div style={{ display: 'flex', gap: '1.5rem', width: '100%', height: '550px' }}>
                          {/* LEFTSIDE: CANVAS */}
                          <div style={{ flex: 1, borderRadius: '12px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
                            <ReactFlow
                              nodes={nodes}
                              edges={edges}
                              onNodesChange={onNodesChange}
                              onEdgesChange={onEdgesChange}
                              nodeTypes={nodeTypes}
                              fitView
                              translateExtent={[[-200, -200], [1600, 1000]]}
                              minZoom={0.4}
                              maxZoom={1.5}
                              proOptions={{ hideAttribution: true }}
                              defaultEdgeOptions={{
                                markerEnd: { type: MarkerType.ArrowClosed, color: '#6366f1' },
                                style: { strokeWidth: 2, stroke: '#94a3b8' },
                                labelStyle: { fill: '#1e293b', fontWeight: 500, fontSize: 11 },
                                labelBgStyle: { fill: '#eef2ff', stroke: '#818cf8', strokeWidth: 1.2 },
                                labelBgPadding: [10, 5],
                                labelBgBorderRadius: 10
                              }}
                              onNodeClick={onNodeClick}
                              onEdgeClick={onEdgeClick}
                              onConnect={onConnect}
                            >
                              <Background color="#cbd5e1" gap={16} />
                              <Controls />
                            </ReactFlow>
                          </div>

                          {/* RIGHTSIDE: STAGE MANAGER (default) OR PROPERTIES PANEL */}
                          {!selectedCanvasItem && (
                            <div style={{ width: '350px', backgroundColor: 'white', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '1.25rem', overflowY: 'auto' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', paddingBottom: '0.75rem', borderBottom: '1px solid #e2e8f0' }}>
                                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600, color: '#0f172a' }}>1. Stage Manager</h3>
                              </div>
                              <DragDropContext onDragEnd={handleDragEnd}>
                                <Droppable droppableId="stages">
                                  {(provided) => (
                                    <div {...provided.droppableProps} ref={provided.innerRef}>
                                      {blueprint.stages.map((stage, index) => (
                                        <Draggable key={stage.id} draggableId={stage.id} index={index}>
                                          {(provided) => (
                                            <div
                                              ref={provided.innerRef}
                                              {...provided.draggableProps}
                                              {...provided.dragHandleProps}
                                              style={{
                                                padding: '0.85rem 1rem', border: '1px solid #e2e8f0', borderRadius: '8px',
                                                marginBottom: '0.5rem', background: 'white', display: 'flex',
                                                justifyContent: 'space-between', alignItems: 'center',
                                                ...provided.draggableProps.style
                                              }}
                                            >
                                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', opacity: stage.isActive === false ? 0.5 : 1, flex: 1, minWidth: 0 }}>
                                                <div style={{ cursor: 'grab', color: '#cbd5e1' }}>⋮⋮</div>
                                                <div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: stage.color, flexShrink: 0 }}></div>
                                                {editingStage?.id === stage.id ? (
                                                  <input
                                                    autoFocus
                                                    type="text"
                                                    maxLength={50}
                                                    value={editingStage.name}
                                                    onChange={(e) => setEditingStage({ ...editingStage, name: e.target.value })}
                                                    style={{ fontSize: '0.9rem', fontWeight: 500, padding: '0.2rem 0.5rem', border: '1px solid #6366f1', borderRadius: '6px', outline: 'none', width: '100%' }}
                                                  />
                                                ) : (
                                                  <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{stage.name}</span>
                                                )}
                                              </div>
                                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                                <button
                                                  type="button"
                                                  title="Rename stage"
                                                  onClick={(e) => { e.stopPropagation(); setEditingStage({ id: stage.id, name: stage.name }); }}
                                                  style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '0.85rem', padding: '0.1rem 0.25rem' }}
                                                >
                                                  ✎
                                                </button>
                                                <button
                                                  type="button"
                                                  title={stage.isActive === false ? 'Activate stage' : 'Deactivate stage'}
                                                  onClick={async (e) => {
                                                    e.stopPropagation();
                                                    const nextActive = stage.isActive === false;
                                                    const token = await getAuthToken();
                                                    const res = await fetch('/api/stages', {
                                                      method: 'PATCH',
                                                      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                                                      body: JSON.stringify({ id: stage.id, isActive: nextActive })
                                                    });
                                                    const data = await res.json().catch(() => ({}));
                                                    if (res.status === 409 && data.requiresMove) {
                                                      const activeOthers = (blueprint?.stages || []).filter(s => s.id !== stage.id && s.isActive !== false);
                                                      if (activeOthers.length > 0) {
                                                        setDeactivateStageModal({ stage, moveToStageId: activeOthers[0].id });
                                                      } else {
                                                        toast.error(data.error || 'At least one active stage is required.');
                                                      }
                                                      return;
                                                    }
                                                    if (res.ok) {
                                                      setBlueprint(prev => ({
                                                        ...prev,
                                                        stages: prev.stages.map(s => s.id === stage.id ? { ...s, isActive: nextActive } : s)
                                                      }));
                                                      toast.success(nextActive ? 'Stage activated' : 'Stage deactivated');
                                                    } else {
                                                      toast.error(data.error || 'Failed to update stage');
                                                    }
                                                  }}
                                                  style={{
                                                    width: '32px', height: '18px', borderRadius: '999px', border: 'none', cursor: 'pointer',
                                                    backgroundColor: stage.isActive === false ? '#cbd5e1' : '#10b981',
                                                    position: 'relative', transition: 'background-color 0.2s'
                                                  }}
                                                >
                                                  <span style={{
                                                    position: 'absolute', top: '2px',
                                                    left: stage.isActive === false ? '2px' : '16px',
                                                    width: '14px', height: '14px', borderRadius: '50%', backgroundColor: 'white', transition: 'left 0.2s'
                                                  }} />
                                                </button>
                                                <button onClick={() => handleDeleteStage(stage.id)} style={{ color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer' }}>✕</button>
                                              </div>
                                            </div>
                                          )}
                                        </Draggable>
                                      ))}
                                      {provided.placeholder}
                                    </div>
                                  )}
                                </Droppable>
                              </DragDropContext>
                            </div>
                          )}
                          {selectedCanvasItem && (
                            <div style={{ width: '350px', backgroundColor: 'white', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '1.5rem', overflowY: 'auto' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', paddingBottom: '1rem', borderBottom: '1px solid #e2e8f0' }}>
                                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600, color: '#0f172a' }}>Properties</h3>
                                <button onClick={() => setSelectedCanvasItem(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', fontSize: '1.2rem' }}>✕</button>
                              </div>

                              {selectedCanvasItem.type === 'start' && (
                                <div>
                                  <h4 style={{ color: '#4f46e5', margin: '0 0 0.5rem 0' }}>Entry Criteria</h4>
                                  <p style={{ fontSize: '0.85rem', color: '#64748b', lineHeight: 1.5 }}>
                                    Configure the conditions under which a record enters this blueprint.
                                  </p>
                                  <div style={{ marginTop: '1.5rem', padding: '1rem', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                                    <label className="form-label" style={{ color: '#475569' }}>Apply To:</label>
                                    <select
                                      className="form-input bg-white"
                                      style={{ marginBottom: '1rem' }}
                                      value={entryCriteriaForm.type}
                                      onChange={(e) => setEntryCriteriaForm({ ...entryCriteriaForm, type: e.target.value })}
                                    >
                                      <option value="always">All Records</option>
                                      <option value="conditions">Records matching specific conditions</option>
                                    </select>

                                    {entryCriteriaForm.type === 'conditions' && (
                                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.5rem' }}>
                                        {(entryCriteriaForm.conditions || []).map((cond, idx) => (
                                          <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>

                                            {/* AND/OR Operator (Agar 1 se zyada condition ho) */}
                                            {idx > 0 && (
                                              <div style={{ display: 'flex', justifyContent: 'center', margin: '0.25rem 0' }}>
                                                <select
                                                  className="form-input"
                                                  style={{ width: '80px', padding: '0.2rem 0.5rem', fontSize: '0.75rem', background: '#f1f5f9', border: 'none', borderRadius: '20px', textAlign: 'center', fontWeight: 600, color: '#475569' }}
                                                  value={cond.logical || 'AND'}
                                                  onChange={e => {
                                                    const newConds = [...(entryCriteriaForm.conditions || [])];
                                                    newConds[idx].logical = e.target.value;
                                                    setEntryCriteriaForm({ ...entryCriteriaForm, conditions: newConds });
                                                  }}
                                                >
                                                  <option value="AND">AND</option>
                                                  <option value="OR">OR</option>
                                                </select>
                                              </div>
                                            )}

                                            {/* Condition Card */}
                                            <div style={{ padding: '0.75rem', backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: '0.5rem', position: 'relative' }}>

                                              <button onClick={() => {
                                                const newConds = (entryCriteriaForm.conditions || []).filter((_, i) => i !== idx);
                                                setEntryCriteriaForm({ ...entryCriteriaForm, conditions: newConds });
                                              }} style={{ position: 'absolute', top: '0.5rem', right: '0.5rem', background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '1rem', padding: '0.2rem' }}>✕</button>

                                              <label style={{ fontSize: '0.7rem', fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase' }}>Condition {idx + 1}</label>

                                              <select className="form-input" style={{ width: '90%', fontSize: '0.85rem' }} value={cond.field} onChange={e => {
                                                const newConds = [...(entryCriteriaForm.conditions || [])];
                                                newConds[idx].field = e.target.value;
                                                setEntryCriteriaForm({ ...entryCriteriaForm, conditions: newConds });
                                              }}>
                                                <option value="">Select Field</option>
                                                {[...(blueprint.fields || [])].map(f => (
                                                  <option key={f.name} value={f.name}>{f.label || f.name}</option>
                                                ))}
                                              </select>

                                              <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                <select className="form-input" style={{ flex: '0 0 40%', fontSize: '0.85rem' }} value={cond.operator} onChange={e => {
                                                  const newConds = [...(entryCriteriaForm.conditions || [])];
                                                  newConds[idx].operator = e.target.value;
                                                  setEntryCriteriaForm({ ...entryCriteriaForm, conditions: newConds });
                                                }}>
                                                  <option value="is">is</option>
                                                  <option value="isn't">isn't</option>
                                                  <option value="contains">contains</option>
                                                </select>
                                                <input type="text" className="form-input" style={{ flex: 1, minWidth: 0, fontSize: '0.85rem' }} placeholder="Value" value={cond.value} onChange={e => {
                                                  const newConds = [...(entryCriteriaForm.conditions || [])];
                                                  newConds[idx].value = e.target.value;
                                                  setEntryCriteriaForm({ ...entryCriteriaForm, conditions: newConds });
                                                }} />
                                              </div>
                                            </div>
                                          </div>
                                        ))}

                                        <button onClick={() => {
                                          const newConds = [...(entryCriteriaForm.conditions || []), { field: '', operator: 'is', value: '' }];
                                          setEntryCriteriaForm({ ...entryCriteriaForm, conditions: newConds });
                                        }} style={{ alignSelf: 'flex-start', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', color: 'var(--primary)', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem', padding: '0.4rem 0.85rem' }}>+ Add Condition</button>
                                      </div>
                                    )}

                                    <button
                                      className="btn-primary"
                                      style={{ width: '100%', background: '#4f46e5' }}
                                      disabled={isSavingEntry}
                                      onClick={async () => {
                                        setIsSavingEntry(true);
                                        try {
                                          const res = await fetch('/api/blueprint', {
                                            method: 'PUT',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({
                                              id: blueprint.id,
                                              entryCriteria: entryCriteriaForm
                                            })
                                          });
                                          if (res.ok) {
                                            alert("Entry Criteria Saved!");
                                          }
                                        } catch (err) {
                                          alert("Failed to save entry criteria");
                                        }
                                        setIsSavingEntry(false);
                                      }}
                                    >
                                      {isSavingEntry ? 'Saving...' : 'Save Entry Criteria'}
                                    </button>
                                  </div>
                                </div>
                              )}



                              {selectedCanvasItem.type === 'node' && (
                                <div>
                                  <h4 style={{ margin: '0 0 0.5rem 0', color: '#1e293b' }}>Stage: {selectedCanvasItem.data.data.label}</h4>
                                  <p style={{ fontSize: '0.85rem', color: '#64748b', marginBottom: '1.5rem' }}>View or delete this stage.</p>

                                  <div style={{ padding: '1rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                                    <label className="form-label">Color Theme</label>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.5rem' }}>
                                      <div style={{ width: '24px', height: '24px', borderRadius: '4px', backgroundColor: selectedCanvasItem.data.data.color }}></div>
                                      <span style={{ fontSize: '0.9rem', color: '#64748b', fontWeight: 500 }}>{selectedCanvasItem.data.data.color}</span>
                                    </div>
                                    {!selectedCanvasItem.data.data?.isSystem && (
                                      <button
                                        onClick={() => handleDeleteStage(selectedCanvasItem.data.id)}
                                        style={{ marginTop: '1rem', width: '100%', padding: '0.5rem', background: '#fee2e2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '6px', cursor: 'pointer', fontWeight: 500 }}
                                      >
                                        Delete Stage
                                      </button>
                                    )}

                                    {selectedCanvasItem.data.data?.isSystem && (
                                      <p style={{ marginTop: '1rem', color: '#94a3b8', fontSize: '0.8rem', textAlign: 'center', fontStyle: 'italic', padding: '0.5rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                                        🔒 System stages cannot be deleted.
                                      </p>
                                    )}

                                  </div>
                                </div>
                              )}


                              {selectedCanvasItem.type === 'edge' && (
                                <div>
                                  <h4 style={{ margin: '0 0 0.5rem 0', color: '#1e293b' }}>Rule: {selectedCanvasItem.data.label}</h4>
                                  <p style={{ fontSize: '0.85rem', color: '#64748b' }}>Configure transition field updates here.</p>
                                  <button
                                    className="btn-primary"
                                    style={{ width: '100%', marginTop: '1rem' }}
                                    onClick={() => {
                                      // Rule ID ke base par database wali details nikal rahe hain
                                      const existingRule = blueprint.transitions.find(t => t.id === selectedCanvasItem.data.data.ruleId);
                                      if (existingRule) openRuleModal(existingRule);
                                    }}
                                  >
                                    Edit Rule Settings
                                  </button>
                                </div>
                              )}


                              {selectedCanvasItem.type === 'new_edge' && (
                                <div>
                                  <h4 style={{ margin: '0 0 0.5rem 0', color: '#1e293b' }}>Create New Rule</h4>
                                  <p style={{ fontSize: '0.85rem', color: '#64748b' }}>Connect these stages logically.</p>
                                  <button
                                    className="btn-primary"
                                    style={{ width: '100%', marginTop: '1rem' }}
                                    onClick={() => {
                                      openRuleModal();
                                      // Set a slight timeout to ensure state is set by openRuleModal first
                                      setTimeout(() => {
                                        setSelectedRule(prev => ({
                                          ...prev,
                                          fromStageIds: [selectedCanvasItem.data.source],
                                          toStageId: selectedCanvasItem.data.target
                                        }));
                                      }, 0);
                                    }}
                                  >
                                    Configure New Rule
                                  </button>
                                </div>
                              )}

                            </div>
                          )}
                        </div>

                      </div>


                      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '2rem' }}>

                        {/* RULES MANAGER */}
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                            <h3 style={{ fontSize: '1.125rem', fontWeight: 600 }}>2. Rules Manager</h3>
                          </div>


                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                            {blueprint.transitions.length === 0 && <p style={{ color: '#64748b', fontSize: '0.875rem' }}>No transition rules created.</p>}
                            {blueprint.transitions.map(t => {
                              const destStage = blueprint.stages.find(s => s.id === t.toStageId);
                              return (
                                <div
                                  key={t.id}
                                  onClick={() => openRuleModal(t)}
                                  style={{ padding: '1rem', background: 'white', border: '1px solid #e2e8f0', borderRadius: '8px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                                >
                                  <div>
                                    <div style={{ fontWeight: 600, color: 'var(--primary)', marginBottom: '0.25rem' }}>{t.name}</div>
                                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                                      {t.isGlobal ? "From Any Stage" : `From ${t.fromStages?.length || 0} Stage(s)`} ➔ To {destStage?.name || "Unknown"}
                                    </div>
                                  </div>
                                  <div style={{ color: '#cbd5e1' }}>➔</div>
                                </div>
                              )
                            })}
                          </div>
                        </div>

                      </div>
                    </div>
                  )}

                  {/* LAYOUT BUILDER TAB */}
                  {currentView === 'layout-builder' && (
                    <LayoutBuilder selectedModule={selectedModule} onDirtyChange={setIsLayoutDirty} shakeTrigger={shakeTrigger} />
                  )}

                  {/* FIELDS TAB */}
                  {currentView === 'fields' && (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                        <h2 style={{ fontSize: '1.25rem', fontWeight: 600 }}>{selectedModule} Fields</h2>
                        <button className="btn-primary" onClick={() => setIsAddingField(!isAddingField)}>
                          {isAddingField ? 'Cancel' : '+ Add Field'}
                        </button>
                      </div>

                      {isAddingField && (
                        <form onSubmit={handleAddField} style={{ padding: '1.5rem', backgroundColor: '#f8fafc', borderRadius: '8px', marginBottom: '1.5rem', border: '1px solid #e2e8f0' }}>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                            <div>
                              <label className="form-label">Field Label (e.g. Lead Source)</label>
                              <input required type="text" className="form-input bg-white" value={newField.label} onChange={e => setNewField({ ...newField, label: e.target.value })} />
                            </div>
                            <div>
                              <label className="form-label">Field Type</label>
                              <select className="form-input bg-white" value={newField.type} onChange={e => setNewField({ ...newField, type: e.target.value })}>
                                <option value="text">Short Text</option>
                                <option value="textarea">Long Text (Text area)</option>
                                <option value="address">Address Block</option>
                                <option value="number">Number</option>
                                <option value="decimal">Decimal (Float)</option>
                                <option value="currency">Currency</option>
                                <option value="email">Email Address</option>
                                <option value="phone">Phone Number</option>
                                <option value="url">Website URL</option>
                                <option value="date">Date</option>
                                <option value="datetime">Date & Time</option>
                                <option value="image">Image Upload</option>
                                <option value="file">File Upload (PDF, Docs)</option>
                                <option value="user">User / Owner</option>
                                <option value="checkbox">Checkbox (True/False)</option>
                                <option value="decision">Decision Box (Toggle)</option>
                                <option value="select">Dropdown (Select)</option>
                                <option value="formula">Formula (Calculation)</option>
                                <option value="radio">Radio Buttons</option>
                                <option value="autonumber">Auto-Number</option>
                                <option value="barcode">QR / Barcode Scanner</option>
                                <option value="audio">Audio / Voice Note</option>
                                <option value="lookup">Lookup (Relationship)</option>
                                <option value="subform">Subform</option>
                              </select>

                            </div>
                            {(newField.type === 'select' || newField.type === 'radio') && (
                              <div style={{ gridColumn: '1 / -1' }}>
                                <label className="form-label">{newField.type === 'radio' ? 'Radio Options' : 'Dropdown Options'} (Comma Separated)</label>
                                <input
                                  required
                                  type="text"
                                  className="form-input bg-white"
                                  placeholder="e.g. Enterprise, Mid-Market, Startup"
                                  value={newField.options || ''}
                                  onChange={e => setNewField({ ...newField, options: e.target.value })}
                                />
                              </div>
                            )}

                            {newField.type === 'lookup' && (
                              <div style={{ gridColumn: '1 / -1', padding: '1.5rem', border: '1px solid #cbd5e1', borderRadius: '8px', backgroundColor: '#f1f5f9', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                                <h4 style={{ fontWeight: 600, fontSize: '1rem', color: '#334155', margin: 0 }}>Advanced Lookup Configuration</h4>

                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                  <div>
                                    <label className="form-label">Target Module (Which module to link to?)</label>
                                    <select className="form-input bg-white" value={newField.targetModule || 'Account'} onChange={e => setNewField({ ...newField, targetModule: e.target.value })}>
                                      {['Lead', 'Deal', 'Account', 'Product', 'Task'].map(m => (
                                        <option key={m} value={m}>{m}</option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="form-label">Public Read/Write</label>
                                    <div style={{ display: 'flex', alignItems: 'center', height: '42px', gap: '0.5rem' }}>
                                      <input type="checkbox" checked={newField.isPublic !== false} onChange={e => setNewField({ ...newField, isPublic: e.target.checked })} style={{ width: '1.25rem', height: '1.25rem' }} />
                                      <span style={{ fontSize: '0.875rem', color: '#475569' }}>Allow all users to view/select</span>
                                    </div>
                                  </div>
                                </div>

                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                  <div>
                                    <label className="form-label">Bi-Directional Related List</label>
                                    <div style={{ display: 'flex', alignItems: 'center', height: '42px', gap: '0.5rem' }}>
                                      <input type="checkbox" checked={newField.isBiDirectional || false} onChange={e => setNewField({ ...newField, isBiDirectional: e.target.checked })} style={{ width: '1.25rem', height: '1.25rem' }} />
                                      <span style={{ fontSize: '0.875rem', color: '#475569' }}>Show on Target Module</span>
                                    </div>
                                  </div>
                                  {newField.isBiDirectional && (
                                    <div>
                                      <label className="form-label">Related List Title</label>
                                      <input required type="text" className="form-input bg-white" placeholder="e.g. Associated Deals" value={newField.relatedListLabel || ''} onChange={e => setNewField({ ...newField, relatedListLabel: e.target.value })} />
                                    </div>
                                  )}
                                </div>

                                {/* NEW: Filter Builder */}
                                <div>
                                  <label className="form-label">Filter Lookup Records (Optional)</label>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                    {(newField.filters || []).map((filter, idx) => (
                                      <div key={idx} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                                        {/* Target Module Field Dropdown */}
                                        <select className="form-input bg-white" style={{ flex: 1 }} value={filter.field || ''} onChange={e => {
                                          const f = [...(newField.filters || [])];
                                          f[idx].field = e.target.value;
                                          setNewField({ ...newField, filters: f });
                                        }}>
                                          <option value="" disabled>Select Target Field...</option>
                                          <optgroup label="Standard Fields">
                                            {getNativeFields(newField.targetModule).map(tf => (
                                              <option key={tf.name} value={tf.name}>{tf.label}</option>
                                            ))}
                                          </optgroup>
                                          <optgroup label="Custom Fields">
                                            {(targetBlueprint?.fields || []).map(tf => (
                                              <option key={tf.name} value={tf.name}>{tf.label}</option>
                                            ))}
                                          </optgroup>
                                        </select>

                                        {/* Operator Dropdown */}
                                        <select className="form-input bg-white" style={{ width: '130px' }} value={filter.operator || 'is'} onChange={e => {
                                          const f = [...(newField.filters || [])];
                                          f[idx].operator = e.target.value;
                                          setNewField({ ...newField, filters: f });
                                        }}>
                                          <option value="is">Is</option>
                                          <option value="is_not">Isn't</option>
                                          <option value="contains">Contains</option>
                                          <option value="does_not_contain">Doesn't Contain</option>
                                          <option value="starts_with">Starts With</option>
                                          <option value="ends_with">Ends With</option>
                                        </select>

                                        {/* Match Type Dropdown */}
                                        <select className="form-input bg-white" style={{ width: '100px' }} value={filter.matchType || 'value'} onChange={e => {
                                          const f = [...(newField.filters || [])];
                                          f[idx].matchType = e.target.value;
                                          f[idx].value = ''; // Reset value when switching type
                                          setNewField({ ...newField, filters: f });
                                        }}>
                                          <option value="value">Value</option>
                                          <option value="field">Field</option>
                                        </select>

                                        {/* Value Input OR Current Module Field Dropdown */}
                                        {filter.matchType === 'field' ? (
                                          <select className="form-input bg-white" style={{ flex: 1 }} value={filter.value || ''} onChange={e => {
                                            const f = [...(newField.filters || [])];
                                            f[idx].value = e.target.value;
                                            setNewField({ ...newField, filters: f });
                                          }}>
                                            <option value="" disabled>Select Current Field...</option>
                                            <optgroup label="Standard Fields">
                                              {getNativeFields(selectedModule).map(cf => (
                                                <option key={cf.name} value={cf.name}>{cf.label}</option>
                                              ))}
                                            </optgroup>
                                            <optgroup label="Custom Fields">
                                              {(blueprint?.fields || []).map(cf => (
                                                <option key={cf.name} value={cf.name}>{cf.label}</option>
                                              ))}
                                            </optgroup>
                                          </select>
                                        ) : (
                                          <input type="text" className="form-input bg-white" style={{ flex: 1 }} placeholder="Value (e.g. Active)" value={filter.value || ''} onChange={e => {
                                            const f = [...(newField.filters || [])];
                                            f[idx].value = e.target.value;
                                            setNewField({ ...newField, filters: f });
                                          }} />
                                        )}

                                        <button type="button" onClick={() => {
                                          const f = [...(newField.filters || [])];
                                          f.splice(idx, 1);
                                          setNewField({ ...newField, filters: f });
                                        }} style={{ color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2rem', padding: '0 0.5rem' }}>✕</button>
                                      </div>
                                    ))}
                                    <button type="button" onClick={() => {
                                      const f = [...(newField.filters || [])];
                                      f.push({ field: '', operator: 'is', matchType: 'value', value: '' });
                                      setNewField({ ...newField, filters: f });
                                    }} style={{ fontSize: '0.85rem', color: 'var(--primary)', fontWeight: 500, background: 'none', border: 'none', cursor: 'pointer', alignSelf: 'flex-start', marginTop: '0.25rem' }}>
                                      + Add Filter Rule
                                    </button>
                                  </div>
                                </div>

                                {/* NEW: Mappings Builder */}
                                <div>
                                  <label className="form-label">Auto-Fill Mappings</label>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                    {(newField.mappings || []).map((mapping, idx) => (
                                      <div key={idx} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                                        <select className="form-input bg-white" style={{ flex: 1 }} value={mapping.sourceField || ''} onChange={e => {
                                          const m = [...(newField.mappings || [])];
                                          m[idx].sourceField = e.target.value;
                                          setNewField({ ...newField, mappings: m });
                                        }}>
                                          <option value="" disabled>Select Target Module Field...</option>
                                          <optgroup label="Standard Fields">
                                            {getNativeFields(newField.targetModule).map(tf => (
                                              <option key={tf.name} value={tf.name}>{tf.label}</option>
                                            ))}
                                          </optgroup>
                                          <optgroup label="Custom Fields">
                                            {(targetBlueprint?.fields || []).map(tf => (
                                              <option key={tf.name} value={tf.name}>{tf.label}</option>
                                            ))}
                                          </optgroup>
                                        </select>
                                        <span style={{ color: '#64748b', fontSize: '1.2rem' }}>➔</span>
                                        <select className="form-input bg-white" style={{ flex: 1 }} value={mapping.targetField || ''} onChange={e => {
                                          const m = [...(newField.mappings || [])];
                                          m[idx].targetField = e.target.value;
                                          setNewField({ ...newField, mappings: m });
                                        }}>
                                          <option value="" disabled>Select Current Module Field...</option>
                                          <optgroup label="Standard Fields">
                                            {getNativeFields(selectedModule).map(cf => (
                                              <option key={cf.name} value={cf.name}>{cf.label}</option>
                                            ))}
                                          </optgroup>
                                          <optgroup label="Custom Fields">
                                            {(blueprint?.fields || []).map(cf => (
                                              <option key={cf.name} value={cf.name}>{cf.label}</option>
                                            ))}
                                          </optgroup>
                                        </select>
                                        <button type="button" onClick={() => {
                                          const m = [...(newField.mappings || [])];
                                          m.splice(idx, 1);
                                          setNewField({ ...newField, mappings: m });
                                        }} style={{ color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2rem', padding: '0 0.5rem' }}>✕</button>
                                      </div>
                                    ))}
                                    <button type="button" onClick={() => {
                                      const m = [...(newField.mappings || [])];
                                      m.push({ sourceField: '', targetField: '' });
                                      setNewField({ ...newField, mappings: m });
                                    }} style={{ fontSize: '0.85rem', color: 'var(--primary)', fontWeight: 500, background: 'none', border: 'none', cursor: 'pointer', alignSelf: 'flex-start', marginTop: '0.25rem' }}>
                                      + Add Auto-Fill Mapping
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )}

                            {newField.type === 'subform' && (
                              <div style={{ gridColumn: '1 / -1', padding: '1.5rem', border: '1px solid #cbd5e1', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
                                <h4 style={{ fontWeight: 600, fontSize: '1rem', color: '#334155', margin: '0 0 1rem 0' }}>Subform Column Builder</h4>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                  {(newField.subformFields || []).map((col, idx) => (
                                    <div key={idx} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', backgroundColor: 'white', padding: '0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                                      <input
                                        type="text"
                                        className="form-input"
                                        placeholder="Column Label (e.g. Quantity)"
                                        value={col.label || ''}
                                        style={{ flex: 1 }}
                                        onChange={e => {
                                          const sf = [...(newField.subformFields || [])];
                                          sf[idx].label = e.target.value;
                                          // Auto-generate name from label if name is empty
                                          if (!sf[idx].name || sf[idx].name === sf[idx].label.toLowerCase().replace(/ /g, '_').substring(0, sf[idx].label.length - 1)) {
                                            sf[idx].name = e.target.value.toLowerCase().replace(/ /g, '_');
                                          }
                                          setNewField({ ...newField, subformFields: sf });
                                        }}
                                      />
                                      <input
                                        type="text"
                                        className="form-input"
                                        placeholder="API Name (e.g. quantity)"
                                        value={col.name || ''}
                                        style={{ flex: 1 }}
                                        onChange={e => {
                                          const sf = [...(newField.subformFields || [])];
                                          sf[idx].name = e.target.value.toLowerCase().replace(/ /g, '_');
                                          setNewField({ ...newField, subformFields: sf });
                                        }}
                                      />
                                      <select
                                        className="form-input"
                                        value={col.type || 'text'}
                                        style={{ flex: 1 }}
                                        onChange={e => {
                                          const sf = [...(newField.subformFields || [])];
                                          sf[idx].type = e.target.value;
                                          setNewField({ ...newField, subformFields: sf });
                                        }}
                                      >
                                        <option value="text">Short Text</option>
                                        <option value="number">Number</option>
                                        <option value="currency">Currency</option>
                                        <option value="date">Date</option>
                                        <option value="checkbox">Checkbox (True/False)</option>
                                        <option value="select">Dropdown (Select)</option>
                                      </select>
                                      {col.type === 'select' && (
                                        <input
                                          type="text"
                                          className="form-input"
                                          placeholder="Options (Comma separated)"
                                          value={col.options ? col.options.join(', ') : ''}
                                          style={{ flex: 1 }}
                                          onChange={e => {
                                            const sf = [...(newField.subformFields || [])];
                                            sf[idx].options = e.target.value.split(',').map(s => s.trim()).filter(s => s);
                                            setNewField({ ...newField, subformFields: sf });
                                          }}
                                        />
                                      )}
                                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.875rem' }}>
                                        <input
                                          type="checkbox"
                                          checked={col.isRequired || false}
                                          onChange={e => {
                                            const sf = [...(newField.subformFields || [])];
                                            sf[idx].isRequired = e.target.checked;
                                            setNewField({ ...newField, subformFields: sf });
                                          }}
                                        />
                                        Required
                                      </label>
                                      <button type="button" onClick={() => {
                                        const sf = [...(newField.subformFields || [])];
                                        sf.splice(idx, 1);
                                        setNewField({ ...newField, subformFields: sf });
                                      }} style={{ color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2rem', padding: '0 0.5rem' }}>✕</button>
                                    </div>
                                  ))}
                                  <button type="button" onClick={() => {
                                    const sf = [...(newField.subformFields || [])];
                                    sf.push({ name: '', label: '', type: 'text', isRequired: false });
                                    setNewField({ ...newField, subformFields: sf });
                                  }} style={{ fontSize: '0.85rem', color: 'var(--primary)', fontWeight: 500, background: 'none', border: 'none', cursor: 'pointer', alignSelf: 'flex-start', marginTop: '0.25rem' }}>
                                    + Add Column
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                          <button type="submit" className="btn-primary">Save Field</button>
                        </form>
                      )}

                      <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                            <th style={{ padding: '0.75rem 1rem', color: '#64748b', fontWeight: 500 }}>Label</th>
                            <th style={{ padding: '0.75rem 1rem', color: '#64748b', fontWeight: 500 }}>Database ID</th>
                            <th style={{ padding: '0.75rem 1rem', color: '#64748b', fontWeight: 500 }}>Type</th>
                            <th style={{ padding: '0.75rem 1rem', color: '#64748b', fontWeight: 500, textAlign: 'right' }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {blueprint.fields.map(field => (
                            <tr key={field.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '1rem', fontWeight: 500 }}>{field.label}</td>
                              <td style={{ padding: '1rem', color: '#64748b', fontFamily: 'monospace' }}>{field.name}</td>
                              <td style={{ padding: '1rem' }}>
                                <span style={{ backgroundColor: '#f1f5f9', padding: '0.25rem 0.5rem', borderRadius: '4px', fontSize: '0.875rem' }}>{field.type}</span>
                              </td>
                              <td style={{ padding: '1rem', textAlign: 'right' }}>
                                <button onClick={() => handleDeleteField(field.id)} style={{ color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer' }}>Delete</button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* DEDICATED TAGS WORKSPACE */}
                  {currentView === 'tags' && (
                    <div style={{ maxWidth: '1050px', margin: '0 auto', width: '100%' }}>

                      {/* Top Header & Search */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem', gap: '1rem', flexWrap: 'wrap' }}>
                        <div>
                          <h2 style={{ fontSize: '1.35rem', fontWeight: 700, color: '#0f172a', margin: '0 0 0.25rem 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Tags size={20} color="#2563eb" />
                            <span>Tag Management</span>
                          </h2>
                          <p style={{ margin: 0, fontSize: '0.875rem', color: '#64748b' }}>Define and configure color badges for {selectedModule} records.</p>
                        </div>

                        {/* Search Input */}
                        <div style={{ position: 'relative', width: '260px' }}>
                          <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                          <input
                            type="text"
                            placeholder={`Filter ${selectedModule} tags...`}
                            value={tagSearchQuery}
                            onChange={(e) => setTagSearchQuery(e.target.value)}
                            style={{
                              width: '100%',
                              padding: '0.45rem 0.75rem 0.45rem 2rem',
                              borderRadius: '6px',
                              border: '1px solid #cbd5e1',
                              fontSize: '0.85rem',
                              outline: 'none',
                              background: '#ffffff'
                            }}
                          />
                        </div>
                      </div>

                      {/* 1-Click Module Scope Switcher */}
                      <div style={{
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '10px',
                        padding: '0.4rem 0.6rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        marginBottom: '1.25rem',
                        overflowX: 'auto'
                      }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', margin: '0 0.5rem' }}>
                          Module Scope:
                        </span>
                        {['Lead', 'Deal', 'Account', 'Task', 'Product', ...customModules.map(m => m.name)].map((modName) => {
                          const isCurrent = selectedModule === modName;
                          return (
                            <button
                              key={modName}
                              onClick={() => setSelectedModule(modName)}
                              style={{
                                padding: '0.4rem 0.85rem',
                                borderRadius: '6px',
                                fontSize: '0.85rem',
                                fontWeight: isCurrent ? 600 : 500,
                                color: isCurrent ? '#2563eb' : '#475569',
                                background: isCurrent ? '#eff6ff' : 'transparent',
                                border: 'none',
                                cursor: 'pointer',
                                transition: 'all 0.15s',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {modName}
                            </button>
                          );
                        })}
                      </div>

                      {/* 🚀 QUICK-ADD FORM (Fixed at Top) */}
                      <form onSubmit={handleAddTag} style={{
                        background: '#ffffff',
                        border: '1px solid #cbd5e1',
                        borderRadius: '10px',
                        padding: '1.25rem 1.5rem',
                        marginBottom: '1.5rem',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                          <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Tags size={15} color="#2563eb" />
                            <span>Quick Add Tag to <strong style={{ color: '#2563eb' }}>{selectedModule}</strong></span>
                          </div>

                          {/* Live Preview Badge */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Live Preview:</span>
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '7px',
                              padding: '0.35rem 0.75rem',
                              borderRadius: '16px',
                              fontSize: '0.825rem',
                              fontWeight: 600,
                              background: '#f8fafc',
                              color: newTag.color || '#ef4444',
                              border: `1px solid ${newTag.color ? newTag.color + '40' : '#e2e8f0'}`
                            }}>
                              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: newTag.color || '#ef4444' }}></span>
                              {newTag.name?.trim() || 'Sample Tag'}
                            </span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '1.25rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                          <div style={{ flex: 1, minWidth: '240px' }}>
                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem' }}>Tag Name</label>
                            <input
                              required
                              type="text"
                              value={newTag.name}
                              onChange={e => setNewTag({ ...newTag, name: e.target.value })}
                              placeholder="e.g. VIP Client, High Priority, Hot Prospect..."
                              style={{ width: '100%', padding: '0.55rem 0.85rem', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.875rem', color: '#0f172a', outline: 'none' }}
                            />
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem' }}>Color Preset</label>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              {[
                                { hex: '#ef4444', label: 'Crimson' },
                                { hex: '#f97316', label: 'Orange' },
                                { hex: '#eab308', label: 'Yellow' },
                                { hex: '#10b981', label: 'Emerald' },
                                { hex: '#0ea5e9', label: 'Sky' },
                                { hex: '#6366f1', label: 'Indigo' },
                                { hex: '#8b5cf6', label: 'Purple' },
                                { hex: '#ec4899', label: 'Pink' },
                                { hex: '#64748b', label: 'Slate' }
                              ].map(swatch => {
                                const isSelected = newTag.color === swatch.hex;
                                return (
                                  <div
                                    key={swatch.hex}
                                    onClick={() => setNewTag({ ...newTag, color: swatch.hex })}
                                    title={swatch.label}
                                    style={{
                                      width: '26px',
                                      height: '26px',
                                      borderRadius: '50%',
                                      backgroundColor: swatch.hex,
                                      cursor: 'pointer',
                                      boxShadow: isSelected ? '0 0 0 2px #0f172a' : 'none',
                                      transform: isSelected ? 'scale(1.15)' : 'scale(1)',
                                      transition: 'all 0.15s'
                                    }}
                                  />
                                );
                              })}
                              <input
                                type="color"
                                value={newTag.color || '#ef4444'}
                                onChange={e => setNewTag({ ...newTag, color: e.target.value })}
                                style={{ width: '26px', height: '26px', border: 'none', cursor: 'pointer', borderRadius: '50%' }}
                                title="Custom Hex Picker"
                              />
                            </div>
                          </div>

                          <button
                            type="submit"
                            style={{
                              background: '#2563eb',
                              color: '#ffffff',
                              border: 'none',
                              padding: '0.55rem 1.25rem',
                              borderRadius: '6px',
                              fontSize: '0.875rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              height: '38px',
                              transition: 'background 0.15s'
                            }}
                          >
                            + Add Tag
                          </button>
                        </div>
                      </form>

                      {/* Clean 4-Column Table */}
                      <div style={{ border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden', background: '#ffffff', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                          <thead style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                            <tr>
                              <th style={{ padding: '0.75rem 1.25rem', fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', width: '280px' }}>Visual Tag Badge</th>
                              <th style={{ padding: '0.75rem 1.25rem', fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Tag Name</th>
                              <th style={{ padding: '0.75rem 1.25rem', fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', width: '180px' }}>Status</th>
                              <th style={{ padding: '0.75rem 1.25rem', fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right', width: '100px' }}>Delete</th>
                            </tr>
                          </thead>
                          <tbody>
                            {tags.filter(t => !tagSearchQuery || t.name.toLowerCase().includes(tagSearchQuery.toLowerCase())).length === 0 ? (
                              <tr>
                                <td colSpan="4" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                                  No tags found for {selectedModule}. Add your first tag using the quick form above!
                                </td>
                              </tr>
                            ) : (
                              tags
                                .filter(t => !tagSearchQuery || t.name.toLowerCase().includes(tagSearchQuery.toLowerCase()))
                                .map((tag, idx, arr) => {
                                  const isTagActive = tag.isActive !== false;
                                  const isInUse = tag.isInUse === true || (tag.usageCount || 0) > 0;
                                  const isSystemTag = Boolean(tag.isSystem || (tag.moduleType === 'Task' && tag.name === 'Recurring'));

                                  return (
                                    <tr key={tag.id} style={{ borderBottom: idx === arr.length - 1 ? 'none' : '1px solid #f1f5f9', background: isTagActive ? 'transparent' : '#fafafa', transition: 'background-color 0.15s' }}>

                                      {/* 1. Visual Badge */}
                                      <td style={{ padding: '0.9rem 1.25rem' }}>
                                        <span style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '7px',
                                          padding: '0.35rem 0.75rem',
                                          borderRadius: '16px',
                                          fontSize: '0.825rem',
                                          fontWeight: 600,
                                          background: isTagActive ? '#f8fafc' : '#f1f5f9',
                                          color: isTagActive ? tag.color : '#94a3b8',
                                          border: `1px solid ${isTagActive ? tag.color + '40' : '#e2e8f0'}`
                                        }}>
                                          <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: isTagActive ? tag.color : '#cbd5e1' }}></span>
                                          {tag.name}
                                        </span>
                                      </td>

                                      {/* 2. Tag Name (Clean - No Leads Count Subtext) */}
                                      <td style={{ padding: '0.9rem 1.25rem', color: isTagActive ? '#0f172a' : '#64748b', fontWeight: 600 }}>
                                        {tag.name}
                                      </td>

                                      {/* 3. Active / Inactive Switch */}
                                      <td style={{ padding: '0.9rem 1.25rem' }}>
                                        {isSystemTag ? (
                                          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b', background: '#f1f5f9', padding: '0.2rem 0.6rem', borderRadius: '999px' }}>
                                            Built-in
                                          </span>
                                        ) : (
                                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                                            <input
                                              type="checkbox"
                                              style={{ display: 'none' }}
                                              checked={isTagActive}
                                              onChange={() => handleToggleTagStatus(tag.id, isTagActive)}
                                            />
                                            <div style={{ position: 'relative', width: '36px', height: '20px', backgroundColor: isTagActive ? '#10b981' : '#cbd5e1', borderRadius: '10px', transition: 'background-color 0.2s' }}>
                                              <div style={{ position: 'absolute', top: '2px', left: isTagActive ? '18px' : '2px', width: '16px', height: '16px', backgroundColor: 'white', borderRadius: '50%', transition: 'all 0.2s', boxShadow: '0 1px 2px rgba(0,0,0,0.15)' }}></div>
                                            </div>
                                            <span style={{ fontSize: '0.85rem', color: isTagActive ? '#10b981' : '#94a3b8', fontWeight: 600 }}>
                                              {isTagActive ? 'Active' : 'Inactive'}
                                            </span>
                                          </label>
                                        )}
                                      </td>

                                      {/* 4. Delete Action (Protected if In-Use or System) */}
                                      <td style={{ padding: '0.9rem 1.25rem', textAlign: 'right' }}>
                                        {isSystemTag ? (
                                          <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Locked</span>
                                        ) : isInUse ? (
                                          <button
                                            disabled
                                            title="Tag is currently in use by records. Mark it Inactive instead."
                                            style={{ background: 'none', border: 'none', color: '#cbd5e1', cursor: 'not-allowed', padding: '6px' }}
                                          >
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6" /></svg>
                                          </button>
                                        ) : (
                                          <button
                                            onClick={() => handleDeleteTag(tag.id)}
                                            title="Delete unused tag"
                                            style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '6px', borderRadius: '4px' }}
                                          >
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6" /></svg>
                                          </button>
                                        )}
                                      </td>

                                    </tr>
                                  );
                                })
                            )}
                          </tbody>
                        </table>
                      </div>

                    </div>
                  )}
                  {/* ROLES & PROFILES (WITH HIERARCHY TREE) */}
                  {currentView === 'profiles' && (
                    <div>
                      {/* Top Header with Action */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem' }}>
                        <div>
                          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: '0 0 0.25rem 0', color: '#0f172a' }}>Roles & Profiles</h2>
                          <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
                            Manage organizational reporting hierarchy and granular module security profiles.
                          </p>
                        </div>
                        {rolesSubTab === 'profiles' && (
                          <button className="btn-primary" onClick={() => {
                            setSelectedProfile({
                              name: '',
                              canAccessSettings: false,
                              canExportData: false,
                              permissions: {
                                Lead: { view: false, create: false, edit: false, delete: false, export: false },
                                Deal: { view: false, create: false, edit: false, delete: false, export: false },
                                Account: { view: false, create: false, edit: false, delete: false, export: false },
                                Task: { view: false, create: false, edit: false, delete: false, export: false },
                                Product: { view: false, create: false, edit: false, delete: false, export: false },
                                ...customModules.reduce((acc, m) => ({ ...acc, [m.name]: { view: false, create: false, edit: false, delete: false, export: false } }), {})
                              }
                            });
                            setIsProfileModalOpen(true);
                          }}>+ New Profile</button>
                        )}
                        {rolesSubTab === 'tree' && (
                          <button className="btn-primary" onClick={() => openInviteModal()}>
                            + Assign Role / Member
                          </button>
                        )}
                      </div>

                      {/* Sub-Tabs Switcher */}
                      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid #e2e8f0', marginBottom: '1.5rem' }}>
                        <button
                          onClick={() => setRolesSubTab('tree')}
                          style={{
                            padding: '0.6rem 1rem',
                            border: 'none',
                            background: 'transparent',
                            borderBottom: rolesSubTab === 'tree' ? '2px solid #2563eb' : '2px solid transparent',
                            color: rolesSubTab === 'tree' ? '#2563eb' : '#64748b',
                            fontWeight: rolesSubTab === 'tree' ? 600 : 500,
                            fontSize: '0.9rem',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px'
                          }}
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="5" r="3" /><circle cx="5" cy="19" r="3" /><circle cx="19" cy="19" r="3" /><path d="M12 8v4M5 16v-2a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2" /></svg>
                          <span>Organizational Hierarchy Tree</span>
                        </button>
                        <button
                          onClick={() => setRolesSubTab('profiles')}
                          style={{
                            padding: '0.6rem 1rem',
                            border: 'none',
                            background: 'transparent',
                            borderBottom: rolesSubTab === 'profiles' ? '2px solid #2563eb' : '2px solid transparent',
                            color: rolesSubTab === 'profiles' ? '#2563eb' : '#64748b',
                            fontWeight: rolesSubTab === 'profiles' ? 600 : 500,
                            fontSize: '0.9rem',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px'
                          }}
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
                          <span>Security Profiles ({profiles.filter(p => !['administrator', 'admin'].includes(p.name?.toLowerCase())).length})</span>
                        </button>
                      </div>

                      {/* SUBTAB 1: HIERARCHY TREE */}
                      {rolesSubTab === 'tree' && (() => {
                        // Hierarchy Tree Construction
                        const topLevelUsers = orgUsers.filter(u => !u.reportsToId || !orgUsers.some(parent => parent.id === u.reportsToId));

                        const renderTreeNode = (userNode, level = 0) => {
                          const subordinates = orgUsers.filter(u => u.reportsToId === userNode.id);
                          const isSuperAdmin = userNode.profile?.canAccessSettings || ['administrator', 'admin', 'superadmin', 'super admin'].includes(userNode.profile?.name?.toLowerCase());

                          return (
                            <div key={userNode.id} style={{ marginBottom: '10px' }}>
                              <div
                                style={{
                                  marginLeft: `${level * 28}px`,
                                  border: '1px solid #e2e8f0',
                                  borderLeft: level === 0 ? '4px solid #2563eb' : level === 1 ? '4px solid #10b981' : '4px solid #f59e0b',
                                  borderRadius: '8px',
                                  padding: '12px 16px',
                                  background: '#ffffff',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.03)'
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                  <div style={{
                                    width: '34px',
                                    height: '34px',
                                    borderRadius: '50%',
                                    background: level === 0 ? '#eff6ff' : level === 1 ? '#ecfdf5' : '#fffbeb',
                                    color: level === 0 ? '#1d4ed8' : level === 1 ? '#047857' : '#b45309',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontWeight: 700,
                                    fontSize: '0.85rem'
                                  }}>
                                    {(userNode.name || userNode.nickname || userNode.email || 'U').slice(0, 2).toUpperCase()}
                                  </div>
                                  <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <span style={{ fontWeight: 600, fontSize: '0.9rem', color: '#0f172a' }}>
                                        {userNode.name || userNode.nickname || userNode.email?.split('@')[0]}
                                      </span>
                                      <span style={{ fontSize: '0.75rem', color: '#475569', backgroundColor: '#f1f5f9', padding: '2px 8px', borderRadius: '4px', fontWeight: 600 }}>
                                        {userNode.role || (isSuperAdmin ? 'Primary Owner' : 'Team Member')}
                                      </span>
                                      {isSuperAdmin && (
                                        <span style={{ fontSize: '0.7rem', backgroundColor: '#e0e7ff', color: '#3730a3', padding: '1px 6px', borderRadius: '10px', fontWeight: 600 }}>
                                          Full Access
                                        </span>
                                      )}
                                    </div>
                                    <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
                                      {userNode.email} • {subordinates.length} direct reportee{subordinates.length === 1 ? '' : 's'}
                                    </div>
                                  </div>
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  <span style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: 600 }}>● Active</span>
                                  <button
                                    onClick={() => {
                                      openInviteModal({ reportsToId: userNode.id });
                                    }}
                                    style={{
                                      padding: '4px 10px',
                                      fontSize: '0.75rem',
                                      background: '#ffffff',
                                      border: '1px solid #cbd5e1',
                                      borderRadius: '6px',
                                      color: '#334155',
                                      fontWeight: 500,
                                      cursor: 'pointer'
                                    }}
                                  >
                                    + Add Subordinate
                                  </button>
                                </div>
                              </div>

                              {/* Render Children Recursively */}
                              {subordinates.length > 0 && (
                                <div style={{ marginTop: '8px' }}>
                                  {subordinates.map(child => renderTreeNode(child, level + 1))}
                                </div>
                              )}
                            </div>
                          );
                        };

                        return (
                          <div>
                            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '1.25rem', marginBottom: '1.5rem' }}>
                              <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>How Hierarchy Controls Visibility</div>
                              <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b', lineHeight: 1.5 }}>
                                Members higher in this tree automatically see records (Leads, Deals, Tasks) owned by their direct and indirect subordinates when their security visibility is set to <strong>Hierarchy</strong>.
                              </p>
                            </div>

                            {topLevelUsers.length === 0 ? (
                              <div style={{ textAlign: 'center', padding: '3rem', color: '#64748b', background: 'white', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                                No hierarchy records available. Add your first team member using the button above.
                              </div>
                            ) : (
                              topLevelUsers.map(topUser => renderTreeNode(topUser, 0))
                            )}
                          </div>
                        );
                      })()}

                      {/* SUBTAB 2: SECURITY PROFILES */}
                      {rolesSubTab === 'profiles' && (
                        <div style={{ display: 'grid', gap: '1rem' }}>
                          {profiles
                            .filter(profile => !['administrator', 'admin'].includes(profile.name?.toLowerCase()))
                            .map(profile => (
                              <div key={profile.id} style={{ padding: '1.25rem 1.5rem', background: 'white', borderRadius: '8px', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <div>
                                  <h3 style={{ margin: '0 0 0.35rem 0', fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>{profile.name}</h3>
                                  <div style={{ display: 'flex', gap: '1rem', fontSize: '0.8rem', color: '#64748b' }}>
                                    <span>Settings Access: <strong style={{ color: profile.canAccessSettings ? '#10b981' : '#64748b' }}>{profile.canAccessSettings ? 'Yes' : 'No'}</strong></span>
                                    <span>Data Export: <strong style={{ color: profile.canExportData ? '#10b981' : '#64748b' }}>{profile.canExportData ? 'Yes' : 'No'}</strong></span>
                                  </div>
                                </div>
                                {profile.name?.toLowerCase() !== 'standard user' && (
                                  <button className="btn-outline" onClick={() => {
                                    setSelectedProfile(profile);
                                    setIsProfileModalOpen(true);
                                  }}>Edit Permissions</button>
                                )}
                              </div>
                            ))}
                          {profiles.filter(p => !['administrator', 'admin'].includes(p.name?.toLowerCase())).length === 0 && (
                            <p style={{ color: '#64748b', textAlign: 'center', padding: '2rem' }}>No custom profiles found.</p>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* BILLING TAB (Plug & Play mode shows ComingSoonView; set NEXT_PUBLIC_WHATSAPP_BILLING_MODE=bsp_credit_line to revive WalletDashboard) */}
                  {currentView === 'alerts' && <AlertsSettingsView getAuthToken={getAuthToken} />}
                  {currentView === 'chat-routing' && <ChatSlaSettingsCard getAuthToken={getAuthToken} />}
                  {currentView === 'whatsapp-templates' && <CampaignsView templatesOnly />}

                  {currentView === 'billing' && (
                    process.env.NEXT_PUBLIC_WHATSAPP_BILLING_MODE === 'bsp_credit_line' ? (
                      <WalletDashboard />
                    ) : (
                      <ComingSoonView
                        moduleName="Wallet & Billing"
                        subtitle="Coming Soon!"
                        description="Direct Meta Billing is currently active for your WhatsApp Business Account. Unified Razorpay Wallet recharges, automated passbook statements, and credit-line billing inside Mooncliq CRM are coming very soon."
                      />
                    )
                  )}

                  {/* PROFILE SETTINGS TAB */}
                  {currentView === 'profile-settings' && (
                    <ProfileSettingsView onDirtyChange={setIsProfileDirty} shakeTrigger={shakeTrigger} />
                  )}


                </div>
              </div>
            </div>
          )}
        </div>
      </main >

      {/* RULE MODAL */}
      {
        selectedRule && (
          <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
            <div style={{ background: 'white', padding: '2.5rem', borderRadius: '12px', width: '100%', maxWidth: '800px', maxHeight: '90vh', overflowY: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <h2 style={{ margin: 0 }}>{selectedRule.id ? 'Edit Rule' : 'Create New Rule'}</h2>
                <button onClick={() => setSelectedRule(null)} style={{ background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer', color: '#94a3b8' }}>✕</button>
              </div>

              <div style={{ marginBottom: '2rem', display: 'flex', gap: '1.5rem', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <label className="form-label" style={{ marginBottom: '0.5rem', display: 'block', fontWeight: 600 }}>Button Name</label>
                  <input type="text" className="form-input" placeholder="e.g. Qualify Lead" value={selectedRule.name} onChange={e => setSelectedRule({ ...selectedRule, name: e.target.value })} />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem', fontWeight: 600 }}>

                    <span>From Stage(s)</span>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 500, color: 'var(--primary)' }}>
                      <input type="checkbox" checked={selectedRule.isGlobal} onChange={e => setSelectedRule({ ...selectedRule, isGlobal: e.target.checked })} />
                      Global (All)
                    </label>
                  </label>

                  {!selectedRule.isGlobal && (
                    <div style={{ position: 'relative' }}>

                      <div
                        onClick={() => setIsStageDropdownOpen(!isStageDropdownOpen)}
                        style={{
                          border: '1px solid #e2e8f0', padding: '0.5rem 1rem', borderRadius: '8px',
                          background: 'white', cursor: 'pointer', display: 'flex',
                          justifyContent: 'space-between', alignItems: 'center', minHeight: '42px'
                        }}
                      >
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                          {selectedRule.fromStageIds.length === 0 ? (
                            <span style={{ color: '#94a3b8' }}>Select stages...</span>
                          ) : (
                            selectedRule.fromStageIds.map(id => {
                              const stage = blueprint.stages.find(s => s.id === id);
                              return stage ? (
                                <span key={id} style={{ background: '#f1f5f9', padding: '2px 8px', borderRadius: '4px', fontSize: '0.8rem', border: '1px solid #e2e8f0' }}>
                                  {stage.name}
                                </span>
                              ) : null;
                            })
                          )}
                        </div>
                        <span style={{ color: '#64748b', fontSize: '0.8rem' }}>▼</span>
                      </div>

                      {isStageDropdownOpen && (
                        <>
                          <div style={{ position: 'fixed', inset: 0, zIndex: 10 }} onClick={() => setIsStageDropdownOpen(false)}></div>
                          <div style={{
                            position: 'absolute', top: '100%', left: 0, right: 0, marginTop: '0.25rem',
                            background: 'white', border: '1px solid #e2e8f0', borderRadius: '8px',
                            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)', zIndex: 20,
                            maxHeight: '200px', overflowY: 'auto', padding: '0.5rem'
                          }}>
                            {blueprint.stages.map(stage => {
                              const isDisabled = stage.id === selectedRule.toStageId;
                              return (
                                <label key={stage.id} style={{
                                  display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem',
                                  cursor: isDisabled ? 'not-allowed' : 'pointer', opacity: isDisabled ? 0.5 : 1,
                                  borderRadius: '4px', transition: 'background 0.2s', margin: 0
                                }} onMouseEnter={e => { if (!isDisabled) e.currentTarget.style.background = '#f8fafc' }} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                  <input
                                    type="checkbox"
                                    disabled={isDisabled}
                                    checked={selectedRule.fromStageIds.includes(stage.id)}
                                    onChange={() => setSelectedRule({ ...selectedRule, fromStageIds: toggleArrayItem(selectedRule.fromStageIds, stage.id) })}
                                  />
                                  <span style={{ fontSize: '0.875rem' }}>{stage.name}</span>
                                </label>
                              );
                            })}
                          </div>
                          {deleteProfileModal.isOpen && (() => {
                            const eligibleTargets = profiles.filter(
                              p => p.id !== deleteProfileModal.profile?.id && !p.canAccessSettings && p.name?.toLowerCase() !== 'superadmin'
                            );
                            return (
                              <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(2px)' }}>
                                <div style={{ background: 'white', borderRadius: '12px', width: '100%', maxWidth: '440px', padding: '1.5rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', border: '1px solid #e2e8f0' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                                    <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>Delete Profile</h3>
                                    <button
                                      onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                      style={{ background: 'none', border: 'none', fontSize: '1.1rem', cursor: 'pointer', color: '#64748b' }}
                                    >
                                      ✕
                                    </button>
                                  </div>
                                  <p style={{ margin: '0 0 1rem 0', fontSize: '0.9rem', color: '#475569' }}>
                                    Are you sure you want to delete <strong>{deleteProfileModal.profile?.name}</strong>?
                                  </p>

                                  {eligibleTargets.length === 0 ? (
                                    <div style={{ padding: '0.75rem', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                      No other non-SuperAdmin profile is available to reassign users. Please create another profile first.
                                    </div>
                                  ) : (
                                    <div style={{ marginBottom: '1rem' }}>
                                      <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '0.4rem' }}>
                                        Reassign existing users to:
                                      </label>
                                      <select
                                        value={deleteProfileModal.targetProfileId}
                                        onChange={(e) => setDeleteProfileModal(prev => ({ ...prev, targetProfileId: e.target.value }))}
                                        style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', color: '#0f172a', background: 'white' }}
                                      >
                                        {eligibleTargets.map(p => (
                                          <option key={p.id} value={p.id}>{p.name}</option>
                                        ))}
                                      </select>
                                    </div>
                                  )}

                                  {deleteProfileModal.error && (
                                    <div style={{ padding: '0.6rem 0.75rem', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                      {deleteProfileModal.error}
                                    </div>
                                  )}

                                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                                    <button
                                      onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                      style={{ padding: '0.5rem 1rem', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', cursor: 'pointer', color: '#334155', fontWeight: 500 }}
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      onClick={confirmDeleteProfile}
                                      disabled={deleteProfileModal.isDeleting || eligibleTargets.length === 0}
                                      style={{
                                        padding: '0.5rem 1rem',
                                        background: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? '#fca5a5' : '#dc2626',
                                        border: 'none',
                                        borderRadius: '6px',
                                        cursor: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? 'not-allowed' : 'pointer',
                                        color: 'white',
                                        fontWeight: 600
                                      }}
                                    >
                                      {deleteProfileModal.isDeleting ? 'Deleting...' : 'Delete & Reassign'}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}

                        </>
                      )}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', paddingTop: '1.75rem', color: '#94a3b8', fontSize: '1.25rem', fontWeight: 700, flexShrink: 0 }}>
                  →
                </div>

                <div style={{ flex: 1 }}>
                  <label className="form-label" style={{ marginBottom: '0.5rem', display: 'block', fontWeight: 600 }}>Destination Stage (To)</label>
                  <select className="form-input" value={selectedRule.toStageId || ""} onChange={e => {
                    const newToId = e.target.value;
                    const newFromIds = selectedRule.fromStageIds.filter(id => id !== newToId);
                    setSelectedRule({ ...selectedRule, toStageId: newToId, fromStageIds: newFromIds });
                  }}>
                    <option value="" disabled>Select Destination Stage</option>
                    {blueprint.stages.map(s => (
                      <option
                        key={s.id}
                        value={s.id}
                        disabled={selectedRule.fromStageIds.includes(s.id)}
                      >
                        {s.name} {selectedRule.fromStageIds.includes(s.id) ? "(Selected in From)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(() => {
                const beforeCount = (selectedRule.executionCriteria?.conditions || []).length;
                const duringCount = (selectedRule.requiredFields || []).length + (selectedRule.checklists || []).length + (selectedRule.customMessage ? 1 : 0);
                const afterCount = Object.values(selectedRule.afterActions || {}).reduce((acc, v) => acc + (Array.isArray(v) ? v.length : (v ? 1 : 0)), 0);
                const tabBtn = (key, label, count) => (
                  <button
                    key={key}
                    onClick={() => setActiveRuleTab(key)}
                    style={{ padding: '0.75rem 1.5rem', background: 'none', border: 'none', borderBottom: activeRuleTab === key ? '2px solid var(--primary)' : '2px solid transparent', color: activeRuleTab === key ? 'var(--primary)' : '#64748b', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
                  >
                    <span>{label}</span>
                    {count > 0 && (
                      <span style={{ fontSize: '0.72rem', padding: '0.1rem 0.45rem', borderRadius: '999px', background: activeRuleTab === key ? '#eff6ff' : '#f1f5f9', color: activeRuleTab === key ? 'var(--primary)' : '#475569', fontWeight: 700 }}>
                        {count}
                      </span>
                    )}
                  </button>
                );
                return (
                  <div style={{ display: 'flex', borderBottom: '1px solid #e2e8f0', marginBottom: '1.5rem' }}>
                    {tabBtn('before', 'Before', beforeCount)}
                    {tabBtn('during', 'During', duringCount)}
                    {tabBtn('after', 'After', afterCount)}
                  </div>
                );
              })()}

              <div style={{ minHeight: '300px' }}>

                {activeRuleTab === 'before' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>



                    <div style={{ padding: '1.5rem', border: '1px solid #e2e8f0', borderRadius: '8px', background: 'white' }}>
                      <h4 style={{ margin: '0 0 1rem 0', color: '#0f172a' }}>Execution Criteria</h4>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        {(selectedRule.executionCriteria.conditions || []).length === 0 && (
                          <p style={{ color: '#64748b', fontSize: '0.875rem', margin: 0, fontStyle: 'italic' }}>
                            This rule currently applies to all records. Add a condition to restrict it.
                          </p>
                        )}

                        {(selectedRule.executionCriteria.conditions || []).map((cond, idx) => (
                          <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            {idx > 0 && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '0.25rem 0' }}>
                                <div style={{ flex: 1, height: '1px', background: '#e2e8f0' }} />
                                <select
                                  style={{ padding: '0.15rem 0.65rem', fontSize: '0.75rem', fontWeight: 700, background: '#eff6ff', color: 'var(--primary)', border: '1px solid #bfdbfe', borderRadius: '999px', cursor: 'pointer', outline: 'none' }}
                                  value={cond.logical || 'AND'}
                                  onChange={e => {
                                    const newConds = [...(selectedRule.executionCriteria.conditions || [])];
                                    newConds[idx].logical = e.target.value;
                                    setSelectedRule({ ...selectedRule, executionCriteria: { ...selectedRule.executionCriteria, conditions: newConds } });
                                  }}
                                >
                                  <option value="AND">AND</option>
                                  <option value="OR">OR</option>
                                </select>
                                <div style={{ flex: 1, height: '1px', background: '#e2e8f0' }} />
                              </div>
                            )}
                            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                              <select className="form-input" style={{ width: '200px' }} value={cond.field} onChange={e => {
                                const newConds = [...(selectedRule.executionCriteria.conditions || [])];
                                newConds[idx].field = e.target.value;
                                setSelectedRule({ ...selectedRule, executionCriteria: { ...selectedRule.executionCriteria, conditions: newConds } });
                              }}>
                                <option value="">Select Field</option>
                                {blueprint.fields.length > 0 ? (
                                  blueprint.fields.map(f => <option key={f.id} value={f.name}>{f.label}</option>)
                                ) : (
                                  <optgroup label="Standard Fields">
                                    <option value="firstName">First Name</option>
                                    <option value="lastName">Last Name</option>
                                    <option value="email">Email</option>
                                    <option value="phone">Phone</option>
                                    <option value="owner">Owner</option>
                                  </optgroup>
                                )}
                              </select>
                              <select className="form-input" style={{ width: '150px' }} value={cond.operator} onChange={e => {
                                const newConds = [...(selectedRule.executionCriteria.conditions || [])];
                                newConds[idx].operator = e.target.value;
                                setSelectedRule({ ...selectedRule, executionCriteria: { ...selectedRule.executionCriteria, conditions: newConds } });
                              }}>
                                <option value="is">is</option>
                                <option value="isn't">isn't</option>
                                <option value="contains">contains</option>
                                <option value="doesn't contain">doesn't contain</option>
                                <option value="starts with">starts with</option>
                                <option value="ends with">ends with</option>
                                <option value="is empty">is empty</option>
                                <option value="is not empty">is not empty</option>
                              </select>
                              {!['is empty', 'is not empty'].includes(cond.operator) && (
                                <input type="text" className="form-input" style={{ flex: 1 }} placeholder="Value" value={cond.value} onChange={e => {
                                  const newConds = [...(selectedRule.executionCriteria.conditions || [])];
                                  newConds[idx].value = e.target.value;
                                  setSelectedRule({ ...selectedRule, executionCriteria: { ...selectedRule.executionCriteria, conditions: newConds } });
                                }} />
                              )}
                              <button onClick={() => {
                                const newConds = (selectedRule.executionCriteria.conditions || []).filter((_, i) => i !== idx);
                                setSelectedRule({ ...selectedRule, executionCriteria: { ...selectedRule.executionCriteria, conditions: newConds } });
                              }} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '1.25rem' }}>✕</button>
                            </div>
                          </div>
                        ))}
                        <button onClick={() => {
                          const newConds = [...(selectedRule.executionCriteria.conditions || []), { field: '', operator: 'is', value: '' }];
                          setSelectedRule({ ...selectedRule, executionCriteria: { ...selectedRule.executionCriteria, conditions: newConds } });
                        }} style={{ alignSelf: 'flex-start', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', color: 'var(--primary)', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem', padding: '0.4rem 0.85rem' }}>+ Add Condition</button>
                      </div>
                    </div>
                  </div>
                )}

                {activeRuleTab === 'during' && (
                  <div>
                    {!selectedRule.hasCustomMessage && (selectedRule.checklists || []).length === 0 && (selectedRule.requiredFields || []).length === 0 && (
                      <div style={{ padding: '1.25rem 1.5rem', border: '1px dashed #cbd5e1', borderRadius: '8px', background: '#f8fafc', marginBottom: '1rem', color: '#475569', fontSize: '0.875rem' }}>
                        <strong style={{ color: '#0f172a', display: 'block', marginBottom: '0.25rem' }}>No transition requirements yet</strong>
                        Use <strong>+ Add</strong> to require fields, checklists, or a custom message before the user completes this transition.
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '1.5rem', position: 'relative' }} ref={addMenuRef}>
                      <button onClick={() => { setIsAddMenuOpen(!isAddMenuOpen); setIsFieldMenuOpen(false); }} className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span>+</span> Add
                      </button>
                      {isAddMenuOpen && (
                        <div style={{ position: 'absolute', top: '100%', right: 0, marginTop: '0.5rem', background: 'white', border: '1px solid #e2e8f0', borderRadius: '8px', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)', zIndex: 10, padding: '0.5rem', width: '200px', display: 'flex', flexDirection: 'column' }}>
                          <button onClick={() => {
                            if (!selectedRule.hasCustomMessage) setSelectedRule({ ...selectedRule, hasCustomMessage: true });
                            setIsAddMenuOpen(false);
                            setIsFieldMenuOpen(false);
                          }} style={{ padding: '0.5rem', textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', borderRadius: '4px' }} onMouseEnter={e => e.target.style.background = '#f8fafc'} onMouseLeave={e => e.target.style.background = 'transparent'}>Message</button>
                          <button onClick={() => {
                            setSelectedRule({ ...selectedRule, checklists: [...selectedRule.checklists, ""] });
                            setIsAddMenuOpen(false);
                            setIsFieldMenuOpen(false);
                          }} style={{ padding: '0.5rem', textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', borderRadius: '4px' }} onMouseEnter={e => e.target.style.background = '#f8fafc'} onMouseLeave={e => e.target.style.background = 'transparent'}>Checklists</button>

                          {/* New Add Field Button */}
                          <div style={{ position: 'relative' }}>
                            <button
                              onClick={() => setIsFieldMenuOpen(!isFieldMenuOpen)}
                              style={{ padding: '0.5rem', textAlign: 'left', background: isFieldMenuOpen ? '#f8fafc' : 'none', border: 'none', cursor: 'pointer', borderRadius: '4px', width: '100%' }}
                              onMouseEnter={e => e.target.style.background = '#f8fafc'}
                              onMouseLeave={e => e.target.style.background = isFieldMenuOpen ? '#f8fafc' : 'transparent'}
                            >
                              Field Requirements
                            </button>
                            {/* Dropdown for fields not yet added */}
                            {isFieldMenuOpen && (
                              <div style={{ position: 'absolute', top: 0, right: '100%', marginRight: '0.5rem', background: 'white', border: '1px solid #e2e8f0', borderRadius: '8px', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)', zIndex: 11, padding: '0.5rem', width: '200px', display: 'flex', flexDirection: 'column', maxHeight: '250px', overflowY: 'auto' }}>
                                {blueprint.fields.length === 0 ? (
                                  <div style={{ padding: '0.5rem', color: '#94a3b8', fontSize: '0.875rem' }}>No fields available</div>
                                ) : (
                                  blueprint.fields.map(f => {
                                    const isChecked = (selectedRule.visibleFields || []).includes(f.name);
                                    return (
                                      <label key={f.name} style={{
                                        display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem',
                                        cursor: 'pointer', borderRadius: '4px', transition: 'background 0.2s', margin: 0
                                      }} onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                        <input
                                          type="checkbox"
                                          checked={isChecked}
                                          onChange={() => {
                                            let newVisible = toggleArrayItem(selectedRule.visibleFields || [], f.name);
                                            let newMandatory = selectedRule.requiredFields || [];
                                            let newDoubleVerify = selectedRule.necessaryFields || [];
                                            if (!newVisible.includes(f.name)) {
                                              newMandatory = newMandatory.filter(n => n !== f.name);
                                              newDoubleVerify = newDoubleVerify.filter(n => n !== f.name);
                                            }
                                            setSelectedRule({ ...selectedRule, visibleFields: newVisible, requiredFields: newMandatory, necessaryFields: newDoubleVerify });
                                          }}
                                        />
                                        <span style={{ userSelect: 'none' }}>{f.label}</span>
                                      </label>
                                    );
                                  })
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {selectedRule.hasCustomMessage && (
                      <div style={{ marginBottom: '1.5rem', background: '#f8fafc', padding: '1rem', borderRadius: '8px', border: '1px solid #e2e8f0', position: 'relative' }}>
                        <button onClick={() => setSelectedRule({ ...selectedRule, hasCustomMessage: false, customMessage: "" })} style={{ position: 'absolute', top: '0.5rem', right: '0.5rem', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>✕</button>
                        <label className="form-label">Custom Message</label>
                        <input type="text" className="form-input bg-white" placeholder="e.g. Please verify the following details before proceeding." value={selectedRule.customMessage} onChange={e => setSelectedRule({ ...selectedRule, customMessage: e.target.value })} />
                      </div>
                    )}

                    {selectedRule.checklists?.length > 0 && (
                      <div style={{ marginBottom: '1.5rem' }}>
                        <label className="form-label">Checklists</label>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                          {selectedRule.checklists.map((item, idx) => (
                            <div key={idx} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                              <div style={{ color: '#cbd5e1' }}>⋮⋮</div>
                              <input type="text" className="form-input bg-white" style={{ flex: 1 }} placeholder="Checklist item (e.g. Verify ID)" value={item} onChange={e => {
                                const newLists = [...selectedRule.checklists];
                                newLists[idx] = e.target.value;
                                setSelectedRule({ ...selectedRule, checklists: newLists });
                              }} />
                              <button onClick={() => {
                                const newLists = selectedRule.checklists.filter((_, i) => i !== idx);
                                setSelectedRule({ ...selectedRule, checklists: newLists });
                              }} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '1.25rem' }}>✕</button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {(selectedRule.visibleFields || []).length > 0 && (
                      <div style={{ marginBottom: '1.5rem' }}>
                        <label className="form-label">Field Requirements (High-Friction Engine)</label>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.75rem' }}>
                          {(selectedRule.visibleFields || []).map(fieldName => {
                            const field = blueprint.fields.find(f => f.name === fieldName);
                            if (!field) return null;
                            const isRequired = selectedRule.requiredFields?.includes(field.name) || false;
                            const isNecessary = selectedRule.necessaryFields?.includes(field.name) || false;
                            return (
                              <div key={field.id} style={{ display: 'flex', alignItems: 'center', gap: '2rem', background: '#f8fafc', padding: '0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                                <div style={{ width: '150px', fontWeight: 500 }}>{field.label}</div>

                                <span style={{ fontSize: '0.875rem', color: '#64748b' }}>Always Visible</span>

                                {/* 2. MANDATORY CHECKBOX */}
                                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                                  <input
                                    type="checkbox"
                                    checked={isRequired}
                                    onChange={() => {
                                      let newMandatory = toggleArrayItem(selectedRule.requiredFields, field.name);
                                      let newDoubleVerify = selectedRule.necessaryFields;

                                      // If unchecking Mandatory, force uncheck DoubleVerify
                                      if (!newMandatory.includes(field.name)) {
                                        newDoubleVerify = newDoubleVerify.filter(n => n !== field.name);
                                      }
                                      setSelectedRule({ ...selectedRule, requiredFields: newMandatory, necessaryFields: newDoubleVerify });
                                    }}
                                  />
                                  Mandatory
                                </label>

                                {/* 3. DOUBLE-VERIFY CHECKBOX */}
                                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: isRequired ? 'pointer' : 'not-allowed', fontSize: '0.875rem', opacity: isRequired ? 1 : 0.5 }}>
                                  <input
                                    type="checkbox"
                                    disabled={!isRequired}
                                    checked={isNecessary}
                                    onChange={() => setSelectedRule({ ...selectedRule, necessaryFields: toggleArrayItem(selectedRule.necessaryFields, field.name) })}
                                  />
                                  Double-Verify
                                </label>

                                <button onClick={() => {
                                  let newVisible = (selectedRule.visibleFields || []).filter(n => n !== field.name);
                                  let newMandatory = (selectedRule.requiredFields || []).filter(n => n !== field.name);
                                  let newDoubleVerify = (selectedRule.necessaryFields || []).filter(n => n !== field.name);
                                  setSelectedRule({ ...selectedRule, visibleFields: newVisible, requiredFields: newMandatory, necessaryFields: newDoubleVerify });
                                }} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '1.25rem' }}>✕</button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeRuleTab === 'after' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', padding: '1.5rem', background: 'white', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    {[
                      { id: 'emails', label: 'Email Notifications' },
                      { id: 'calls', label: 'Calls' },
                      { id: 'fieldUpdates', label: 'Field Updates' },
                      { id: 'createRecords', label: 'Create Records' },
                      { id: 'webhooks', label: 'Webhooks' },
                      { id: 'customActions', label: 'Custom Actions' },
                      { id: 'tags', label: 'TAGS' }
                    ].map(actionDef => (
                      <div key={actionDef.id} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#000000ff', letterSpacing: '0.5px' }}>{actionDef.label}</span>
                          <button onClick={() => {
                            if (actionDef.id === 'tags') {
                              setTagBuilder({ isOpen: true, name: '', color: tagColors[0] });
                            } else if (actionDef.id === 'fieldUpdates') {
                              setFieldUpdateBuilder({ isOpen: true, field: blueprint?.fields?.[0]?.name || '', value: '' });
                            } else if (actionDef.id === 'createRecords') {
                              setCreateRecordBuilder({ isOpen: true, targetModule: 'Task', autoLink: true, mappings: [{ targetField: 'name', sourceField: '' }] });
                            } else {
                              const newActions = { ...selectedRule.afterActions };
                              newActions[actionDef.id] = [...(newActions[actionDef.id] || []), `New ${actionDef.label} Action`];
                              setSelectedRule({ ...selectedRule, afterActions: newActions });
                            }
                          }} style={{ background: 'none', border: 'none', color: '#000000ff', fontSize: '1.25rem', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>+</button>
                          {actionDef.badge && (
                            <span style={{ fontSize: '0.75rem', background: '#334155', color: 'white', padding: '0.1rem 0.4rem', borderRadius: '12px' }}>{actionDef.badge}</span>
                          )}
                        </div>

                        {selectedRule.afterActions?.[actionDef.id]?.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.25rem' }}>
                            {selectedRule.afterActions[actionDef.id].map((item, idx) => (
                              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.5rem 1rem', background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '6px' }}>
                                {actionDef.id === 'tags' ? (
                                  <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'white', background: item.color, padding: '0.25rem 0.75rem', borderRadius: '12px' }}>{item.name}</span>
                                ) : actionDef.id === 'fieldUpdates' ? (
                                  <span style={{ fontSize: '0.875rem', color: '#334155' }}>Update <strong>{item.field}</strong> to <strong>{item.value}</strong></span>
                                ) : actionDef.id === 'createRecords' ? (
                                  <span style={{ fontSize: '0.875rem', color: '#334155' }}>Create <strong>{item.targetModule}</strong> {item.autoLink ? '(Auto-Linked)' : ''} with {item.mappings?.length || 0} mappings</span>
                                ) : (
                                  <span style={{ fontSize: '0.875rem', color: '#334155' }}>{item} {idx + 1}</span>
                                )}
                                <button onClick={() => {
                                  const newActions = { ...selectedRule.afterActions };
                                  newActions[actionDef.id] = newActions[actionDef.id].filter((_, i) => i !== idx);
                                  setSelectedRule({ ...selectedRule, afterActions: newActions });
                                }} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>✕</button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* TAG BUILDER MODAL */}
                {tagBuilder.isOpen && (
                  <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => setTagBuilder({ ...tagBuilder, isOpen: false })}></div>
                    <div style={{ background: 'white', padding: '2rem', borderRadius: '12px', width: '100%', maxWidth: '400px', position: 'relative', zIndex: 10 }}>
                      <h3 style={{ marginTop: 0, fontSize: '1.25rem', marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between' }}>
                        Select Tag
                        <button onClick={() => setTagBuilder({ ...tagBuilder, isOpen: false })} style={{ background: 'none', border: 'none', fontSize: '1.2rem', cursor: 'pointer', color: '#94a3b8' }}>✕</button>
                      </h3>

                      <div style={{ marginBottom: '2rem' }}>
                        {tags.length === 0 ? (
                          <p style={{ color: '#64748b', fontSize: '0.9rem' }}>No tags available. Create tags in the Tag Definitions menu first.</p>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                            {tags.map(tag => (
                              <div
                                key={tag.id}
                                onClick={() => {
                                  const newActions = { ...selectedRule.afterActions };
                                  // Store the tag object (at least id, name, color)
                                  if (!newActions.tags?.find(t => t.id === tag.id)) {
                                    newActions.tags = [...(newActions.tags || []), { id: tag.id, name: tag.name, color: tag.color }];
                                    setSelectedRule({ ...selectedRule, afterActions: newActions });
                                  }
                                  setTagBuilder({ ...tagBuilder, isOpen: false });
                                }}
                                style={{
                                  display: 'flex', alignItems: 'center', gap: '0.75rem',
                                  padding: '0.75rem', background: '#f8fafc', border: '1px solid #e2e8f0',
                                  borderRadius: '6px', cursor: 'pointer', transition: 'all 0.2s'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.borderColor = tag.color}
                                onMouseLeave={(e) => e.currentTarget.style.borderColor = '#e2e8f0'}
                              >
                                <div style={{ width: '16px', height: '16px', borderRadius: '50%', backgroundColor: tag.color }}></div>
                                <span style={{ fontWeight: 500, color: '#334155' }}>{tag.name}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                        <button className="btn-outline" onClick={() => setTagBuilder({ ...tagBuilder, isOpen: false })}>Cancel</button>
                      </div>
                    </div>
                  </div>
                )}

                {/* FIELD UPDATE BUILDER MODAL */}
                {fieldUpdateBuilder.isOpen && (
                  <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => setFieldUpdateBuilder({ ...fieldUpdateBuilder, isOpen: false })}></div>
                    <div style={{ background: 'white', padding: '2rem', borderRadius: '12px', width: '100%', maxWidth: '400px', position: 'relative', zIndex: 10 }}>
                      <h3 style={{ marginTop: 0, fontSize: '1.25rem', marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between' }}>
                        Configure Field Update
                        <button onClick={() => setFieldUpdateBuilder({ ...fieldUpdateBuilder, isOpen: false })} style={{ background: 'none', border: 'none', fontSize: '1.2rem', cursor: 'pointer', color: '#94a3b8' }}>✕</button>
                      </h3>

                      <div style={{ marginBottom: '1.5rem' }}>
                        <label style={{ display: 'block', fontSize: '0.875rem', color: '#64748b', marginBottom: '0.5rem' }}>Select Field to Update</label>
                        <select
                          value={fieldUpdateBuilder.field}
                          onChange={(e) => setFieldUpdateBuilder({ ...fieldUpdateBuilder, field: e.target.value })}
                          style={{ width: '100%', padding: '0.75rem', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '1rem', outline: 'none' }}
                        >
                          {(blueprint?.fields?.length > 0) ? (
                            blueprint.fields.map(f => (
                              <option key={f.name} value={f.name}>{f.label}</option>
                            ))
                          ) : (
                            <>
                              <option value="firstName">First Name</option>
                              <option value="lastName">Last Name</option>
                              <option value="email">Email</option>
                              <option value="phone">Phone</option>
                              <option value="owner">Owner</option>
                            </>
                          )}
                        </select>
                      </div>

                      <div style={{ marginBottom: '2rem' }}>
                        <label style={{ display: 'block', fontSize: '0.875rem', color: '#64748b', marginBottom: '0.5rem' }}>New Value</label>
                        <input
                          type="text"
                          value={fieldUpdateBuilder.value}
                          onChange={(e) => setFieldUpdateBuilder({ ...fieldUpdateBuilder, value: e.target.value })}
                          placeholder="e.g. Qualified, High, 1000"
                          style={{ width: '100%', padding: '0.75rem', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '1rem', outline: 'none' }}
                        />
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                        <button className="btn-outline" onClick={() => setFieldUpdateBuilder({ ...fieldUpdateBuilder, isOpen: false })}>Cancel</button>
                        <button className="btn-primary" onClick={() => {
                          if (!fieldUpdateBuilder.field || !fieldUpdateBuilder.value.trim()) return;
                          const newActions = { ...selectedRule.afterActions };
                          newActions.fieldUpdates = [...(newActions.fieldUpdates || []), { field: fieldUpdateBuilder.field, value: fieldUpdateBuilder.value.trim() }];
                          setSelectedRule({ ...selectedRule, afterActions: newActions });
                          setFieldUpdateBuilder({ ...fieldUpdateBuilder, isOpen: false });
                        }}>Save Field Update</button>
                      </div>
                    </div>
                  </div>
                )}



                {/* CREATE RECORD BUILDER MODAL */}
                {createRecordBuilder.isOpen && (
                  <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => setCreateRecordBuilder({ ...createRecordBuilder, isOpen: false })}></div>
                    <div style={{ background: 'white', padding: '2rem', borderRadius: '12px', width: '100%', maxWidth: '600px', position: 'relative', zIndex: 10, maxHeight: '90vh', overflowY: 'auto' }}>
                      <h3 style={{ marginTop: 0, fontSize: '1.25rem', marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between' }}>
                        Auto-Create Record
                        <button onClick={() => setCreateRecordBuilder({ ...createRecordBuilder, isOpen: false })} style={{ background: 'none', border: 'none', fontSize: '1.2rem', cursor: 'pointer', color: '#94a3b8' }}>✕</button>
                      </h3>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.5rem' }}>
                        <div>
                          <label className="form-label">Target Module</label>
                          <select
                            className="form-input bg-white"
                            value={createRecordBuilder.targetModule}
                            onChange={e => setCreateRecordBuilder({ ...createRecordBuilder, targetModule: e.target.value })}
                          >
                            <option value="Lead">Lead</option>
                            <option value="Deal">Deal</option>
                            <option value="Account">Account</option>
                            <option value="Product">Product</option>
                            <option value="Task">Task</option>
                          </select>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', paddingTop: '1.5rem' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 500, color: '#334155' }}>
                            <input type="checkbox" checked={createRecordBuilder.autoLink} onChange={e => setCreateRecordBuilder({ ...createRecordBuilder, autoLink: e.target.checked })} />
                            Auto-Link to Current {selectedModule}
                          </label>
                        </div>
                      </div>

                      <div style={{ marginBottom: '2rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                          <label className="form-label" style={{ margin: 0 }}>Field Mappings</label>
                          <button onClick={() => {
                            setCreateRecordBuilder({
                              ...createRecordBuilder,
                              mappings: [...createRecordBuilder.mappings, { targetField: '', sourceField: '' }]
                            });
                          }} style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', fontWeight: 500 }}>+ Add Mapping</button>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                          {createRecordBuilder.mappings.length === 0 && (
                            <div style={{ padding: '1rem', background: '#f8fafc', color: '#64748b', textAlign: 'center', borderRadius: '6px' }}>No field mappings. Blank record will be created.</div>
                          )}
                          {createRecordBuilder.mappings.map((mapping, idx) => (
                            <div key={idx} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', background: '#f8fafc', padding: '0.5rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                              <div style={{ flex: 1 }}>
                                <select
                                  className="form-input bg-white"
                                  value={mapping.targetField}
                                  onChange={e => {
                                    const newMappings = [...createRecordBuilder.mappings];
                                    newMappings[idx].targetField = e.target.value;
                                    setCreateRecordBuilder({ ...createRecordBuilder, mappings: newMappings });
                                  }}
                                >
                                  <option value="">Select Target Field...</option>
                                  {[...(targetBlueprintFields || [])].map(f => (
                                    <option key={f.id} value={f.name}>{f.label || f.name} {f.isRequired ? '*' : ''}</option>
                                  ))}
                                </select>
                              </div>
                              <div style={{ color: '#94a3b8' }}>←</div>
                              <div style={{ flex: 1 }}>
                                <select
                                  className="form-input bg-white"
                                  value={mapping.sourceField.replace(`{{${selectedModule}.`, '').replace('}}', '')}
                                  onChange={e => {
                                    const newMappings = [...createRecordBuilder.mappings];
                                    newMappings[idx].sourceField = `{{${selectedModule}.${e.target.value}}}`;
                                    setCreateRecordBuilder({ ...createRecordBuilder, mappings: newMappings });
                                  }}
                                >
                                  <option value="">Select Source Field...</option>
                                  {[...(blueprint.fields || [])].map(f => (
                                    <option key={f.id} value={f.name}>{f.label || f.name}</option>
                                  ))}
                                </select>
                              </div>
                              <button onClick={() => {
                                const newMappings = createRecordBuilder.mappings.filter((_, i) => i !== idx);
                                setCreateRecordBuilder({ ...createRecordBuilder, mappings: newMappings });
                              }} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '1.25rem', padding: '0 0.5rem' }}>✕</button>
                            </div>
                          ))}
                        </div>
                        <p style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.5rem' }}>
                          Tip: You can use dynamic variables like {"{{"}{selectedModule}.firstName{"}}"} or static text.
                        </p>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                        <button className="btn-outline" onClick={() => setCreateRecordBuilder({ ...createRecordBuilder, isOpen: false })}>Cancel</button>
                        <button className="btn-primary" onClick={() => {
                          if (!createRecordBuilder.targetModule) return;
                          const newActions = { ...selectedRule.afterActions };
                          const payload = {
                            targetModule: createRecordBuilder.targetModule,
                            autoLink: createRecordBuilder.autoLink,
                            mappings: createRecordBuilder.mappings.filter(m => m.targetField && m.sourceField)
                          };
                          newActions.createRecords = [...(newActions.createRecords || []), payload];
                          setSelectedRule({ ...selectedRule, afterActions: newActions });
                          setCreateRecordBuilder({ ...createRecordBuilder, isOpen: false });
                        }}>Save Auto-Create</button>
                      </div>
                    </div>
                  </div>
                )}

              </div>

              <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
                {selectedRule.id && (
                  <button onClick={handleDeleteRule} style={{ padding: '0.5rem 1rem', background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '6px', fontWeight: 500, marginRight: 'auto' }}>Delete Rule</button>
                )}
                <button onClick={() => setSelectedRule(null)} style={{ padding: '0.5rem 1rem', background: 'white', border: '1px solid #cbd5e1', borderRadius: '6px', fontWeight: 500 }}>Cancel</button>
                <button onClick={handleSaveRule} className="btn-primary">Save Rule</button>
              </div>
            </div>
          </div>
        )
      }

      {/* PROFILE MODAL */}
      {
        isProfileModalOpen && selectedProfile && (
          <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
            <div style={{ background: 'white', padding: '2.5rem', borderRadius: '12px', width: '100%', maxWidth: '800px', maxHeight: '90vh', overflowY: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <h2 style={{ margin: 0 }}>{selectedProfile.id ? 'Edit Profile' : 'Create New Profile'}</h2>
                <button onClick={() => setIsProfileModalOpen(false)} style={{ background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer', color: '#94a3b8' }}>✕</button>
              </div>

              <div style={{ marginBottom: '2rem' }}>
                <label className="form-label" style={{ marginBottom: '0.5rem', display: 'block', fontWeight: 600 }}>
                  Profile Name <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. Sales Representative"
                  value={selectedProfile.name}
                  onChange={e => setSelectedProfile({ ...selectedProfile, name: e.target.value })}
                  required
                />
              </div>



              <div style={{ marginBottom: '2rem' }}>
                <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem' }}>Module Permissions Matrix</h3>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                      <th style={{ padding: '0.75rem', textAlign: 'left', fontWeight: 600, color: '#64748b', fontSize: '0.85rem' }}>MODULE</th>
                      <th style={{ padding: '0.75rem', textAlign: 'center', fontWeight: 600, color: '#64748b', fontSize: '0.85rem' }}>VIEW</th>
                      <th style={{ padding: '0.75rem', textAlign: 'center', fontWeight: 600, color: '#64748b', fontSize: '0.85rem' }}>CREATE</th>
                      <th style={{ padding: '0.75rem', textAlign: 'center', fontWeight: 600, color: '#64748b', fontSize: '0.85rem' }}>EDIT</th>
                      <th style={{ padding: '0.75rem', textAlign: 'center', fontWeight: 600, color: '#64748b', fontSize: '0.85rem' }}>DELETE</th>
                      <th style={{ padding: '0.75rem', textAlign: 'center', fontWeight: 600, color: '#64748b', fontSize: '0.85rem' }}>EXPORT</th>
                      <th style={{ padding: '0.75rem', textAlign: 'left', fontWeight: 600, color: '#64748b', fontSize: '0.85rem' }}>DATA ACCESS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {['Lead', 'Deal', 'Account', 'Task', 'Product', 'Whatsapp', 'Campaigns', ...customModules.map(m => m.name)].map(mod => (
                      <tr key={mod} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '0.75rem', fontWeight: 500 }}>{mod === 'Campaigns' ? 'Outreach' : mod}</td>
                        {['view', 'create', 'edit', 'delete', 'export'].map(action => (
                          <td key={action} style={{ padding: '0.75rem', textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              checked={selectedProfile.permissions?.[mod]?.[action] || false}
                              onChange={(e) => {
                                const newPerms = { ...selectedProfile.permissions };
                                if (!newPerms[mod]) newPerms[mod] = { view: false, create: false, edit: false, delete: false, export: false, visibility: 'public' };
                                newPerms[mod][action] = e.target.checked;

                                // Auto-check View if others are selected
                                if (e.target.checked && action !== 'view') {
                                  newPerms[mod]['view'] = true;
                                }
                                // Auto-uncheck others if View is unchecked
                                if (!e.target.checked && action === 'view') {
                                  newPerms[mod]['create'] = false;
                                  newPerms[mod]['edit'] = false;
                                  newPerms[mod]['delete'] = false;
                                  newPerms[mod]['export'] = false;
                                }

                                setSelectedProfile({ ...selectedProfile, permissions: newPerms });
                              }}
                            />
                          </td>
                        ))}
                        <td style={{ padding: '0.75rem' }}>
                          <select
                            className="form-input"
                            style={{ padding: '0.25rem 0.5rem', fontSize: '0.875rem' }}
                            value={selectedProfile.permissions?.[mod]?.visibility || 'public'}
                            onChange={(e) => {
                              const newPerms = { ...selectedProfile.permissions };
                              if (!newPerms[mod]) newPerms[mod] = { view: false, create: false, edit: false, delete: false, visibility: 'public' };
                              newPerms[mod].visibility = e.target.value;
                              setSelectedProfile({ ...selectedProfile, permissions: newPerms });
                            }}
                          >
                            <option value="public">Public (All Records)</option>
                            <option value="hierarchy">Hierarchy (Self + Subordinates)</option>
                            <option value="private">Private (Owner Only)</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
                {selectedProfile.id && (
                  <button onClick={() => handleDeleteProfile(selectedProfile.id)} style={{ padding: '0.5rem 1rem', background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '6px', fontWeight: 500, marginRight: 'auto' }}>Delete Profile</button>
                )}
                <button onClick={() => setIsProfileModalOpen(false)} style={{ padding: '0.5rem 1rem', background: 'white', border: '1px solid #cbd5e1', borderRadius: '6px', fontWeight: 500 }}>Cancel</button>
                <button onClick={handleSaveProfile} className="btn-primary">Save Profile</button>
              </div>
            </div>
          </div>
        )
      }


      {/* SMART INVITE USER MODAL */}
      {
        isInviteModalOpen && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ position: 'absolute', inset: 0, background: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(2px)' }} onClick={() => setIsInviteModalOpen(false)}></div>
            <div style={{ background: 'white', padding: '1.75rem', borderRadius: '12px', width: '100%', maxWidth: '560px', position: 'relative', zIndex: 10, border: '1px solid #e2e8f0', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)' }}>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#0f172a' }}>Invite Team Member</h3>
                  <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>Configure member position, manager hierarchy and permission profile.</p>
                </div>
                <button onClick={() => setIsInviteModalOpen(false)} style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: '#94a3b8', padding: '2px' }}>✕</button>
              </div>

              <form onSubmit={handleInviteUser}>
                {/* 1. Full Name & Nickname */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem', display: 'block' }}>
                      Full Name <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <input
                      type="text"
                      className="form-input bg-white"
                      placeholder="e.g. Priya Sharma"
                      value={inviteData.name}
                      onChange={e => handleFullNameChange(e.target.value)}
                      required
                      style={{ fontSize: '0.85rem' }}
                    />
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', margin: 0 }}>
                        Nickname <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      {nickCheckStatus === 'checking' && (
                        <span style={{ fontSize: '0.7rem', color: '#64748b' }}>Checking...</span>
                      )}
                      {nickCheckStatus === 'available' && (
                        <span style={{ fontSize: '0.7rem', color: '#16a34a', fontWeight: 600 }}>✓ Available</span>
                      )}
                      {nickCheckStatus === 'taken' && (
                        <span style={{ fontSize: '0.7rem', color: '#dc2626', fontWeight: 600 }}>✕ Taken</span>
                      )}
                    </div>
                    <input
                      type="text"
                      className="form-input bg-white"
                      placeholder="e.g. priya.s"
                      value={inviteData.nickname}
                      onChange={e => {
                        const sanitized = e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '');
                        // Agar user ne poora clear kar diya, toh auto-sync dubara activate karein
                        setIsNickManuallyEdited(sanitized.length > 0);
                        setInviteData({ ...inviteData, nickname: sanitized });
                      }}
                      required
                      style={{
                        fontSize: '0.85rem',
                        borderColor: nickCheckStatus === 'taken' ? '#f87171' : nickCheckStatus === 'available' ? '#86efac' : undefined
                      }}
                    />
                    <span style={{ fontSize: '0.68rem', color: '#94a3b8', display: 'block', marginTop: '2px' }}>
                      Auto-generated from name. Used on cards & tags.
                    </span>
                  </div>
                </div>

                {/* 2. Email Address */}
                <div style={{ marginBottom: '1rem' }}>
                  <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem', display: 'block' }}>
                    Email Address <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="email"
                    className="form-input bg-white"
                    placeholder="colleague@company.com"
                    value={inviteData.email}
                    onChange={e => setInviteData({ ...inviteData, email: e.target.value })}
                    required
                    style={{ fontSize: '0.85rem' }}
                  />
                </div>

                {/* 3. Position & Hierarchy */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', margin: 0 }}>Role / Designation</label>
                      <button
                        type="button"
                        onClick={() => setIsDesignationModalOpen(true)}
                        style={{ background: 'none', border: 'none', color: '#3b82f6', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                      >
                        + Manage
                      </button>
                    </div>
                    {(() => {
                      const activeCeo = orgUsers.find(u => u.role?.toLowerCase() === 'ceo');
                      return (
                        <select
                          className="form-input bg-white"
                          value={inviteData.role}
                          onChange={e => setInviteData({ ...inviteData, role: e.target.value })}
                          style={{ fontSize: '0.85rem' }}
                        >
                          {designations.map(d => {
                            const isCeo = d.name.toLowerCase() === 'ceo';
                            const isCeoDisabled = isCeo && activeCeo;
                            return (
                              <option key={d.name} value={d.name} disabled={isCeoDisabled}>
                                {d.name} {isCeoDisabled ? `(Assigned to ${activeCeo.name || activeCeo.nickname || 'Existing CEO'})` : ''}
                              </option>
                            );
                          })}
                        </select>
                      );
                    })()}

                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem', display: 'block' }}>Reports To (Manager)</label>
                    <select
                      className="form-input bg-white"
                      value={inviteData.reportsToId}
                      onChange={e => setInviteData({ ...inviteData, reportsToId: e.target.value })}
                      style={{ fontSize: '0.85rem' }}
                    >
                      <option value="">No Direct Manager (Top Level)</option>
                      {orgUsers.map(u => (
                        <option key={u.id} value={u.id}>
                          {u.name || u.nickname || u.email?.split('@')[0]} {u.role ? `(${u.role})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* 4. Security Profile */}
                <div style={{ marginBottom: '1.25rem' }}>
                  <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem', display: 'block' }}>
                    Security Profile <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <select
                    className="form-input bg-white"
                    value={inviteData.profileId}
                    onChange={e => setInviteData({ ...inviteData, profileId: e.target.value })}
                    required
                    style={{ fontSize: '0.85rem' }}
                  >
                    <option value="">Select a Profile Template...</option>
                    {profiles
                      .filter(p => !p.canAccessSettings && !['administrator', 'admin', 'superadmin', 'super admin'].includes(p.name?.toLowerCase()))
                      .map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))
                    }
                  </select>
                  <span style={{ fontSize: '0.72rem', color: '#64748b', display: 'block', marginTop: '4px' }}>
                    Defines module action rights (View, Edit, Delete, Export).
                  </span>
                </div>

                {inviteStatus === 'success' ? (
                  <div style={{ padding: '0.75rem', background: '#dcfce3', color: '#166534', borderRadius: '6px', textAlign: 'center', fontWeight: 600, fontSize: '0.85rem', marginBottom: '1rem' }}>
                    ✓ Invitation Sent Successfully!
                  </div>
                ) : inviteStatus && inviteStatus.startsWith('Error') ? (
                  <div style={{ padding: '0.75rem', background: '#fee2e2', color: '#991b1b', borderRadius: '6px', textAlign: 'center', fontWeight: 500, fontSize: '0.85rem', marginBottom: '1rem' }}>
                    {inviteStatus}
                  </div>
                ) : null}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid #f1f5f9' }}>
                  <button type="button" onClick={() => setIsInviteModalOpen(false)} style={{ padding: '0.45rem 1rem', background: 'white', border: '1px solid #cbd5e1', borderRadius: '6px', fontWeight: 500, fontSize: '0.85rem', color: '#475569', cursor: 'pointer' }}>Cancel</button>
                  <button type="submit" disabled={inviteStatus === 'sending' || nickCheckStatus === 'taken'} className="btn-primary" style={{ padding: '0.45rem 1.25rem', fontSize: '0.85rem', cursor: (inviteStatus === 'sending' || nickCheckStatus === 'taken') ? 'not-allowed' : 'pointer' }}>
                    {inviteStatus === 'sending' ? 'Sending...' : 'Send Invitation'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )
      }

      {/* MANAGE DESIGNATIONS MODAL */}
      {
        isDesignationModalOpen && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ position: 'absolute', inset: 0, background: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(2px)' }} onClick={() => setIsDesignationModalOpen(false)}></div>
            <div style={{ background: 'white', padding: '1.5rem', borderRadius: '12px', width: '100%', maxWidth: '480px', position: 'relative', zIndex: 10, border: '1px solid #e2e8f0', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15)' }}>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>Manage Designations / Roles</h3>
                  <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', color: '#64748b' }}>Add, rename, or clean up organizational designations.</p>
                </div>
                <button onClick={() => setIsDesignationModalOpen(false)} style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: '#94a3b8', padding: '2px' }}>✕</button>
              </div>

              {/* Add New Designation Input */}
              <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.25rem' }}>
                <input
                  type="text"
                  className="form-input bg-white"
                  placeholder="e.g. Senior Account Executive"
                  value={newDesignationName}
                  onChange={e => setNewDesignationName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddDesignation(); } }}
                  style={{ fontSize: '0.85rem', flex: 1 }}
                />
                <button
                  type="button"
                  onClick={handleAddDesignation}
                  className="btn-primary"
                  style={{ padding: '0.45rem 1rem', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
                >
                  + Add
                </button>
              </div>

              {/* Designations List */}
              <div style={{ maxHeight: '280px', overflowY: 'auto', border: '1px solid #f1f5f9', borderRadius: '8px' }}>
                {designations.length === 0 ? (
                  <div style={{ padding: '1.5rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem' }}>
                    No designations configured yet.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', divideY: '1px solid #f8fafc' }}>
                    {designations.map((d) => (
                      <div
                        key={d.name}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0.65rem 0.85rem',
                          borderBottom: '1px solid #f1f5f9',
                          background: editingDesignation?.oldName === d.name ? '#f8fafc' : 'transparent'
                        }}
                      >
                        {editingDesignation?.oldName === d.name ? (
                          <div style={{ display: 'flex', gap: '0.4rem', flex: 1, marginRight: '0.5rem' }}>
                            <input
                              type="text"
                              className="form-input bg-white"
                              value={editingDesignation.newName}
                              onChange={e => setEditingDesignation({ ...editingDesignation, newName: e.target.value })}
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleUpdateDesignation(editingDesignation.oldName, editingDesignation.newName);
                                }
                              }}
                              autoFocus
                              style={{ fontSize: '0.82rem', padding: '0.25rem 0.5rem' }}
                            />
                            <button
                              type="button"
                              onClick={() => handleUpdateDesignation(editingDesignation.oldName, editingDesignation.newName)}
                              style={{ padding: '0.25rem 0.6rem', background: '#10b981', color: 'white', border: 'none', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingDesignation(null)}
                              style={{ padding: '0.25rem 0.6rem', background: '#e2e8f0', color: '#475569', border: 'none', borderRadius: '4px', fontSize: '0.75rem', cursor: 'pointer' }}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <span style={{ fontSize: '0.85rem', fontWeight: 500, color: '#1e293b' }}>{d.name}</span>
                              <span style={{
                                fontSize: '0.7rem',
                                padding: '1px 6px',
                                borderRadius: '10px',
                                background: d.assignedCount > 0 ? '#e0f2fe' : '#f1f5f9',
                                color: d.assignedCount > 0 ? '#0369a1' : '#64748b',
                                fontWeight: 600
                              }}>
                                {d.assignedCount} assigned
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <button
                                type="button"
                                onClick={() => setEditingDesignation({ oldName: d.name, newName: d.name })}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.25rem',
                                  padding: '0.25rem 0.6rem',
                                  background: '#f8fafc',
                                  border: '1px solid #e2e8f0',
                                  borderRadius: '6px',
                                  color: '#475569',
                                  cursor: 'pointer',
                                  fontSize: '0.75rem',
                                  fontWeight: 500,
                                  transition: 'all 0.15s ease'
                                }}
                                onMouseEnter={e => { e.currentTarget.style.background = '#f1f5f9'; e.currentTarget.style.borderColor = '#cbd5e1'; }}
                                onMouseLeave={e => { e.currentTarget.style.background = '#f8fafc'; e.currentTarget.style.borderColor = '#e2e8f0'; }}
                              >
                                ✏️ Rename
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteDesignation(d.name)}
                                disabled={d.assignedCount > 0}
                                title={d.assignedCount > 0 ? "Cannot delete: currently assigned to members or invites" : "Delete designation"}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.25rem',
                                  padding: '0.25rem 0.6rem',
                                  background: d.assignedCount > 0 ? '#f8fafc' : '#fef2f2',
                                  border: d.assignedCount > 0 ? '1px solid #e2e8f0' : '1px solid #fecaca',
                                  borderRadius: '6px',
                                  color: d.assignedCount > 0 ? '#94a3b8' : '#dc2626',
                                  cursor: d.assignedCount > 0 ? 'not-allowed' : 'pointer',
                                  fontSize: '0.75rem',
                                  fontWeight: 500,
                                  opacity: d.assignedCount > 0 ? 0.6 : 1,
                                  transition: 'all 0.15s ease'
                                }}
                                onMouseEnter={e => {
                                  if (d.assignedCount === 0) {
                                    e.currentTarget.style.background = '#fee2e2';
                                  }
                                }}
                                onMouseLeave={e => {
                                  if (d.assignedCount === 0) {
                                    e.currentTarget.style.background = '#fef2f2';
                                  }
                                }}
                              >
                                🗑️ Delete
                              </button>
                            </div>
                            {deleteProfileModal.isOpen && (() => {
                              const eligibleTargets = profiles.filter(
                                p => p.id !== deleteProfileModal.profile?.id && !p.canAccessSettings && p.name?.toLowerCase() !== 'superadmin'
                              );
                              return (
                                <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(2px)' }}>
                                  <div style={{ background: 'white', borderRadius: '12px', width: '100%', maxWidth: '440px', padding: '1.5rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', border: '1px solid #e2e8f0' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                                      <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>Delete Profile</h3>
                                      <button
                                        onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                        style={{ background: 'none', border: 'none', fontSize: '1.1rem', cursor: 'pointer', color: '#64748b' }}
                                      >
                                        ✕
                                      </button>
                                    </div>
                                    <p style={{ margin: '0 0 1rem 0', fontSize: '0.9rem', color: '#475569' }}>
                                      Are you sure you want to delete <strong>{deleteProfileModal.profile?.name}</strong>?
                                    </p>

                                    {eligibleTargets.length === 0 ? (
                                      <div style={{ padding: '0.75rem', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                        No other non-SuperAdmin profile is available to reassign users. Please create another profile first.
                                      </div>
                                    ) : (
                                      <div style={{ marginBottom: '1rem' }}>
                                        <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '0.4rem' }}>
                                          Reassign existing users to:
                                        </label>
                                        <select
                                          value={deleteProfileModal.targetProfileId}
                                          onChange={(e) => setDeleteProfileModal(prev => ({ ...prev, targetProfileId: e.target.value }))}
                                          style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', color: '#0f172a', background: 'white' }}
                                        >
                                          {eligibleTargets.map(p => (
                                            <option key={p.id} value={p.id}>{p.name}</option>
                                          ))}
                                        </select>
                                      </div>
                                    )}

                                    {deleteProfileModal.error && (
                                      <div style={{ padding: '0.6rem 0.75rem', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                        {deleteProfileModal.error}
                                      </div>
                                    )}

                                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                                      <button
                                        onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                        style={{ padding: '0.5rem 1rem', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', cursor: 'pointer', color: '#334155', fontWeight: 500 }}
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        onClick={confirmDeleteProfile}
                                        disabled={deleteProfileModal.isDeleting || eligibleTargets.length === 0}
                                        style={{
                                          padding: '0.5rem 1rem',
                                          background: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? '#fca5a5' : '#dc2626',
                                          border: 'none',
                                          borderRadius: '6px',
                                          cursor: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? 'not-allowed' : 'pointer',
                                          color: 'white',
                                          fontWeight: 600
                                        }}
                                      >
                                        {deleteProfileModal.isDeleting ? 'Deleting...' : 'Delete & Reassign'}
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.25rem' }}>
                <button
                  type="button"
                  onClick={() => setIsDesignationModalOpen(false)}
                  style={{ padding: '0.45rem 1rem', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', fontWeight: 500, fontSize: '0.85rem', color: '#475569', cursor: 'pointer' }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )
      }

      {/* EDIT MEMBER (HIERARCHY & ROLE) MODAL */}
      {/* {
        editingMember && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ position: 'absolute', inset: 0, background: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(2px)' }} onClick={() => setEditingMember(null)}></div>
            <div style={{ background: 'white', padding: '1.75rem', borderRadius: '12px', width: '100%', maxWidth: '520px', position: 'relative', zIndex: 10, border: '1px solid #e2e8f0', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)' }}>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#0f172a' }}>Edit Team Member</h3>
                  <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>Update reporting manager, organizational role, or security profile.</p>
                </div>
                <button onClick={() => setEditingMember(null)} style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: '#94a3b8', padding: '2px' }}>✕</button>
              </div>

              <form onSubmit={handleUpdateMember}>
                <div style={{ marginBottom: '1rem' }}>
                  <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem', display: 'block' }}>Full Name</label>
                  <input
                    type="text"
                    className="form-input bg-white"
                    value={editingMember.name || ''}
                    onChange={e => setEditingMember({ ...editingMember, name: e.target.value })}
                    style={{ fontSize: '0.85rem' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', margin: 0 }}>Role / Designation</label>
                      <button
                        type="button"
                        onClick={() => setIsDesignationModalOpen(true)}
                        style={{ background: 'none', border: 'none', color: '#3b82f6', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                      >
                        + Manage
                      </button>
                    </div>
                    <select
                      className="form-input bg-white"
                      value={editingMember.role || ''}
                      onChange={e => setEditingMember({ ...editingMember, role: e.target.value })}
                      style={{ fontSize: '0.85rem' }}
                    >
                      <option value="">Select Designation...</option>
                      {designations.map(d => (
                        <option key={d.name} value={d.name}>{d.name}</option>
                      ))}
                      {editingMember.role && !designations.some(d => d.name === editingMember.role) && (
                        <option value={editingMember.role}>{editingMember.role} (Legacy)</option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem', display: 'block' }}>Reports To (Manager)</label>
                    <select
                      className="form-input bg-white"
                      value={editingMember.reportsToId || ''}
                      onChange={e => setEditingMember({ ...editingMember, reportsToId: e.target.value })}
                      style={{ fontSize: '0.85rem' }}
                    >
                      <option value="">No Direct Manager (Top Level)</option>
                      {orgUsers
                        .filter(u => u.id !== editingMember.id) // Cannot report to self
                        .map(u => (
                          <option key={u.id} value={u.id}>
                            {u.name || u.nickname || u.email?.split('@')[0]} {u.role ? `(${u.role})` : ''}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div style={{ marginBottom: '1.25rem' }}>
                  <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem', display: 'block' }}>Security Profile</label>
                  <select
                    className="form-input bg-white"
                    value={editingMember.profileId || ''}
                    onChange={e => setEditingMember({ ...editingMember, profileId: e.target.value })}
                    style={{ fontSize: '0.85rem' }}
                  >
                    <option value="">Select a Profile...</option>
                    {profiles.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>

                {editMemberStatus === 'success' ? (
                  <div style={{ padding: '0.75rem', background: '#dcfce3', color: '#166534', borderRadius: '6px', textAlign: 'center', fontWeight: 600, fontSize: '0.85rem', marginBottom: '1rem' }}>
                    ✓ Member Updated Successfully!
                  </div>
                ) : editMemberStatus && editMemberStatus.startsWith('Error') ? (
                  <div style={{ padding: '0.75rem', background: '#fee2e2', color: '#991b1b', borderRadius: '6px', textAlign: 'center', fontWeight: 500, fontSize: '0.85rem', marginBottom: '1rem' }}>
                    {editMemberStatus}
                  </div>
                ) : null}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid #f1f5f9' }}>
                  <button type="button" onClick={() => setEditingMember(null)} style={{ padding: '0.45rem 1rem', background: 'white', border: '1px solid #cbd5e1', borderRadius: '6px', fontWeight: 500, fontSize: '0.85rem', color: '#475569', cursor: 'pointer' }}>Cancel</button>
                  <button type="submit" disabled={editMemberStatus === 'saving'} className="btn-primary" style={{ padding: '0.45rem 1.25rem', fontSize: '0.85rem', cursor: editMemberStatus === 'saving' ? 'not-allowed' : 'pointer' }}>
                    {editMemberStatus === 'saving' ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )
      } */}

      {/* EDIT MEMBER (PHOTO, NICKNAME, ROLE & HIERARCHY) MODAL */}
      {
        editingMember && (() => {
          const isTargetSuperAdmin = editingMember.profileId && profiles.find(p => p.id === editingMember.profileId && (p.canAccessSettings || ['administrator', 'admin', 'superadmin', 'super admin'].includes(p.name?.toLowerCase())));

          return (
            <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ position: 'absolute', inset: 0, background: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(2px)' }} onClick={() => setEditingMember(null)}></div>
              <div style={{ background: 'white', padding: '1.75rem', borderRadius: '12px', width: '100%', maxWidth: '540px', position: 'relative', zIndex: 10, border: '1px solid #e2e8f0', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)' }}>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#0f172a' }}>Edit Team Member</h3>
                    <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>Manage user photo, nickname, designation, and reporting hierarchy.</p>
                  </div>
                  <button onClick={() => setEditingMember(null)} style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: '#94a3b8', padding: '2px' }}>✕</button>
                </div>

                <form onSubmit={handleUpdateMember}>
                  {/* Avatar Upload Header */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.25rem', padding: '0.85rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #f1f5f9' }}>
                    <div style={{
                      width: '64px',
                      height: '64px',
                      borderRadius: '50%',
                      backgroundColor: '#e2e8f0',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      position: 'relative',
                      border: '2px dashed #cbd5e1'
                    }}>
                      {editingMember.avatarUrl ? (
                        <img src={editingMember.avatarUrl} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <span style={{ fontSize: '1.5rem', color: '#94a3b8' }}>👤</span>
                      )}
                    </div>
                    <div>
                      <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
                        <label style={{
                          padding: '0.35rem 0.75rem',
                          background: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: '6px',
                          color: '#4f46e5',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          cursor: isUploadingEditAvatar ? 'not-allowed' : 'pointer'
                        }}>
                          {isUploadingEditAvatar ? 'Uploading...' : 'Change Photo'}
                          <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleEditMemberPhoto} disabled={isUploadingEditAvatar} />
                        </label>
                        {editingMember.avatarUrl && (
                          <button
                            type="button"
                            onClick={() => setEditingMember(prev => ({ ...prev, avatarUrl: '' }))}
                            style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '0.78rem', cursor: 'pointer', textDecoration: 'underline' }}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block', marginTop: '4px' }}>
                        JPG, PNG or WEBP (Max 5MB)
                      </span>
                    </div>
                  </div>

                  {/* Full Name & Nickname */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                    <div>
                      <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem', display: 'block' }}>Full Name</label>
                      <input
                        type="text"
                        className="form-input bg-white"
                        value={editingMember.name || ''}
                        onChange={e => setEditingMember({ ...editingMember, name: e.target.value })}
                        style={{ fontSize: '0.85rem' }}
                      />
                    </div>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                        <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', margin: 0 }}>Nickname</label>
                        {editNickStatus === 'checking' && (
                          <span style={{ fontSize: '0.7rem', color: '#64748b' }}>Checking...</span>
                        )}
                        {editNickStatus === 'available' && (
                          <span style={{ fontSize: '0.7rem', color: '#16a34a', fontWeight: 600 }}>✓ Available</span>
                        )}
                        {editNickStatus === 'taken' && (
                          <span style={{ fontSize: '0.7rem', color: '#dc2626', fontWeight: 600 }}>✕ Taken</span>
                        )}
                      </div>
                      <input
                        type="text"
                        className="form-input bg-white"
                        placeholder="e.g. gaurav.k"
                        value={editingMember.nickname || ''}
                        onChange={e => setEditingMember({ ...editingMember, nickname: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '') })}
                        style={{
                          fontSize: '0.85rem',
                          borderColor: editNickStatus === 'taken' ? '#f87171' : editNickStatus === 'available' ? '#86efac' : undefined
                        }}
                      />
                    </div>
                  </div>

                  {/* Position & Hierarchy */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                        <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', margin: 0 }}>Role / Designation</label>
                        {!isTargetSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => setIsDesignationModalOpen(true)}
                            style={{ background: 'none', border: 'none', color: '#3b82f6', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                          >
                            + Manage
                          </button>
                        )}
                      </div>
                      {isTargetSuperAdmin ? (
                        <input
                          type="text"
                          value={`${editingMember.role || 'CEO'} (Primary Owner)`}
                          disabled
                          readOnly
                          style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0', background: '#f8fafc', color: '#64748b', fontSize: '0.85rem', cursor: 'not-allowed' }}
                        />
                      ) : (
                        (() => {
                          const activeCeo = orgUsers.find(u => u.role?.toLowerCase() === 'ceo' && u.id !== editingMember.id);
                          return (
                            <select
                              className="form-input bg-white"
                              value={editingMember.role || ''}
                              onChange={e => setEditingMember({ ...editingMember, role: e.target.value })}
                              style={{ fontSize: '0.85rem' }}
                            >
                              {designations.map(d => {
                                const isCeo = d.name.toLowerCase() === 'ceo';
                                const isCeoDisabled = isCeo && activeCeo;
                                return (
                                  <option key={d.name} value={d.name} disabled={isCeoDisabled}>
                                    {d.name} {isCeoDisabled ? `(Assigned to ${activeCeo.name || activeCeo.nickname || 'Existing CEO'})` : ''}
                                  </option>
                                );
                              })}
                              {editingMember.role && !designations.some(d => d.name === editingMember.role) && (
                                <option value={editingMember.role}>{editingMember.role} (Legacy)</option>
                              )}
                            </select>
                          );
                        })()
                      )}
                    </div>

                    <div>
                      <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem', display: 'block' }}>Reports To (Manager)</label>
                      {isTargetSuperAdmin ? (
                        <input
                          type="text"
                          value="Top Level (Superadmin)"
                          disabled
                          readOnly
                          style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0', background: '#f8fafc', color: '#64748b', fontSize: '0.85rem', cursor: 'not-allowed' }}
                        />
                      ) : (
                        <select
                          className="form-input bg-white"
                          value={editingMember.reportsToId || ''}
                          onChange={e => setEditingMember({ ...editingMember, reportsToId: e.target.value })}
                          style={{ fontSize: '0.85rem' }}
                        >
                          <option value="">No Direct Manager (Top Level)</option>
                          {orgUsers
                            .filter(u => u.id !== editingMember.id)
                            .map(u => (
                              <option key={u.id} value={u.id}>
                                {u.name || u.nickname || u.email?.split('@')[0]} {u.role ? `(${u.role})` : ''}
                              </option>
                            ))}
                        </select>
                      )}
                    </div>
                  </div>

                  {/* Security Profile */}
                  <div style={{ marginBottom: '1.25rem' }}>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem', display: 'block' }}>Security Profile</label>
                    {isTargetSuperAdmin ? (
                      <div style={{ padding: '0.55rem 0.75rem', background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '6px', fontSize: '0.85rem', color: '#047857', fontWeight: 600 }}>
                        Administrator (Reserved - System Superadmin)
                      </div>
                    ) : (
                      <select
                        className="form-input bg-white"
                        value={editingMember.profileId || ''}
                        onChange={e => setEditingMember({ ...editingMember, profileId: e.target.value })}
                        style={{ fontSize: '0.85rem' }}
                      >
                        <option value="">Select a Profile...</option>
                        {profiles
                          .filter(p => !p.canAccessSettings && !['administrator', 'admin', 'superadmin', 'super admin'].includes(p.name?.toLowerCase())).map(p => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                      </select>
                    )}
                  </div>

                  {/* WhatsApp Number & Alerts Toggle */}
                  <div style={{ marginBottom: '1.25rem', padding: '0.85rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    <div style={{ marginBottom: '0.75rem' }}>
                      <DynamicField
                        field={{ name: 'whatsappNumber', label: 'WhatsApp Number', type: 'phone' }}
                        value={editingMember.whatsappNumber || ''}
                        onChange={(_, val) => setEditingMember({
                          ...editingMember,
                          whatsappNumber: val,
                          whatsappAlertsEnabled: val ? editingMember.whatsappAlertsEnabled : false
                        })}
                      />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: editingMember.whatsappNumber ? 'pointer' : 'not-allowed', opacity: editingMember.whatsappNumber ? 1 : 0.6 }}>
                        <input
                          type="checkbox"
                          disabled={!editingMember.whatsappNumber}
                          checked={Boolean(editingMember.whatsappNumber && editingMember.whatsappAlertsEnabled)}
                          onChange={(e) => setEditingMember({ ...editingMember, whatsappAlertsEnabled: e.target.checked })}
                          style={{ width: '16px', height: '16px', accentColor: '#4f46e5', cursor: editingMember.whatsappNumber ? 'pointer' : 'not-allowed' }}
                        />
                        <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#334155' }}>Enable WhatsApp Task Alerts</span>
                      </label>
                      <button
                        type="button"
                        disabled={!editingMember.whatsappNumber}
                        onClick={async () => {
                          try {
                            const token = await getAuthToken();
                            const res = await fetch('/api/whatsapp/test-alert', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                              body: JSON.stringify({
                                whatsappNumber: editingMember.whatsappNumber,
                                targetName: editingMember.nickname || editingMember.name || 'Team Member'
                              })
                            });
                            const data = await res.json();
                            if (res.ok) {
                              toast.success('Test WhatsApp message sent!');
                            } else {
                              toast.error(data.error || 'Failed to send test message');
                            }
                          } catch (err) {
                            toast.error('Failed to send test message');
                          }
                        }}
                        style={{
                          padding: '0.3rem 0.7rem',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          background: editingMember.whatsappNumber ? '#ffffff' : '#f1f5f9',
                          color: editingMember.whatsappNumber ? '#0f172a' : '#94a3b8',
                          cursor: editingMember.whatsappNumber ? 'pointer' : 'not-allowed'
                        }}
                      >
                        Send Test
                      </button>
                    </div>
                  </div>

                  {editMemberStatus === 'success' ? (
                    <div style={{ padding: '0.75rem', background: '#dcfce3', color: '#166534', borderRadius: '6px', textAlign: 'center', fontWeight: 600, fontSize: '0.85rem', marginBottom: '1rem' }}>
                      ✓ Member Updated Successfully!
                    </div>
                  ) : editMemberStatus && editMemberStatus.startsWith('Error') ? (
                    <div style={{ padding: '0.75rem', background: '#fee2e2', color: '#991b1b', borderRadius: '6px', textAlign: 'center', fontWeight: 500, fontSize: '0.85rem', marginBottom: '1rem' }}>
                      {editMemberStatus}
                    </div>
                  ) : null}

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid #f1f5f9' }}>
                    <button type="button" onClick={() => setEditingMember(null)} style={{ padding: '0.45rem 1rem', background: 'white', border: '1px solid #cbd5e1', borderRadius: '6px', fontWeight: 500, fontSize: '0.85rem', color: '#475569', cursor: 'pointer' }}>Cancel</button>
                    <button type="submit" disabled={editMemberStatus === 'saving' || editNickStatus === 'taken'} className="btn-primary" style={{ padding: '0.45rem 1.25rem', fontSize: '0.85rem', cursor: (editMemberStatus === 'saving' || editNickStatus === 'taken') ? 'not-allowed' : 'pointer' }}>
                      {editMemberStatus === 'saving' ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          );
        })()
      }

      {/* OFFBOARDING / REASSIGN RECORDS MODAL */}
      {reassignModal.isOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(3px)' }} onClick={() => !reassignModal.isSubmitting && setReassignModal(prev => ({ ...prev, isOpen: false }))}></div>
          <div style={{ background: 'white', padding: '2rem', borderRadius: '14px', width: '100%', maxWidth: '520px', position: 'relative', zIndex: 10, border: '1px solid #e2e8f0', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15)' }}>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#fee2e2', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem', fontWeight: 'bold' }}>⚠️</div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>Reassign Records & Revoke</h3>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>User has active records that cannot be left without an owner.</p>
              </div>
            </div>

            {/* Records Summary Box */}
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '1rem', marginBottom: '1.5rem' }}>
              <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.9rem', fontWeight: 600, color: '#334155' }}>
                <strong>{reassignModal.stats?.userName}</strong> owns a total of <span style={{ color: '#ef4444', fontWeight: 700 }}>{reassignModal.stats?.totalRecords}</span> records:
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem', fontSize: '0.85rem', color: '#64748b' }}>
                <div>• Leads: <strong>{reassignModal.stats?.leadsCount}</strong></div>
                <div>• Deals: <strong>{reassignModal.stats?.dealsCount}</strong></div>
                <div>• Tasks: <strong>{reassignModal.stats?.tasksCount}</strong></div>
                <div>• Custom Modules: <strong>{reassignModal.stats?.customRecordsCount}</strong></div>
              </div>
            </div>

            {/* Select New Owner Dropdown */}
            <div style={{ marginBottom: '1.75rem' }}>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#334155', marginBottom: '0.5rem' }}>
                Select New Owner for these records <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <select
                value={reassignModal.newOwnerId}
                onChange={e => setReassignModal(prev => ({ ...prev, newOwnerId: e.target.value }))}
                style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', outline: 'none', background: 'white' }}
              >
                <option value="">-- Choose an active team member --</option>
                {orgUsers
                  .filter(u => u.id !== reassignModal.user?.id && u.isActive)
                  .map(u => (
                    <option key={u.id} value={u.id}>
                      {u.name || u.nickname || u.email} ({u.role || u.profile?.name || 'Member'})
                    </option>
                  ))}
              </select>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button
                type="button"
                disabled={reassignModal.isSubmitting}
                onClick={() => setReassignModal(prev => ({ ...prev, isOpen: false }))}
                style={{ padding: '0.55rem 1rem', background: 'white', border: '1px solid #cbd5e1', borderRadius: '6px', fontWeight: 500, fontSize: '0.85rem', color: '#475569', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={reassignModal.isSubmitting || !reassignModal.newOwnerId}
                onClick={handleConfirmReassignAndRevoke}
                style={{
                  padding: '0.55rem 1.25rem',
                  background: (!reassignModal.newOwnerId || reassignModal.isSubmitting) ? '#94a3b8' : '#ef4444',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  cursor: (!reassignModal.newOwnerId || reassignModal.isSubmitting) ? 'not-allowed' : 'pointer'
                }}
              >
                {reassignModal.isSubmitting ? 'Transferring & Revoking...' : 'Reassign All & Revoke'}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* TRANSFER SUPERADMIN OWNERSHIP MODAL */}
      {transferModal.isOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 10002, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(3px)' }} onClick={() => !transferModal.isSubmitting && setTransferModal(prev => ({ ...prev, isOpen: false }))}></div>
          <div style={{ background: 'white', padding: '1.75rem', borderRadius: '12px', width: '100%', maxWidth: '520px', position: 'relative', zIndex: 10, border: '1px solid #e2e8f0', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)' }}>

            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '50%', background: '#e0e7ff', color: '#4338ca', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.3rem', flexShrink: 0 }}>
                👑
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>Transfer Superadmin Ownership</h3>
                <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>Hand over Primary Owner privileges, root hierarchy, and settings access.</p>
              </div>
            </div>

            <div style={{ background: '#fef3c7', border: '1px solid #fde68a', borderRadius: '8px', padding: '0.85rem', marginBottom: '1.25rem', fontSize: '0.82rem', color: '#92400e', lineHeight: 1.45 }}>
              ⚠️ <strong>Warning:</strong> You are transferring primary ownership of this organization. Once confirmed, you will be reassigned to standard permissions and automatically redirected to Dashboard.
            </div>

            {/* 1. Select Target Member */}
            {/* 1. Select Target Member */}
            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '0.4rem' }}>
                Select New Superadmin <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <select
                value={transferModal.targetUserId}
                onChange={e => setTransferModal(prev => ({ ...prev, targetUserId: e.target.value }))}
                style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', outline: 'none', background: 'white' }}
              >
                <option value="">-- Choose active member to promote --</option>
                {orgUsers
                  .filter(u => u.isActive && !u.profile?.canAccessSettings && !['administrator', 'admin', 'superadmin', 'super admin'].includes(u.profile?.name?.toLowerCase()))
                  .map(u => (
                    <option key={u.id} value={u.id}>
                      {u.name || u.nickname || u.email} ({u.role || 'Member'})
                    </option>
                  ))}
              </select>
            </div>

            {/* 2. Live Automatic Swap Preview Card */}
            {transferModal.targetUserId && (() => {
              const target = orgUsers.find(u => u.id === transferModal.targetUserId);
              const currentUserRecord = orgUsers.find(u => u.id === user?.id) || user;
              if (!target) return null;

              return (
                <div style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '0.85rem 1rem',
                  marginBottom: '1.25rem',
                  fontSize: '0.82rem'
                }}>
                  <div style={{ fontWeight: 600, color: '#1e293b', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span>🔄</span> Automatic 1:1 Exchange Preview:
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', color: '#475569' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dashed #e2e8f0', paddingBottom: '0.35rem' }}>
                      <span><strong>New Superadmin:</strong> {target.name || target.nickname || target.email}</span>
                      <span style={{ color: '#16a34a', fontWeight: 600 }}>➡️ {currentUserRecord?.role || 'CEO'} (Administrator)</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '0.15rem' }}>
                      <span><strong>You (Demoted):</strong> {currentUserRecord?.name || currentUserRecord?.nickname || currentUserRecord?.email}</span>
                      <span style={{ color: '#4f46e5', fontWeight: 600 }}>➡️ {target.role || 'Junior Associate'} ({target.profile?.name || 'Standard User'})</span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 3. Reassign Records Checkbox */}
            <div style={{ marginBottom: '1.5rem', background: '#f8fafc', padding: '0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.85rem', color: '#1e293b', fontWeight: 500, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={transferModal.reassignRecords}
                  onChange={e => setTransferModal(prev => ({ ...prev, reassignRecords: e.target.checked }))}
                  style={{ width: '16px', height: '16px', accentColor: '#4338ca', cursor: 'pointer' }}
                />
                Reassign all my existing records (Leads, Deals, Tasks) to the new Superadmin
              </label>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button
                type="button"
                disabled={transferModal.isSubmitting}
                onClick={() => setTransferModal(prev => ({ ...prev, isOpen: false }))}
                style={{ padding: '0.55rem 1rem', background: 'white', border: '1px solid #cbd5e1', borderRadius: '6px', fontWeight: 500, fontSize: '0.85rem', color: '#475569', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={transferModal.isSubmitting || !transferModal.targetUserId}
                onClick={handleConfirmTransferOwnership}
                style={{
                  padding: '0.55rem 1.25rem',
                  background: (!transferModal.targetUserId || transferModal.isSubmitting) ? '#94a3b8' : '#4338ca',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  cursor: (!transferModal.targetUserId || transferModal.isSubmitting) ? 'not-allowed' : 'pointer'
                }}
              >
                {transferModal.isSubmitting ? 'Transferring Ownership...' : 'Confirm & Transfer Ownership'}
              </button>
            </div>

          </div>
        </div>
      )}


      <ConfirmModal {...confirmState} />
      {/* CREATE BLUEPRINT MODAL */}
      {
        createBlueprintModal.isOpen && (
          <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
            <div style={{ backgroundColor: 'white', borderRadius: '12px', padding: '1.5rem', width: '400px', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)' }}>
              <h3 style={{ margin: '0 0 1.5rem 0', fontSize: '1.25rem', color: '#0f172a', fontWeight: 600 }}>Create New Blueprint</h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '0.5rem' }}>Blueprint Name</label>
                  <input
                    type="text"
                    value={createBlueprintModal.name}
                    onChange={(e) => setCreateBlueprintModal({ ...createBlueprintModal, name: e.target.value })}
                    placeholder="e.g. Enterprise Sales Flow"
                    style={{ width: '100%', padding: '0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '0.9rem', outline: 'none' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '0.5rem' }}>Target Module</label>
                  <select
                    value={createBlueprintModal.module}
                    onChange={(e) => setCreateBlueprintModal({ ...createBlueprintModal, module: e.target.value })}
                    style={{ width: '100%', padding: '0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '0.9rem', outline: 'none', backgroundColor: 'white', marginBottom: '1rem' }}
                  >
                    <option value="Lead">Leads</option>
                    <option value="Deal">Deals</option>
                    <option value="Task">Tasks</option>
                    {customModules.filter(m => m.isActive !== false).map(m => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>

                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '0.5rem' }}>Target Field</label>
                  <select
                    value={createBlueprintModal.targetField}
                    onChange={(e) => setCreateBlueprintModal({ ...createBlueprintModal, targetField: e.target.value })}
                    style={{ width: '100%', padding: '0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '0.9rem', outline: 'none', backgroundColor: 'white' }}
                  >
                    {createBlueprintModal.module === 'Lead' && (
                      <>
                        <option value="Lead Status">Stages</option>
                        <option value="leadSource">Lead Source</option>
                        <option value="priority">Priority</option>
                        {deleteProfileModal.isOpen && (() => {
                          const eligibleTargets = profiles.filter(
                            p => p.id !== deleteProfileModal.profile?.id && !p.canAccessSettings && p.name?.toLowerCase() !== 'superadmin'
                          );
                          return (
                            <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(2px)' }}>
                              <div style={{ background: 'white', borderRadius: '12px', width: '100%', maxWidth: '440px', padding: '1.5rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', border: '1px solid #e2e8f0' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>Delete Profile</h3>
                                  <button
                                    onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                    style={{ background: 'none', border: 'none', fontSize: '1.1rem', cursor: 'pointer', color: '#64748b' }}
                                  >
                                    ✕
                                  </button>
                                </div>
                                <p style={{ margin: '0 0 1rem 0', fontSize: '0.9rem', color: '#475569' }}>
                                  Are you sure you want to delete <strong>{deleteProfileModal.profile?.name}</strong>?
                                </p>

                                {eligibleTargets.length === 0 ? (
                                  <div style={{ padding: '0.75rem', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                    No other non-SuperAdmin profile is available to reassign users. Please create another profile first.
                                  </div>
                                ) : (
                                  <div style={{ marginBottom: '1rem' }}>
                                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '0.4rem' }}>
                                      Reassign existing users to:
                                    </label>
                                    <select
                                      value={deleteProfileModal.targetProfileId}
                                      onChange={(e) => setDeleteProfileModal(prev => ({ ...prev, targetProfileId: e.target.value }))}
                                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', color: '#0f172a', background: 'white' }}
                                    >
                                      {eligibleTargets.map(p => (
                                        <option key={p.id} value={p.id}>{p.name}</option>
                                      ))}
                                    </select>
                                  </div>
                                )}

                                {deleteProfileModal.error && (
                                  <div style={{ padding: '0.6rem 0.75rem', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                    {deleteProfileModal.error}
                                  </div>
                                )}

                                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                                  <button
                                    onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                    style={{ padding: '0.5rem 1rem', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', cursor: 'pointer', color: '#334155', fontWeight: 500 }}
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    onClick={confirmDeleteProfile}
                                    disabled={deleteProfileModal.isDeleting || eligibleTargets.length === 0}
                                    style={{
                                      padding: '0.5rem 1rem',
                                      background: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? '#fca5a5' : '#dc2626',
                                      border: 'none',
                                      borderRadius: '6px',
                                      cursor: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? 'not-allowed' : 'pointer',
                                      color: 'white',
                                      fontWeight: 600
                                    }}
                                  >
                                    {deleteProfileModal.isDeleting ? 'Deleting...' : 'Delete & Reassign'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                      </>
                    )}
                    {createBlueprintModal.module === 'Deal' && (
                      <>
                        <option value="Stage">Stage</option>
                        <option value="dealSource">Deal Source</option>
                        <option value="priority">Priority</option>
                        <option value="lossReason">Loss Reason</option>
                        {deleteProfileModal.isOpen && (() => {
                          const eligibleTargets = profiles.filter(
                            p => p.id !== deleteProfileModal.profile?.id && !p.canAccessSettings && p.name?.toLowerCase() !== 'superadmin'
                          );
                          return (
                            <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(2px)' }}>
                              <div style={{ background: 'white', borderRadius: '12px', width: '100%', maxWidth: '440px', padding: '1.5rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', border: '1px solid #e2e8f0' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>Delete Profile</h3>
                                  <button
                                    onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                    style={{ background: 'none', border: 'none', fontSize: '1.1rem', cursor: 'pointer', color: '#64748b' }}
                                  >
                                    ✕
                                  </button>
                                </div>
                                <p style={{ margin: '0 0 1rem 0', fontSize: '0.9rem', color: '#475569' }}>
                                  Are you sure you want to delete <strong>{deleteProfileModal.profile?.name}</strong>?
                                </p>

                                {eligibleTargets.length === 0 ? (
                                  <div style={{ padding: '0.75rem', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                    No other non-SuperAdmin profile is available to reassign users. Please create another profile first.
                                  </div>
                                ) : (
                                  <div style={{ marginBottom: '1rem' }}>
                                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '0.4rem' }}>
                                      Reassign existing users to:
                                    </label>
                                    <select
                                      value={deleteProfileModal.targetProfileId}
                                      onChange={(e) => setDeleteProfileModal(prev => ({ ...prev, targetProfileId: e.target.value }))}
                                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', color: '#0f172a', background: 'white' }}
                                    >
                                      {eligibleTargets.map(p => (
                                        <option key={p.id} value={p.id}>{p.name}</option>
                                      ))}
                                    </select>
                                  </div>
                                )}

                                {deleteProfileModal.error && (
                                  <div style={{ padding: '0.6rem 0.75rem', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                    {deleteProfileModal.error}
                                  </div>
                                )}

                                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                                  <button
                                    onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                    style={{ padding: '0.5rem 1rem', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', cursor: 'pointer', color: '#334155', fontWeight: 500 }}
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    onClick={confirmDeleteProfile}
                                    disabled={deleteProfileModal.isDeleting || eligibleTargets.length === 0}
                                    style={{
                                      padding: '0.5rem 1rem',
                                      background: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? '#fca5a5' : '#dc2626',
                                      border: 'none',
                                      borderRadius: '6px',
                                      cursor: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? 'not-allowed' : 'pointer',
                                      color: 'white',
                                      fontWeight: 600
                                    }}
                                  >
                                    {deleteProfileModal.isDeleting ? 'Deleting...' : 'Delete & Reassign'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                      </>
                    )}
                    {createBlueprintModal.module === 'Account' && (
                      <>
                        <option value="industry">Industry</option>
                        <option value="paymentTerms">Payment Terms</option>
                        <option value="status">Status</option>
                        {deleteProfileModal.isOpen && (() => {
                          const eligibleTargets = profiles.filter(
                            p => p.id !== deleteProfileModal.profile?.id && !p.canAccessSettings && p.name?.toLowerCase() !== 'superadmin'
                          );
                          return (
                            <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(2px)' }}>
                              <div style={{ background: 'white', borderRadius: '12px', width: '100%', maxWidth: '440px', padding: '1.5rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', border: '1px solid #e2e8f0' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>Delete Profile</h3>
                                  <button
                                    onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                    style={{ background: 'none', border: 'none', fontSize: '1.1rem', cursor: 'pointer', color: '#64748b' }}
                                  >
                                    ✕
                                  </button>
                                </div>
                                <p style={{ margin: '0 0 1rem 0', fontSize: '0.9rem', color: '#475569' }}>
                                  Are you sure you want to delete <strong>{deleteProfileModal.profile?.name}</strong>?
                                </p>

                                {eligibleTargets.length === 0 ? (
                                  <div style={{ padding: '0.75rem', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                    No other non-SuperAdmin profile is available to reassign users. Please create another profile first.
                                  </div>
                                ) : (
                                  <div style={{ marginBottom: '1rem' }}>
                                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '0.4rem' }}>
                                      Reassign existing users to:
                                    </label>
                                    <select
                                      value={deleteProfileModal.targetProfileId}
                                      onChange={(e) => setDeleteProfileModal(prev => ({ ...prev, targetProfileId: e.target.value }))}
                                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', color: '#0f172a', background: 'white' }}
                                    >
                                      {eligibleTargets.map(p => (
                                        <option key={p.id} value={p.id}>{p.name}</option>
                                      ))}
                                    </select>
                                  </div>
                                )}

                                {deleteProfileModal.error && (
                                  <div style={{ padding: '0.6rem 0.75rem', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                    {deleteProfileModal.error}
                                  </div>
                                )}

                                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                                  <button
                                    onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                    style={{ padding: '0.5rem 1rem', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', cursor: 'pointer', color: '#334155', fontWeight: 500 }}
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    onClick={confirmDeleteProfile}
                                    disabled={deleteProfileModal.isDeleting || eligibleTargets.length === 0}
                                    style={{
                                      padding: '0.5rem 1rem',
                                      background: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? '#fca5a5' : '#dc2626',
                                      border: 'none',
                                      borderRadius: '6px',
                                      cursor: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? 'not-allowed' : 'pointer',
                                      color: 'white',
                                      fontWeight: 600
                                    }}
                                  >
                                    {deleteProfileModal.isDeleting ? 'Deleting...' : 'Delete & Reassign'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                      </>
                    )}
                    {createBlueprintModal.module === 'Product' && (
                      <>
                        <option value="category">Category</option>
                        <option value="status">Status</option>
                        {deleteProfileModal.isOpen && (() => {
                          const eligibleTargets = profiles.filter(
                            p => p.id !== deleteProfileModal.profile?.id && !p.canAccessSettings && p.name?.toLowerCase() !== 'superadmin'
                          );
                          return (
                            <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(2px)' }}>
                              <div style={{ background: 'white', borderRadius: '12px', width: '100%', maxWidth: '440px', padding: '1.5rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', border: '1px solid #e2e8f0' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>Delete Profile</h3>
                                  <button
                                    onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                    style={{ background: 'none', border: 'none', fontSize: '1.1rem', cursor: 'pointer', color: '#64748b' }}
                                  >
                                    ✕
                                  </button>
                                </div>
                                <p style={{ margin: '0 0 1rem 0', fontSize: '0.9rem', color: '#475569' }}>
                                  Are you sure you want to delete <strong>{deleteProfileModal.profile?.name}</strong>?
                                </p>

                                {eligibleTargets.length === 0 ? (
                                  <div style={{ padding: '0.75rem', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                    No other non-SuperAdmin profile is available to reassign users. Please create another profile first.
                                  </div>
                                ) : (
                                  <div style={{ marginBottom: '1rem' }}>
                                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '0.4rem' }}>
                                      Reassign existing users to:
                                    </label>
                                    <select
                                      value={deleteProfileModal.targetProfileId}
                                      onChange={(e) => setDeleteProfileModal(prev => ({ ...prev, targetProfileId: e.target.value }))}
                                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', color: '#0f172a', background: 'white' }}
                                    >
                                      {eligibleTargets.map(p => (
                                        <option key={p.id} value={p.id}>{p.name}</option>
                                      ))}
                                    </select>
                                  </div>
                                )}

                                {deleteProfileModal.error && (
                                  <div style={{ padding: '0.6rem 0.75rem', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                    {deleteProfileModal.error}
                                  </div>
                                )}

                                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                                  <button
                                    onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                    style={{ padding: '0.5rem 1rem', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', cursor: 'pointer', color: '#334155', fontWeight: 500 }}
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    onClick={confirmDeleteProfile}
                                    disabled={deleteProfileModal.isDeleting || eligibleTargets.length === 0}
                                    style={{
                                      padding: '0.5rem 1rem',
                                      background: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? '#fca5a5' : '#dc2626',
                                      border: 'none',
                                      borderRadius: '6px',
                                      cursor: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? 'not-allowed' : 'pointer',
                                      color: 'white',
                                      fontWeight: 600
                                    }}
                                  >
                                    {deleteProfileModal.isDeleting ? 'Deleting...' : 'Delete & Reassign'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                      </>
                    )}
                    {createBlueprintModal.module === 'Task' && (
                      <>
                        <option value="Task Status">Task Status</option>
                        <option value="priority">Priority</option>
                        <option value="alert">Alert</option>
                        <option value="repeat">Repeat</option>
                        <option value="relatedModule">Related Module</option>
                        <option value="taskAutomation">Task Automation</option>
                        <option value="completionSource">Completion Source</option>
                        {deleteProfileModal.isOpen && (() => {
                          const eligibleTargets = profiles.filter(
                            p => p.id !== deleteProfileModal.profile?.id && !p.canAccessSettings && p.name?.toLowerCase() !== 'superadmin'
                          );
                          return (
                            <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(2px)' }}>
                              <div style={{ background: 'white', borderRadius: '12px', width: '100%', maxWidth: '440px', padding: '1.5rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', border: '1px solid #e2e8f0' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>Delete Profile</h3>
                                  <button
                                    onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                    style={{ background: 'none', border: 'none', fontSize: '1.1rem', cursor: 'pointer', color: '#64748b' }}
                                  >
                                    ✕
                                  </button>
                                </div>
                                <p style={{ margin: '0 0 1rem 0', fontSize: '0.9rem', color: '#475569' }}>
                                  Are you sure you want to delete <strong>{deleteProfileModal.profile?.name}</strong>?
                                </p>

                                {eligibleTargets.length === 0 ? (
                                  <div style={{ padding: '0.75rem', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                    No other non-SuperAdmin profile is available to reassign users. Please create another profile first.
                                  </div>
                                ) : (
                                  <div style={{ marginBottom: '1rem' }}>
                                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '0.4rem' }}>
                                      Reassign existing users to:
                                    </label>
                                    <select
                                      value={deleteProfileModal.targetProfileId}
                                      onChange={(e) => setDeleteProfileModal(prev => ({ ...prev, targetProfileId: e.target.value }))}
                                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', color: '#0f172a', background: 'white' }}
                                    >
                                      {eligibleTargets.map(p => (
                                        <option key={p.id} value={p.id}>{p.name}</option>
                                      ))}
                                    </select>
                                  </div>
                                )}

                                {deleteProfileModal.error && (
                                  <div style={{ padding: '0.6rem 0.75rem', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                    {deleteProfileModal.error}
                                  </div>
                                )}

                                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                                  <button
                                    onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                                    style={{ padding: '0.5rem 1rem', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', cursor: 'pointer', color: '#334155', fontWeight: 500 }}
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    onClick={confirmDeleteProfile}
                                    disabled={deleteProfileModal.isDeleting || eligibleTargets.length === 0}
                                    style={{
                                      padding: '0.5rem 1rem',
                                      background: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? '#fca5a5' : '#dc2626',
                                      border: 'none',
                                      borderRadius: '6px',
                                      cursor: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? 'not-allowed' : 'pointer',
                                      color: 'white',
                                      fontWeight: 600
                                    }}
                                  >
                                    {deleteProfileModal.isDeleting ? 'Deleting...' : 'Delete & Reassign'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                      </>
                    )}
                  </select>
                  <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.75rem', color: '#64748b' }}>Blueprint will track changes made to this specific field.</p>
                </div>

              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  onClick={() => setCreateBlueprintModal({ isOpen: false, name: '', module: 'Lead', targetField: 'Lead Status' })}
                  style={{ padding: '0.5rem 1rem', background: 'white', border: '1px solid #e2e8f0', borderRadius: '6px', cursor: 'pointer', color: '#475569', fontWeight: 500 }}
                >
                  Cancel
                </button>
                <button
                  onClick={async () => {
                    try {
                      const token = await getAuthToken();
                      const res = await fetch('/api/blueprint', {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          'Authorization': `Bearer ${token}`
                        },
                        body: JSON.stringify({
                          name: createBlueprintModal.name,
                          moduleType: createBlueprintModal.module,
                          targetField: createBlueprintModal.targetField
                        })
                      });
                      if (res.ok) {
                        const createdBp = await res.json();
                        toast.success("Blueprint Created Successfully!");
                        setCreateBlueprintModal({ isOpen: false, name: '', module: 'Lead', targetField: 'Lead Status' });
                        fetchBlueprintsList();
                        if (createdBp?.id) {
                          setSelectedModule(createdBp.moduleType);
                          setBlueprint({
                            ...createdBp,
                            stages: createdBp.stages || [],
                            transitions: createdBp.transitions || [],
                            fields: createdBp.fields || []
                          });
                          setCurrentView('blueprint');
                        }
                      } else {
                        alert("Error creating blueprint");
                      }
                    } catch (e) {
                      console.error(e);
                    }
                  }}
                  style={{ padding: '0.5rem 1rem', background: '#4f46e5', border: 'none', borderRadius: '6px', cursor: 'pointer', color: 'white', fontWeight: 500 }}
                >
                  Create Blueprint
                </button>
              </div>
            </div>
          </div>
        )
      }
      {/* REORDER BLUEPRINTS MODAL */}
      {
        reorderModal.isOpen && (
          <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
            <div style={{ backgroundColor: 'white', borderRadius: '12px', padding: '1.5rem', width: '450px', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)' }}>
              <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.25rem', color: '#0f172a', fontWeight: 600 }}>Reorder Blueprints</h3>
              <p style={{ margin: '0 0 1.5rem 0', fontSize: '0.85rem', color: '#64748b' }}>Set the execution priority. The blueprint at the top (Priority 1) will be checked first.</p>

              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '0.5rem' }}>Select Module</label>
                <select
                  value={reorderModal.module}
                  onChange={(e) => {
                    const mod = e.target.value;
                    const modBlueprints = allBlueprintsList.filter(bp => bp.moduleType === mod).sort((a, b) => (a.executionOrder || 0) - (b.executionOrder || 0));
                    setReorderModal({ ...reorderModal, module: mod, blueprints: modBlueprints });
                  }}

                  style={{ width: '100%', padding: '0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '0.9rem', outline: 'none', backgroundColor: 'white' }}
                >
                  <option value="Lead">Leads</option>
                  <option value="Deal">Deals</option>
                  <option value="Task">Tasks</option>
                  {customModules.filter(m => m.isActive !== false).map(m => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>

              <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', overflow: 'hidden', marginBottom: '1.5rem' }}>
                {reorderModal.blueprints.map((bp, index) => (
                  <div key={bp.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', borderBottom: index !== reorderModal.blueprints.length - 1 ? '1px solid #e2e8f0' : 'none', backgroundColor: index === 0 ? '#f8fafc' : 'white' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                      <span style={{ backgroundColor: '#e2e8f0', color: '#475569', fontSize: '0.75rem', fontWeight: 700, padding: '0.2rem 0.5rem', borderRadius: '4px' }}>#{index + 1}</span>
                      <span style={{ fontSize: '0.9rem', color: '#1e293b', fontWeight: 500 }}>{bp.name}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button onClick={() => moveBlueprintUp(index)} disabled={index === 0} style={{ padding: '0.25rem', backgroundColor: 'transparent', border: 'none', cursor: index === 0 ? 'not-allowed' : 'pointer', color: index === 0 ? '#cbd5e1' : '#64748b' }}>
                        <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M18 15l-6-6-6 6"></path></svg>
                      </button>
                      <button onClick={() => moveBlueprintDown(index)} disabled={index === reorderModal.blueprints.length - 1} style={{ padding: '0.25rem', backgroundColor: 'transparent', border: 'none', cursor: index === reorderModal.blueprints.length - 1 ? 'not-allowed' : 'pointer', color: index === reorderModal.blueprints.length - 1 ? '#cbd5e1' : '#64748b' }}>
                        <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"></path></svg>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  onClick={() => setReorderModal({ ...reorderModal, isOpen: false })}
                  style={{ padding: '0.5rem 1rem', background: 'white', border: '1px solid #e2e8f0', borderRadius: '6px', cursor: 'pointer', color: '#475569', fontWeight: 500 }}
                >
                  Cancel
                </button>
                <button
                  onClick={async () => {
                    try {
                      const payload = reorderModal.blueprints.map((bp, index) => ({
                        id: bp.id,
                        executionOrder: index + 1
                      }));

                      const token = await getAuthToken();
                      const res = await fetch('/api/blueprint/reorder', {
                        method: 'PUT',
                        headers: {
                          'Content-Type': 'application/json',
                          'Authorization': `Bearer ${token}`
                        },
                        body: JSON.stringify({ blueprints: payload })
                      });

                      if (res.ok) {
                        alert("Priority saved successfully!");
                        fetchBlueprintsList();
                        setReorderModal({ ...reorderModal, isOpen: false });
                      } else {
                        alert("Failed to save order");
                      }
                    } catch (error) {
                      console.error(error);
                      alert("An error occurred");
                    }
                  }}
                  style={{ padding: '0.5rem 1rem', background: '#4f46e5', border: 'none', borderRadius: '6px', cursor: 'pointer', color: 'white', fontWeight: 500 }}
                >
                  Save Order
                </button>

              </div>
            </div>
          </div>
        )
      }

      {deleteProfileModal.isOpen && (() => {
        const eligibleTargets = profiles.filter(
          p => p.id !== deleteProfileModal.profile?.id && !p.canAccessSettings && p.name?.toLowerCase() !== 'superadmin'
        );
        return (
          <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(2px)' }}>
            <div style={{ background: 'white', borderRadius: '12px', width: '100%', maxWidth: '440px', padding: '1.5rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>Delete Profile</h3>
                <button
                  onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                  style={{ background: 'none', border: 'none', fontSize: '1.1rem', cursor: 'pointer', color: '#64748b' }}
                >
                  ✕
                </button>
              </div>
              <p style={{ margin: '0 0 1rem 0', fontSize: '0.9rem', color: '#475569' }}>
                Are you sure you want to delete <strong>{deleteProfileModal.profile?.name}</strong>?
              </p>

              {eligibleTargets.length === 0 ? (
                <div style={{ padding: '0.75rem', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.85rem', marginBottom: '1rem' }}>
                  No other non-SuperAdmin profile is available to reassign users. Please create another profile first.
                </div>
              ) : (
                <div style={{ marginBottom: '1rem' }}>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '0.4rem' }}>
                    Reassign existing users to:
                  </label>
                  <select
                    value={deleteProfileModal.targetProfileId}
                    onChange={(e) => setDeleteProfileModal(prev => ({ ...prev, targetProfileId: e.target.value }))}
                    style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', color: '#0f172a', background: 'white' }}
                  >
                    {eligibleTargets.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {deleteProfileModal.error && (
                <div style={{ padding: '0.6rem 0.75rem', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', fontSize: '0.85rem', marginBottom: '1rem' }}>
                  {deleteProfileModal.error}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  onClick={() => setDeleteProfileModal({ isOpen: false, profile: null, targetProfileId: '', isDeleting: false, error: '' })}
                  style={{ padding: '0.5rem 1rem', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', cursor: 'pointer', color: '#334155', fontWeight: 500 }}
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDeleteProfile}
                  disabled={deleteProfileModal.isDeleting || eligibleTargets.length === 0}
                  style={{
                    padding: '0.5rem 1rem',
                    background: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? '#fca5a5' : '#dc2626',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: (deleteProfileModal.isDeleting || eligibleTargets.length === 0) ? 'not-allowed' : 'pointer',
                    color: 'white',
                    fontWeight: 600
                  }}
                >
                  {deleteProfileModal.isDeleting ? 'Deleting...' : 'Delete & Reassign'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {deactivateStageModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ background: 'white', borderRadius: '12px', padding: '1.5rem', width: '100%', maxWidth: '420px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
            <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
              Deactivate "{deactivateStageModal.stage.name}"?
            </h3>
            <p style={{ margin: '0 0 1rem 0', fontSize: '0.875rem', color: '#64748b' }}>
              Any existing records in this stage will be moved to the selected active stage:
            </p>
            <select
              className="form-input"
              style={{ width: '100%', marginBottom: '1.25rem' }}
              value={deactivateStageModal.moveToStageId}
              onChange={(e) => setDeactivateStageModal(prev => ({ ...prev, moveToStageId: e.target.value }))}
            >
              {(blueprint?.stages || [])
                .filter(s => s.id !== deactivateStageModal.stage.id && s.isActive !== false)
                .map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
            </select>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => setDeactivateStageModal(null)}
                style={{ padding: '0.5rem 1rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: 'white', color: '#475569', fontWeight: 600, cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={async () => {
                  const { stage, moveToStageId } = deactivateStageModal;
                  const token = await getAuthToken();
                  const res = await fetch('/api/stages', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                    body: JSON.stringify({ id: stage.id, isActive: false, moveToStageId })
                  });
                  const data = await res.json().catch(() => ({}));
                  if (res.ok) {
                    setBlueprint(prev => ({
                      ...prev,
                      stages: prev.stages.map(s => s.id === stage.id ? { ...s, isActive: false } : s)
                    }));
                    toast.success('Stage deactivated and records moved');
                    setDeactivateStageModal(null);
                  } else {
                    toast.error(data.error || 'Failed to deactivate stage');
                  }
                }}
              >
                Move & Deactivate
              </button>
            </div>
          </div>
        </div>
      )}

      {(stageOrderBackup || editingStage) && (
        <div style={{
          position: 'fixed', top: '20px', left: '50%', transform: 'translateX(-50%)',
          zIndex: 999, background: '#0f172a', color: 'white', padding: '0.65rem 1.25rem',
          borderRadius: '999px', boxShadow: '0 10px 25px rgba(15,23,42,0.25)',
          display: 'flex', alignItems: 'center', gap: '1rem', fontSize: '0.875rem', fontWeight: 500
        }}>
          <span>{editingStage ? 'Unsaved stage name change' : 'Unsaved stage order changes'}</span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              onClick={() => {
                if (editingStage) setEditingStage(null);
                if (stageOrderBackup) handleDiscardStageOrder();
              }}
              style={{ padding: '0.35rem 0.9rem', borderRadius: '999px', border: '1px solid #475569', background: 'transparent', color: '#e2e8f0', fontWeight: 600, cursor: 'pointer', fontSize: '0.8rem' }}
            >
              Discard
            </button>
            <button
              type="button"
              onClick={async () => {
                if (editingStage) {
                  const trimmed = editingStage.name.trim();
                  if (!trimmed) { toast.error('Stage name cannot be empty.'); return; }
                  const token = await getAuthToken();
                  const res = await fetch('/api/stages', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                    body: JSON.stringify({ id: editingStage.id, name: trimmed })
                  });
                  const data = await res.json().catch(() => ({}));
                  if (res.ok) {
                    setBlueprint(prev => ({
                      ...prev,
                      stages: prev.stages.map(s => s.id === editingStage.id ? { ...s, name: trimmed } : s)
                    }));
                    setEditingStage(null);
                    toast.success('Stage renamed');
                  } else {
                    toast.error(data.error || 'Failed to rename stage');
                  }
                }
                if (stageOrderBackup) {
                  await handleSaveStageOrder();
                }
              }}
              style={{ padding: '0.35rem 1rem', borderRadius: '999px', border: 'none', background: '#10b981', color: 'white', fontWeight: 600, cursor: 'pointer', fontSize: '0.8rem' }}
            >
              Save
            </button>
          </div>
        </div>
      )}

    </>
  );

}
