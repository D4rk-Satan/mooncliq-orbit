"use client";

import React, { useState, useEffect, useRef } from "react";
import Badge from "./ui/Badge";
import Button from "./ui/Button";
import EmptyState from "./ui/EmptyState";
import { useConfirm } from "../contexts/ConfirmContext";
import ImportModal from "./ImportModal";
import ExportModal from "./ExportModal";
import { hasPermission, canExport } from "../lib/permissions";
import NotificationBell from './NotificationBell';
import SmartDateTimePicker from './SmartDateTimePicker';


const getColumnColor = (color) => color || "#e2e8f0";

const CustomDropdown = ({ value, options, onChange, placeholder }) => {
  const [isOpen, setIsOpen] = useState(false);
  const ddRef = useRef(null);
  useEffect(() => {
    const handleClickOutside = (e) => { if (ddRef.current && !ddRef.current.contains(e.target)) setIsOpen(false); };
    if (isOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const selectedOpt = options.find(o => o.value === value);

  return (
    <div ref={ddRef} style={{ position: 'relative', width: '100%' }}>
      <div
        onClick={() => setIsOpen(!isOpen)}
        style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #e2e8f0', backgroundColor: '#ffffff', color: '#0f172a', outline: 'none', fontSize: '0.85rem', fontWeight: 500, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
      >
        <span>{selectedOpt ? selectedOpt.label : placeholder}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
      </div>
      {isOpen && (
        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, marginTop: '4px', backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '6px', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)', zIndex: 60, maxHeight: '200px', overflowY: 'auto', padding: '4px' }}>
          {options.map((opt, i) => (
            <div
              key={i}
              onClick={() => { onChange(opt.value); setIsOpen(false); }}
              onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#d9f99d'; }}
              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
              style={{ padding: '6px 8px', fontSize: '0.85rem', cursor: 'pointer', borderRadius: '4px', color: '#0f172a', transition: 'background-color 0.1s' }}
            >
              {opt.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default function DynamicModuleView({
  moduleName,
  records,
  blueprint,
  tags,
  supportKanban = false,
  currentUser,
  onRecordClick,
  onEditClick,
  onDeleteClick,
  renderHeaderActions,
  onDropRecord,
  selectedRecordIds = [],
  setSelectedRecordIds,
  onBulkTagApply
}) {
  const { showConfirm } = useConfirm();
  const [viewMode, setViewMode] = useState(supportKanban ? "kanban" : "list");
  const [searchQuery, setSearchQuery] = useState("");

  const [internalSelectedIds, setInternalSelectedIds] = useState([]);
  const effectiveSelectedIds = setSelectedRecordIds ? selectedRecordIds : internalSelectedIds;
  const setEffectiveSelectedIds = setSelectedRecordIds || setInternalSelectedIds;
  const [isBulkTagPickerOpen, setIsBulkTagPickerOpen] = useState(false);

  // Filter States
  const [activeFilters, setActiveFilters] = useState([]);
  const [filterLogic, setFilterLogic] = useState('AND');
  const [isFilterBuilderOpen, setIsFilterBuilderOpen] = useState(false);
  const [fbField, setFbField] = useState('');
  const [fbOperator, setFbOperator] = useState('contains');
  const [fbValue, setFbValue] = useState('');
  const filterBuilderRef = useRef(null);

  // Selected filter field ki detail nikalna
  const selectedFieldObj = fbField === 'stage'
    ? { name: 'stage', label: 'Stage', type: 'stage' }
    : (blueprint?.fields || []).find(f => f.name === fbField);
  const selectedFieldType = (selectedFieldObj?.type || '').toLowerCase();
  const isDateField = selectedFieldType === 'date' || selectedFieldType === 'datetime' || fbField.toLowerCase().includes('date') || fbField.toLowerCase().includes('time');
  const isDropdownField = selectedFieldType === 'select' || selectedFieldType === 'radio' || selectedFieldType === 'stage' || selectedFieldObj?.options?.length > 0;




  // Column States
  const defaultCols = ['firstName', 'companyName', 'email', 'owner', 'stage', 'createdAt'];
  const [visibleColumns, setVisibleColumns] = useState([]);
  const [isManageColsMenuOpen, setIsManageColsMenuOpen] = useState(false);
  const [usersMap, setUsersMap] = useState({});

  // Resolve user IDs or emails to nicknames
  useEffect(() => {
    const loadUsers = async () => {
      try {
        const { fetchAuthSession } = await import('aws-amplify/auth');
        const session = await fetchAuthSession();
        const token = session.tokens?.idToken?.toString();
        if (!token) return;

        const res = await fetch('/api/users', {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.ok) {
          const list = await res.json();
          const map = {};
          list.forEach(u => {
            const latestNick = u.nickname || u.profile?.nickname || u.name || u.email?.split('@')[0] || u.email;
            // 1. Direct ID matching
            if (u.id) map[u.id] = latestNick;
            // 2. Dual indexing (Original + Lowercase for case-insensitivity)
            if (u.email) {
              map[u.email] = latestNick;
              map[u.email.toLowerCase()] = latestNick;
            }
            if (u.name) {
              map[u.name] = latestNick;
              map[u.name.toLowerCase()] = latestNick;
            }
            if (u.nickname) {
              map[u.nickname] = latestNick;
              map[u.nickname.toLowerCase()] = latestNick;
            }
            if (u.profile?.nickname) {
              map[u.profile.nickname] = latestNick;
              map[u.profile.nickname.toLowerCase()] = latestNick;
            }
          });
          setUsersMap(map);
        }
      } catch (e) {
        console.error("Error loading users in DynamicModuleView:", e);
      }
    };
    loadUsers();
  }, []);

  const getOwnerDisplayName = (owner) => {
    if (!owner) return '';
    const cleanKey = String(owner).trim().toLowerCase();
    return usersMap[owner] || usersMap[cleanKey] || (owner.includes('@') ? owner.split('@')[0] : owner);
  };
  // Sort States
  const [sortConfig, setSortConfig] = useState({ key: "createdAt", direction: "desc" });
  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);

  // UI States
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [openAccordion, setOpenAccordion] = useState(null);
  const [openMobileStageId, setOpenMobileStageId] = useState(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  const [activeCardMenuId, setActiveCardMenuId] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!supportKanban) setViewMode('list');
  }, [supportKanban]);

  useEffect(() => {
    const handleGlobalClick = () => setActiveCardMenuId(null);
    if (activeCardMenuId) document.addEventListener('click', handleGlobalClick);
    return () => document.removeEventListener('click', handleGlobalClick);
  }, [activeCardMenuId]);

  useEffect(() => {
    function handleClickOutsideFB(event) {
      if (event.target.closest('[data-smart-portal="true"]') || event.target.closest('.smart-picker-portal')) {
        return;
      }
      if (filterBuilderRef.current && !filterBuilderRef.current.contains(event.target)) {
        setIsFilterBuilderOpen(false);
      }
    }
    if (isFilterBuilderOpen) document.addEventListener("mousedown", handleClickOutsideFB);
    else document.removeEventListener("mousedown", handleClickOutsideFB);
    return () => document.removeEventListener("mousedown", handleClickOutsideFB);
  }, [isFilterBuilderOpen]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsMenuOpen(false);
      }
    }
    if (isMenuOpen) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isMenuOpen]);

  useEffect(() => {
    const saved = localStorage.getItem(`mooncliq_${moduleName.toLowerCase()}_cols`);
    if (saved) {
      try { setVisibleColumns(JSON.parse(saved)); } catch (e) { setVisibleColumns(defaultCols); }
    } else {
      setVisibleColumns(defaultCols);
    }
  }, [moduleName]);

  const handleColToggle = (colName) => {
    let newCols = [...visibleColumns];
    if (newCols.includes(colName)) {
      newCols = newCols.filter(c => c !== colName);
    } else {
      if (newCols.length >= 7) { alert("Maximum 7 columns allowed"); return; }
      newCols.push(colName);
    }
    setVisibleColumns(newCols);
    localStorage.setItem(`mooncliq_${moduleName.toLowerCase()}_cols`, JSON.stringify(newCols));
  };

  const handleDragStartCol = (e, idx) => e.dataTransfer.setData('colIdx', idx);
  const handleDropCol = (e, dropIdx) => {
    const dragIdx = parseInt(e.dataTransfer.getData('colIdx'));
    if (isNaN(dragIdx) || dragIdx === dropIdx) return;
    const newCols = [...visibleColumns];
    const [dragged] = newCols.splice(dragIdx, 1);
    newCols.splice(dropIdx, 0, dragged);
    setVisibleColumns(newCols);
    localStorage.setItem(`mooncliq_${moduleName.toLowerCase()}_cols`, JSON.stringify(newCols));
  };

  const addFilter = () => {
    if (!fbField || !fbOperator) return;
    if (!['isEmpty', 'isNotEmpty'].includes(fbOperator) && !fbValue) return;
    setActiveFilters([...activeFilters, { id: Date.now(), field: fbField, operator: fbOperator, value: fbValue }]);
    setFbField(''); setFbOperator('contains'); setFbValue('');
    setIsFilterBuilderOpen(false);
  };

  const removeFilter = (id) => setActiveFilters(activeFilters.filter(f => f.id !== id));

  const getFieldInfo = (fieldName) => {
    const defaultLabels = { firstName: 'NAME', companyName: 'COMPANY', email: 'EMAIL', owner: 'OWNER', stage: 'STAGE', createdAt: 'CREATED', name: 'NAME' };
    if (defaultLabels[fieldName]) return defaultLabels[fieldName];
    const blueprintField = (blueprint?.fields || []).find(f => f.name === fieldName);
    return blueprintField ? blueprintField.label.toUpperCase() : fieldName.toUpperCase();
  };

  const toggleRecordSelection = (recordId, e) => {
    e.stopPropagation();
    setEffectiveSelectedIds(prev => {
      if (prev.includes(recordId)) return prev.filter(id => id !== recordId);
      return [...prev, recordId];
    });
  };

  const selectAllRecords = (e) => {
    if (e.target.checked) setEffectiveSelectedIds(filteredRecords.map(r => r.id));
    else setEffectiveSelectedIds([]);
  };

  // Filter & Sort Logic
  const filteredRecords = records.filter(record => {
    let cData = {};
    try { cData = typeof record.customData === 'string' ? JSON.parse(record.customData) : (record.customData || {}); } catch (e) { }

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const searchableFields = ['firstName', 'lastName', 'email', 'companyName', 'name', 'taskName'];
      let match = false;
      for (const f of searchableFields) {
        if (record[f] && String(record[f]).toLowerCase().includes(q)) match = true;
        if (cData[f] && String(cData[f]).toLowerCase().includes(q)) match = true;
      }
      if (!match) return false;
    }

    if (activeFilters.length === 0) return true;

    const evaluateFilter = (filter) => {
      // 1. Root record me dekho pehle (taskName, dealName, priority, owner), fir customData me
      let recordValue = '';
      if (filter.field === 'stage') {
        recordValue = record.stage?.name || '';
      } else {
        recordValue = record[filter.field] !== undefined ? record[filter.field] : (cData[filter.field] || '');
      }

      // 2. Date Comparison Logic
      if (filter.operator === 'before' || filter.operator === 'after' || (filter.operator === 'is' && filter.value && /^\d{4}-\d{2}-\d{2}/.test(filter.value))) {
        if (!recordValue) return false;
        const rDate = new Date(recordValue);
        const fDate = new Date(filter.value);
        if (isNaN(rDate.getTime()) || isNaN(fDate.getTime())) return false;

        const rDateOnly = rDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
        const fDateOnly = fDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

        if (filter.operator === 'is') return rDateOnly === fDateOnly;
        if (filter.operator === 'before') return rDateOnly < fDateOnly;
        if (filter.operator === 'after') return rDateOnly > fDateOnly;
      }

      // 3. String & Dropdown Comparison Logic
      let lVal = String(recordValue).toLowerCase().trim();
      let fVal = String(filter.value).toLowerCase().trim();

      switch (filter.operator) {
        case 'is': return lVal === fVal;
        case 'isNot': return lVal !== fVal;
        case 'contains': return lVal.includes(fVal);
        case 'notContains': return !lVal.includes(fVal);
        case 'startsWith': return lVal.startsWith(fVal);
        case 'endsWith': return lVal.endsWith(fVal);
        default: return true;
      }
    };

    return filterLogic === 'AND' ? activeFilters.every(evaluateFilter) : activeFilters.some(evaluateFilter);
  }).sort((a, b) => {
    let aVal = a[sortConfig.key];
    let bVal = b[sortConfig.key];
    const standardFields = ['firstName', 'lastName', 'name', 'email', 'phone', 'owner', 'createdAt'];
    if (!standardFields.includes(sortConfig.key)) {
      try { aVal = (typeof a.customData === 'string' ? JSON.parse(a.customData) : (a.customData || {}))[sortConfig.key]; } catch (e) { }
      try { bVal = (typeof b.customData === 'string' ? JSON.parse(b.customData) : (b.customData || {}))[sortConfig.key]; } catch (e) { }
    }
    if (aVal === bVal) return 0;
    if (!aVal) return sortConfig.direction === 'asc' ? -1 : 1;
    if (!bVal) return sortConfig.direction === 'asc' ? 1 : -1;
    if (typeof aVal === 'string' && typeof bVal === 'string') {
      const dateA = new Date(aVal); const dateB = new Date(bVal);
      if (!isNaN(dateA) && !isNaN(dateB)) return sortConfig.direction === 'asc' ? dateA - dateB : dateB - dateA;
      return sortConfig.direction === 'asc' ? aVal.toLowerCase().localeCompare(bVal.toLowerCase()) : bVal.toLowerCase().localeCompare(aVal.toLowerCase());
    }
    return sortConfig.direction === 'asc' ? (aVal > bVal ? 1 : -1) : (aVal < bVal ? 1 : -1);
  });

  const renderEmptyState = () => (
    <EmptyState
      title={`There are no ${moduleName}s in this view.`}
      description={`Get started by creating your first ${moduleName.toLowerCase()}.`}
      actionButton={renderHeaderActions ? renderHeaderActions() : null}
    />
  );


  const renderKanbanView = () => {
    if (!blueprint?.stages) return null;
    const isFilterActive = searchQuery !== "" || activeFilters.length > 0;
    const columns = blueprint.stages.filter(s => s.isActive !== false).map(stage => {
      const columnRecords = filteredRecords.filter(r => r.stageId === stage.id);
      return { stage, records: columnRecords, isCollapsed: isFilterActive && columnRecords.length === 0 };
    });

    return (
      <div className="kanban-board">
        {columns.map(col => {
          if (col.isCollapsed) {
            return (
              <div
                key={col.stage.id}
                onDrop={(e) => onDropRecord && onDropRecord(e, col.stage.id)}
                onDragOver={(e) => e.preventDefault()}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: '60px', maxWidth: '60px',
                  border: '2px dashed #e2e8f0', borderRadius: '16px', padding: '1rem 0', margin: '0 0.5rem', opacity: 0.6
                }}
              >
                <div style={{ writingMode: 'vertical-rl', textOrientation: 'mixed', transform: 'rotate(180deg)', color: getColumnColor(col.stage.color), fontWeight: 700, fontSize: '0.9rem', whiteSpace: 'nowrap', marginTop: '10px' }}>
                  {col.stage.name} (0)
                </div>
              </div>
            );
          }
          const isMobileOpen = openMobileStageId === col.stage.id;

          return (
            <div
              key={col.stage.id}
              className={`kanban-column ${isMobileOpen ? 'mobile-expanded' : ''}`}
              onDrop={(e) => onDropRecord && onDropRecord(e, col.stage.id)}
              onDragOver={(e) => e.preventDefault()}
              style={{ padding: '0 0.5rem', display: 'flex', flexDirection: 'column' }}
            >
              <div
                className="kanban-column-header"
                onClick={() => setOpenMobileStageId(isMobileOpen ? null : col.stage.id)}
                style={{
                  backgroundColor: getColumnColor(col.stage.color),
                  borderRadius: '24px',
                  color: '#ffffff',
                  border: 'none',
                  padding: '0.75rem 1.25rem',
                  marginBottom: '1rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                  cursor: 'pointer'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <h3 style={{ margin: 0, color: '#ffffff', fontSize: '1rem', fontWeight: 600 }}>{col.stage.name}</h3>
                  <span className="kanban-count" style={{ backgroundColor: 'rgba(255, 255, 255, 0.25)', color: '#ffffff', border: 'none', borderRadius: '50%', width: '26px', height: '26px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.8rem', fontWeight: 600 }}>{col.records.length}</span>
                </div>
                {/* Mobile Dropdown Arrow */}
                <div className="mobile-kanban-arrow" style={{ display: 'flex', alignItems: 'center', transition: 'transform 0.2s', transform: isMobileOpen ? 'rotate(180deg)' : 'none' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
                </div>
              </div>

              <div className="kanban-cards" style={{ backgroundColor: col.stage.color ? `${col.stage.color.substring(0, 7)}15` : '#f8fafc', borderRadius: '16px', padding: '0.75rem', minHeight: '300px', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {col.records.map(record => {
                  const title = record.taskName || record.fullName || record.customData?.companyName || record.name || (record.firstName ? `${record.firstName} ${record.lastName || ''}`.trim() : 'Unknown Record');

                  const subtitle = record.customData?.industry || record.email || moduleName;
                  let recordTags = [];
                  let rawTags = record.tags;
                  if (!rawTags && record.customData) {
                    let cD = {}; try { cD = typeof record.customData === 'string' ? JSON.parse(record.customData || '{}') : (record.customData || {}); } catch (e) { cD = {}; }
                    rawTags = cD?.tags;
                  }
                  try {
                    const parsed = Array.isArray(rawTags) ? rawTags : JSON.parse(rawTags || "[]");
                    // Agar sirf IDs aayi hain toh tags list se name aur color resolve karo
                    recordTags = parsed.map(t => typeof t === 'string' ? (tags?.find(masterTag => masterTag.id === t) || { name: t, color: '#3b82f6' }) : t);
                  } catch (e) { }

                  // Smart Due Date & Time in IST with AM/PM
                  const isTask = moduleName === 'Task';
                  const targetDateRaw = isTask ? (record.dueDateTime || record.createdAt) : record.createdAt;

                  let formattedDate = 'No date';
                  let isOverdue = false;
                  let isToday = false;
                  let isCompleted = isTask && (col.stage?.name?.toLowerCase() === 'completed');

                  if (targetDateRaw) {
                    const d = new Date(targetDateRaw);
                    if (!isNaN(d.getTime())) {
                      // Format: "Nov 4, 3:30 PM" (IST timezone with AM/PM)
                      formattedDate = d.toLocaleString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        day: 'numeric',
                        month: 'short',
                        hour: 'numeric',
                        minute: '2-digit',
                        hour12: true
                      });

                      // Check Overdue & Today
                      if (isTask && !isCompleted) {
                        const now = new Date();
                        if (d < now) {
                          isOverdue = true;
                        } else if (d.toDateString() === now.toDateString()) {
                          isToday = true;
                        }
                      }
                    }
                  }

                  return (
                    <div
                      key={record.id}
                      className={`kanban-card ${effectiveSelectedIds.includes(record.id) ? 'selected' : ''}`}
                      onClick={() => onRecordClick && onRecordClick(record)}
                      draggable="true"
                      onDragStart={(e) => e.dataTransfer.setData("recordId", record.id)}
                      style={{ border: effectiveSelectedIds.includes(record.id) ? '2px solid var(--primary)' : '1px solid transparent', backgroundColor: '#ffffff', borderRadius: '16px', padding: '1rem', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)' }}
                    >
                      <div className="card-header-top" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                          <input type="checkbox" checked={effectiveSelectedIds.includes(record.id)} onChange={(e) => toggleRecordSelection(record.id, e)} onClick={(e) => e.stopPropagation()} style={{ marginTop: '6px' }} />
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#111827', fontWeight: 600 }}>{title}</h4>

                            {!isTask && (
                              <span style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '2px' }}>{subtitle}</span>
                            )}
                          </div>
                        </div>

                        <div style={{ position: 'relative' }}>
                          <button className="card-menu-btn" onClick={(e) => { e.stopPropagation(); setActiveCardMenuId(activeCardMenuId === record.id ? null : record.id); }}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="1"></circle><circle cx="12" cy="5" r="1"></circle><circle cx="12" cy="19" r="1"></circle></svg>
                          </button>
                          {activeCardMenuId === record.id && (
                            <div
                              style={{
                                position: 'absolute', right: 0, top: '100%',
                                backgroundColor: 'white', border: '1px solid #e2e8f0',
                                borderRadius: '8px', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)',
                                zIndex: 50, minWidth: '120px', padding: '0.25rem', marginTop: '4px'
                              }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {onEditClick && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveCardMenuId(null);
                                    onEditClick(record);
                                  }}
                                  style={{
                                    width: '100%', display: 'flex', alignItems: 'center', gap: '0.5rem',
                                    padding: '0.5rem 0.75rem', background: 'transparent', border: 'none',
                                    textAlign: 'left', cursor: 'pointer', fontSize: '0.85rem', color: '#334155',
                                    borderRadius: '6px', transition: 'all 0.2s'
                                  }}
                                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#d9f99d'; e.currentTarget.style.color = '#0f172a'; }}
                                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#334155'; }}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                                  Edit
                                </button>
                              )}
                              {onDeleteClick && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveCardMenuId(null);
                                    showConfirm({
                                      title: "Delete Record",
                                      message: `Are you sure you want to permanently delete this record?`,
                                      onConfirm: () => onDeleteClick(record)
                                    });
                                  }}
                                  style={{
                                    width: '100%', display: 'flex', alignItems: 'center', gap: '0.5rem',
                                    padding: '0.5rem 0.75rem', background: 'transparent', border: 'none',
                                    textAlign: 'left', cursor: 'pointer', fontSize: '0.85rem', color: '#ef4444',
                                    borderRadius: '6px', transition: 'all 0.2s', marginTop: onEditClick ? '0.25rem' : '0'
                                  }}
                                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#fef2f2'; }}
                                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
                                  Delete
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="card-footer-bottom" style={{ marginTop: '0.75rem', paddingTop: '0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        {isTask && record.priority ? (
                          <span style={{
                            fontSize: '10px',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            padding: '2px 7px',
                            borderRadius: '5px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            background: record.priority.toLowerCase() === 'high' ? '#fef2f2' : (record.priority.toLowerCase() === 'medium' ? '#fffbeb' : '#f0fdf4'),
                            color: record.priority.toLowerCase() === 'high' ? '#dc2626' : (record.priority.toLowerCase() === 'medium' ? '#d97706' : '#16a34a'),
                            border: `1px solid ${record.priority.toLowerCase() === 'high' ? 'rgba(239, 68, 68, 0.25)' : (record.priority.toLowerCase() === 'medium' ? 'rgba(245, 158, 11, 0.25)' : 'rgba(22, 163, 74, 0.25)')}`
                          }}>
                            <span style={{ width: 5, height: 5, borderRadius: '50%', background: record.priority.toLowerCase() === 'high' ? '#dc2626' : (record.priority.toLowerCase() === 'medium' ? '#d97706' : '#16a34a') }}></span>
                            {record.priority}
                          </span>
                        ) : <div />}
                        <div className="date-badge" style={{
                          backgroundColor: isCompleted ? '#dcfce7' : (isOverdue ? '#fee2e2' : (isToday ? '#fef3c7' : '#f1f5f9')),
                          color: isCompleted ? '#15803d' : (isOverdue ? '#b91c1c' : (isToday ? '#b45309' : '#64748b')),
                          border: isOverdue ? '1px solid rgba(239, 68, 68, 0.2)' : (isToday ? '1px solid rgba(245, 158, 11, 0.25)' : 'none'),
                          padding: '0.25rem 0.6rem',
                          borderRadius: '6px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                          fontSize: '0.75rem',
                          fontWeight: (isOverdue || isToday) ? 700 : 500
                        }}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            {isOverdue ? (
                              <>
                                <circle cx="12" cy="12" r="10"></circle>
                                <polyline points="12 6 12 12 16 14"></polyline>
                              </>
                            ) : (
                              <>
                                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                                <line x1="16" y1="2" x2="16" y2="6"></line>
                                <line x1="8" y1="2" x2="8" y2="6"></line>
                                <line x1="3" y1="10" x2="21" y2="10"></line>
                              </>
                            )}
                          </svg>
                          {formattedDate}
                        </div>
                      </div>

                      {/* Bottom Row: Assigned By -> Assigned To (Left) & Tags (Right) */}
                      {(isTask || recordTags.length > 0) && (
                        <div style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '8px',
                          borderTop: '1px solid #f1f5f9',
                          paddingTop: '8px',
                          marginTop: '8px'
                        }}>
                          {isTask && (record.owner || record.assignedBy || record.assignedByName) ? (() => {
                            const assigneeName = record.owner ? getOwnerDisplayName(record.owner) : '';
                            const creatorRaw = record.assignedByName || (record.assignedBy ? getOwnerDisplayName(record.assignedBy) : '');
                            const showBoth = creatorRaw && assigneeName && creatorRaw.toLowerCase() !== assigneeName.toLowerCase();

                            return (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11.5px', fontWeight: 600, color: '#334155' }}>
                                {showBoth && (
                                  <>
                                    <div title={`Assigned By: ${creatorRaw}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                      <div style={{ width: 20, height: 20, borderRadius: '50%', background: '#ede9fe', color: '#6d28d9', fontSize: '9px', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                        {creatorRaw.slice(0, 2).toUpperCase()}
                                      </div>
                                      <span>{creatorRaw}</span>
                                    </div>
                                    <span style={{ color: '#94a3b8', fontSize: '11px' }}>→</span>
                                  </>
                                )}
                                {assigneeName && (
                                  <div title={`Assigned To: ${assigneeName}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                    <div style={{ width: 20, height: 20, borderRadius: '50%', background: '#d1fae5', color: '#047857', fontSize: '9px', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                      {assigneeName.slice(0, 2).toUpperCase()}
                                    </div>
                                    <span>{assigneeName}</span>
                                  </div>
                                )}
                              </div>
                            );
                          })() : <div />}

                          {recordTags.length > 0 && (
                            <div style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
                              <Badge color={recordTags[0].color}>{recordTags[0].name}</Badge>
                              {recordTags.length > 1 && (
                                <Badge backgroundColor="#e2e8f0" textColor="#64748b">+{recordTags.length - 1}</Badge>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                        {/* <div className="card-icons" style={{ display: 'flex', gap: '0.75rem', color: '#94a3b8' }}>
                          <div className="card-icon-item" style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.75rem' }}>
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                            <span>{callCount}</span>
                          </div>
                          <div className="card-icon-item">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg>
                            <span>{attachCount}</span>
                          </div>
                        </div> */}

                    </div>
                  );
                })}
              </div>
            </div>
          );
        })
        }
      </div >
    );
  };

  const renderListView = () => {
    const getInitials = (name) => (name || '').split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2) || '?';
    const renderCellContent = (record, colName) => {
      let cData = {};
      try { cData = typeof record.customData === 'string' ? JSON.parse(record.customData) : (record.customData || {}); } catch (e) { }

      let val = '';
      const standardFields = ['id', 'name', 'firstName', 'lastName', 'email', 'phone', 'owner', 'stage', 'createdAt', 'updatedAt'];

      if (colName === 'firstName' || colName === 'fullName') {
        val = record.fullName ? record.fullName : `${record.firstName || ''} ${record.lastName || ''}`.trim();
        if (!val) val = '-';
      }

      else if (colName === 'name') val = record.name;
      else if (colName === 'companyName') val = cData.companyName || '-';
      else if (colName === 'owner') return record.owner ? <div style={{ width: '28px', height: '28px', borderRadius: '50%', backgroundColor: '#818cf8', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 600 }}>{getInitials(record.owner)}</div> : <span>-</span>;
      else if (colName === 'stage') return <div style={{ padding: '4px 12px', borderRadius: '20px', backgroundColor: record.stage?.color || '#3b82f6', color: '#ffffff', fontSize: '0.75rem', fontWeight: 600, display: 'inline-block' }}>{record.stage?.name || 'Unknown'}</div>;
      else if (colName === 'status') {
        const isActive = record.status === 'Active' || cData.status === 'Active';
        return (
          <button
            onClick={async (e) => {
              e.stopPropagation();
              const newStatus = isActive ? 'In-Active' : 'Active';
              try {
                const res = await fetch('/api/products', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ productId: record.id, status: newStatus })
                });
                if (res.ok) {
                  window.location.reload(); // Update hone ke baad table refresh kar dega
                }
              } catch (err) {
                console.error("Status Update Error:", err);
              }
            }}

            style={{ padding: '4px 12px', borderRadius: '20px', backgroundColor: isActive ? '#a7f3d0' : '#fca5a5', color: isActive ? '#065f46' : '#991b1b', fontSize: '0.75rem', fontWeight: 600, border: 'none', cursor: 'pointer' }}>
            {isActive ? 'Active' : 'In-Active'}
          </button>
        );
      }

      else if (colName === 'createdAt' || colName === 'updatedAt') val = new Date(record[colName]).toLocaleDateString('en-GB');
      else if (standardFields.includes(colName)) val = record[colName] || '-';
      else val = cData[colName] || '-';

      const blueprintField = (blueprint?.fields || []).find(f => f.name === colName);
      if (blueprintField?.type?.toLowerCase() === 'audio' && val && val !== '-') {
        return <div onClick={(e) => e.stopPropagation()}><audio controls src={val} style={{ width: '160px', height: '32px' }} /></div>;
      }

      return <div style={{ maxWidth: '200px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={val}>{val}</div>;
    };

    return (
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, backgroundColor: 'transparent', padding: '1.5rem', overflow: 'hidden' }}>
        <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
          <div style={{ overflowY: 'auto', flex: 1 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead style={{ position: 'sticky', top: 0, backgroundColor: '#ffffff', zIndex: 10 }}>
                <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: "0.75rem 1rem", width: "40px", textAlign: "center" }}>
                    <input type="checkbox" checked={filteredRecords.length > 0 && selectedRecordIds.length === filteredRecords.length} onChange={selectAllRecords} />
                  </th>
                  {visibleColumns.map((colName, idx) => (
                    <th key={colName + idx} draggable onDragStart={(e) => handleDragStartCol(e, idx)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => handleDropCol(e, idx)} style={{ padding: "0.75rem 1rem", fontSize: "0.75rem", fontWeight: 600, color: "#64748b", cursor: "grab" }}>
                      {getFieldInfo(colName)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((record) => (
                  <tr key={record.id} style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer', background: selectedRecordIds.includes(record.id) ? '#f8fafc' : 'transparent' }} onClick={() => onRecordClick && onRecordClick(record)}>
                    <td style={{ padding: '1rem', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={selectedRecordIds.includes(record.id)} onChange={(e) => toggleRecordSelection(record.id, e)} />
                    </td>
                    {visibleColumns.map((colName, idx) => (
                      <td key={colName + idx} style={{ padding: "0.75rem 1rem", fontSize: "0.9rem" }}>{renderCellContent(record, colName)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Footer Pagination (Added here) */}
          <div style={{ padding: '1rem', borderTop: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#ffffff' }}>
            <div style={{ color: '#64748b', fontSize: '0.85rem' }}>
              Showing 1-{filteredRecords.length} of {records.length}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button style={{ width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid #e2e8f0', borderRadius: '8px', background: '#fff', cursor: 'pointer', color: '#64748b' }}>
                {/* Left Arrow SVG */}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6"></polyline>
                </svg>
              </button>
              <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#0f172a', margin: '0 0.5rem' }}>1 / 1</span>
              <button style={{ width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid #e2e8f0', borderRadius: '8px', background: '#fff', cursor: 'pointer', color: '#64748b' }}>
                {/* Right Arrow SVG */}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 18 15 12 9 6"></polyline>
                </svg>
              </button>
            </div>
          </div>

        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', flex: 1 }}>
      {/* Mini Header Inside the Component for Filters and Search */}
      <div className="module-view-header" style={{ display: 'flex', justifyContent: 'space-between', padding: '1rem 1.5rem', backgroundColor: 'transparent', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>

        {/* 1. LEFT SIDE: Title */}
        <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 'bold', color: '#0f172a' }}>{moduleName}s</h1>

        {/* 2. CENTER: Unified Search & Filter (Leads Style) */}
        <div style={{ display: 'flex', flex: '1 1 auto', justifyContent: 'center', minWidth: '220px' }}>
          <div style={{ display: 'flex', alignItems: 'center', backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)', position: 'relative', width: '100%', maxWidth: '380px' }}>
            <svg style={{ marginLeft: '12px', color: '#94a3b8' }} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>

            <input type="text" placeholder={`type 3 characters to search...`} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} style={{ flex: 1, padding: '8px 12px', border: 'none', outline: 'none', fontSize: '0.9rem', backgroundColor: 'transparent' }} />

            <div style={{ width: '1px', height: '24px', backgroundColor: '#e2e8f0' }}></div>

            <div style={{ position: 'relative' }} ref={filterBuilderRef}>
              <button onClick={() => setIsFilterBuilderOpen(!isFilterBuilderOpen)} style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: isFilterBuilderOpen ? '#d9f99d' : 'transparent', border: 'none', borderRadius: '0 8px 8px 0', cursor: 'pointer', color: isFilterBuilderOpen ? '#0f172a' : '#64748b', fontWeight: 500, fontSize: '0.85rem', transition: 'all 0.15s' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>
                Filter
              </button>

              {isFilterBuilderOpen && (
                <div style={{ position: 'absolute', top: '100%', right: 0, marginTop: '8px', width: '320px', backgroundColor: '#fff', borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)', zIndex: 50, padding: '1rem' }}>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '12px' }}>Add Filter</div>
                  <CustomDropdown
                    value={fbField}
                    placeholder="Select Field..."
                    onChange={(val) => {
                      setFbField(val);
                      setFbValue('');
                      const fObj = val === 'stage' ? { type: 'stage' } : (blueprint?.fields || []).find(f => f.name === val);
                      const fType = (fObj?.type || '').toLowerCase();
                      const isDt = fType === 'date' || fType === 'datetime' || val.toLowerCase().includes('date');
                      const isDrop = fType === 'select' || fType === 'radio' || fType === 'stage';
                      setFbOperator(isDt || isDrop ? 'is' : 'contains');
                    }}
                    options={[{ value: 'stage', label: 'Stage' }, ...(blueprint?.fields || []).map(f => ({ value: f.name, label: f.label }))]}
                  />

                  {/* 1. DYNAMIC OPERATORS */}
                  {fbField && (
                    <CustomDropdown
                      value={fbOperator}
                      placeholder="Select Operator..."
                      onChange={(val) => setFbOperator(val)}
                      options={
                        isDateField
                          ? [{ value: 'is', label: 'On Date' }, { value: 'before', label: 'Before' }, { value: 'after', label: 'After' }]
                          : isDropdownField
                            ? [{ value: 'is', label: 'Is' }, { value: 'isNot', label: 'Is Not' }]
                            : [{ value: 'contains', label: 'Contains' }, { value: 'is', label: 'Is' }, { value: 'startsWith', label: 'Starts With' }]
                      }
                    />
                  )}

                  {/* 2. DYNAMIC VALUE INPUT */}
                  {fbField && (
                    isDateField ? (
                      <div style={{ marginTop: '8px' }}>
                        <SmartDateTimePicker
                          label=""
                          value={fbValue}
                          onChange={(val) => setFbValue(val)}
                          mode={selectedFieldType === 'datetime' || fbField.toLowerCase().includes('time') ? 'datetime' : 'date'}
                          allowPast={true}
                        />
                      </div>
                    ) : isDropdownField ? (
                      <CustomDropdown
                        value={fbValue}
                        placeholder={`Select ${selectedFieldObj?.label || 'Option'}...`}
                        onChange={(val) => setFbValue(val)}
                        options={
                          fbField === 'stage'
                            ? (blueprint?.stages || []).map(s => ({ value: s.name, label: s.name }))
                            : (selectedFieldObj?.options || []).map(opt => ({ value: opt, label: opt }))
                        }
                      />
                    ) : (
                      <input
                        type="text"
                        placeholder="Value..."
                        value={fbValue}
                        onChange={(e) => setFbValue(e.target.value)}
                        style={{ width: '100%', padding: '8px', marginTop: '8px', borderRadius: '6px', border: '1px solid #e2e8f0', outline: 'none' }}
                      />
                    )
                  )}

                  <button onClick={addFilter} style={{ marginTop: '8px', padding: '8px', width: '100%', backgroundColor: '#d9f99d', borderRadius: '6px', cursor: 'pointer', border: 'none', fontWeight: 600 }}>Apply Filter</button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 3. RIGHT SIDE: Action Buttons & Toggles */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', justifyContent: 'flex-end' }}>

          {/* Ye Add Deal button wapas laayega */}
          {renderHeaderActions && renderHeaderActions()}

          {/* 🔔 Notification Bell */}
          <NotificationBell />


          {/* 3-Dot Menu Dropdown (Exact Leads Style) */}
          <div style={{ position: 'relative' }} ref={menuRef}>
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              style={{ padding: '0.5rem', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="1"></circle>
                <circle cx="12" cy="5" r="1"></circle>
                <circle cx="12" cy="19" r="1"></circle>
              </svg>
            </button>

            {isMenuOpen && (
              <div style={{ position: 'absolute', right: 0, top: '100%', marginTop: '0.5rem', backgroundColor: 'white', border: '1px solid #e2e8f0', borderRadius: '8px', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)', minWidth: '180px', zIndex: 50, padding: '0.5rem' }}>

                {/* Section 1: View Mode */}
                {supportKanban && (
                  <div className="view-mode-section" style={{ marginBottom: '4px' }}>
                    <div
                      onClick={(e) => { e.stopPropagation(); setOpenAccordion(openAccordion === 'view' ? null : 'view'); setIsManageColsMenuOpen(false); setIsSortMenuOpen(false); }}
                      style={{ padding: '0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#0f172a', textTransform: 'uppercase', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', backgroundColor: openAccordion === 'view' ? '#d9f99d' : 'transparent', borderRadius: '4px' }}
                      onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#d9f99d'}
                      onMouseLeave={(e) => e.currentTarget.style.backgroundColor = openAccordion === 'view' ? '#d9f99d' : 'transparent'}
                    >
                      <span>View Mode</span>
                    </div>

                    {openAccordion === 'view' && (
                      <div style={{ paddingLeft: '0.5rem', marginTop: '4px', borderLeft: '2px solid #e2e8f0', marginLeft: '6px' }}>
                        <button
                          style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.5rem', borderRadius: '4px', backgroundColor: viewMode === 'kanban' ? '#d9f99d' : 'transparent', border: 'none', cursor: 'pointer', fontSize: '0.85rem' }}
                          onClick={() => { setViewMode('kanban'); setIsMenuOpen(false); }}
                        >
                          Kanban Board
                        </button>
                        <button
                          style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.5rem', borderRadius: '4px', backgroundColor: viewMode === 'list' ? '#d9f99d' : 'transparent', border: 'none', cursor: 'pointer', fontSize: '0.85rem' }}
                          onClick={() => { setViewMode('list'); setIsMenuOpen(false); }}
                        >
                          List View
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {supportKanban && <div style={{ height: '1px', backgroundColor: '#e2e8f0', margin: '0.5rem 0' }}></div>}

                {/* Section 2: Manage Data */}
                <div style={{ marginBottom: '4px' }}>
                  <div
                    onClick={(e) => { e.stopPropagation(); setOpenAccordion(openAccordion === 'data' ? null : 'data'); setIsManageColsMenuOpen(false); setIsSortMenuOpen(false); }}
                    style={{ padding: '0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#0f172a', textTransform: 'uppercase', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', backgroundColor: openAccordion === 'data' ? '#d9f99d' : 'transparent', borderRadius: '4px' }}
                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#d9f99d'}
                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = openAccordion === 'data' ? '#d9f99d' : 'transparent'}
                  >
                    <span>Manage Data</span>
                  </div>

                  {openAccordion === 'data' && (
                    <div style={{ paddingLeft: '0.5rem', marginTop: '4px', borderLeft: '2px solid #e2e8f0', marginLeft: '6px', position: 'relative' }}>
                      {viewMode === 'list' && (
                        <>
                          <button
                            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', textAlign: 'left', padding: '0.5rem', borderRadius: '4px', backgroundColor: isManageColsMenuOpen ? '#f1f5f9' : 'transparent', border: 'none', cursor: 'pointer', fontSize: '0.85rem' }}
                            onClick={(e) => { e.stopPropagation(); setIsManageColsMenuOpen(!isManageColsMenuOpen); setIsSortMenuOpen(false); }}
                          >
                            Columns
                          </button>

                          {/* Manage Columns Popup */}
                          {isManageColsMenuOpen && (
                            <div style={{ position: 'absolute', right: '100%', top: '0', marginRight: '8px', padding: '0.5rem', maxHeight: '350px', width: '280px', overflowY: 'auto', backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)', zIndex: 60 }}>
                              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#94a3b8', marginBottom: '0.5rem' }}>VISIBLE COLUMNS ({visibleColumns.length}/7)</div>
                              {[{ name: 'createdAt', label: 'Created Date' }, { name: 'firstName', label: 'First Name' }, { name: 'companyName', label: 'Company' }, ...(blueprint?.fields || [])].reduce((acc, curr) => { if (!acc.find(i => i.name === curr.name)) acc.push(curr); return acc; }, []).map((field, idx) => {
                                const isSelected = visibleColumns.includes(field.name);
                                return (
                                  <div key={field.name + idx} onClick={(e) => { e.stopPropagation(); handleColToggle(field.name); }} style={{ display: 'flex', alignItems: 'center', padding: '8px', fontSize: '0.85rem', cursor: 'pointer', backgroundColor: isSelected ? '#d9f99d' : 'transparent', borderRadius: '6px', marginBottom: '2px' }}>
                                    {field.label}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </>
                      )}

                      <button
                        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', textAlign: 'left', padding: '0.5rem', borderRadius: '4px', backgroundColor: isSortMenuOpen ? '#f1f5f9' : 'transparent', border: 'none', cursor: 'pointer', fontSize: '0.85rem' }}
                        onClick={(e) => { e.stopPropagation(); setIsSortMenuOpen(!isSortMenuOpen); setIsManageColsMenuOpen(false); }}
                      >
                        Sort Data
                      </button>

                      {/* Sort Data Popup */}
                      {isSortMenuOpen && (
                        <div style={{ position: 'absolute', right: '100%', top: '32px', marginRight: '8px', padding: '0.5rem', maxHeight: '350px', width: '280px', overflowY: 'auto', backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)', zIndex: 60 }}>
                          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#94a3b8', marginBottom: '0.5rem' }}>SORT FIELDS</div>
                          {[{ name: 'createdAt', label: 'Created Date' }, { name: 'firstName', label: 'First Name' }, { name: 'companyName', label: 'Company' }, ...(blueprint?.fields || [])].reduce((acc, curr) => { if (!acc.find(i => i.name === curr.name)) acc.push(curr); return acc; }, []).map((field, idx) => {
                            const isSelected = sortConfig.key === field.name;
                            return (
                              <div key={field.name + idx} onClick={(e) => { e.stopPropagation(); setSortConfig({ key: field.name, direction: isSelected && sortConfig.direction === 'asc' ? 'desc' : 'asc' }); }} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px', fontSize: '0.85rem', cursor: 'pointer', backgroundColor: isSelected ? '#d9f99d' : 'transparent', borderRadius: '6px' }}>
                                {field.label} {isSelected ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Section 3: Actions (Import / Export) */}
                {(hasPermission(currentUser, moduleName, 'create') || canExport(currentUser)) && (
                  <>
                    <div style={{ height: '1px', backgroundColor: '#e2e8f0', margin: '0.5rem 0' }}></div>
                    <div style={{ marginBottom: '4px' }}>
                      <div
                        onClick={(e) => { e.stopPropagation(); setOpenAccordion(openAccordion === 'actions' ? null : 'actions'); }}
                        style={{ padding: '0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#0f172a', textTransform: 'uppercase', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', backgroundColor: openAccordion === 'actions' ? '#d9f99d' : 'transparent', borderRadius: '4px' }}
                        onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#d9f99d'}
                        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = openAccordion === 'actions' ? '#d9f99d' : 'transparent'}
                      >
                        <span>Actions</span>
                      </div>

                      {openAccordion === 'actions' && (
                        <div style={{ paddingLeft: '0.5rem', marginTop: '4px', borderLeft: '2px solid #e2e8f0', marginLeft: '6px' }}>
                          {hasPermission(currentUser, moduleName, 'create') && (
                            <button
                              style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.5rem', borderRadius: '4px', backgroundColor: 'transparent', border: 'none', cursor: 'pointer', fontSize: '0.85rem' }}
                              onClick={() => { setIsImportModalOpen(true); setIsMenuOpen(false); }}
                            >
                              Import {moduleName}s
                            </button>
                          )}
                          {canExport(currentUser) && (
                            <button
                              style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.5rem', borderRadius: '4px', backgroundColor: 'transparent', border: 'none', cursor: 'pointer', fontSize: '0.85rem' }}
                              onClick={() => { setIsExportModalOpen(true); setIsMenuOpen(false); }}
                            >
                              Export {moduleName}s
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}

              </div>
            )}
          </div>
        </div>

      </div>

      {/* Active Filters Display */}
      {activeFilters.length > 0 && (
        <div style={{ display: 'flex', gap: '8px', padding: '0.5rem 1.5rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
          {activeFilters.map(f => (
            <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 10px', backgroundColor: '#d9f99d', borderRadius: '16px', fontSize: '0.8rem', fontWeight: 500 }}>
              {f.field} {f.operator} "{f.value}"
              <span onClick={() => removeFilter(f.id)} style={{ cursor: 'pointer', opacity: 0.6, marginLeft: '4px' }}>✕</span>
            </div>
          ))}
          <span onClick={() => setActiveFilters([])} style={{ fontSize: '0.8rem', color: '#ef4444', cursor: 'pointer', display: 'flex', alignItems: 'center', marginLeft: '4px', fontWeight: 500 }}>Clear All</span>
        </div>
      )}

      {/* Content Rendering */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {(records.length === 0 && searchQuery === "") ? renderEmptyState() : (viewMode === 'kanban' ? renderKanbanView() : renderListView())}
      </div>

      {/* Universal Import Modal */}
      <ImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        moduleName={moduleName}
        blueprint={blueprint}
        onImportSuccess={() => window.location.reload()}
      />

      {/* Universal Export Modal */}
      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        moduleName={moduleName}
        blueprint={blueprint}
      />
      {/* FLOATING BULK TAG ACTION BAR */}
      {effectiveSelectedIds.length > 0 && (
        <div style={{
          position: 'fixed',
          bottom: '2rem',
          left: '50%',
          transform: 'translateX(-50%)',
          background: '#0f172a',
          color: 'white',
          padding: '0.85rem 1.5rem',
          borderRadius: '12px',
          boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.3), 0 8px 10px -6px rgba(0, 0, 0, 0.2)',
          display: 'flex',
          alignItems: 'center',
          gap: '1.25rem',
          zIndex: 9999
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span style={{
              background: '#334155',
              color: 'white',
              width: '22px',
              height: '22px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: '50%',
              fontSize: '0.8rem',
              fontWeight: 700
            }}>
              {effectiveSelectedIds.length}
            </span>
            <span style={{ fontWeight: 500, fontSize: '0.9rem' }}>{moduleName}s Selected</span>
          </div>

          <div style={{ width: '1px', height: '20px', background: '#334155' }}></div>

          <div style={{ display: 'flex', gap: '0.75rem', position: 'relative' }}>
            <button
              onClick={() => setIsBulkTagPickerOpen(!isBulkTagPickerOpen)}
              style={{
                background: 'rgba(255,255,255,0.12)',
                border: '1px solid rgba(255,255,255,0.2)',
                color: 'white',
                padding: '0.4rem 0.85rem',
                borderRadius: '6px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '0.85rem',
                fontWeight: 500
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>
              Apply Tag
            </button>

            {isBulkTagPickerOpen && (
              <div style={{
                position: 'absolute',
                bottom: 'calc(100% + 0.5rem)',
                left: 0,
                background: 'white',
                borderRadius: '8px',
                boxShadow: '0 4px 20px rgba(0,0,0,0.18)',
                width: '220px',
                maxHeight: '260px',
                overflowY: 'auto',
                border: '1px solid #e2e8f0',
                color: '#0f172a',
                zIndex: 10000
              }}>
                <div style={{ padding: '0.6rem 0.85rem', borderBottom: '1px solid #f1f5f9', fontWeight: 700, fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase' }}>
                  Select a Tag
                </div>
                {(!tags || tags.filter(t => t.isActive !== false).length === 0) ? (
                  <div style={{ padding: '0.85rem', fontSize: '0.8rem', color: '#94a3b8', textAlign: 'center' }}>
                    No active tags available
                  </div>
                ) : (
                  tags.filter(t => t.isActive !== false).map(tag => (
                    <div
                      key={tag.id}
                      onClick={async () => {
                        setIsBulkTagPickerOpen(false);
                        if (onBulkTagApply) {
                          onBulkTagApply(tag, effectiveSelectedIds);
                        } else {
                          // Generic API patch for tags
                          try {
                            const { fetchAuthSession } = await import('aws-amplify/auth');
                            const session = await fetchAuthSession();
                            const token = session.tokens?.idToken?.toString();
                            const endpoint = moduleName === 'Task' ? '/api/tasks' : (moduleName === 'Deal' ? '/api/deals' : `/api/${moduleName.toLowerCase()}s`);

                            await Promise.all(effectiveSelectedIds.map(recId => {
                              const rec = records.find(r => r.id === recId);
                              let existingTags = [];

                              // ✅ Check both rec.tags (Leads/Deals) AND rec.customData.tags (Tasks)
                              let raw = rec?.tags;
                              if (!raw && rec?.customData) {
                                const cD = typeof rec.customData === 'string' ? JSON.parse(rec.customData || '{}') : rec.customData;
                                raw = cD?.tags;
                              }
                              try {
                                existingTags = Array.isArray(raw) ? raw : JSON.parse(raw || '[]');
                              } catch (e) { existingTags = []; }

                              const alreadyHas = existingTags.some(t => (t.id || t) === tag.id);
                              if (alreadyHas) return Promise.resolve();
                              const newTags = [...existingTags, tag];

                              const modLower = (moduleName || '').toLowerCase();
                              // Task ke liye pura tag object save karo taaki name aur color mile, Leads/Deals ke liye IDs
                              let payload = {
                                tags: modLower.includes('task') ? newTags : newTags.map(t => t.id)
                              };

                              if (modLower.includes('task')) payload.taskId = recId;
                              else if (modLower.includes('deal')) payload.dealId = recId;
                              else if (modLower.includes('account')) payload.accountId = recId;
                              else payload.leadId = recId;

                              return fetch(endpoint, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                                body: JSON.stringify(payload)
                              });
                            }));
                            setEffectiveSelectedIds([]);
                            window.location.reload();
                          } catch (err) {
                            console.error("Bulk tag apply failed", err);
                          }
                        }
                      }}
                      style={{
                        padding: '0.5rem 0.85rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.6rem',
                        cursor: 'pointer',
                        fontSize: '0.85rem'
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.background = '#f8fafc'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: tag.color || '#3b82f6' }}></span>
                      <span>{tag.name}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            <button
              onClick={() => setEffectiveSelectedIds([])}
              style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '0.85rem' }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
