"use client";

import React, { useEffect, useState, useMemo } from "react";
import DynamicField from "./FieldRegistry";
import useClientScripts from "@/hooks/useClientScripts";
import FormSkeleton from "./skeletons/FormSkeleton";
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useBootstrap } from "@/contexts/AppBootstrapContext";
import toast from 'react-hot-toast';
import { sanitizeRecordFields, validateRecordFields } from "@/lib/fieldValidator";
import { isFieldVisible, getDynamicFieldOptions, isFieldFullWidth } from '../utils/fieldRules';
import TaskPrioritySelector from "./TaskPrioritySelector";
import SmartDateTimePicker from './SmartDateTimePicker';

export default function DynamicIntakeForm({ moduleType, moduleName, isOpen, onClose, onSave }) {
  const { userInfo, customModules } = useBootstrap();
  const [blueprint, setBlueprint] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [currentStep, setCurrentStep] = useState(0);
  const [isTimeEditedByUser, setIsTimeEditedByUser] = useState(false);
  const [taskAutomationOptions, setTaskAutomationOptions] = useState([]);
  const [allWorkflows, setAllWorkflows] = useState([]);

  const [standardData, setStandardData] = useState({});
  const [customData, setCustomData] = useState({});

  const { executeScript, standardFieldStates, fieldErrors, fieldReadonlyStates } = useClientScripts({
    moduleType,
    standardData, setStandardData,
    customData, setCustomData,
    blueprint, setBlueprint
  });

  const { visibleFields, orderedSections, systemFieldNames } = useMemo(() => {
    if (!blueprint?.fields) return { visibleFields: [], orderedSections: [], systemFieldNames: [] };

    // System fields array dynamically fetched from blueprint
    const sysFields = blueprint.fields.filter(f => f.isSystemField).map(f => f.name);
    {/*const vf = blueprint.fields.filter(f => !f.isHidden && !standardFieldStates?.[f.name]?.isHidden && !(moduleType === 'Task' && f.name === 'assignedBy'));*/ }
    const vf = blueprint.fields.filter(f => !f.isHidden && !standardFieldStates?.[f.name]?.isHidden && isFieldVisible(f, moduleType, 'create'));


    let os = [];
    if (blueprint?.layoutConfig && Array.isArray(blueprint.layoutConfig) && blueprint.layoutConfig.length > 0) {
      os = [...blueprint.layoutConfig].sort((a, b) => a.order - b.order);
    } else {
      const uniqueNames = [...new Set(vf.map(f => f.sectionName || 'General Information'))];
      os = uniqueNames.map(name => ({ name, columns: 2 }));
    }

    // Filter out sections that have no visible fields in them
    os = os.filter(sec => vf.some(f => (f.sectionName || 'General Information') === sec.name));

    return { visibleFields: vf, orderedSections: os, systemFieldNames: sysFields };
  }, [blueprint, standardFieldStates]);

  const dynamicSchema = useMemo(() => {
    let schemaObj = {};
    let customDataSchema = {};

    visibleFields.forEach(field => {
      let fieldValidation = z.any().optional();
      const type = field.type?.toLowerCase();

      if (field.isRequired) {
        fieldValidation = z.any().refine(val => val !== undefined && val !== null && String(val).trim() !== '', {
          message: `${field.label} is required`
        });
      }

      const isPhoneField = type === 'phone' || ['phone', 'primaryContact', 'alternatePhone'].includes(field.name);

      if (type === 'email') {
        fieldValidation = z.string().email("Invalid email format (e.g. name@domain.com)").or(field.isRequired ? z.never() : z.literal('').or(z.undefined()));
      } else if (isPhoneField) {
        fieldValidation = z.string().regex(/^(\+\d{1,3}[- ]?)?\d{10}$/, "Phone number must be exactly 10 digits").or(field.isRequired ? z.never() : z.literal('').or(z.undefined()));
      } else if (type === 'url' || type === 'website') {
        fieldValidation = z.string().url("Invalid URL format").or(field.isRequired ? z.never() : z.literal('').or(z.undefined()));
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
                    message: `Row ${rowIdx + 1}: Invalid email format`,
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
        }, { message: "Must be a valid number" });
      }

      if (systemFieldNames.includes(field.name)) {
        schemaObj[field.name] = fieldValidation;
      } else {
        customDataSchema[field.name] = fieldValidation;
      }
    });

    return z.object({
      ...schemaObj,
      customData: z.object(customDataSchema).optional()
    }).superRefine((data, ctx) => {
      if (moduleType === 'Task') {
        const startVal = data.startDateTime;
        const dueVal = data.dueDateTime;

        const now = new Date();
        now.setSeconds(0, 0);



        if (startVal && dueVal) {
          const startD = new Date(startVal);
          const dueD = new Date(dueVal);
          const minRequiredDue = new Date(startD.getTime() + 10 * 60000); // Start Time + 10 mins

          if (dueD < minRequiredDue) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Due time must be at least 10 minutes after Start time",
              path: ["dueDateTime"]
            });
          }
        }

        // Agar user ne koi Related Module chuna hai (aur wo 'none' nahi hai), toh Task Automation workflow chunna compulsory hai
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
  }, [visibleFields, systemFieldNames, moduleType]);

  const { control, handleSubmit, trigger, formState: { errors }, reset, watch, setValue } = useForm({
    mode: 'onTouched',
    reValidateMode: 'onChange',
    shouldUnregister: false,
    resolver: zodResolver(dynamicSchema),
    defaultValues: { ...standardData, customData: customData }
  });

  useEffect(() => {
    if (!isOpen) {
      const emptyStandard = {};
      const emptyCustom = {};
      (blueprint?.fields || []).forEach(f => {
        if (!f?.name) return;
        if (f.isSystemField) emptyStandard[f.name] = '';
        else emptyCustom[f.name] = '';
      });
      reset({ ...emptyStandard, customData: emptyCustom });
      if (typeof setStandardData === 'function') setStandardData({});
      if (typeof setCustomData === 'function') setCustomData({});
      setCurrentStep(0);
    }
  }, [isOpen]);

  // Only reset form when modal opens (not mid-form on state changes)
  useEffect(() => {
    if (isOpen) {
      reset({ ...standardData, customData: customData });
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
      setCurrentStep(0);
      fetchBlueprint();
    } else {
      document.body.style.overflow = "auto";
    }
  }, [isOpen, moduleType]);

  const getAuthToken = async () => {
    const { fetchAuthSession } = await import('aws-amplify/auth');
    const { tokens } = await fetchAuthSession();
    return tokens.idToken.toString();
  };

  const fetchBlueprint = async () => {
    setIsLoading(true);
    try {
      const token = await getAuthToken();
      const res = await fetch(`/api/blueprint?moduleType=${moduleType}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      setBlueprint(data);

      if (moduleType === 'Task') {
        try {
          const workflowsRes = await fetch('/api/workflows', { headers: { Authorization: `Bearer ${token}` } });
          if (workflowsRes.ok) {
            const workflowsData = await workflowsRes.json();
            if (Array.isArray(workflowsData)) {
              setAllWorkflows(workflowsData.filter(w => w.isActive !== false));
            }
          }
        } catch (e) {
          console.error("Failed to fetch task workflows", e);
        }
      }

      // Setup Initial State based on system fields
      let initStandard = {};
      const currentUserName = userInfo?.nickname || userInfo?.email || "";
      data.fields?.forEach(f => {
        if (f.isSystemField) {
          if (f.name === 'assignedBy') {
            initStandard[f.name] = currentUserName;
          } else if (f.name === 'priority') {
            initStandard[f.name] = "Medium";
          }
          else {
            initStandard[f.name] = "";
          }
        }
      });

      // Default to first stage if module has stages
      if (data.stages && data.stages.length > 0) {
        initStandard.stageId = data.stages[0].id;
      }

      setStandardData(initStandard);
      setCustomData({});

      setTimeout(() => executeScript("onLoad"), 0);
    } catch (err) {
      console.error(`Failed to load blueprint for ${moduleType}`, err);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  const handleFieldChange = (field, name, value, record = null, mappings = []) => {
    if (field?.isSystemField) {
      setStandardData((prev) => ({ ...prev, [name]: value }));
    } else {
      setCustomData((prev) => ({ ...prev, [name]: value }));
    }

    // Agar Related Module khali ya "None" chuna, toh Task Automation ko automatically "None" kar do
    if (moduleType === 'Task' && name === 'relatedModule') {
      const valLower = (value || '').toLowerCase().trim();
      if (!valLower || valLower === 'none') {
        setValue('taskAutomation', 'None', { shouldValidate: true, shouldDirty: true });
        setStandardData(prev => ({ ...prev, taskAutomation: 'None' }));
      }
    }

    setTimeout(() => executeScript("onChange", name), 0);

    // Auto-fill Logic
    if (record && mappings && mappings.length > 0) {
      mappings.forEach(mapping => {
        if (!mapping.sourceField || !mapping.targetField) return;
        let cData = {};
        try {
          cData = typeof record.customData === 'string' ? JSON.parse(record.customData || '{}') : (record.customData || {});
        } catch (e) { }
        const sourceVal = record[mapping.sourceField] || cData[mapping.sourceField];

        if (sourceVal !== undefined) {
          if (systemFieldNames.includes(mapping.targetField)) {
            setStandardData(prev => ({ ...prev, [mapping.targetField]: sourceVal }));
          } else {
            setCustomData(prev => ({ ...prev, [mapping.targetField]: sourceVal }));
          }
        }
      });
    }
  };

  const handleNextOrSave = async (e) => {
    if (e) e.preventDefault();

    const section = orderedSections[currentStep];
    const sectionFields = visibleFields.filter(f => (f.sectionName || 'General Information') === section.name);
    const fieldsToValidate = sectionFields.map(f => systemFieldNames.includes(f.name) ? f.name : `customData.${f.name}`);

    // Trigger validation ONLY for the current step's fields
    const isValid = await trigger(fieldsToValidate);

    if (isValid) {
      if (currentStep < orderedSections.length - 1) {
        setCurrentStep(prev => prev + 1);
      } else {
        handleSubmit(async (formData) => {
          const canSave = await executeScript("onSave");
          if (!canSave) return;

          const bpFields = visibleFields || [];
          let payloadData = sanitizeRecordFields(bpFields, { ...formData });
          const flatForValidation = { ...payloadData, ...(payloadData.customData || {}) };
          const fieldValidation = validateRecordFields(bpFields, flatForValidation);
          if (!fieldValidation.valid) {
            toast.error(fieldValidation.firstError || 'Please fix form errors');
            return;
          }
          // AUTO-BUMP: Agar user form bharte-bharte late ho gaya aur start time past me chala gaya
          // SMART DURATION PRESERVATION ON SUBMIT:
          if (moduleType === 'Task' && payloadData.startDateTime) {
            const formatLocal = (d) => {
              const yyyy = d.getFullYear();
              const mm = String(d.getMonth() + 1).padStart(2, '0');
              const dd = String(d.getDate()).padStart(2, '0');
              const hh = String(d.getHours()).padStart(2, '0');
              const mins = String(d.getMinutes()).padStart(2, '0');
              return `${yyyy}-${mm}-${dd}T${hh}:${mins}`;
            };

            const now = new Date();
            now.setSeconds(0, 0);

            const startD = new Date(payloadData.startDateTime);
            const dueD = payloadData.dueDateTime ? new Date(payloadData.dueDateTime) : null;

            // 1. User ka asli set kiya hua duration (gap) calculate karo
            let originalDuration = 10 * 60 * 1000; // minimum default: 10 mins
            if (dueD && !isNaN(dueD.getTime()) && !isNaN(startD.getTime())) {
              const diff = dueD.getTime() - startD.getTime();
              if (diff >= 10 * 60 * 1000) {
                originalDuration = diff; // Asli duration preserve ho gaya
              }
            }

            // 2. Agar start time past ho gaya hai, to use "now" par shift karo aur due date ko exactly same duration aage badha do
            if (startD < now) {
              payloadData.startDateTime = formatLocal(now);
              payloadData.dueDateTime = formatLocal(new Date(now.getTime() + originalDuration));
            } else if (dueD && (dueD.getTime() - startD.getTime() < 10 * 60 * 1000)) {
              // 3. Agar user ne start future rakha par due time kam reh gaya, to start + 10 mins safe guard
              payloadData.dueDateTime = formatLocal(new Date(startD.getTime() + 10 * 60 * 1000));
            }
          }
          // Convert local datetime strings to real UTC ISO strings for server
          if (payloadData.startDateTime && typeof payloadData.startDateTime === 'string') {
            const d = new Date(payloadData.startDateTime);
            if (!isNaN(d.getTime())) payloadData.startDateTime = d.toISOString();
          }
          if (payloadData.dueDateTime && typeof payloadData.dueDateTime === 'string') {
            const d = new Date(payloadData.dueDateTime);
            if (!isNaN(d.getTime())) payloadData.dueDateTime = d.toISOString();
          }

          onSave({
            ...payloadData,
            blueprintId: blueprint?.id
          });

          setCurrentStep(0);
          onClose();
        })();
      }
    }
  };

  const handleDateSelectionCorrection = (fieldName, val) => {
    if (moduleType !== 'Task' || !val) return val;

    const formatLocal = (d) => {
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mins = String(d.getMinutes()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}T${hh}:${mins}`;
    };

    const now = new Date();
    now.setSeconds(0, 0);

    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);

    if (fieldName === 'startDateTime') {
      const selectedD = new Date(val);
      if (selectedD < todayStart) return formatLocal(todayStart);
    } else if (fieldName === 'dueDateTime') {
      const selectedD = new Date(val);
      const startVal = watch('startDateTime');
      let baseDate = new Date(now);
      if (startVal) {
        const startD = new Date(startVal);
        if (startD > baseDate) baseDate = startD;
      }
      baseDate.setMinutes(baseDate.getMinutes() + 10);
      if (selectedD < baseDate) return formatLocal(baseDate);
    }
    return val;
  };

  return (
    <>
      <div className={`slide-backdrop ${isOpen ? 'open' : ''}`} ></div>
      <div className={`modal-card ${isOpen ? 'open' : ''}`} style={{ width: '750px', maxWidth: '95vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', borderRadius: '16px' }}>

        {isLoading ? (
          <div className="p-8 text-center" style={{ margin: 'auto' }}>
            <FormSkeleton />
            <p className="text-muted mt-2">Fetching Blueprint for {moduleType}</p>
          </div>
        ) : (
          <form noValidate onSubmit={handleNextOrSave} style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
            <div className="slide-header" style={{ flexShrink: 0, backgroundColor: '#ffffff', zIndex: 10, display: 'flex', flexDirection: 'column', borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: orderedSections.length > 1 ? '1.5rem' : '0' }}>
                <span className="slide-eyebrow" style={{ color: 'var(--primary)', letterSpacing: '0.1em', fontWeight: 700 }}>
                  NEW {moduleName ? moduleName.toUpperCase() : (blueprint?.moduleType?.toUpperCase() || moduleType.toUpperCase())}
                </span>
                <button type="button" className="btn-close" onClick={onClose}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
              </div>

              {/* Stepper Header */}
              {orderedSections.length > 1 && (
                <div className="stepper-header-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', padding: '0 0.5rem' }}>
                  {orderedSections.map((sec, idx) => (
                    <React.Fragment key={idx}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <div style={{
                          width: '28px', height: '28px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: '0.85rem', fontWeight: 600,
                          backgroundColor: idx < currentStep ? '#D4F870' : idx === currentStep ? '#111827' : '#ffffff',
                          color: idx < currentStep ? '#111827' : idx === currentStep ? '#ffffff' : '#94a3b8',
                          border: idx > currentStep ? '2px solid #e2e8f0' : 'none',
                          boxShadow: idx === currentStep ? '0 4px 10px rgba(0,0,0,0.1)' : 'none',
                          flexShrink: 0
                        }}>
                          {idx < currentStep ? (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                          ) : (
                            idx + 1
                          )}
                        </div>
                        <span className={`stepper-label ${idx === currentStep ? 'active-step' : ''}`} style={{ fontSize: '0.9rem', fontWeight: idx === currentStep ? 600 : 500, color: idx <= currentStep ? '#111827' : '#94a3b8' }}>
                          {sec.name}
                        </span>
                      </div>
                      {idx < orderedSections.length - 1 && (
                        <div className="stepper-divider" style={{ flex: 1, height: '2px', backgroundColor: idx < currentStep ? '#D4F870' : '#e2e8f0', minWidth: '12px', margin: '0 0.5rem' }} />
                      )}
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>

            <div className="slide-content" style={{ padding: '2rem 2.5rem', backgroundColor: '#ffffff', overflowY: 'auto' }}>
              {orderedSections.length > 0 && (() => {
                const section = orderedSections[currentStep];
                const sectionFields = visibleFields.filter(f => (f.sectionName || 'General Information') === section.name)
                  .sort((a, b) => (a.sectionOrder || 0) - (b.sectionOrder || 0));

                if (sectionFields.length === 0) return (
                  <div style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>No fields in this section</div>
                );

                return (
                  <div className="data-section" key={section.name || section.id} style={{ border: 'none', padding: 0, margin: 0, boxShadow: 'none' }}>
                    <div className="form-group-grid" style={{ display: 'grid', gridTemplateColumns: `repeat(${section.columns || 2}, 1fr)`, gap: '1.5rem 2rem' }}>
                      {/*     {sectionFields.map(field => {
                        const stateOverride = standardFieldStates?.[field.name];
                        const isAssignedBy = field.name === 'assignedBy';
                        const isTaskAutomation = field.name === 'taskAutomation';
                        const isRelatedModule = field.name === 'relatedModule';

                        let dynamicOptions = field.options;

                        if (isTaskAutomation) {
                          dynamicOptions = ['None', ...taskAutomationOptions.filter(opt => opt !== 'None')];
                        } else if (isRelatedModule) {
                          // 1. Active System Modules (Task ko exclude karke)
                          const activeSystem = (userInfo?.activeModules || ['Lead', 'Deal', 'Account', 'Product'])
                            .filter(m => m !== 'Task');
                          // 2. Custom Modules
                          const customList = (customModules || []).map(m => m.name);
                          // 3. Merged Options
                          dynamicOptions = ['None', ...activeSystem, ...customList];
                        }

                        const modifiedField = {
                          ...field,
                          isRequired: stateOverride?.isRequired !== undefined ? stateOverride.isRequired : field.isRequired,
                          readOnly: isAssignedBy || field.readOnly || stateOverride?.isReadonly,
                          options: dynamicOptions
                        };
                        return (
                          <Controller
                            name={field.isSystemField ? field.name : `customData.${field.name}`}
                            control={control}
                            key={field.id || field.name}
                            render={({ field: controllerField, fieldState }) => (
                              <div style={{ width: '100%', gridColumn: (field.type?.toLowerCase() === 'address' || field.type?.toLowerCase() === 'subform') ? '1 / -1' : 'auto' }}> */}

                      {sectionFields.map(field => {
                        if ((moduleType || '').toLowerCase() === 'task' && field.name === 'alert') return null;
                        const stateOverride = standardFieldStates?.[field.name];

                        let dynamicOptions = getDynamicFieldOptions(field, { userInfo, customModules, taskAutomationOptions });

                        const currentRelated = (watch("relatedModule") || '').toLowerCase().trim();
                        const hasModuleSelected = currentRelated && currentRelated !== 'none';

                        if (moduleType === 'Task' && field.name === 'taskAutomation') {
                          const filtered = allWorkflows.filter(w => {
                            const wfMod = (w.moduleType || '').toLowerCase().trim();
                            if (hasModuleSelected) {
                              return wfMod === currentRelated;
                            }
                            return wfMod === false;
                          }).map(w => w.name);

                          // Agar matched workflow mila toh list dikhao, warna khali list (koi blind allWorkflows fallback nahi!)
                          dynamicOptions = hasModuleSelected
                            ? filtered.filter(opt => opt && opt.toLowerCase() !== 'none')
                            : ['None'];
                        }




                        // Task Automation tabhi mandatory dikhega jab user ne koi Module chuna ho
                        const isAutomationCompulsory = moduleType === 'Task' && field.name === 'taskAutomation' && hasModuleSelected;
                        const isMandatory = isAutomationCompulsory || (stateOverride?.isRequired !== undefined ? stateOverride.isRequired : field.isRequired);

                        const modifiedField = {
                          ...field,
                          isRequired: isMandatory,
                          readOnly: (moduleType === 'Task' && field.name === 'assignedBy') || field.readOnly || stateOverride?.isReadonly,
                          options: dynamicOptions
                        };
                        return (
                          <Controller
                            name={field.isSystemField ? field.name : `customData.${field.name}`}
                            control={control}
                            key={field.id || field.name}
                            render={({ field: controllerField, fieldState }) => (
                              <div style={{ width: '100%', gridColumn: isFieldFullWidth(field) ? '1 / -1' : 'auto' }}>

                                {moduleType === 'Task' && field.name === 'priority' ? (
                                  <TaskPrioritySelector
                                    field={modifiedField}
                                    value={controllerField.value || ''}
                                    onChange={(val) => {
                                      controllerField.onChange(val);
                                      handleFieldChange(field, 'priority', val);
                                    }}
                                  />
                                ) :

                                  moduleType === 'Task' && (field.name === 'startDateTime' || field.name === 'dueDateTime') ? (
                                    <SmartDateTimePicker
                                      label={field.label}
                                      isRequired={field.isRequired}
                                      value={controllerField.value}
                                      isDueDate={field.name === 'dueDateTime'}
                                      minDateTime={
                                        field.name === 'dueDateTime'
                                          ? (() => {
                                            const st = watch('startDateTime');
                                            if (!st) return null;
                                            const d = new Date(st);
                                            return isNaN(d.getTime()) ? null : new Date(d.getTime() + 10 * 60000).toISOString();
                                          })()
                                          : null
                                      }
                                      error={fieldErrors?.[field.name] || fieldState.error?.message}
                                      onChange={(val) => {
                                        controllerField.onChange(val);
                                        handleFieldChange(field, field.name, val);
                                      }}
                                    />
                                  ) : (

                                    <DynamicField
                                      formData={{ ...standardData, ...customData }}
                                      key={field.id}
                                      field={modifiedField}
                                      value={controllerField.value || ''}

                                      onChange={(name, val, record, mappings) => {
                                        controllerField.onChange(val);
                                        handleFieldChange(field, field.isSystemField ? field.name : field.name, val, record, mappings);
                                      }}

                                      onBlur={controllerField.onBlur}
                                      error={fieldErrors?.[field.name] || fieldState.error?.message}
                                      readOnly={fieldReadonlyStates?.[field.name]}
                                    />
                                  )
                                }     </div>
                            )}
                          />
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="slide-footer" style={{ borderTop: '1px solid #f1f5f9', flexShrink: 0, backgroundColor: '#ffffff', zIndex: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1.25rem 2.5rem' }}>
              {currentStep > 0 ? (
                <button type="button" onClick={() => setCurrentStep(prev => prev - 1)} style={{ borderRadius: '12px', padding: '0.6rem 1.5rem', border: '1px solid #e2e8f0', backgroundColor: 'transparent', color: '#64748b', fontWeight: 600, cursor: 'pointer' }}>
                  Back
                </button>
              ) : (
                <button type="button" onClick={onClose} style={{ borderRadius: '12px', padding: '0.6rem 1.5rem', border: '1px solid #e2e8f0', backgroundColor: 'transparent', color: '#64748b', fontWeight: 600, cursor: 'pointer' }}>
                  Cancel
                </button>
              )}

              <span style={{ fontSize: '0.85rem', color: '#94a3b8', fontWeight: 500 }}>
                Step {currentStep + 1} of {orderedSections.length || 1}
              </span>

              <button type="submit" style={{ borderRadius: '12px', padding: '0.6rem 1.5rem', backgroundColor: '#111827', color: 'white', fontWeight: 600, border: 'none', cursor: 'pointer', boxShadow: '0 4px 6px rgba(0,0,0,0.1)' }}>
                {currentStep === orderedSections.length - 1 ? `Save ${moduleName || moduleType}` : 'Next'}
              </button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}
