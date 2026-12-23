import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { fetchAuthSession } from 'aws-amplify/auth';
import ConfirmModal from './ConfirmModal';
import toast from 'react-hot-toast';

export default function LayoutBuilder({ selectedModule, onDirtyChange, shakeTrigger }) {
  const [fields, setFields] = useState([]);
  const [sections, setSections] = useState([]);
  const [blueprint, setBlueprint] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Shopify-style Unsaved Changes State
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [showAddSectionModal, setShowAddSectionModal] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [editingField, setEditingField] = useState(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });

  const handleSaveEditField = async (e) => {
    e?.preventDefault();
    if (!editingField?.id || !editingField.label.trim()) return;
    setIsSavingEdit(true);
    try {
      const session = await fetchAuthSession();
      const token = session.tokens?.idToken?.toString();
      const isOptionType = ['select', 'radio', 'dropdown', 'picklist'].includes(String(editingField.type || '').toLowerCase()) || editingField.hasOptions;
      const parsedOptions = isOptionType ? (editingField.options || []) : undefined;
      const res = await fetch('/api/fields', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          id: editingField.id,
          label: editingField.label.trim(),
          ...(isOptionType ? { options: parsedOptions } : {}),
        }),
      });
      if (res.ok) {
        const updated = await res.json();
        setFields(prev => prev.map(f => f.id === updated.id ? { ...f, label: updated.label, options: updated.options } : f));
        setOriginalFields(prev => prev.map(f => f.id === updated.id ? { ...f, label: updated.label, options: updated.options } : f));
        toast.success('Field updated');
        setEditingField(null);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || 'Failed to update field');
      }
    } catch {
      toast.error('Failed to update field');
    } finally {
      setIsSavingEdit(false);
    }
  };
  const [originalSections, setOriginalSections] = useState([]);
  const [originalFields, setOriginalFields] = useState([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isShaking, setIsShaking] = useState(false);

  useEffect(() => {
    if (shakeTrigger > 0) {
      setIsShaking(true);
      const timer = setTimeout(() => setIsShaking(false), 500);
      return () => clearTimeout(timer);
    }
  }, [shakeTrigger]);

  const [confirmState, setConfirmState] = useState({ isOpen: false, title: '', message: '', onConfirm: () => { } });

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


  useEffect(() => {
    if (onDirtyChange) onDirtyChange(hasUnsavedChanges);
  }, [hasUnsavedChanges, onDirtyChange]);

  // Field Creation State
  const [isAddingField, setIsAddingField] = useState(false);
  const [newField, setNewField] = useState({ name: "", label: "", type: "text", options: "", targetModule: "Account", isMultiSelect: false, isBiDirectional: false, targetDisplayField: "name", isPublic: true, relatedListLabel: "", filters: [], targetSection: "" });
  const [targetBlueprint, setTargetBlueprint] = useState(null);
  const [activeFieldMenu, setActiveFieldMenu] = useState(null);

  useEffect(() => {
    if (!activeFieldMenu) return;
    const handleKey = (e) => { if (e.key === 'Escape') setActiveFieldMenu(null); };
    const handleClick = (e) => {
      if (!e.target.closest?.('[data-field-menu-portal]') && !e.target.closest?.('[data-field-menu-trigger]')) {
        setActiveFieldMenu(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClick);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClick);
    };
  }, [activeFieldMenu]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('.field-settings-menu')) {
        setActiveFieldMenu(null);
      }
    };
    if (activeFieldMenu) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [activeFieldMenu]);


  useEffect(() => {
    if (newField.targetModule && newField.targetModule !== selectedModule) {
      const fetchTarget = async () => {
        try {
          const { tokens } = await fetchAuthSession();
          const token = tokens.idToken.toString();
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

  useEffect(() => {
    fetchBlueprintData();
  }, [selectedModule]);

  const fetchBlueprintData = async () => {
    setIsLoading(true);
    try {
      const { tokens } = await fetchAuthSession();
      const token = tokens.idToken.toString();

      const res = await fetch(`/api/blueprint?moduleType=${selectedModule}&t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store'
      });
      const data = await res.json();
      if (data && data.fields) {
        setBlueprint(data);
        setFields(data.fields);
        setOriginalFields(JSON.parse(JSON.stringify(data.fields)));

        // Load layout config or generate defaults
        if (data.layoutConfig && Array.isArray(data.layoutConfig) && data.layoutConfig.length > 0) {
          const loadedSections = data.layoutConfig.sort((a, b) => a.order - b.order);
          setSections(loadedSections);
          setOriginalSections(JSON.parse(JSON.stringify(loadedSections)));
        } else {
          // Fallback logic for legacy data
          const uniqueSections = [...new Set(data.fields.map(f => f.sectionName || 'General Information'))];
          const defaultSections = uniqueSections.map((name, idx) => ({
            id: name.toLowerCase().replace(/[^a-z0-9]/g, '-'),
            name,
            columns: 2,
            order: idx
          }));
          if (defaultSections.length === 0) {
            defaultSections.push({ id: 'general', name: 'General Information', columns: 2, order: 0 });
          }
          setSections(defaultSections);
          setOriginalSections(JSON.parse(JSON.stringify(defaultSections)));
        }
        setHasUnsavedChanges(false);
      }
    } catch (e) {
      console.error("Failed to load blueprint", e);
    }
    setIsLoading(false);
  };

  const saveLayoutState = async (newSections, newFields) => {
    newFields = newFields || fields;
    try {
      const { tokens } = await fetchAuthSession();
      const token = tokens.idToken.toString();

      const payload = {
        blueprintId: blueprint?.id || null,
        moduleType: blueprint?.moduleType || null,
        layoutConfig: newSections,
        fields: newFields
      };

      const res = await fetch('/api/blueprint/layout', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        console.error("Failed to save layout:", res.status);
        return false;
      }
      return true;
    } catch (e) {
      console.error("Failed to save layout", e);
      return false;
    }
  };


  const handleSave = async () => {
    setIsSaving(true);
    const ok = await saveLayoutState(sections, fields); // We send all fields now to be safe
    if (ok) {
      setOriginalSections(JSON.parse(JSON.stringify(sections)));
      setOriginalFields(JSON.parse(JSON.stringify(fields)));
      setHasUnsavedChanges(false);
    } else {
      toast.error("Failed to save layout. Please try again.");
    }
    setIsSaving(false);
  };

  const handleDiscard = () => {
    setSections(JSON.parse(JSON.stringify(originalSections)));
    setFields(JSON.parse(JSON.stringify(originalFields)));
    setHasUnsavedChanges(false);
  };

  const handleDragEnd = (result) => {
    const { destination, source, draggableId, type } = result;
    if (!destination) return;

    if (destination.droppableId === source.droppableId && destination.index === source.index) return;

    // Handle Section Reordering
    if (type === 'SECTION') {
      const newSections = Array.from(sections);
      const [movedSection] = newSections.splice(source.index, 1);
      newSections.splice(destination.index, 0, movedSection);

      // Update order property
      newSections.forEach((s, idx) => s.order = idx);
      setSections(newSections);
      setHasUnsavedChanges(true);
      return;
    }

    // Handle Field Reordering / Moving
    const draggedField = fields.find(f => f.id === draggableId);
    if (!draggedField) return;

    const sourceSection = sections.find(s => s.id === source.droppableId);
    const destSection = sections.find(s => s.id === destination.droppableId);

    const newFields = Array.from(fields);

    const sourceFields = newFields.filter(f => (f.sectionName || 'General Information') === sourceSection.name).sort((a, b) => (a.sectionOrder || 0) - (b.sectionOrder || 0));
    const destFields = source.droppableId === destination.droppableId
      ? sourceFields
      : newFields.filter(f => (f.sectionName || 'General Information') === destSection.name).sort((a, b) => (a.sectionOrder || 0) - (b.sectionOrder || 0));

    const [movedItem] = sourceFields.splice(source.index, 1);

    if (source.droppableId === destination.droppableId) {
      sourceFields.splice(destination.index, 0, movedItem);
    } else {
      destFields.splice(destination.index, 0, movedItem);
      movedItem.sectionName = destSection.name;
    }

    if (source.droppableId === destination.droppableId) {
      sourceFields.forEach((f, idx) => f.sectionOrder = idx);
    } else {
      sourceFields.forEach((f, idx) => f.sectionOrder = idx);
      destFields.forEach((f, idx) => f.sectionOrder = idx);
    }

    setFields([...newFields]);

    const fieldsToUpdate = source.droppableId === destination.droppableId ? sourceFields : [...sourceFields, ...destFields];
    setHasUnsavedChanges(true);
  };

  const handleAddSection = () => {
    setNewSectionName('');
    setShowAddSectionModal(true);
  };

  const confirmAddSection = (e) => {
    e?.preventDefault();
    const name = newSectionName.trim();
    if (!name) return;
    const newSec = {
      id: name.toLowerCase().replace(/[^a-z0-9]/g, '-') + '-' + Date.now(),
      name,
      columns: 2,
      order: sections.length
    };
    setSections([...sections, newSec]);
    setHasUnsavedChanges(true);
    setShowAddSectionModal(false);
    setNewSectionName('');
  };

  const handleUpdateSection = (sectionId, updates) => {
    const oldSection = sections.find(s => s.id === sectionId);
    const newSections = sections.map(s => s.id === sectionId ? { ...s, ...updates } : s);

    let fieldsToUpdate = [];
    let newFields = fields;

    if (updates.name && oldSection && oldSection.name !== updates.name) {
      newFields = fields.map(f => {
        if ((f.sectionName || 'General Information') === oldSection.name) {
          const updatedField = { ...f, sectionName: updates.name };
          fieldsToUpdate.push(updatedField);
          return updatedField;
        }
        return f;
      });
      setFields(newFields);
    }

    setSections(newSections);
    setHasUnsavedChanges(true);
  };

  const handleDeleteSection = (sectionId) => {
    showConfirm("Delete Section", "Are you sure you want to delete this section? Its fields will be unassigned.", () => {
      const sectionToDelete = sections.find(s => s.id === sectionId);

      const newSections = sections.filter(s => s.id !== sectionId);
      newSections.forEach((s, idx) => s.order = idx);

      const defaultSection = newSections[0];

      // Move all fields to default section
      const fieldsToUpdate = [];
      const newFields = fields.map(f => {
        if (f.sectionName === sectionToDelete.name) {
          const updated = { ...f, sectionName: defaultSection ? defaultSection.name : 'General Information' };
          fieldsToUpdate.push(updated);
          return updated;
        }
        return f;
      });

      setSections(newSections);
      setFields(newFields);
      setHasUnsavedChanges(true);
    });
  };

  const handleAddField = async (e) => {
    e.preventDefault();
    if (!newField.label || !newField.type) return;

    const name = newField.label.toLowerCase().replace(/[^a-z0-9]/g, ' ').split(' ').map((w, i) => i === 0 ? w : w.charAt(0).toUpperCase() + w.slice(1)).join('');

    // Assign to a section
    const targetSection = newField.targetSection || (sections[0]?.name) || 'General Information';

    try {
      const { tokens } = await fetchAuthSession();
      const token = tokens.idToken.toString();

      const payload = {
        name,
        label: newField.label,
        type: newField.type,
        options: ['select', 'radio'].includes(newField.type) && newField.options ? newField.options.split(',').map(s => s.trim()).filter(Boolean) : [],
        prefix: newField.type === 'autonumber' ? (newField.prefix || '') : undefined,
        nextNumber: newField.type === 'autonumber' ? (Number(newField.nextNumber) || 1) : undefined,
        suffix: newField.type === 'autonumber' ? (newField.suffix || '') : undefined,
        formulaExpression: newField.type === 'formula' ? (newField.formulaExpression || '') : undefined,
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
        moduleType: blueprint?.moduleType || null,
        sectionName: targetSection,
        sectionOrder: 999
      };

      const res = await fetch('/api/fields', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const addedField = await res.json();
        setFields(prev => [...prev, addedField]);
        setOriginalFields(prev => [...prev, addedField]);
        setNewField({ name: "", label: "", type: "text", options: "", targetModule: "Account", isMultiSelect: false, isBiDirectional: false, targetDisplayField: "name", isPublic: true, relatedListLabel: "", filters: [], targetSection: "" });
        setIsAddingField(false);
        setHasUnsavedChanges(true);
      }
    } catch (err) {
      console.error(err);
    }
  };


  const handleToggleMandatory = (fieldId, currentStatus) => {
    // Sirf UI update karein (Original state update nahi karni hai)
    setFields(prev => prev.map(f => f.id === fieldId ? { ...f, isRequired: !currentStatus } : f));

    // Unsaved changes bar trigger karein
    setHasUnsavedChanges(true);

    // Menu close kar dein
    setActiveFieldMenu(null);
  };

  const handleToggleHide = (fieldId, currentHiddenStatus) => {
    setFields(prev => prev.map(f => {
      if (f.id === fieldId) {
        return {
          ...f,
          isHidden: !currentHiddenStatus,
          isRequired: !currentHiddenStatus ? false : f.isRequired
        };
      }
      return f;
    }));
    setHasUnsavedChanges(true);
    setActiveFieldMenu(null);
  };


  const handleDeleteField = (fieldToDelete) => {
    if (fieldToDelete.isSystemField) {
      toast.error("System fields cannot be deleted as they are required for the CRM.");
      return;
    }

    showConfirm("Delete Field", "Are you sure you want to delete this field? It will be permanently removed.", async () => {
      try {
        const session = await fetchAuthSession();
        const token = session.tokens?.idToken?.toString();
        const res = await fetch(`/api/fields?id=${fieldToDelete.id}`, {
          method: 'DELETE',
          headers: token ? { 'Authorization': `Bearer ${token}` } : {},
        });
        if (res.ok) {
          setFields(fields.filter(f => f.id !== fieldToDelete.id));
          setOriginalFields(originalFields.filter(f => f.id !== fieldToDelete.id));
          setHasUnsavedChanges(true);
        } else {
          toast.error("Failed to delete field. Please try again.");
        }
      } catch (err) {
        console.error(err);
        alert("Failed to delete field. Please try again.");
      }
    });
  };

  if (isLoading) return <div style={{ padding: '2rem' }}>Loading Master Builder...</div>;

  return (
    <>
      <style>{`
        @keyframes shake-banner {
          0%, 100% { transform: translateX(-50%); }
          10%, 30%, 50%, 70%, 90% { transform: translateX(calc(-50% - 8px)); }
          20%, 40%, 60%, 80% { transform: translateX(calc(-50% + 8px)); }
        }
        @keyframes slideDown {
          from { transform: translate(-50%, -100%); opacity: 0; }
          to { transform: translate(-50%, 0); opacity: 1; }
        }
      `}</style>
      <div style={{ display: 'flex', gap: '2rem', height: '100%' }}>

        {hasUnsavedChanges && (
          <div style={{
            position: 'fixed', top: '20px', left: '50%', transform: 'translateX(-50%)',
            backgroundColor: '#0f172a', color: 'white', padding: '12px 24px',
            borderRadius: '50px', display: 'flex', alignItems: 'center', gap: '24px',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.5), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
            zIndex: 9999, fontWeight: 500, fontSize: '0.95rem',
            animation: isShaking ? 'shake-banner 0.4s ease-in-out' : 'slideDown 0.3s ease-out forwards'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#f59e0b' }}></span>
              Unsaved changes
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <button
                onClick={handleDiscard}
                disabled={isSaving}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontWeight: 500, padding: '4px 8px', transition: 'color 0.2s' }}
                onMouseEnter={e => e.target.style.color = 'white'}
                onMouseLeave={e => e.target.style.color = '#94a3b8'}
              >
                Discard
              </button>
              <button
                onClick={handleSave}
                disabled={isSaving}
                style={{ backgroundColor: '#10b981', color: 'white', border: 'none', borderRadius: '24px', padding: '6px 16px', cursor: 'pointer', fontWeight: 600, transition: 'background-color 0.2s', display: 'flex', alignItems: 'center', gap: '8px' }}
                onMouseEnter={e => e.target.style.backgroundColor = '#059669'}
                onMouseLeave={e => e.target.style.backgroundColor = '#10b981'}
              >
                {isSaving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        )}


        {/* RIGHT PANE: CANVAS */}
        <div style={{ flex: 1, minWidth: 0, minHeight: 0, backgroundColor: '#f1f5f9', padding: '2rem', borderRadius: '12px', border: '1px dashed #cbd5e1', display: 'flex', flexDirection: 'column', height: 'calc(100vh - 250px)', overflow: 'hidden' }}>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexShrink: 0 }}>
            <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 600, color: '#0f172a' }}>Form Canvas</h2>

            {/* Dono buttons ek line me aayenge gap ke saath */}
            <div style={{ display: 'flex', gap: '1rem' }}>
              <button onClick={() => setIsAddingField(true)} className="btn-primary" style={{ padding: '0.5rem 1rem', backgroundColor: '#3b82f6', border: 'none', color: 'white', borderRadius: '6px', cursor: 'pointer', fontWeight: 500 }}>
                + Create Custom Field
              </button>

              <button onClick={handleAddSection} className="btn-primary" style={{ padding: '0.5rem 1rem', backgroundColor: '#10b981', border: 'none', color: 'white', borderRadius: '6px', cursor: 'pointer', fontWeight: 500 }}>
                + Add Section
              </button>
            </div>
          </div>


          <div style={{ flex: 1, minHeight: 0, overflowY: 'scroll', paddingRight: '0.5rem' }}>
            <DragDropContext onDragEnd={handleDragEnd}>
              <Droppable droppableId="all-sections" type="SECTION">
                {(provided) => (
                  <div {...provided.droppableProps} ref={provided.innerRef} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', paddingBottom: '2rem' }}>

                    {sections.map((section, index) => {
                      const sectionFields = fields.filter(f => (f.sectionName || 'General Information') === section.name).sort((a, b) => (a.sectionOrder || 0) - (b.sectionOrder || 0));

                      return (
                        <Draggable key={section.id} draggableId={section.id} index={index}>
                          {(provided, snapshot) => (
                            <div
                              ref={provided.innerRef}
                              {...provided.draggableProps}
                              style={{
                                backgroundColor: 'white',
                                borderRadius: '8px',
                                border: '1px solid #e2e8f0',
                                overflow: 'hidden',
                                boxShadow: snapshot.isDragging ? '0 10px 15px -3px rgba(0,0,0,0.1)' : 'none',
                                ...provided.draggableProps.style
                              }}
                            >
                              {/* SECTION HEADER */}
                              <div style={{ padding: '0.75rem 1.5rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>

                                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                  <div {...provided.dragHandleProps} style={{ color: '#cbd5e1', cursor: 'grab' }}>⋮⋮</div>
                                  <input
                                    type="text"
                                    value={section.name}
                                    onChange={(e) => handleUpdateSection(section.id, { name: e.target.value })}
                                    style={{ fontWeight: 600, color: '#334155', border: 'none', background: 'transparent', outline: 'none', fontSize: '1rem', width: '250px' }}
                                  />
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                  <button onClick={() => handleDeleteSection(section.id)} style={{ color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2rem' }}>✕</button>
                                </div>
                              </div>

                              {/* SECTION FIELDS */}
                              <Droppable droppableId={section.id} type="FIELD">
                                {(provided, snapshot) => (
                                  <div
                                    {...provided.droppableProps}
                                    ref={provided.innerRef}
                                    style={{
                                      padding: '1.5rem',
                                      minHeight: '80px',
                                      backgroundColor: snapshot.isDraggingOver ? '#f1f5f9' : 'white',
                                      display: 'grid',
                                      gridTemplateColumns: `repeat(${section.columns}, 1fr)`,
                                      gap: '1rem'
                                    }}
                                  >
                                    {sectionFields.length === 0 && (
                                      <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '1.5rem', color: '#94a3b8', border: '2px dashed #e2e8f0', borderRadius: '6px' }}>
                                        Drag fields here or create new ones
                                      </div>
                                    )}

                                    {sectionFields.map((field, idx) => (
                                      <Draggable key={field.id} draggableId={field.id} index={idx}>
                                        {(provided, snapshot) => (
                                          <div
                                            ref={provided.innerRef}
                                            {...provided.draggableProps}
                                            style={{
                                              ...provided.draggableProps.style,
                                              backgroundColor: snapshot.isDragging ? '#ffffff' : '#f8fafc',
                                              border: '1px solid #cbd5e1',
                                              borderRadius: '6px',
                                              padding: '0.75rem',
                                              boxShadow: snapshot.isDragging ? '0 10px 15px -3px rgba(0, 0, 0, 0.1)' : 'none',
                                              display: 'flex',
                                              alignItems: 'center',
                                              gap: '0.75rem'
                                            }}
                                          >
                                            <div {...provided.dragHandleProps} style={{ color: '#94a3b8', cursor: 'grab', display: 'flex' }}>
                                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="9" cy="12" r="1" /><circle cx="9" cy="5" r="1" /><circle cx="9" cy="19" r="1" /><circle cx="15" cy="12" r="1" /><circle cx="15" cy="5" r="1" /><circle cx="15" cy="19" r="1" /></svg>
                                            </div>
                                            <div style={{ flex: 1, fontWeight: 500, color: '#334155', fontSize: '0.9rem', opacity: field.isHidden ? 0.4 : 1, fontStyle: field.isHidden ? 'italic' : 'normal' }}>
                                              {field.label} {field.isRequired && <span style={{ color: '#ef4444' }}>*</span>}
                                              {field.isHidden && <span title="Hidden Field" style={{ marginLeft: '8px', fontSize: '0.9rem' }}>👁️‍🗨️</span>}
                                            </div>


                                            {/* FIELD SETTINGS MENU */}
                                            <div className="field-settings-menu" style={{ position: 'relative' }}>
                                              <button
                                                type="button"
                                                data-field-menu-trigger
                                                onClick={(e) => {
                                                  if (activeFieldMenu === field.id) {
                                                    setActiveFieldMenu(null);
                                                    return;
                                                  }
                                                  const rect = e.currentTarget.getBoundingClientRect();
                                                  const menuHeight = 180;
                                                  const openUp = window.innerHeight - rect.bottom < menuHeight;
                                                  setMenuPos({
                                                    top: openUp ? Math.max(8, rect.top - menuHeight) : rect.bottom + 4,
                                                    left: Math.max(8, rect.right - 165),
                                                  });
                                                  setActiveFieldMenu(field.id);
                                                }}
                                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', padding: '0.25rem' }}
                                              >
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="1"></circle><circle cx="12" cy="5" r="1"></circle><circle cx="12" cy="19" r="1"></circle></svg>
                                              </button>

                                              {activeFieldMenu === field.id && typeof document !== 'undefined' && createPortal(
                                                <div data-field-menu-portal onMouseDown={(e) => e.stopPropagation()} style={{ position: 'fixed', top: menuPos.top, left: menuPos.left, zIndex: 9999, backgroundColor: 'white', border: '1px solid #e2e8f0', borderRadius: '8px', boxShadow: '0 10px 25px rgba(15, 23, 42, 0.15)', width: '165px', overflow: 'hidden' }}>
                                                  <button
                                                    onClick={() => {
                                                      setEditingField({
                                                        id: field.id,
                                                        label: field.label || '',
                                                        type: field.type,
                                                        hasOptions: Array.isArray(field.options) && field.options.length > 0,
                                                        options: Array.isArray(field.options) ? [...field.options] : [],
                                                        newOptionText: '',
                                                      });
                                                      setActiveFieldMenu(null);
                                                    }}
                                                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.75rem 1rem', background: 'none', border: 'none', borderBottom: '1px solid #f1f5f9', cursor: 'pointer', fontSize: '0.85rem', color: '#2563eb', fontWeight: 500 }}
                                                  >
                                                    Edit Field
                                                  </button>
                                                  {!field.isHidden && (
                                                    <button onClick={() => handleToggleMandatory(field.id, field.isRequired)} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.75rem 1rem', background: 'none', border: 'none', borderBottom: '1px solid #f1f5f9', cursor: 'pointer', fontSize: '0.85rem', color: '#334155', fontWeight: 500 }}>
                                                      {field.isRequired ? 'Remove Mandatory' : 'Mark as Mandatory'}
                                                    </button>
                                                  )}

                                                  <button onClick={() => handleToggleHide(field.id, field.isHidden)} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.75rem 1rem', background: 'none', border: 'none', borderBottom: '1px solid #f1f5f9', cursor: 'pointer', fontSize: '0.85rem', color: '#64748b', fontWeight: 500 }}>
                                                    {field.isHidden ? 'Active Field' : 'In-Active Field'}
                                                  </button>

                                                  {!field.isSystemField && (
                                                    <button onClick={() => { handleDeleteField(field); setActiveFieldMenu(null); }} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.75rem 1rem', background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.85rem', color: '#ef4444', fontWeight: 500 }}>
                                                      Delete Field
                                                    </button>
                                                  )}
                                                </div>,
                                                document.body
                                              )}
                                            </div>
                                          </div>
                                        )}
                                      </Draggable>
                                    ))}
                                    {provided.placeholder}
                                  </div>
                                )}
                              </Droppable>
                            </div>
                          )}
                        </Draggable>
                      );
                    })}

                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>
          </div>
          {isAddingField && (
            <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(15, 23, 42, 0.6)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)' }}>
              <div style={{ backgroundColor: 'white', padding: '2rem', borderRadius: '16px', width: '95%', maxWidth: '850px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '1rem', marginBottom: '1.5rem' }}>
                  <h2 style={{ fontSize: '1.5rem', fontWeight: 600, color: '#0f172a', margin: 0 }}>Create Custom Field</h2>
                  <button onClick={() => setIsAddingField(false)} style={{ background: 'none', border: 'none', fontSize: '1.5rem', color: '#64748b', cursor: 'pointer' }}>&times;</button>
                </div>
                <form onSubmit={handleAddField} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>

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
                        <option value="radio">Radio Buttons</option>
                        <option value="formula">Formula (Calculation)</option>
                        <option value="autonumber">Auto-Number</option>
                        <option value="barcode">QR / Barcode Scanner</option>
                        <option value="audio">Audio / Voice Note</option>
                        <option value="lookup">Lookup (Relationship)</option>
                        <option value="subform">Subform</option>
                        <option value="geolocation">📍 Geolocation / GPS Check-in</option>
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

                    {newField.type === 'autonumber' && (
                      <div style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', padding: '1rem', backgroundColor: '#f1f5f9', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
                        <div>
                          <label className="form-label">Prefix (e.g. INV-)</label>
                          <input type="text" className="form-input bg-white" placeholder="INV-" value={newField.prefix || ''} onChange={e => setNewField({ ...newField, prefix: e.target.value })} />
                        </div>
                        <div>
                          <label className="form-label">Starting Number</label>
                          <input required type="number" className="form-input bg-white" placeholder="1" value={newField.nextNumber || 1} onChange={e => setNewField({ ...newField, nextNumber: Number(e.target.value) })} />
                        </div>
                        <div>
                          <label className="form-label">Suffix (e.g. -2024)</label>
                          <input type="text" className="form-input bg-white" placeholder="-2024" value={newField.suffix || ''} onChange={e => setNewField({ ...newField, suffix: e.target.value })} />
                        </div>
                        <p style={{ gridColumn: '1 / -1', fontSize: '0.8rem', color: '#64748b', margin: 0 }}>* To reset the counter in the future, just edit this field and change the Starting Number back to 1.</p>
                      </div>
                    )}


                    {newField.type === 'formula' && (
                      <div style={{ gridColumn: '1 / -1', padding: '1.5rem', backgroundColor: '#f1f5f9', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
                        <label className="form-label">Formula Expression</label>
                        <input type="text" className="form-input bg-white" placeholder="e.g. {Quantity} * {Price}" value={newField.formulaExpression || ''} onChange={e => setNewField({ ...newField, formulaExpression: e.target.value })} />

                        <div style={{ marginTop: '1rem' }}>
                          <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#334155' }}>Click to insert field:</span>
                          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                            {fields.filter(f => ['number', 'decimal', 'currency'].includes(f.type)).map(f => (

                              <button
                                key={f.name}
                                type="button"
                                onClick={() => setNewField({ ...newField, formulaExpression: (newField.formulaExpression || '') + `{${f.name}}` })}
                                style={{ padding: '6px 12px', fontSize: '0.8rem', backgroundColor: '#e2e8f0', border: '1px solid #cbd5e1', borderRadius: '15px', cursor: 'pointer', color: '#0f172a' }}
                              >
                                + {f.label}
                              </button>
                            ))}
                          </div>
                        </div>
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
                                }} style={{ color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2rem', padding: '0 0.5rem' }}>Γ£ò</button>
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
                                <span style={{ color: '#64748b', fontSize: '1.2rem' }}>Γ₧ö</span>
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
                                }} style={{ color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2rem', padding: '0 0.5rem' }}>Γ£ò</button>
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
                              }} style={{ color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2rem', padding: '0 0.5rem' }}>Γ£ò</button>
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
                  <div style={{ gridColumn: '1 / -1', marginTop: '1rem', marginBottom: '1rem' }}>
                    <label className="form-label">Add to Section</label>
                    <select className="form-input bg-white" value={newField.targetSection} onChange={e => setNewField({ ...newField, targetSection: e.target.value })}>
                      {sections.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                    </select>
                  </div>
                  <button type="submit" className="btn-primary">Save Field</button>

                </form>
              </div>
            </div>
          )}
        </div>
        {showAddSectionModal && (
          <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
            <form onSubmit={confirmAddSection} style={{ background: '#ffffff', borderRadius: '12px', padding: '1.5rem', width: '100%', maxWidth: '400px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
              <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>Add Section</h3>
              <input
                autoFocus
                type="text"
                className="form-input bg-white"
                placeholder="Section name (e.g. Contact Details)"
                value={newSectionName}
                onChange={(e) => setNewSectionName(e.target.value)}
                style={{ width: '100%', marginBottom: '1rem' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" onClick={() => setShowAddSectionModal(false)} className="btn-secondary">Cancel</button>
                <button type="submit" disabled={!newSectionName.trim()} className="btn-primary">Add</button>
              </div>
            </form>
          </div>
        )}
        {editingField && (
          <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
            <form onSubmit={handleSaveEditField} style={{ background: '#ffffff', borderRadius: '12px', padding: '1.5rem', width: '100%', maxWidth: '440px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
              <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>Edit Field</h3>
              <div style={{ marginBottom: '1rem' }}>
                <label className="form-label">Field Label</label>
                <input
                  autoFocus
                  type="text"
                  className="form-input bg-white"
                  value={editingField.label}
                  onChange={(e) => setEditingField({ ...editingField, label: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>
              {(['select', 'radio', 'dropdown', 'picklist'].includes(String(editingField.type || '').toLowerCase()) || editingField.hasOptions) && (
                <div style={{ marginBottom: '1rem' }}>
                  <label className="form-label">Options</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '0.6rem', minHeight: '32px', padding: '0.5rem', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                    {(editingField.options || []).length === 0 ? (
                      <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>No options yet</span>
                    ) : (
                      (editingField.options || []).map((opt, idx) => (
                        <span
                          key={idx}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '0.25rem 0.6rem', borderRadius: '999px', background: '#ffffff', border: '1px solid #cbd5e1', fontSize: '0.8rem', fontWeight: 500, color: '#0f172a' }}
                        >
                          {opt}
                          <button
                            type="button"
                            onClick={() => setEditingField({ ...editingField, options: editingField.options.filter((_, i) => i !== idx) })}
                            style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 0, fontSize: '0.9rem', lineHeight: 1 }}
                            title="Remove option"
                          >
                            ×
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <input
                      type="text"
                      className="form-input bg-white"
                      placeholder="Add new option..."
                      value={editingField.newOptionText || ''}
                      onChange={(e) => setEditingField({ ...editingField, newOptionText: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const val = (editingField.newOptionText || '').trim();
                          if (val && !(editingField.options || []).includes(val)) {
                            setEditingField({ ...editingField, options: [...(editingField.options || []), val], newOptionText: '' });
                          }
                        }
                      }}
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = (editingField.newOptionText || '').trim();
                        if (val && !(editingField.options || []).includes(val)) {
                          setEditingField({ ...editingField, options: [...(editingField.options || []), val], newOptionText: '' });
                        }
                      }}
                      style={{ padding: '0.45rem 0.9rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}
                    >
                      + Add
                    </button>
                  </div>
                  <p style={{ margin: '0.35rem 0 0 0', fontSize: '0.75rem', color: '#64748b' }}>
                    Note: Removing an option only hides it from new forms; existing records keep their saved value.
                  </p>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setEditingField(null)}
                  style={{ padding: '0.5rem 1rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#334155', fontSize: '0.875rem', fontWeight: 500, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button type="submit" disabled={isSavingEdit || !editingField.label.trim()} className="btn-primary">
                  {isSavingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        )}
        <ConfirmModal {...confirmState} />
      </div >
    </>
  );
}
