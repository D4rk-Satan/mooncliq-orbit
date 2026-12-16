"use client";

import React, { useState, useEffect } from 'react';
import { Bell, Plus, Trash2, Pencil, MessageSquare, Webhook, CheckCircle2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import DynamicField from './FieldRegistry';
import SmartDateTimePicker from './SmartDateTimePicker';

const MODULE_FIELDS = {
  Task: ['taskName', 'priority', 'startDateTime', 'dueDateTime', 'endDateTime', 'owner', 'assignedBy', 'notes'],
  Lead: ['fullName', 'companyName', 'email', 'phone', 'priority', 'owner', 'leadSource'],
  Deal: ['dealName', 'companyName', 'dealValue', 'expectedCloseDate', 'owner'],
  Account: ['companyName', 'email', 'phone', 'owner'],
  TeamMembers: ['name', 'nickname', 'email', 'whatsappNumber']
};

const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const MODULES = [
  { value: 'Task', label: 'Task' },
  { value: 'Lead', label: 'Lead' },
  { value: 'Deal', label: 'Deal' },
  { value: 'Account', label: 'Account' },
  { value: 'TeamMembers', label: 'Team Members (Org Users)' }
];

const EVENTS = [
  { value: 'record.created', label: 'Record Created / Assigned' },
  { value: 'record.updated', label: 'Record Updated' },
  { value: 'record.deleted', label: 'Record Deleted' },
  { value: 'stage.changed', label: 'Stage Changed' },
  { value: 'pre_due', label: 'Pre-Due Reminder (Before Due)', taskOnly: true },
  { value: 'overdue', label: 'On Due / Overdue', taskOnly: true },
  { value: 'repeat', label: 'Overdue Repeat Reminder', taskOnly: true },
  { value: 'completed', label: 'Task Completed', taskOnly: true },
  { value: 'schedule.tick', label: 'Scheduled (Daily / Recurring)' }
];

const RECIPIENT_ROLES = [
  { value: 'owner', label: 'Record Owner (Assigned To)' },
  { value: 'assignedBy', label: 'Assigned By (Creator)' },
  { value: 'both', label: 'Owner + Assigned By' },
  { value: 'manager', label: 'Manager (Reports To)' },
  { value: 'all_users', label: 'All Active Org Users' }
];

export default function AlertsSettingsView({ getAuthToken }) {
  const [rules, setRules] = useState([]);
  const [users, setUsers] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [customModules, setCustomModules] = useState([]);
  const [blueprintFieldsMap, setBlueprintFieldsMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    moduleType: '',
    event: '',
    conditionMatch: 'AND',
    conditionsList: [],
    preDueMins: 10,
    repeatMins: 30,
    maxRepeats: 3,
    scheduleInterval: 'daily',
    scheduleEveryMins: 30,
    scheduleDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    scheduleMonthDay: 1,
    scheduleStartAt: '',
    scheduleMaxRuns: 0,
    recipientRole: '',
    specificUserIds: [],
    channels: [],
    templateName: '',
    variableMappings: {},
    webhookUrl: ''
  });

  const fetchAll = async () => {
    setLoading(true);
    try {
      const token = await getAuthToken();
      const headers = { Authorization: `Bearer ${token}` };
      const [rulesRes, usersRes, tplRes, cmRes, bpRes] = await Promise.all([
        fetch('/api/alert-rules', { headers }),
        fetch('/api/users', { headers }),
        fetch('/api/whatsapp/templates', { headers }).catch(() => null),
        fetch('/api/custom-modules', { headers }).catch(() => null),
        fetch('/api/blueprint?moduleType=ALL', { headers }).catch(() => null)
      ]);
      if (rulesRes.ok) setRules(await rulesRes.json());
      if (usersRes.ok) setUsers(await usersRes.json());
      if (tplRes && tplRes.ok) {
        const tplData = await tplRes.json();
        const list = Array.isArray(tplData) ? tplData : (tplData.templates || []);
        setTemplates(list.filter(t => String(t.status || '').toUpperCase() === 'APPROVED' && t.isActive !== false));
      }
      if (cmRes && cmRes.ok) {
        const cmData = await cmRes.json();
        setCustomModules(Array.isArray(cmData) ? cmData : (cmData.modules || []));
      }
      if (bpRes && bpRes.ok) {
        const bps = await bpRes.json();
        const map = {};
        (Array.isArray(bps) ? bps : []).forEach(bp => {
          const mod = bp.moduleType;
          if (!mod || !Array.isArray(bp.layoutConfig)) return;
          if (!map[mod]) map[mod] = new Set();
          bp.layoutConfig.forEach(sec => {
            (sec.fields || []).forEach(f => {
              if (f?.name) map[mod].add(f.name);
            });
          });
        });
        const finalMap = {};
        Object.keys(map).forEach(k => { finalMap[k] = Array.from(map[k]); });
        setBlueprintFieldsMap(finalMap);
      }
    } catch (err) {
      console.error('Failed to load alert settings:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const toggleChannel = (ch) => {
    setForm(prev => {
      const exists = prev.channels.includes(ch);
      return {
        ...prev,
        channels: exists ? prev.channels.filter(c => c !== ch) : [...prev.channels, ch]
      };
    });
  };

  const handleEditRule = (rule) => {
    setEditingRuleId(rule.id);
    setForm({
      name: rule.name || '',
      moduleType: rule.moduleType || 'Task',
      event: rule.event || 'record.created',
      conditionMatch: rule.conditions?.matchType || 'AND',
      conditionsList: Array.isArray(rule.conditions?.rules)
        ? rule.conditions.rules
        : (rule.conditions?.field ? [{ field: rule.conditions.field, value: rule.conditions.value || '' }] : []),
      preDueMins: rule.frequency?.preDueMins ?? 10,
      repeatMins: rule.frequency?.repeatMins ?? 30,
      maxRepeats: rule.frequency?.maxRepeats ?? 3,
      scheduleInterval: rule.frequency?.scheduleInterval || 'daily',
      scheduleEveryMins: rule.frequency?.scheduleEveryMins ?? 30,
      scheduleDays: rule.frequency?.scheduleDays || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      scheduleMonthDay: rule.frequency?.scheduleMonthDay ?? 1,
      scheduleStartAt: rule.frequency?.scheduleStartAt || '',
      scheduleMaxRuns: rule.frequency?.scheduleMaxRuns ?? 0,
      recipientRole: rule.recipients?.role || 'owner',
      specificUserIds: rule.recipients?.userIds || [],
      channels: Array.isArray(rule.channels) ? rule.channels : ['in_app'],
      templateName: rule.templateName || '',
      variableMappings: rule.variableMappings || {},
      webhookUrl: rule.webhookUrl || ''
    });
    setIsModalOpen(true);
  };

  const handleSaveRule = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Please enter a rule name');
      return;
    }
    if (form.event === 'schedule.tick' && form.scheduleStartAt && new Date(form.scheduleStartAt) < new Date()) {
      toast.error('Start Date & Time cannot be in the past');
      return;
    }
    setSaving(true);
    try {
      const token = await getAuthToken();
      const payload = {
        name: form.name.trim(),
        moduleType: form.moduleType,
        event: form.event,
        conditions: (form.conditionsList || []).filter(c => c.field).length > 0
          ? { matchType: form.conditionMatch || 'AND', rules: form.conditionsList.filter(c => c.field) }
          : {},
        frequency: {
          preDueMins: Number(form.preDueMins) || 10,
          repeatMins: Number(form.repeatMins) || 30,
          maxRepeats: Math.min(5, Math.max(1, Number(form.maxRepeats) || 3)),
          scheduleInterval: form.scheduleInterval || 'daily',
          scheduleEveryMins: Number(form.scheduleEveryMins) || 30,
          scheduleDays: form.scheduleDays || [],
          scheduleMonthDay: Number(form.scheduleMonthDay) || 1,
          scheduleStartAt: form.scheduleStartAt || '',
          scheduleMaxRuns: Math.min(5, Math.max(0, Number(form.scheduleMaxRuns) || 0))
        },
        recipients: {
          role: form.recipientRole,
          userIds: form.specificUserIds
        },
        channels: form.channels,
        templateName: form.channels.includes('whatsapp') ? form.templateName : null,
        variableMappings: form.variableMappings,
        webhookUrl: form.channels.includes('webhook') ? form.webhookUrl : null
      };

      const res = await fetch('/api/alert-rules', {
        method: editingRuleId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(editingRuleId ? { id: editingRuleId, ...payload } : payload)
      });

      if (res.ok) {
        toast.success(editingRuleId ? 'Alert rule updated!' : 'Alert rule created!');
        setIsModalOpen(false);
        setEditingRuleId(null);
        setForm({
          name: '', moduleType: 'Task', event: 'record.created',
          conditionMatch: 'AND', conditionsList: [], preDueMins: 10, repeatMins: 30, maxRepeats: 3,
          recipientRole: 'owner', specificUserIds: [], channels: ['in_app'],
          templateName: '', variableMappings: {}, webhookUrl: ''
        });
        fetchAll();
      } else {
        const err = await res.json();
        toast.error(err.error || 'Failed to create rule');
      }
    } catch (err) {
      toast.error('Failed to save rule');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (rule) => {
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/alert-rules', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id: rule.id, isActive: !rule.isActive })
      });
      if (res.ok) {
        setRules(prev => prev.map(r => r.id === rule.id ? { ...r, isActive: !r.isActive } : r));
      }
    } catch (err) {
      toast.error('Failed to update rule');
    }
  };

  const handleDeleteRule = async (id) => {
    if (!window.confirm('Delete this alert rule? This cannot be undone.')) return;
    try {
      const token = await getAuthToken();
      const res = await fetch(`/api/alert-rules?id=${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        toast.success('Rule deleted');
        setRules(prev => prev.filter(r => r.id !== id));
      }
    } catch (err) {
      toast.error('Failed to delete rule');
    }
  };

  const getModuleFields = (modType) => {
    const base = MODULE_FIELDS[modType] || ['name', 'owner'];
    const dynamic = blueprintFieldsMap[modType] || [];
    return Array.from(new Set([...base, ...dynamic]));
  };

  const selectedTemplate = templates.find(t => t.name === form.templateName);

  return (
    <div style={{ padding: '2rem', maxWidth: '1000px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Bell size={22} color="#2563eb" />
            Notification &amp; Alert Rules
          </h2>
          <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            Configure dynamic In-App, WhatsApp (Outreach Templates), and Webhook alerts across any CRM module.
          </p>
        </div>
        <button
          onClick={() => { setEditingRuleId(null); setIsModalOpen(true); }}
          className="btn-primary"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 1rem', fontSize: '0.85rem', fontWeight: 600, borderRadius: '8px', cursor: 'pointer' }}
        >
          <Plus size={16} />
          New Alert Rule
        </button>
      </div>

      {loading ? (
        <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>Loading alert rules...</div>
      ) : rules.length === 0 ? (
        <div style={{ background: '#ffffff', border: '1px dashed #cbd5e1', borderRadius: '12px', padding: '3rem', textAlign: 'center' }}>
          <Bell size={32} color="#94a3b8" style={{ marginBottom: '0.75rem' }} />
          <h4 style={{ margin: '0 0 0.35rem 0', color: '#0f172a' }}>No Alerts Yet — Get notified on WhatsApp or In-App when tasks or leads need attention (e.g. overdue task reminder).</h4>
          <p style={{ margin: '0 0 1rem 0', fontSize: '0.85rem', color: '#64748b' }}>
            Create your first dynamic rule to route In-App, WhatsApp, or Webhook alerts.
          </p>
          <button onClick={() => setIsModalOpen(true)} className="btn-primary" style={{ padding: '0.5rem 1rem', borderRadius: '8px', fontSize: '0.85rem', cursor: 'pointer' }}>
            + Create Alert Rule
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {rules.map(rule => (
            <div key={rule.id} style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '1rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.95rem', color: '#0f172a' }}>{rule.name}</span>
                  <span style={{ fontSize: '0.72rem', fontWeight: 600, padding: '2px 8px', borderRadius: '999px', background: '#eff6ff', color: '#2563eb' }}>{rule.moduleType}</span>
                  <span style={{ fontSize: '0.72rem', fontWeight: 600, padding: '2px 8px', borderRadius: '999px', background: '#f1f5f9', color: '#475569' }}>{rule.event}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.78rem', color: '#64748b' }}>
                  <span>Channels: {(Array.isArray(rule.channels) ? rule.channels : []).join(', ')}</span>
                  {rule.templateName && <span>• Template: <strong>{rule.templateName}</strong></span>}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer', fontSize: '0.8rem', color: '#334155' }}>
                  <input type="checkbox" checked={rule.isActive} onChange={() => handleToggleActive(rule)} style={{ accentColor: '#2563eb' }} />
                  Active
                </label>
                <button onClick={() => handleEditRule(rule)} style={{ background: 'none', border: 'none', color: '#3b82f6', cursor: 'pointer', padding: '0.25rem' }} title="Edit Rule">
                  <Pencil size={15} />
                </button>
                <button onClick={() => handleDeleteRule(rule.id)} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '0.25rem' }} title="Delete Rule">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {isModalOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 990, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(2px)' }}>
          <div style={{ background: '#ffffff', borderRadius: '12px', width: '100%', maxWidth: '580px', maxHeight: '90vh', overflowY: 'auto', padding: '1.5rem', border: '1px solid #e2e8f0', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>{editingRuleId ? 'Edit Alert Rule' : 'Create Dynamic Alert Rule'}</h3>
              <button onClick={() => setIsModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveRule} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.3rem' }}>Rule Name <span style={{ color: '#ef4444' }}>*</span></label>
                <input className="form-input" placeholder="e.g., High Priority Task Overdue Alert" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.3rem' }}>Module <span style={{ color: '#ef4444' }}>*</span></label>
                  <select className="form-input bg-white" value={form.moduleType} onChange={e => setForm({ ...form, moduleType: e.target.value })}>
                    <option value="" disabled>Select module...</option>
                    {MODULES.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                    {customModules.map(cm => (
                      <option key={cm.id} value={cm.name}>{cm.name} (Custom)</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.3rem' }}>When This Happens <span style={{ color: '#ef4444' }}>*</span></label>
                  <select className="form-input bg-white" value={form.event} onChange={e => setForm({ ...form, event: e.target.value })}>
                    <option value="" disabled>Select event...</option>
                    {EVENTS.filter(ev => !ev.taskOnly || form.moduleType === 'Task').map(ev => (
                      <option key={ev.value} value={ev.value}>{ev.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ padding: '0.75rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>Conditions (Optional)</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    {(form.conditionsList || []).length > 1 && (
                      <div style={{ display: 'inline-flex', borderRadius: '6px', overflow: 'hidden', border: '1px solid #cbd5e1' }}>
                        {['AND', 'OR'].map(m => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setForm({ ...form, conditionMatch: m })}
                            style={{
                              padding: '0.2rem 0.55rem', fontSize: '0.72rem', fontWeight: 700, border: 'none', cursor: 'pointer',
                              background: form.conditionMatch === m ? '#2563eb' : '#ffffff',
                              color: form.conditionMatch === m ? '#ffffff' : '#475569'
                            }}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setForm(prev => ({ ...prev, conditionsList: [...(prev.conditionsList || []), { field: '', value: '' }] }))}
                      style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem', fontWeight: 600, borderRadius: '6px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#2563eb', cursor: 'pointer' }}
                    >
                      + Add Condition
                    </button>
                  </div>
                </div>
                {(form.conditionsList || []).length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748b' }}>No conditions — rule will run for all records.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {form.conditionsList.map((cond, idx) => (
                      <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '0.5rem', alignItems: 'center' }}>
                        <select
                          className="form-input bg-white"
                          value={cond.field}
                          onChange={e => {
                            const next = [...form.conditionsList];
                            next[idx] = { field: e.target.value, value: '' };
                            setForm({ ...form, conditionsList: next });
                          }}
                        >
                          <option value="">Select Field...</option>
                          {getModuleFields(form.moduleType).map(f => (
                            <option key={f} value={f}>{f}</option>
                          ))}
                        </select>
                        {cond.field === 'priority' ? (
                          <select
                            className="form-input bg-white"
                            value={cond.value}
                            onChange={e => {
                              const next = [...form.conditionsList];
                              next[idx] = { ...next[idx], value: e.target.value };
                              setForm({ ...form, conditionsList: next });
                            }}
                          >
                            <option value="">Select Priority...</option>
                            <option value="Low">Low</option>
                            <option value="Medium">Medium</option>
                            <option value="High">High</option>
                          </select>
                        ) : (
                          <input
                            className="form-input"
                            placeholder="Value..."
                            disabled={!cond.field}
                            value={cond.value}
                            onChange={e => {
                              const next = [...form.conditionsList];
                              next[idx] = { ...next[idx], value: e.target.value };
                              setForm({ ...form, conditionsList: next });
                            }}
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setForm(prev => ({ ...prev, conditionsList: prev.conditionsList.filter((_, i) => i !== idx) }))}
                          style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '0.25rem' }}
                          title="Remove Condition"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {(form.event === 'pre_due' || form.event === 'repeat' || form.event === 'schedule.tick') && (
                <div style={{ padding: '0.75rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  {form.event === 'pre_due' && (
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>Minutes Before Due</label>
                      <input type="number" min="1" className="form-input" value={form.preDueMins} onChange={e => setForm({ ...form, preDueMins: e.target.value })} />
                    </div>
                  )}
                  {form.event === 'repeat' && (
                    <>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>Repeat Every (mins)</label>
                        <input type="number" min="5" className="form-input" value={form.repeatMins} onChange={e => setForm({ ...form, repeatMins: e.target.value })} />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>Max Repeats (1-5)</label>
                        <input type="number" min="1" max="5" className="form-input" value={form.maxRepeats} onChange={e => setForm({ ...form, maxRepeats: Math.min(5, Number(e.target.value) || 1) })} />
                      </div>
                    </>
                  )}
                  {form.event === 'schedule.tick' && (
                    <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>Schedule Type</label>
                          <select className="form-input bg-white" value={form.scheduleInterval} onChange={e => setForm({ ...form, scheduleInterval: e.target.value })}>
                            <option value="minutes">Every X Minutes</option>
                            <option value="daily">Daily</option>
                            <option value="weekly">Weekly (Select Days)</option>
                            <option value="monthly">Monthly (Day of Month)</option>
                          </select>
                        </div>
                        {form.scheduleInterval === 'minutes' && (
                          <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>Interval</label>
                            <select className="form-input bg-white" value={form.scheduleEveryMins} onChange={e => setForm({ ...form, scheduleEveryMins: e.target.value })}>
                              <option value={15}>Every 15 mins</option>
                              <option value={30}>Every 30 mins</option>
                              <option value={60}>Every 1 hour</option>
                              <option value={120}>Every 2 hours</option>
                            </select>
                          </div>
                        )}
                        {form.scheduleInterval === 'monthly' && (
                          <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>Day of Month (1-31)</label>
                            <input type="number" min="1" max="31" className="form-input" value={form.scheduleMonthDay} onChange={e => setForm({ ...form, scheduleMonthDay: e.target.value })} />
                          </div>
                        )}
                      </div>

                      {form.scheduleInterval === 'weekly' && (
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.3rem' }}>Repeat On</label>
                          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                            {WEEK_DAYS.map(day => {
                              const active = (form.scheduleDays || []).includes(day);
                              return (
                                <button
                                  type="button"
                                  key={day}
                                  onClick={() => setForm(prev => ({
                                    ...prev,
                                    scheduleDays: active ? prev.scheduleDays.filter(d => d !== day) : [...(prev.scheduleDays || []), day]
                                  }))}
                                  style={{
                                    padding: '0.25rem 0.6rem', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                                    border: active ? '1px solid #2563eb' : '1px solid #cbd5e1',
                                    background: active ? '#eff6ff' : '#ffffff',
                                    color: active ? '#2563eb' : '#475569'
                                  }}
                                >
                                  {day}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div>
                        <SmartDateTimePicker
                          label="Start Date & Time"
                          value={form.scheduleStartAt || ''}
                          isDueDate={true}
                          minDateTime={new Date().toISOString()}
                          onChange={(val) => {
                            if (val && new Date(val) < new Date()) {
                              toast.error('Cannot select past date & time');
                              return;
                            }
                            setForm({ ...form, scheduleStartAt: val });
                          }}
                        />
                        <div style={{ marginTop: '0.5rem' }}>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>Max Runs (0 = Unlimited, Max 5)</label>
                          <input type="number" min="0" max="5" className="form-input" value={form.scheduleMaxRuns} onChange={e => setForm({ ...form, scheduleMaxRuns: Math.min(5, Math.max(0, Number(e.target.value) || 0)) })} />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.3rem' }}>Recipients</label>
                <select className="form-input bg-white" value={form.recipientRole} onChange={e => setForm({ ...form, recipientRole: e.target.value })}>
                  {RECIPIENT_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.4rem' }}>Also Notify Specific Users (Optional)</label>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', maxHeight: '110px', overflowY: 'auto', padding: '0.5rem', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                  {users.map(u => {
                    const selected = form.specificUserIds.includes(u.id);
                    return (
                      <button
                        type="button"
                        key={u.id}
                        onClick={() => setForm(prev => ({
                          ...prev,
                          specificUserIds: selected
                            ? prev.specificUserIds.filter(id => id !== u.id)
                            : [...prev.specificUserIds, u.id]
                        }))}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: '0.35rem',
                          padding: '0.3rem 0.65rem', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer',
                          border: selected ? '1px solid #2563eb' : '1px solid #cbd5e1',
                          background: selected ? '#eff6ff' : '#ffffff',
                          color: selected ? '#2563eb' : '#475569'
                        }}
                      >
                        {u.nickname || u.name || u.email}
                        {selected && <CheckCircle2 size={12} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.4rem' }}>Channels</label>
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  {[
                    { id: 'in_app', label: 'In-App Bell', icon: <Bell size={14} /> },
                    { id: 'whatsapp', label: 'WhatsApp', icon: <MessageSquare size={14} /> },
                    { id: 'webhook', label: 'Webhook / 3rd-Party', icon: <Webhook size={14} /> }
                  ].map(ch => {
                    const active = form.channels.includes(ch.id);
                    return (
                      <button
                        type="button"
                        key={ch.id}
                        onClick={() => toggleChannel(ch.id)}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
                          padding: '0.45rem 0.85rem', borderRadius: '8px', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer',
                          border: active ? '1px solid #2563eb' : '1px solid #cbd5e1',
                          background: active ? '#eff6ff' : '#ffffff',
                          color: active ? '#2563eb' : '#475569'
                        }}
                      >
                        {ch.icon}
                        {ch.label}
                        {active && <CheckCircle2 size={13} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {form.channels.includes('whatsapp') && (
                <div style={{ padding: '0.85rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                    Approved WhatsApp Template
                  </label>
                  <select className="form-input bg-white" value={form.templateName} onChange={e => setForm({ ...form, templateName: e.target.value })}>
                    <option value="">Select Approved Template...</option>
                    {templates.map(t => (
                      <option key={t.id || t.name} value={t.name}>{t.name} ({t.language || 'en_US'})</option>
                    ))}
                  </select>
                  {selectedTemplate && selectedTemplate.variableCount > 0 && (
                    <div style={{ marginTop: '0.65rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>Fill Message Blanks</span>
                      {Array.from({ length: selectedTemplate.variableCount }).map((_, idx) => {
                        const varKey = String(idx + 1);
                        return (
                          <div key={varKey} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ fontSize: '0.78rem', fontWeight: 600, width: '42px' }}>{`{{${varKey}}}`}</span>
                            <select
                              className="form-input bg-white"
                              value={form.variableMappings[varKey] || ''}
                              onChange={e => setForm({ ...form, variableMappings: { ...form.variableMappings, [varKey]: e.target.value } })}
                            >
                              <option value="">Select Field...</option>
                              {getModuleFields(form.moduleType).map(f => (
                                <option key={f} value={f}>{f}</option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {form.channels.includes('webhook') && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.3rem' }}>Webhook URL (Slack / Teams / Zapier)</label>
                  <input className="form-input" placeholder="https://hooks.slack.com/services/..." value={form.webhookUrl} onChange={e => setForm({ ...form, webhookUrl: e.target.value })} />
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem', paddingTop: '1rem', borderTop: '1px solid #f1f5f9' }}>
                <button type="button" onClick={() => setIsModalOpen(false)} style={{ padding: '0.45rem 1rem', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', cursor: 'pointer', color: '#334155' }}>Cancel</button>
                <button type="submit" disabled={saving} className="btn-primary" style={{ padding: '0.45rem 1.25rem', borderRadius: '6px', cursor: saving ? 'not-allowed' : 'pointer' }}>
                  {saving ? 'Saving...' : 'Save Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
