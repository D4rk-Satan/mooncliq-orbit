"use client";

import React, { useState, useEffect } from 'react';
import { Bell, Plus, Trash2, MessageSquare, Webhook, CheckCircle2, X } from 'lucide-react';
import toast from 'react-hot-toast';

const MODULES = [
  { value: 'Task', label: 'Task' },
  { value: 'Lead', label: 'Lead' },
  { value: 'Deal', label: 'Deal' },
  { value: 'Account', label: 'Account' },
  { value: 'TeamMembers', label: 'Team Members (Org Users)' }
];

const EVENTS = [
  { value: 'record.created', label: 'Record Created / Assigned' },
  { value: 'pre_due', label: 'Pre-Due Reminder (Before Due)' },
  { value: 'overdue', label: 'On Due / Overdue' },
  { value: 'repeat', label: 'Overdue Repeat Reminder' },
  { value: 'completed', label: 'Task Completed' },
  { value: 'stage.changed', label: 'Stage Changed' },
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
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    moduleType: 'Task',
    event: 'record.created',
    conditionField: '',
    conditionValue: '',
    preDueMins: 10,
    repeatMins: 30,
    maxRepeats: 3,
    scheduleInterval: 'daily',
    scheduleTime: '09:00',
    recipientRole: 'owner',
    specificUserIds: [],
    channels: ['in_app'],
    templateName: '',
    variableMappings: {},
    webhookUrl: ''
  });

  const fetchAll = async () => {
    setLoading(true);
    try {
      const token = await getAuthToken();
      const headers = { Authorization: `Bearer ${token}` };
      const [rulesRes, usersRes, tplRes, cmRes] = await Promise.all([
        fetch('/api/alert-rules', { headers }),
        fetch('/api/users', { headers }),
        fetch('/api/whatsapp/templates', { headers }).catch(() => null),
        fetch('/api/custom-modules', { headers }).catch(() => null)
      ]);
      if (rulesRes.ok) setRules(await rulesRes.json());
      if (usersRes.ok) setUsers(await usersRes.json());
      if (tplRes && tplRes.ok) {
        const tplData = await tplRes.json();
        const list = Array.isArray(tplData) ? tplData : (tplData.templates || []);
        setTemplates(list.filter(t => String(t.status || '').toUpperCase() === 'APPROVED'));
      }
      if (cmRes && cmRes.ok) {
        const cmData = await cmRes.json();
        setCustomModules(Array.isArray(cmData) ? cmData : (cmData.modules || []));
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

  const handleSaveRule = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Please enter a rule name');
      return;
    }
    setSaving(true);
    try {
      const token = await getAuthToken();
      const payload = {
        name: form.name.trim(),
        moduleType: form.moduleType,
        event: form.event,
        conditions: form.conditionField ? { field: form.conditionField, value: form.conditionValue } : {},
        frequency: {
          preDueMins: Number(form.preDueMins) || 10,
          repeatMins: Number(form.repeatMins) || 30,
          maxRepeats: Number(form.maxRepeats) || 3,
          scheduleInterval: form.scheduleInterval || 'daily',
          scheduleTime: form.scheduleTime || '09:00'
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
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        toast.success('Alert rule created!');
        setIsModalOpen(false);
        setForm({
          name: '', moduleType: 'Task', event: 'record.created',
          conditionField: '', conditionValue: '', preDueMins: 10, repeatMins: 30, maxRepeats: 3,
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
          onClick={() => setIsModalOpen(true)}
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
          <h4 style={{ margin: '0 0 0.35rem 0', color: '#0f172a' }}>No Alert Rules Configured</h4>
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
                <button onClick={() => handleDeleteRule(rule.id)} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '0.25rem' }} title="Delete Rule">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {isModalOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(2px)' }}>
          <div style={{ background: '#ffffff', borderRadius: '12px', width: '100%', maxWidth: '580px', maxHeight: '90vh', overflowY: 'auto', padding: '1.5rem', border: '1px solid #e2e8f0', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>Create Dynamic Alert Rule</h3>
              <button onClick={() => setIsModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveRule} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.3rem' }}>Rule Name *</label>
                <input className="form-input" placeholder="e.g., High Priority Task Overdue Alert" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.3rem' }}>Module *</label>
                  <select className="form-input bg-white" value={form.moduleType} onChange={e => setForm({ ...form, moduleType: e.target.value })}>
                    {MODULES.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                    {customModules.map(cm => (
                      <option key={cm.id} value={cm.name}>{cm.name} (Custom)</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.3rem' }}>Trigger Event *</label>
                  <select className="form-input bg-white" value={form.event} onChange={e => setForm({ ...form, event: e.target.value })}>
                    {EVENTS.map(ev => <option key={ev.value} value={ev.value}>{ev.label}</option>)}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.3rem' }}>Condition Field (Optional)</label>
                  <input className="form-input" placeholder="e.g., priority" value={form.conditionField} onChange={e => setForm({ ...form, conditionField: e.target.value })} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.3rem' }}>Condition Value</label>
                  <input className="form-input" placeholder="e.g., High" value={form.conditionValue} onChange={e => setForm({ ...form, conditionValue: e.target.value })} />
                </div>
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
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>Max Repeats</label>
                        <input type="number" min="1" className="form-input" value={form.maxRepeats} onChange={e => setForm({ ...form, maxRepeats: e.target.value })} />
                      </div>
                    </>
                  )}
                  {form.event === 'schedule.tick' && (
                    <>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>Schedule Frequency</label>
                        <select className="form-input bg-white" value={form.scheduleInterval} onChange={e => setForm({ ...form, scheduleInterval: e.target.value })}>
                          <option value="hourly">Hourly</option>
                          <option value="daily">Daily</option>
                          <option value="weekly">Weekly</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>Time (IST)</label>
                        <input type="time" className="form-input" value={form.scheduleTime} onChange={e => setForm({ ...form, scheduleTime: e.target.value })} />
                      </div>
                    </>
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
                    Approved Outreach WhatsApp Template
                  </label>
                  <select className="form-input bg-white" value={form.templateName} onChange={e => setForm({ ...form, templateName: e.target.value })}>
                    <option value="">Select Approved Template...</option>
                    {templates.map(t => (
                      <option key={t.id || t.name} value={t.name}>{t.name} ({t.language || 'en_US'})</option>
                    ))}
                  </select>
                  {selectedTemplate && selectedTemplate.variableCount > 0 && (
                    <div style={{ marginTop: '0.65rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>Variable Mappings</span>
                      {Array.from({ length: selectedTemplate.variableCount }).map((_, idx) => {
                        const varKey = String(idx + 1);
                        return (
                          <div key={varKey} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ fontSize: '0.78rem', fontWeight: 600, width: '42px' }}>{`{{${varKey}}}`}</span>
                            <input
                              className="form-input"
                              placeholder="Field name (e.g., taskName, dueDateTime, priority)"
                              value={form.variableMappings[varKey] || ''}
                              onChange={e => setForm({ ...form, variableMappings: { ...form.variableMappings, [varKey]: e.target.value } })}
                            />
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
