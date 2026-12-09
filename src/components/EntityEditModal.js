import React, { useState, useEffect, useMemo } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import DynamicField from './FieldRegistry';
import { getDynamicFieldOptions, isFieldFullWidth } from '../utils/fieldRules';
import TaskPrioritySelector from './TaskPrioritySelector';


import { useBootstrap } from '@/contexts/AppBootstrapContext';


const standardFields = [
  // Lead Fields
  'fullName', 'companyName', 'email', 'phone', 'alternatePhone',
  'address', 'street', 'city', 'state', 'country', 'zipCode',
  'owner', 'leadSource', 'priority', 'notes',

  // Deal Fields (Naye wale)
  'dealName', 'convertedFromLead', 'primaryContact',
  'dealValue', 'probability', 'weightedValue', 'expectedCloseDate', 'actualCloseDate',
  'dealSource', 'nextStep', 'nextFollowUpDate', 'lossReason', 'stageId',

  // Task Fields:
  'taskName', 'startDateTime', 'dueDateTime', 'repeat', 'alert',
  'assignedBy', 'relatedModule', 'relatedRecordId', 'taskAutomation'
];


const EntityEditModal = ({ isOpen, onClose, entity, blueprint, onUpdate, currentUser, moduleName, isCustomModule }) => {
  const { userInfo, customModules } = useBootstrap();
  const [editData, setEditData] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isReady, setIsReady] = useState(false);

  const [allWorkflows, setAllWorkflows] = useState([]);

  useEffect(() => {
    if (isOpen && moduleName?.toLowerCase().includes('task')) {
      (async () => {
        try {
          const { fetchAuthSession } = await import('aws-amplify/auth');
          const { tokens } = await fetchAuthSession();
          const token = tokens.idToken.toString();
          const res = await fetch('/api/workflows', { headers: { Authorization: `Bearer ${token}` } });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data)) setAllWorkflows(data.filter(w => w.isActive !== false));
          }
        } catch (e) {
          console.error("Failed to fetch workflows in edit modal", e);
        }
      })();
    }
  }, [isOpen, moduleName]);


  const [shakeTrigger, setShakeTrigger] = useState(0);

  const formatForDateTimeInput = (val) => {
    if (!val) return '';
    const d = new Date(val);
    if (isNaN(d.getTime())) return '';
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mins = String(d.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}T${hh}:${mins}`;
  };

  const getSanitizedEntityData = (ent) => {
    if (!ent) return {};
    const data = { ...ent, customData: { ...(ent.customData || {}) } };
    if (data.startDateTime) data.startDateTime = formatForDateTimeInput(data.startDateTime);
    if (data.dueDateTime) data.dueDateTime = formatForDateTimeInput(data.dueDateTime);

    // ✅ Resolve assignedBy from ID to human Nickname if assignedByName is present
    if (data.assignedByName) {
      data.assignedBy = data.assignedByName;
    }

    return data;
  };

  useEffect(() => {
    if (isOpen && entity) {
      let initialData = getSanitizedEntityData(entity);
      // If entity has individual address fields but no address JSON, construct it
      if (!initialData.address && (initialData.street || initialData.city || initialData.state || initialData.zipCode)) {
        initialData.address = JSON.stringify({
          street: initialData.street || '',
          city: initialData.city || '',
          state: initialData.state || '',
          zip: initialData.zipCode || '',
          country: initialData.country || 'India'
        });
      }
      setEditData(initialData);
      setHasUnsavedChanges(false);
      // 200ms micro-delay taaki saari values form me settle ho jayein (Zero Flicker!)
      const timer = setTimeout(() => setIsReady(true), 200);
      return () => clearTimeout(timer);
    } else {
      setIsReady(false);
    }



  }, [isOpen, entity]);

  const handleChange = (name, value, isStandard) => {
    setHasUnsavedChanges(true);
    if (isStandard) {
      setEditData(prev => ({ ...prev, [name]: value }));
    } else {
      setEditData(prev => ({ ...prev, customData: { ...(prev.customData || {}), [name]: value } }));
    }
  };

  const handleSave = async (formData) => {
    if (moduleName?.toLowerCase().includes('task') && formData.startDateTime && formData.dueDateTime) {
      const minDue = new Date(formData.startDateTime).getTime() + 10 * 60000;
      if (new Date(formData.dueDateTime).getTime() < minDue) {
        alert("Due Date must be at least 10 minutes after Start Date");
        return;
      }
    }
    setIsSaving(true);
    try {
      const { fetchAuthSession } = await import('aws-amplify/auth');
      const { tokens } = await fetchAuthSession();
      const token = tokens.idToken.toString();

      const dynamicIdKey = moduleName.toLowerCase().slice(0, -1) + 'Id';

      const url = isCustomModule ? `/api/custom-modules/records?id=${entity.id}` : `/api/${moduleName.toLowerCase()}`;
      const method = isCustomModule ? 'PUT' : 'PATCH';

      let formattedFormData = { ...formData };
      if (formattedFormData.startDateTime && typeof formattedFormData.startDateTime === 'string') {
        const d = new Date(formattedFormData.startDateTime);
        if (!isNaN(d.getTime())) formattedFormData.startDateTime = d.toISOString();
      }
      if (formattedFormData.dueDateTime && typeof formattedFormData.dueDateTime === 'string') {
        const d = new Date(formattedFormData.dueDateTime);
        if (!isNaN(d.getTime())) formattedFormData.dueDateTime = d.toISOString();
      }

      const bodyPayload = isCustomModule
        ? { customData: formattedFormData.customData || formattedFormData } // As per handleUpdateRecord logic
        : { [dynamicIdKey]: entity.id, ...formattedFormData };

      const res = await fetch(url, {
        method: method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token ? `Bearer ${token}` : ''
        },
        body: JSON.stringify(bodyPayload)
      });

      if (res.ok && onUpdate) {
        const updatedEntity = await res.json();
        onUpdate(updatedEntity);
        setHasUnsavedChanges(false);
        onClose();
      }
    } catch (e) {
      console.error(`Failed to save ${moduleName} edit`, e);
    } finally {
      setIsSaving(false);
    }
  };


  const handleBackdropClick = () => {
    if (hasUnsavedChanges) {
      setShakeTrigger(prev => prev + 1);
    } else {
      onClose();
    }
  };

  // Blueprint se sections aur fields nikalna (Stage ko chhod kar)
  const { visibleFields, orderedSections } = useMemo(() => {
    if (!blueprint?.fields) return { visibleFields: [], orderedSections: [] };

    // Stage aur Task ke system fields edit modal se hide karne hain (as per matrix)
    const EXCLUDED_EDIT_FIELDS = ['stage', 'completionsource', 'createdat', 'lastactivitydate', 'lastmodifiedbyid', 'lastmodifiedby', 'enddatetime'];
    const vf = blueprint.fields.filter(f => {
      if (f.isHidden) return false;
      const fNameLower = (f.name || '').toLowerCase();
      if (EXCLUDED_EDIT_FIELDS.includes(fNameLower)) return false;
      return true;
    });


    let os = [];
    if (blueprint?.layoutConfig && Array.isArray(blueprint.layoutConfig) && blueprint.layoutConfig.length > 0) {
      os = [...blueprint.layoutConfig].sort((a, b) => a.order - b.order);
    } else {
      const uniqueNames = [...new Set(vf.map(f => f.sectionName || 'General Information'))];
      os = uniqueNames.map(name => ({ name, columns: 2 }));
    }
    return { visibleFields: vf, orderedSections: os };
  }, [blueprint]);
  // 1. Dynamic Zod Schema banana
  const dynamicSchema = useMemo(() => {
    let schemaObj = {};
    let customDataSchema = {};

    visibleFields.forEach(field => {
      let fieldValidation = z.any().optional();
      const type = field.type?.toLowerCase();

      if (field.isRequired) {
        fieldValidation = z.any().refine(val => val !== undefined && val !== null && String(val).trim() !== '', {
          message: `${field.label} zaroori hai`
        });
      }

      const isPhoneField = type === 'phone' || ['phone', 'primaryContact', 'alternatePhone'].includes(field.name);

      if (type === 'email') {
        fieldValidation = z.string().email("Sahi email daaliye (e.g. name@domain.com)").or(field.isRequired ? z.never() : z.literal('').or(z.undefined()));
      } else if (isPhoneField) {
        fieldValidation = z.string().regex(/^(\+\d{1,3}[- ]?)?\d{10}$/, "Phone number exactly 10 digits ka hona chahiye").or(field.isRequired ? z.never() : z.literal('').or(z.undefined()));
      } else if (type === 'url' || type === 'website') {
        fieldValidation = z.string().url("Sahi URL daaliye").or(field.isRequired ? z.never() : z.literal('').or(z.undefined()));
      } else if (type === 'subform') {
        fieldValidation = z.array(z.record(z.any())).optional().superRefine((rows, ctx) => {
          if (!Array.isArray(rows)) return;
          const subFields = field.subformFields || [];
          rows.forEach((row, rowIdx) => {
            subFields.forEach(sf => {
              const val = row[sf.name];
              const sType = sf.type?.toLowerCase();
              const isSubPhone = sType === 'phone' || ['phone', 'primarycontact', 'alternatephone'].includes(sf.name.toLowerCase());
              const isSubEmail = sType === 'email';

              if (sf.isRequired && (!val || String(val).trim() === '')) {
                ctx.addIssue({
                  code: z.ZodIssueCode.custom,
                  message: `${sf.label || sf.name} is required in row ${rowIdx + 1}`,
                  path: [rowIdx, sf.name]
                });
              }

              if (val && isSubPhone) {
                const parts = String(val).trim().split(' ');
                const pureNumber = parts.length > 1 ? parts.slice(1).join('').replace(/\D/g, '') : String(val).replace(/\D/g, '');
                if (pureNumber.length !== 10) {
                  ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: `Row ${rowIdx + 1}: Phone number must be exactly 10 digits`,
                    path: [rowIdx, sf.name]
                  });
                }
              }

              if (val && isSubEmail) {
                const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                if (!emailRegex.test(String(val))) {
                  ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: `Row ${rowIdx + 1}: Sahi email format daaliye`,
                    path: [rowIdx, sf.name]
                  });
                }
              }
            });
          });
        });
      } else if (type === 'number' || type === 'currency') {
        fieldValidation = z.any().refine(val => {
          if (val === undefined || val === null || val === '') return !field.isRequired;
          return !isNaN(Number(val));
        }, { message: "Number hona zaroori hai" });
      }

      if (standardFields.includes(field.name)) {
        schemaObj[field.name] = fieldValidation;
      } else {
        customDataSchema[field.name] = fieldValidation;
      }
    });

    return z.object({
      ...schemaObj,
      customData: z.object(customDataSchema).optional()
    }).superRefine((data, ctx) => {
      const isTaskModule = (moduleName || blueprint?.moduleType || '').toLowerCase().includes('task');
      if (isTaskModule) {
        const startVal = data.startDateTime;
        const dueVal = data.dueDateTime;

        // 1. Due Date must be >= Start Date + 10 mins
        if (startVal && dueVal) {
          const startD = new Date(startVal);
          const dueD = new Date(dueVal);
          const minRequiredDue = new Date(startD.getTime() + 10 * 60000);

          if (dueD < minRequiredDue) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Due time must be at least 10 minutes after Start time",
              path: ["dueDateTime"]
            });
          }
        }

        // 2. Strict Task Automation Check:
        // Agar user ne Related Module select kiya hai (None nahi hai), toh Task Automation compulsory hai!
        const relatedModuleVal = (data.relatedModule || '').trim().toLowerCase();
        const taskAutomationVal = (data.taskAutomation || '').trim();

        if (relatedModuleVal && relatedModuleVal !== 'none') {
          if (!taskAutomationVal || taskAutomationVal.toLowerCase() === 'none') {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Please select an automation workflow for this module",
              path: ["taskAutomation"]
            });
          }
        }
      }
    });
  }, [visibleFields, standardFields, moduleName, blueprint]);

  // 2. React Hook Form Setup
  // AB (Pre-formatted & Instant without any flicker):
  const { register, control, handleSubmit, formState: { errors, isDirty }, reset, watch, setValue } = useForm({
    mode: 'onTouched',
    reValidateMode: 'onChange',
    resolver: zodResolver(dynamicSchema),
    values: isOpen && entity ? getSanitizedEntityData(entity) : undefined
  });

  useEffect(() => {
    setHasUnsavedChanges(isDirty);
  }, [isDirty]);
  if (!isOpen || !entity) return null;


  const formattedDate = entity.updatedAt ? new Date(entity.updatedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric', hour12: true }) : '';
  const updatedBy = entity.customData?.owner || 'System'; // placeholder, can be refined

  return (
    <>
      <div
        style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.4)', zIndex: 100,
          backdropFilter: 'blur(2px)', transition: 'all 0.2s'
        }}
      ></div>

      <div
        style={{
          position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
          width: '90%', maxWidth: '700px', backgroundColor: '#ffffff',
          borderRadius: '12px', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
          zIndex: 101, display: 'flex', flexDirection: 'column', maxHeight: '90vh',
          animation: shakeTrigger ? 'shake 0.4s ease-in-out' : 'none'
        }}
        onAnimationEnd={() => setShakeTrigger(0)}
      >
        <style>{`
          @keyframes shake {
            0%, 100% { transform: translate(-50%, -50%); }
            20% { transform: translate(calc(-50% - 8px), -50%); }
            40% { transform: translate(calc(-50% + 8px), -50%); }
            60% { transform: translate(calc(-50% - 4px), -50%); }
            80% { transform: translate(calc(-50% + 4px), -50%); }
          }
            @keyframes bounceDot {
            0%, 80%, 100% { transform: scale(0.3); opacity: 0.4; }
            40% { transform: scale(1.15); opacity: 1; }
          }
        `}</style>


        {/* Header */}
        {/* Check if current task is in completed stage */}
        {(() => {
          const isTask = (moduleName || blueprint?.moduleType || '').toLowerCase().includes('task');
          const currentStageObj = blueprint?.stages?.find(s => s.id === (entity?.stageId || entity?.stage?.id));
          const stageName = (entity?.stage?.name || entity?.stageName || currentStageObj?.name || '').toLowerCase().trim();
          const isTaskCompleted = isTask && stageName === 'completed';

          return (
            <div style={{ padding: '20px 32px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#f59e0b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    {(() => {
                      if (!isTask) return 'EDIT';
                      if (isTaskCompleted) return 'VIEW (COMPLETED)';
                      const currentUserId = userInfo?.id || currentUser?.id || '';
                      const currentUserEmail = (userInfo?.email || currentUser?.email || '').toLowerCase();
                      const currentNick = (userInfo?.nickname || currentUser?.profile?.nickname || '').toLowerCase();
                      const currentUserName = (userInfo?.name || currentUser?.name || '').toLowerCase();
                      const isAdmin = Boolean(userInfo?.profile?.canAccessSettings || userInfo?.isSuperAdmin || currentUser?.profile?.canAccessSettings || currentUser?.isSuperAdmin);
                      const taskAssignedBy = String(editData?.assignedBy || entity?.assignedBy || '').toLowerCase();
                      const isCreator = taskAssignedBy && (
                        taskAssignedBy === currentUserId.toLowerCase() ||
                        taskAssignedBy === currentUserEmail ||
                        taskAssignedBy === currentNick ||
                        taskAssignedBy === currentUserName
                      );
                      return (!isAdmin && !isCreator) ? 'VIEW ONLY' : 'EDIT';
                    })()}
                  </h2>
                  {isTask && (() => {
                    const currentUserId = userInfo?.id || currentUser?.id || '';
                    const currentUserEmail = (userInfo?.email || currentUser?.email || '').toLowerCase();
                    const currentNick = (userInfo?.nickname || currentUser?.profile?.nickname || '').toLowerCase();
                    const currentUserName = (userInfo?.name || currentUser?.name || '').toLowerCase();
                    const isAdmin = Boolean(userInfo?.profile?.canAccessSettings || userInfo?.isSuperAdmin || currentUser?.profile?.canAccessSettings || currentUser?.isSuperAdmin);
                    const taskAssignedBy = String(editData?.assignedBy || entity?.assignedBy || '').toLowerCase();
                    const isCreator = taskAssignedBy && (
                      taskAssignedBy === currentUserId.toLowerCase() ||
                      taskAssignedBy === currentUserEmail ||
                      taskAssignedBy === currentNick ||
                      taskAssignedBy === currentUserName
                    );
                    if (isTaskCompleted) {
                      return (
                        <span style={{ fontSize: '11px', fontWeight: 600, color: '#047857', backgroundColor: '#dcfce7', padding: '2px 8px', borderRadius: '12px' }}>
                          🔒 Completed
                        </span>
                      );
                    }
                    if (!isAdmin && !isCreator) {
                      return (
                        <span style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', backgroundColor: '#f1f5f9', border: '1px solid #e2e8f0', padding: '2px 8px', borderRadius: '12px' }}>
                          🔒 Read-Only
                        </span>
                      );
                    }
                    return null;
                  })()}
                </div>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#64748b' }}>
                  Last updated {formattedDate}
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                {/* Show Save/Discard Pill ONLY when there are actual unsaved changes and task is not completed */}
                {hasUnsavedChanges && !isTaskCompleted && (
                  <div style={{
                    backgroundColor: '#0f172a', color: 'white', padding: '8px 18px',
                    borderRadius: '30px', display: 'flex', alignItems: 'center', gap: '18px',
                    boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)', whiteSpace: 'nowrap',
                    animation: 'fadeIn 0.2s ease-in-out'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div style={{ width: '8px', height: '8px', backgroundColor: '#f59e0b', borderRadius: '50%' }}></div>
                      <span style={{ fontSize: '0.85rem', fontWeight: 500 }}>Unsaved changes</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <button
                        type="button"
                        onClick={() => { setHasUnsavedChanges(false); onClose(); }}
                        disabled={isSaving}
                        style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontWeight: 500, padding: '4px 8px', transition: 'color 0.2s' }}
                        onMouseEnter={e => e.target.style.color = 'white'}
                        onMouseLeave={e => e.target.style.color = '#94a3b8'}
                      >
                        Discard
                      </button>
                      <button
                        type="button"
                        onClick={handleSubmit(handleSave)}
                        disabled={isSaving}
                        style={{ backgroundColor: '#10b981', color: 'white', border: 'none', borderRadius: '24px', padding: '6px 16px', cursor: 'pointer', fontWeight: 600, transition: 'background-color 0.2s', display: 'flex', alignItems: 'center', gap: '8px' }}
                        onMouseEnter={e => e.target.style.backgroundColor = '#059669'}
                        onMouseLeave={e => e.target.style.backgroundColor = '#10b981'}
                      >
                        {isSaving ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </div>
                )}



                <button
                  onClick={handleBackdropClick}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', padding: '4px', display: 'flex', alignItems: 'center' }}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12"></path></svg>
                </button>
              </div>
            </div>
          );
        })()}
        {/* Body / Form */}
        {/* Body / Form */}
        <div style={{ padding: '24px 32px', overflowY: 'auto', flex: 1, position: 'relative', minHeight: '280px' }}>
          {/* Tri-Color Dots Wave Loader Overlay */}
          {!isReady && (
            <div style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: 'rgba(255, 255, 255, 0.85)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 50,
              borderRadius: '0 0 12px 12px'
            }}>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#d8f95c', border: '1px solid #bef264', animation: 'bounceDot 1.4s infinite ease-in-out both', animationDelay: '-0.32s' }}></div>
                <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#3b82f6', animation: 'bounceDot 1.4s infinite ease-in-out both', animationDelay: '-0.16s' }}></div>
                <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#0f172a', animation: 'bounceDot 1.4s infinite ease-in-out both' }}></div>
              </div>
              <span style={{ marginTop: '12px', fontSize: '0.8rem', fontWeight: 600, color: '#64748b', letterSpacing: '0.02em' }}>
                Loading details...
              </span>
            </div>
          )}

          {orderedSections.map((section, idx) => {
            // Is section ke fields nikalna
            const sectionFields = visibleFields.filter(f => (f.sectionName || 'General Information') === section.name);
            if (sectionFields.length === 0) return null;

            return (
              <div key={idx} style={{ marginBottom: '32px' }}>
                <div style={{
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  color: '#475569',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  borderBottom: '1px solid #f1f5f9',
                  paddingBottom: '0.5rem',
                  marginBottom: '16px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}>
                  <span style={{ width: '4px', height: '14px', backgroundColor: '#3b82f6', borderRadius: '2px' }}></span>
                  {section.name}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: typeof window !== 'undefined' && window.innerWidth < 768 ? '1fr' : `repeat(${section.columns || 2}, 1fr)`, gap: '20px' }}>
                  {/*  {sectionFields.map(field => {
                    const isStandard = standardFields.includes(field.name);
                    const value = isStandard ? editData[field.name] : editData.customData?.[field.name];

                    return (
                      <div key={field.name} style={{ gridColumn: (field.fullWidth || field.type?.toLowerCase() === 'address' || field.type?.toLowerCase() === 'subform') ? '1 / -1' : 'auto' }}>
                        <Controller
                          name={isStandard ? field.name : `customData.${field.name}`}
                          control={control}
                          render={({ field: controllerField }) => (
                            <DynamicField
                              field={field}
                              value={controllerField.value || ''}
                              onChange={(name, val) => controllerField.onChange(val)}
                              error={errors[field.name]?.message || errors.customData?.[field.name]?.message} */}


                  {sectionFields.map(field => {
                    if (moduleName?.toLowerCase().includes('task') && field.name === 'alert') return null;
                    const isStandard = standardFields.includes(field.name);
                    const value = isStandard ? editData[field.name] : editData.customData?.[field.name];
                    let dynamicOptions = getDynamicFieldOptions(field, { userInfo, customModules });

                    // 1. Task Automation Dynamic Filter on Edit
                    if (moduleName?.toLowerCase().includes('task') && field.name === 'taskAutomation') {
                      const currentRelated = (editData?.relatedModule || '').toLowerCase().trim();
                      const hasModuleSelected = currentRelated && currentRelated !== 'none';

                      const filtered = allWorkflows.filter(w => {
                        const wfMod = (w.moduleType || '').toLowerCase().trim();
                        if (hasModuleSelected) {
                          return wfMod === currentRelated;
                        }
                        return wfMod === 'task';
                      }).map(w => w.name);

                      dynamicOptions = ['None', ...filtered.filter(opt => opt && opt.toLowerCase() !== 'none')];
                    }

                    // 2. Strict Task Governance (Pending, Overdue, Completed):
                    // 2. Matrix Task Governance (Org Admin, Creator, Assignee, Other):
                    const isTask = (moduleName || blueprint?.moduleType || '').toLowerCase().includes('task');
                    let isReadOnlyField = field.readOnly;

                    if (isTask) {
                      if (field.name === 'startDateTime') {
                        isReadOnlyField = true;
                      }
                      const currentStageObj = blueprint?.stages?.find(s => s.id === (entity?.stageId || entity?.stage?.id));
                      const stageName = (entity?.stage?.name || entity?.stageName || currentStageObj?.name || '').toLowerCase().trim();
                      const isCompleted = stageName === 'completed';

                      // User Identity Checks
                      const currentUserId = userInfo?.id || currentUser?.id || '';
                      const currentUserEmail = (userInfo?.email || currentUser?.email || '').toLowerCase();
                      const currentNick = (userInfo?.nickname || currentUser?.profile?.nickname || '').toLowerCase();
                      const currentUserName = (userInfo?.name || currentUser?.name || '').toLowerCase();

                      const isAdmin = Boolean(userInfo?.profile?.canAccessSettings || userInfo?.isSuperAdmin || currentUser?.profile?.canAccessSettings || currentUser?.isSuperAdmin);

                      // Check if current user is Creator (assignedBy)
                      const taskAssignedBy = String(editData?.assignedBy || entity?.assignedBy || '').toLowerCase();
                      const isCreator = taskAssignedBy && (
                        taskAssignedBy === currentUserId.toLowerCase() ||
                        taskAssignedBy === currentUserEmail ||
                        taskAssignedBy === currentNick ||
                        taskAssignedBy === currentUserName
                      );
                      // MATRIX RULE 1: Completed status me sabhi ke liye form STRICTLY READ-ONLY
                      if (isCompleted) {
                        isReadOnlyField = true;
                      }
                      // MATRIX RULE 2: Immutable Fields hamesha READ-ONLY (Assigned By, End Date)
                      else if (field.name === 'assignedBy' || field.name === 'endDateTime' || field.name === 'startDateTime') {
                        isReadOnlyField = true;
                      }
                      // MATRIX RULE 3: Pending / Overdue me SIRF Admin aur Creator hi edit kar sakte hain
                      // Assignee (owner) aur Other members ke liye STRICTLY READ-ONLY
                      else if (!isAdmin && !isCreator) {
                        isReadOnlyField = true;
                      }
                      // MATRIX RULE 4: Admin aur Creator baaki saari fields edit kar sakte hain!
                      else {
                        isReadOnlyField = false;
                      }
                    }

                    const fieldWithOptions = {
                      ...field,
                      options: dynamicOptions,
                      readOnly: isReadOnlyField
                    };

                    return (
                      <div key={field.name} style={{ gridColumn: isFieldFullWidth(field) ? '1 / -1' : 'auto' }}>
                        <Controller
                          name={isStandard ? field.name : `customData.${field.name}`}
                          control={control}
                          render={({ field: controllerField }) => {
                            if (moduleName?.toLowerCase().includes('task') && field.name === 'priority') {
                              return (
                                <TaskPrioritySelector
                                  field={fieldWithOptions}
                                  value={controllerField.value || 'Medium'}
                                  readOnly={isReadOnlyField}
                                  onChange={(val) => {
                                    if (isReadOnlyField) return;
                                    controllerField.onChange(val);
                                    handleChange('priority', val, true);
                                  }}
                                />
                              );
                            }

                            return (
                              <DynamicField
                                field={fieldWithOptions}
                                value={controllerField.value || ''}
                                formData={watch()}
                                readOnly={isReadOnlyField}
                                onBlur={controllerField.onBlur}
                                onChange={(name, val) => {
                                  if (isReadOnlyField) return;
                                  controllerField.onChange(val);
                                  handleChange(field.name, val, isStandard);

                                  // Agar user ne Related Module ko 'None' kiya, toh taskAutomation ko turant 'None' reset karo
                                  const isTask = (moduleName || blueprint?.moduleType || '').toLowerCase().includes('task');
                                  if (isTask && field.name === 'relatedModule') {
                                    const valLower = (val || '').toLowerCase().trim();
                                    if (!valLower || valLower === 'none') {
                                      setValue('taskAutomation', 'None', { shouldValidate: true, shouldDirty: true });
                                      handleChange('taskAutomation', 'None', true);
                                    }
                                  }
                                }}
                                error={errors[field.name]?.message || errors.customData?.[field.name]?.message}
                              />
                            );
                          }}
                        />
                      </div>
                    );

                  })}
                </div>
              </div>

            );
          })}
        </div>


      </div >
    </>
  );
};

export default EntityEditModal;
