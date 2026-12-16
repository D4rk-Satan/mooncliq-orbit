'use client';

import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

export default function ChatSlaSettingsCard({ getAuthToken }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [users, setUsers] = useState([]);
  const [config, setConfig] = useState({
    slaEnabled: false,
    responseTimeoutMinutes: '',
    escalationDirection: '',
    fallbackUserId: '',
    maxEscalations: '',
    businessHoursOnly: false,
    notifyOnEscalation: true,
    autoAssignMode: '',
  });
  const [loadError, setLoadError] = useState('');
  const [originalConfig, setOriginalConfig] = useState(null);

  const isDirty = originalConfig !== null && JSON.stringify(config) !== JSON.stringify(originalConfig);

  const loadSettings = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const token = await getAuthToken();
      const headers = { Authorization: `Bearer ${token}` };
      const [cfgRes, usersRes] = await Promise.all([
        fetch('/api/settings/chat-sla', { headers }),
        fetch('/api/users', { headers }),
      ]);
      if (cfgRes.ok) {
        const data = await cfgRes.json();
        const merged = { ...config, ...data, fallbackUserId: data.fallbackUserId || '' };
        setConfig(merged);
        setOriginalConfig(merged);
      } else {
        setLoadError('Failed to load settings. Please retry.');
      }
      if (usersRes.ok) {
        const uData = await usersRes.json();
        setUsers(Array.isArray(uData) ? uData : uData.users || []);
      }
    } catch (e) {
      console.error('Failed to load Chat SLA config:', e);
      setLoadError('Failed to load settings. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, [getAuthToken]);

  const handleSave = async () => {
    if (loadError) return;
    setSaving(true);
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/settings/chat-sla', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(config),
      });
      if (res.ok) {
        setOriginalConfig(config);
        toast.success('WhatsApp Chat SLA settings saved');
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || 'Failed to save SLA settings');
      }
    } catch {
      toast.error('Failed to save SLA settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: '1.5rem 2rem', maxWidth: '1000px', margin: '0 auto', color: '#64748b', fontSize: '0.9rem' }}>
        Loading chat assignment settings...
      </div>
    );
  }

  if (loadError) {
    return (
      <div style={{ padding: '0 2rem 2.5rem 2rem', maxWidth: '1000px', margin: '0 auto' }}>
        <div style={{ padding: '1rem 1.25rem', borderRadius: '10px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
          <span style={{ fontSize: '0.9rem', fontWeight: 500 }}>{loadError}</span>
          <button
            type="button"
            onClick={loadSettings}
            style={{ padding: '0.45rem 0.9rem', borderRadius: '6px', border: 'none', background: '#dc2626', color: '#fff', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '0 2rem 2.5rem 2rem', maxWidth: '1000px', margin: '0 auto' }}>
      <div
        style={{
          background: '#ffffff',
          borderRadius: '16px',
          border: '1px solid #e2e8f0',
          padding: '1.5rem',
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
              WhatsApp Reply Time Limit & Auto-Forward
            </h3>
            <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.82rem', color: '#64748b' }}>
              Automatically escalate unanswered customer chats using your RBAC hierarchy with loop prevention.
            </p>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={config.slaEnabled}
              onChange={(e) => setConfig({ ...config, slaEnabled: e.target.checked })}
              style={{ width: '16px', height: '16px', accentColor: '#4f46e5' }}
            />
            {config.slaEnabled ? 'Enabled' : 'Disabled'}
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
              Response Timeout (Minutes)
            </label>
            <input
              type="number"
              min={2}
              max={1440}
              value={config.responseTimeoutMinutes}
              onChange={(e) => setConfig({ ...config, responseTimeoutMinutes: Number(e.target.value) })}
              className="form-input"
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
              Forward Chat To
            </label>
            <select
              value={config.escalationDirection}
              onChange={(e) => setConfig({ ...config, escalationDirection: e.target.value })}
              className="form-input bg-white"
              style={{ width: '100%' }}
            >
              <option value="" disabled>Select...</option>
              <option value="UPWARD">Upward (Agent → Manager)</option>
              <option value="DOWNWARD">Vice-Versa (Manager → Subordinate)</option>
              <option value="FALLBACK">Fallback User Only</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
              Max Forwards Allowed
            </label>
            <input
              type="number"
              min={1}
              max={5}
              value={config.maxEscalations}
              onChange={(e) => setConfig({ ...config, maxEscalations: Number(e.target.value) })}
              className="form-input"
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
              Fallback Assignee (Optional)
            </label>
            <select
              value={config.fallbackUserId}
              onChange={(e) => setConfig({ ...config, fallbackUserId: e.target.value })}
              className="form-input bg-white"
              style={{ width: '100%' }}
            >
              <option value="">None (Use RBAC Hierarchy)</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name || u.email}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
              Auto-Assign New Chats
            </label>
            <select
              value={config.autoAssignMode || 'NONE'}
              onChange={(e) => setConfig({ ...config, autoAssignMode: e.target.value })}
              className="form-input bg-white"
              style={{ width: '100%' }}
            >
              <option value="NONE">Manual / Unassigned</option>
              <option value="ROUND_ROBIN">Round Robin (Auto-Assign)</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.5rem', marginTop: '1rem', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', color: '#475569', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.businessHoursOnly}
                onChange={(e) => setConfig({ ...config, businessHoursOnly: e.target.checked })}
              />
              Business Hours Only (9 AM – 8 PM IST)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', color: '#475569', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.notifyOnEscalation}
                onChange={(e) => setConfig({ ...config, notifyOnEscalation: e.target.checked })}
              />
              Notify New Assignee
            </label>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="btn-primary"
            style={{ padding: '0.55rem 1.25rem', fontSize: '0.84rem' }}
          >
            {saving ? 'Saving...' : 'Save SLA Settings'}
          </button>
        </div>
      </div>

      {isDirty && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 999,
            background: '#0f172a',
            color: '#ffffff',
            padding: '0.65rem 1rem',
            borderRadius: '999px',
            boxShadow: '0 10px 25px rgba(15, 23, 42, 0.25)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            fontSize: '0.85rem',
            fontWeight: 500,
          }}
        >
          <span>Unsaved changes</span>
          <button
            type="button"
            onClick={() => originalConfig && setConfig(originalConfig)}
            style={{ background: 'transparent', border: '1px solid #475569', color: '#e2e8f0', borderRadius: '999px', padding: '0.3rem 0.75rem', fontSize: '0.8rem', cursor: 'pointer' }}
          >
            Discard
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            style={{ background: '#10b981', border: 'none', color: '#ffffff', borderRadius: '999px', padding: '0.3rem 0.85rem', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      )}
    </div>
  );
}
