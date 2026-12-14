"use client";

import React, { useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';



function extractVarCount(text) {
  if (!text) return 0;
  const matches = text.match(/\{\{(\d+)\}\}/g);
  if (!matches) return 0;
  const nums = matches.map((m) => parseInt(m.replace(/\D/g, ''), 10)).filter(Boolean);
  return nums.length > 0 ? Math.max(...nums) : 0;
}

export default function CampaignsPage() {
  const [activeTab, setActiveTab] = useState('broadcasts'); // 'broadcasts' | 'automations' | 'templates'
  const [hoveredCard, setHoveredCard] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [customModules, setCustomModules] = useState([]);
  const [blueprints, setBlueprints] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [workflows, setWorkflows] = useState([]);
  const [togglingRecipeId, setTogglingRecipeId] = useState(null);
  const [walletBalance, setWalletBalance] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncingTemplates, setIsSyncingTemplates] = useState(false);
  const [templatesError, setTemplatesError] = useState('');

  // Broadcast Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [name, setName] = useState('');
  const [targetModule, setTargetModule] = useState('Lead');
  const [selectedTemplateName, setSelectedTemplateName] = useState('');
  const [templateBody, setTemplateBody] = useState('');
  const [variableMappings, setVariableMappings] = useState({});
  const [staticVarValues, setStaticVarValues] = useState({});
  const [customFilters, setCustomFilters] = useState([
    { id: Date.now(), logic: 'AND', field: 'tag', operator: 'equals', value: '' },
  ]);
  const [previewData, setPreviewData] = useState(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Create Template Modal State
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState('UTILITY');
  const [tplLanguage, setTplLanguage] = useState('en_US');
  const [tplBodyText, setTplBodyText] = useState('Hello {{1}}, thank you for connecting with us.');
  const [tplSampleValues, setTplSampleValues] = useState(['{{1}}']);
  const [isSubmittingTpl, setIsSubmittingTpl] = useState(false);

  const tplBodyRef = useRef(null);

  const getToken = async () => {
    const { fetchAuthSession } = await import('aws-amplify/auth');
    const { tokens } = await fetchAuthSession();
    return tokens?.idToken?.toString() || null;
  };

  useEffect(() => {
    loadInitialData();
  }, []);

  const loadInitialData = async () => {
    setIsLoading(true);
    try {
      const idToken = await getToken();
      if (!idToken) return;
      const headers = { Authorization: `Bearer ${idToken}` };

      const [campRes, balRes, modRes, wfRes, bpRes] = await Promise.all([
        fetch('/api/campaigns', { headers }),
        fetch('/api/wallet/balance', { headers }),
        fetch('/api/custom-modules', { headers }),
        fetch('/api/workflows', { headers }),
        fetch('/api/blueprint?moduleType=ALL', { headers }),
      ]);

      if (campRes.ok) setCampaigns(await campRes.json());
      if (balRes.ok) {
        const balData = await balRes.json();
        setWalletBalance(Number(balData.balance || 0));
      }
      if (modRes.ok) {
        const modData = await modRes.json();
        setCustomModules(Array.isArray(modData) ? modData : modData.modules || []);
      }
      if (wfRes.ok) {
        const wfData = await wfRes.json();
        setWorkflows(Array.isArray(wfData) ? wfData : []);
      }
      if (bpRes.ok) {
        const bpData = await bpRes.json();
        setBlueprints(Array.isArray(bpData) ? bpData : []);
      }

      await syncTemplates(idToken);
    } catch (err) {
      console.error('Failed to load Outreach data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const syncTemplates = async (existingToken) => {
    setIsSyncingTemplates(true);
    setTemplatesError('');
    try {
      const idToken = existingToken || (await getToken());
      if (!idToken) return;
      const res = await fetch('/api/whatsapp/templates', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json();
      if (res.ok) {
        const list = data.templates || [];
        setTemplates(list);
        const firstApproved = list.find((t) => t.status === 'APPROVED') || list[0];
        if (firstApproved && !selectedTemplateName) {
          setSelectedTemplateName(firstApproved.name);
          setTemplateBody(firstApproved.name);
        }
      } else {
        setTemplatesError(data.error || 'Could not sync Meta templates');
      }
    } catch (err) {
      setTemplatesError('Failed to reach Meta Templates API');
    } finally {
      setIsSyncingTemplates(false);
    }
  };

  // Resolve selected template object & auto-derived Meta category
  const activeTemplateObj = templates.find((t) => t.name === selectedTemplateName) || null;
  const derivedCategory = activeTemplateObj?.category || 'MARKETING';
  const derivedRate = derivedCategory === 'UTILITY' ? 0.20 : 0.95;

  // Live Audience & Cost Preview (/api/campaigns/preview)
  useEffect(() => {
    if (!showCreateModal) return;
    const timer = setTimeout(async () => {
      setIsLoadingPreview(true);
      try {
        const idToken = await getToken();
        if (!idToken) return;
        const res = await fetch('/api/campaigns/preview', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            targetModule,
            customFilters,
            category: derivedCategory,
          }),
        });
        if (res.ok) {
          setPreviewData(await res.json());
        }
      } catch (err) {
        console.error('Preview error:', err);
      } finally {
        setIsLoadingPreview(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [showCreateModal, targetModule, customFilters, derivedCategory]);

  // Keep tplSampleValues length synced with {{n}} count in Create Template modal
  const tplVarCount = extractVarCount(tplBodyText);
  useEffect(() => {
    setTplSampleValues((prev) =>
      Array.from({ length: tplVarCount }, (_, i) => prev[i] || `Sample ${i + 1}`)
    );
  }, [tplVarCount]);

  // Resolve live Blueprint (fields + stages) for the selected Target Module
  const activeCustomModule = targetModule.startsWith('custom:')
    ? customModules.find((m) => m.id === targetModule.replace('custom:', ''))
    : null;

  const activeBlueprint = blueprints.find((bp) => {
    if (activeCustomModule) {
      return (
        bp.moduleType === activeCustomModule.name ||
        bp.moduleType === activeCustomModule.singularName ||
        bp.moduleType === `custom_${activeCustomModule.id}`
      );
    }
    return bp.moduleType === targetModule;
  }) || null;

  const activeStages = Array.isArray(activeBlueprint?.stages) ? activeBlueprint.stages : [];
  const activeFields = Array.isArray(activeBlueprint?.fields)
    ? activeBlueprint.fields.filter((f) => !f.isHidden)
    : [];

  const currentFieldOptions = [
    ...(targetModule !== 'Account' ? [{ value: 'tag', label: 'Tag' }] : []),
    ...(activeStages.length > 0 ? [{ value: 'stageId', label: 'Stage' }] : []),
    ...activeFields.map((f) => ({ value: f.name, label: f.label || f.name })),
  ];

  const currentVarSources = [
    { value: 'name', label: 'Recipient Name' },
    { value: 'phone', label: 'Phone Number' },
    ...activeFields
      .filter((f) => !['name', 'phone'].includes(f.name))
      .map((f) => ({ value: f.name, label: f.label || f.name })),
    { value: 'static', label: 'Custom Static Text' },
  ];

  const addFilter = () => {
    const defaultField = currentFieldOptions[0]?.value || 'tag';
    setCustomFilters((prev) => [
      ...prev,
      { id: Date.now() + Math.random(), logic: 'AND', field: defaultField, operator: 'equals', value: '' },
    ]);
  };

  const removeFilter = (id) => {
    setCustomFilters((prev) => prev.filter((f) => f.id !== id));
  };

  const updateFilter = (id, key, value) => {
    setCustomFilters((prev) => prev.map((f) => (f.id === id ? { ...f, [key]: value } : f)));
  };

  const handleModuleChange = (nextMod) => {
    setTargetModule(nextMod);
    const defaultField = nextMod === 'Account' ? 'owner' : 'tag';
    setCustomFilters([{ id: Date.now(), logic: 'AND', field: defaultField, operator: 'equals', value: '' }]);
  };

  const handleToggleRecipe = async (recipe) => {
    setTogglingRecipeId(recipe.id);
    try {
      const idToken = await getToken();
      if (!idToken) throw new Error('Not authenticated');
      const existingWf = workflows.find((w) => w.name === recipe.title);

      if (existingWf) {
        const nextActive = !existingWf.isActive;
        const res = await fetch(`/api/workflows?id=${existingWf.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({ ...existingWf, isActive: nextActive }),
        });
        if (!res.ok) throw new Error('Failed to update workflow');
        setWorkflows((prev) => prev.map((w) => (w.id === existingWf.id ? { ...w, isActive: nextActive } : w)));
      } else {
        const res = await fetch('/api/workflows', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({
            moduleType: recipe.moduleType,
            name: recipe.title,
            recordEvent: recipe.recordEvent,
            triggerCategory: recipe.triggerCategory,
            triggerEvent: recipe.triggerEvent,
            targetFields: [],
            code: recipe.code,
            isActive: true,
          }),
        });
        if (!res.ok) throw new Error('Failed to create workflow');
        const created = await res.json();
        setWorkflows((prev) => [created, ...prev]);
      }
    } catch (err) {
      alert(`Automation Error: ${err.message}`);
    } finally {
      setTogglingRecipeId(null);
    }
  };

  const handleLaunch = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      alert('Please enter a campaign name.');
      return;
    }
    const finalTemplate = selectedTemplateName || templateBody.trim();
    if (!finalTemplate) {
      alert('Please select a Meta template.');
      return;
    }

    setIsSubmitting(true);
    try {
      const idToken = await getToken();
      if (!idToken) throw new Error('Not authenticated');

      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          name,
          templateBody: finalTemplate,
          targetModule,
          customFilters,
          category: derivedCategory,
          variableMappings,
          staticVarValues,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to launch broadcast');

      alert(`Broadcast Launched! Deducted ₹${data.costDeducted}. Queued ${data.totalQueued} messages.`);
      setShowCreateModal(false);
      setName('');
      loadInitialData();
    } catch (error) {
      alert(`Error: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateTemplate = async (e) => {
    e.preventDefault();
    setIsSubmittingTpl(true);
    try {
      const idToken = await getToken();
      if (!idToken) throw new Error('Not authenticated');

      const res = await fetch('/api/whatsapp/templates', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          name: tplName,
          category: tplCategory,
          language: tplLanguage,
          bodyText: tplBodyText,
          sampleValues: tplSampleValues,
        }),
      });

      const text = await res.text();
      let data = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        throw new Error(`Server returned non-JSON response (${res.status})`);
      }
      if (!res.ok) throw new Error(data.error || `Failed to submit template to Meta (${res.status})`);

      alert(`Template "${data.name}" submitted to Meta! Status: ${data.status}`);
      setShowTemplateModal(false);
      setTplName('');
      await syncTemplates(idToken);
    } catch (err) {
      alert(`Error: ${err.message}`);
    } finally {
      setIsSubmittingTpl(false);
    }
  };

  const insertNextVariable = () => {
    const nextNum = tplVarCount + 1;
    const token = `{{${nextNum}}}`;
    const el = tplBodyRef.current;
    if (el && typeof el.selectionStart === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const nextText = tplBodyText.slice(0, start) + token + tplBodyText.slice(end);
      setTplBodyText(nextText);
    } else {
      setTplBodyText((prev) => `${prev} ${token}`);
    }
  };

  const openBroadcastWithTemplate = (tpl) => {
    setSelectedTemplateName(tpl.name);
    setTemplateBody(tpl.name);
    setActiveTab('broadcasts');
    setShowCreateModal(true);
  };

  // UI Design Tokens matching Mooncliq Orbit
  const theme = {
    bgGradient: 'linear-gradient(135deg, #f0fdfa 0%, #e0e7ff 50%, #f3e8ff 100%)',
    glassBg: 'rgba(255, 255, 255, 0.78)',
    glassBorder: '1px solid rgba(255, 255, 255, 0.75)',
    glassShadow: '0 10px 30px -5px rgba(15, 23, 42, 0.05), 0 4px 10px -2px rgba(15, 23, 42, 0.02)',
    textPrimary: '#0f172a',
    textSecondary: '#64748b',
    accentGradient: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
  };

  const totalDispatched = campaigns.reduce((acc, c) => acc + (c.totalLeads || 0), 0);
  const totalSuccess = campaigns.reduce((acc, c) => acc + (c.successCount || 0), 0);
  const totalSpend = campaigns.reduce((acc, c) => acc + (Number(c.estimatedCost) || 0), 0);
  const deliveryRate = totalDispatched > 0 ? ((totalSuccess / totalDispatched) * 100).toFixed(1) : '0.0';

  return (
    <div style={{ padding: '2.5rem 3rem', minHeight: '100%', background: theme.bgGradient, fontFamily: 'var(--font-inter)' }}>
      <div style={{ maxWidth: '1200px', margin: '0 auto' }}>

        {/* ================= HEADER ================= */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '2rem' }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.35rem' }}>
              <h1 style={{ fontSize: '2.25rem', fontWeight: 800, margin: 0, fontFamily: 'var(--font-outfit)', color: theme.textPrimary, letterSpacing: '-0.02em' }}>
                Outreach
              </h1>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.25rem 0.7rem', borderRadius: '9999px', fontSize: '0.7rem', fontWeight: 600, backgroundColor: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#10b981' }}></span>
                Meta WABA Connected
              </span>
            </div>
            <p style={{ color: theme.textSecondary, margin: 0, fontSize: '0.95rem' }}>
              Manage WhatsApp broadcasts, scheduled automations, and approved templates.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'center' }}>
            <div style={{ background: 'rgba(255,255,255,0.95)', padding: '0.65rem 1.1rem', borderRadius: '12px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '0.6rem', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.04)' }}>
              <svg width="16" height="16" fill="none" stroke="#94a3b8" strokeWidth="1.75" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M21 12a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 12m18 0v6a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 18v-6m18 0V9M3 12V9m18 0a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 9m18 0V6a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 6v3" /></svg>
              <span style={{ fontSize: '0.8rem', fontWeight: 500, color: theme.textSecondary }}>Wallet</span>
              <span style={{ fontSize: '0.95rem', fontWeight: 800, color: '#059669', fontVariantNumeric: 'tabular-nums' }}>
                ₹{walletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>

            <button
              onClick={() => {
                if (activeTab === 'templates') setShowTemplateModal(true);
                else if (activeTab === 'automations') window.location.href = '/settings?tab=workflows';
                else setShowCreateModal(true);
              }}
              style={{ background: theme.accentGradient, color: 'white', border: 'none', padding: '0.7rem 1.25rem', borderRadius: '12px', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.45rem', boxShadow: '0 4px 14px rgba(79, 70, 229, 0.25)' }}
            >
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
              {activeTab === 'templates' ? 'Create Template' : activeTab === 'automations' ? 'Manage Rules' : 'Create Broadcast'}
            </button>
          </div>
        </div>

        {/* ================= 3-TAB NAVIGATION ================= */}
        <div style={{ display: 'inline-flex', gap: '0.3rem', padding: '0.35rem', borderRadius: '14px', background: theme.glassBg, backdropFilter: 'blur(16px)', border: theme.glassBorder, boxShadow: theme.glassShadow, marginBottom: '2rem' }}>
          {[
            { id: 'broadcasts', label: 'Broadcasts', icon: <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" /></svg> },
            { id: 'automations', label: 'Automations', badge: workflows.filter((w) => w.isActive).length, icon: <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" /></svg> },
            { id: 'templates', label: 'Meta Templates', badge: templates.length > 0 ? templates.length : null, icon: <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg> },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  display: 'flex', alignItems: 'center', gap: '0.5rem',
                  padding: '0.55rem 1rem', borderRadius: '10px', border: 'none', cursor: 'pointer',
                  fontSize: '0.85rem', fontWeight: active ? 600 : 500,
                  backgroundColor: active ? '#ffffff' : 'transparent',
                  color: active ? '#4f46e5' : '#475569',
                  boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.badge !== null && tab.badge !== undefined && (
                  <span style={{ padding: '0.1rem 0.45rem', borderRadius: '6px', fontSize: '0.68rem', fontWeight: 700, backgroundColor: '#eef2ff', color: '#4338ca', border: '1px solid #c7d2fe' }}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ================================================================= */}
        {/* TAB 1: BROADCASTS                                                 */}
        {/* ================================================================= */}
        {activeTab === 'broadcasts' && (
          <div>
            {/* 3 KPI Glass Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.25rem', marginBottom: '2.25rem' }}>
              {[
                { label: 'Total Broadcasts', value: campaigns.length.toString(), sub: 'All-time campaigns', color: '#4f46e5', bg: '#eef2ff' },
                { label: 'Messages Dispatched', value: totalDispatched.toLocaleString('en-IN'), sub: `${deliveryRate}% delivered`, color: '#2563eb', bg: '#eff6ff' },
                { label: 'Spend Incurred', value: `₹${totalSpend.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, sub: 'Failed sends auto-refunded', color: '#d97706', bg: '#fffbeb' },
              ].map((stat, i) => (
                <div key={i} style={{ background: theme.glassBg, backdropFilter: 'blur(16px)', padding: '1.5rem', borderRadius: '16px', border: theme.glassBorder, boxShadow: theme.glassShadow }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                    <span style={{ color: '#94a3b8', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{stat.label}</span>
                    <span style={{ width: '28px', height: '28px', borderRadius: '8px', backgroundColor: stat.bg, color: stat.color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" /></svg>
                    </span>
                  </div>
                  <div style={{ fontSize: '2rem', fontWeight: 800, color: theme.textPrimary, fontFamily: 'var(--font-outfit)', fontVariantNumeric: 'tabular-nums' }}>{stat.value}</div>
                  <div style={{ color: '#64748b', fontSize: '0.78rem', fontWeight: 500, marginTop: '0.25rem' }}>{stat.sub}</div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: theme.textPrimary, margin: 0, fontFamily: 'var(--font-outfit)' }}>
                Active &amp; Recent Broadcasts
              </h2>
              <span style={{ fontSize: '0.75rem', color: theme.textSecondary, fontWeight: 500 }}>
                Lead, Account, Deal &amp; Custom Modules
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {isLoading ? (
                <div style={{ background: theme.glassBg, padding: '2rem', borderRadius: '16px', textAlign: 'center', color: theme.textSecondary }}>Loading broadcasts...</div>
              ) : campaigns.length === 0 ? (
                <div style={{ background: theme.glassBg, padding: '3rem', borderRadius: '16px', border: theme.glassBorder, textAlign: 'center', color: theme.textSecondary }}>
                  No broadcasts launched yet. Click <strong>Create Broadcast</strong> to get started.
                </div>
              ) : (
                campaigns.map((campaign) => {
                  const total = campaign.totalLeads || 0;
                  const success = campaign.successCount || 0;
                  const failed = campaign.failedCount || 0;
                  const successPct = total > 0 ? Math.min(100, (success / total) * 100) : 0;
                  const failPct = total > 0 ? Math.min(100 - successPct, (failed / total) * 100) : 0;

                  return (
                    <div
                      key={campaign.id}
                      onMouseEnter={() => setHoveredCard(campaign.id)}
                      onMouseLeave={() => setHoveredCard(null)}
                      style={{
                        background: theme.glassBg, backdropFilter: 'blur(16px)', borderRadius: '16px', border: theme.glassBorder, padding: '1.5rem',
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1.25rem',
                        boxShadow: theme.glassShadow, transform: hoveredCard === campaign.id ? 'translateY(-2px)' : 'none', transition: 'all 0.2s ease',
                      }}
                    >
                      <div style={{ flex: '1 1 320px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.4rem' }}>
                          <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: theme.textPrimary, margin: 0, fontFamily: 'var(--font-outfit)' }}>{campaign.name}</h3>
                          <span style={{
                            display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.2rem 0.65rem', borderRadius: '9999px', fontSize: '0.7rem', fontWeight: 600,
                            backgroundColor: campaign.status === 'COMPLETED' ? '#ecfdf5' : '#eef2ff',
                            color: campaign.status === 'COMPLETED' ? '#047857' : '#4338ca',
                            border: `1px solid ${campaign.status === 'COMPLETED' ? '#a7f3d0' : '#c7d2fe'}`,
                          }}>
                            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: campaign.status === 'COMPLETED' ? '#10b981' : '#6366f1' }}></span>
                            {campaign.status}
                          </span>
                          {campaign.targetStageId && (
                            <span style={{ padding: '0.15rem 0.5rem', borderRadius: '6px', fontSize: '0.68rem', fontWeight: 600, backgroundColor: '#f1f5f9', color: '#475569', border: '1px solid #e2e8f0' }}>
                              {campaign.targetStageId}
                            </span>
                          )}
                        </div>
                        <p style={{ margin: '0 0 0.65rem 0', fontSize: '0.78rem', color: theme.textSecondary }}>
                          Template: <code style={{ backgroundColor: '#f1f5f9', padding: '0.1rem 0.4rem', borderRadius: '4px', color: '#334155', fontSize: '0.72rem' }}>{campaign.templateBody}</code>
                          {' • '}
                          {new Date(campaign.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </p>
                        <div style={{ width: '100%', maxWidth: '340px', height: '6px', backgroundColor: '#e2e8f0', borderRadius: '9999px', overflow: 'hidden', display: 'flex' }}>
                          <div style={{ width: `${successPct}%`, backgroundColor: '#10b981', height: '100%' }}></div>
                          <div style={{ width: `${failPct}%`, backgroundColor: '#f43f5e', height: '100%' }}></div>
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(60px, 1fr))', gap: '1.25rem', textAlign: 'center' }}>
                        <div>
                          <div style={{ fontSize: '0.68rem', fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase' }}>Target</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: theme.textPrimary, fontFamily: 'var(--font-outfit)', fontVariantNumeric: 'tabular-nums' }}>{total}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.68rem', fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase' }}>Delivered</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#059669', fontFamily: 'var(--font-outfit)', fontVariantNumeric: 'tabular-nums' }}>{success}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.68rem', fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase' }}>Failed</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#e11d48', fontFamily: 'var(--font-outfit)', fontVariantNumeric: 'tabular-nums' }}>{failed}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.68rem', fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase' }}>Cost</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: theme.textPrimary, fontFamily: 'var(--font-outfit)', fontVariantNumeric: 'tabular-nums' }}>₹{Number(campaign.estimatedCost || 0).toFixed(2)}</div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: AUTOMATIONS                                                */}
        {/* ================================================================= */}
        {activeTab === 'automations' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: theme.textPrimary, margin: 0, fontFamily: 'var(--font-outfit)' }}>Organization Automation Rules</h2>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: theme.textSecondary }}>Scheduled digests, external connectors, and CRM event triggers powered by Orbit SDK.</p>
              </div>
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', backgroundColor: 'rgba(255,255,255,0.85)', border: '1px solid #e2e8f0', padding: '0.3rem 0.85rem', borderRadius: '9999px' }}>
                HMAC Tenant-Isolated Execution
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
              {(typeof AUTOMATION_RECIPES !== 'undefined' ? AUTOMATION_RECIPES : []).map((recipe) => {
                const matchedWf = workflows.find((w) => w.name === recipe.title);
                const isOn = Boolean(matchedWf?.isActive);
                const isBusy = togglingRecipeId === recipe.id;
                return (
                  <div key={recipe.id} style={{ background: theme.glassBg, backdropFilter: 'blur(16px)', borderRadius: '16px', border: theme.glassBorder, padding: '1.5rem', boxShadow: theme.glassShadow, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
                      <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'flex-start' }}>
                        <div style={{ width: '40px', height: '40px', borderRadius: '10px', backgroundColor: recipe.bg, color: recipe.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" /></svg>
                        </div>
                        <div>
                          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: theme.textPrimary, fontFamily: 'var(--font-outfit)' }}>{recipe.title}</h3>
                          <p style={{ margin: '0.3rem 0 0 0', fontSize: '0.78rem', color: theme.textSecondary, lineHeight: 1.5 }}>{recipe.description}</p>
                        </div>
                      </div>
                      <button
                        disabled={isBusy}
                        onClick={() => handleToggleRecipe(recipe)}
                        style={{
                          width: '40px', height: '22px', borderRadius: '9999px', border: 'none', cursor: isBusy ? 'wait' : 'pointer', padding: '2px',
                          backgroundColor: isOn ? '#4f46e5' : '#cbd5e1', display: 'flex', alignItems: 'center',
                          justifyContent: isOn ? 'flex-end' : 'flex-start', transition: 'all 0.15s ease', flexShrink: 0, opacity: isBusy ? 0.6 : 1,
                        }}
                      >
                        <span style={{ width: '18px', height: '18px', borderRadius: '50%', backgroundColor: '#ffffff', boxShadow: '0 1px 2px rgba(0,0,0,0.2)' }}></span>
                      </button>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '0.75rem', borderTop: '1px solid rgba(226,232,240,0.7)', fontSize: '0.75rem' }}>
                      <span style={{ color: theme.textSecondary }}>
                        <strong style={{ color: theme.textPrimary }}>{recipe.schedule}</strong> • {recipe.categoryLabel}
                      </span>
                      <a href="/settings?tab=workflows" style={{ color: '#4f46e5', fontWeight: 600, textDecoration: 'none' }}>Configure</a>
                    </div>
                  </div>
                );
              })}
            </div>

            {workflows.length > 0 && (
              <div style={{ background: theme.glassBg, backdropFilter: 'blur(16px)', borderRadius: '16px', border: theme.glassBorder, padding: '1.5rem', boxShadow: theme.glassShadow }}>
                <h3 style={{ margin: '0 0 0.85rem 0', fontSize: '0.95rem', fontWeight: 700, color: theme.textPrimary, fontFamily: 'var(--font-outfit)' }}>
                  Active Orbit Workflow Rules ({workflows.length})
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {workflows.map((wf) => (
                    <div key={wf.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.65rem 0.85rem', backgroundColor: 'rgba(255,255,255,0.85)', borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '0.8rem' }}>
                      <div>
                        <strong style={{ color: theme.textPrimary }}>{wf.name}</strong>
                        <span style={{ marginLeft: '0.6rem', fontSize: '0.72rem', color: theme.textSecondary }}>
                          {wf.moduleType} • {wf.triggerCategory} ({wf.triggerEvent})
                        </span>
                      </div>
                      <span style={{ fontSize: '0.7rem', fontWeight: 600, padding: '0.15rem 0.55rem', borderRadius: '9999px', backgroundColor: wf.isActive ? '#ecfdf5' : '#f1f5f9', color: wf.isActive ? '#047857' : '#64748b' }}>
                        {wf.isActive ? 'Active' : 'Paused'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 3: META TEMPLATES                                             */}
        {/* ================================================================= */}
        {activeTab === 'templates' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: theme.textPrimary, margin: 0, fontFamily: 'var(--font-outfit)' }}>Meta Approved Templates</h2>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: theme.textSecondary }}>Synced directly from your WhatsApp Business Account (WABA).</p>
              </div>
              <button
                onClick={() => syncTemplates()}
                disabled={isSyncingTemplates}
                style={{ padding: '0.5rem 1rem', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', fontSize: '0.78rem', fontWeight: 600, color: '#334155', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.45rem', boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}
              >
                <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                {isSyncingTemplates ? 'Syncing...' : 'Sync from Meta'}
              </button>
            </div>

            {templatesError && (
              <div style={{ padding: '0.85rem 1rem', borderRadius: '12px', backgroundColor: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.8rem' }}>
                {templatesError}
              </div>
            )}

            {templates.length === 0 ? (
              <div style={{ background: theme.glassBg, padding: '2.5rem', borderRadius: '16px', border: theme.glassBorder, textAlign: 'center', color: theme.textSecondary, fontSize: '0.875rem' }}>
                No Meta templates synced yet. Click <strong>Create Template</strong> or <strong>Sync from Meta</strong>.
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
                {templates.map((tpl) => {
                  const isApproved = tpl.status === 'APPROVED';
                  const isRejected = tpl.status === 'REJECTED';

                  return (
                    <div key={tpl.id || tpl.name} style={{ background: theme.glassBg, backdropFilter: 'blur(16px)', borderRadius: '16px', border: theme.glassBorder, padding: '1.25rem', boxShadow: theme.glassShadow, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1rem' }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                          <span style={{
                            display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.15rem 0.55rem', borderRadius: '9999px', fontSize: '0.65rem', fontWeight: 700,
                            backgroundColor: isApproved ? '#ecfdf5' : isRejected ? '#fff1f2' : '#fffbeb',
                            color: isApproved ? '#047857' : isRejected ? '#be123c' : '#b45309',
                            border: `1px solid ${isApproved ? '#a7f3d0' : isRejected ? '#fecdd3' : '#fde68a'}`,
                          }}>
                            <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: isApproved ? '#10b981' : isRejected ? '#f43f5e' : '#f59e0b' }}></span>
                            {tpl.status}
                          </span>
                          <span style={{ fontSize: '0.68rem', fontWeight: 600, color: '#475569', backgroundColor: '#f1f5f9', padding: '0.15rem 0.5rem', borderRadius: '6px' }}>
                            {tpl.category}
                          </span>
                        </div>

                        <h3 style={{ margin: '0 0 0.15rem 0', fontSize: '0.92rem', fontWeight: 700, color: theme.textPrimary, fontFamily: 'var(--font-outfit)' }}>{tpl.name}</h3>
                        <p style={{ margin: '0 0 0.65rem 0', fontSize: '0.7rem', color: '#94a3b8' }}>
                          {tpl.language} • {tpl.variableCount} Variable{tpl.variableCount === 1 ? '' : 's'}
                        </p>

                        <div style={{ padding: '0.75rem', backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '0.78rem', color: '#334155', lineHeight: 1.5 }}>
                          {tpl.bodyText || 'No text body'}
                        </div>
                        {tpl.status === 'REJECTED' && tpl.rejectedReason && tpl.rejectedReason !== 'NONE' && (
                          <div style={{ marginTop: '0.5rem', fontSize: '0.7rem', color: '#be123c' }}>Reason: {tpl.rejectedReason}</div>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', alignItems: 'center' }}>
                        {isApproved && tpl.isActive !== false && (
                          <button
                            onClick={() => openBroadcastWithTemplate(tpl)}
                            style={{ flex: 1, padding: '0.55rem', borderRadius: '10px', border: 'none', backgroundColor: '#eef2ff', color: '#4338ca', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}
                          >
                            Use in Broadcast
                          </button>
                        )}
                        <button
                          type="button"
                          role="switch"
                          aria-checked={tpl.isActive !== false}
                          title={tpl.isActive === false ? 'Mark Active' : 'Mark Inactive'}
                          onClick={async () => {
                            const nextActive = tpl.isActive === false;
                            try {
                              const idToken = await getToken();
                              const res = await fetch('/api/whatsapp/templates', {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
                                body: JSON.stringify({ name: tpl.name, isActive: nextActive })
                              });
                              const data = await res.json();
                              if (res.ok) {
                                toast.success(`Template "${tpl.name}" marked ${nextActive ? 'Active' : 'Inactive'}`);
                                setTemplates(prev => prev.map(t => t.name === tpl.name ? { ...t, isActive: nextActive } : t));
                              } else {
                                toast.error(data.error || 'Failed to update template status');
                              }
                            } catch (err) {
                              toast.error('Failed to update template status');
                            }
                          }}
                          style={{
                            position: 'relative',
                            width: '40px',
                            height: '22px',
                            borderRadius: '999px',
                            border: 'none',
                            backgroundColor: tpl.isActive === false ? '#cbd5e1' : '#10b981',
                            cursor: 'pointer',
                            transition: 'background-color 0.2s ease',
                            padding: 0,
                            flexShrink: 0
                          }}
                        >
                          <span
                            style={{
                              position: 'absolute',
                              top: '3px',
                              left: tpl.isActive === false ? '3px' : '21px',
                              width: '16px',
                              height: '16px',
                              borderRadius: '50%',
                              backgroundColor: '#ffffff',
                              boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
                              transition: 'left 0.2s ease'
                            }}
                          />
                        </button>
                        <button
                          onClick={async () => {
                            if (!confirm(`Delete template "${tpl.name}" from Meta & CRM?`)) return;
                            try {
                              const idToken = await getToken();
                              const res = await fetch(`/api/whatsapp/templates?name=${encodeURIComponent(tpl.name)}`, {
                                method: 'DELETE',
                                headers: { Authorization: `Bearer ${idToken}` }
                              });
                              const data = await res.json();
                              if (res.ok) {
                                toast.success(`Template "${tpl.name}" deleted`);
                                setTemplates(prev => prev.filter(t => t.name !== tpl.name));
                              } else {
                                toast.error(data.error || 'Failed to delete template');
                              }
                            } catch (err) {
                              toast.error('Failed to delete template');
                            }
                          }}
                          style={{ padding: '0.55rem 0.75rem', borderRadius: '10px', border: '1px solid #fecaca', backgroundColor: '#fef2f2', color: '#dc2626', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

      </div>

      {/* =================================================================== */}
      {/* MODAL 1: CREATE BROADCAST                                           */}
      {/* =================================================================== */}
      {showCreateModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.5)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: '1rem' }}>
          <div style={{ background: '#ffffff', padding: '2rem', borderRadius: '20px', maxWidth: '640px', width: '100%', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)', maxHeight: '92vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div>
                <h2 style={{ margin: 0, fontFamily: 'var(--font-outfit)', fontSize: '1.25rem', fontWeight: 700, color: theme.textPrimary }}>Launch WhatsApp Broadcast</h2>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: theme.textSecondary }}>Target Standard or Custom Modules with real-time cost estimation</p>
              </div>
              <button onClick={() => setShowCreateModal(false)} style={{ border: 'none', background: 'transparent', fontSize: '1.1rem', cursor: 'pointer', color: '#64748b' }}>✕</button>
            </div>

            <form onSubmit={handleLaunch} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.8rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>Campaign Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., December VIP Upgrade Drive"
                    style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '10px', border: '1px solid #cbd5e1', outline: 'none' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>Target Module</label>
                  <select
                    value={targetModule}
                    onChange={(e) => handleModuleChange(e.target.value)}
                    style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontWeight: 600, outline: 'none' }}
                  >
                    <option value="Lead">Lead</option>
                    <option value="Account">Account</option>
                    <option value="Deal">Deal</option>
                    {customModules.map((cm) => (
                      <option key={cm.id} value={`custom:${cm.id}`}>Custom: {cm.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Approved Meta Template (Category auto-derived from Meta) */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                  <label style={{ fontWeight: 600, color: '#334155' }}>Approved Meta Template</label>
                  <span style={{
                    padding: '0.15rem 0.55rem', borderRadius: '6px', fontSize: '0.68rem', fontWeight: 600,
                    backgroundColor: derivedCategory === 'UTILITY' ? '#ecfdf5' : '#f5f3ff',
                    color: derivedCategory === 'UTILITY' ? '#047857' : '#6d28d9',
                    border: `1px solid ${derivedCategory === 'UTILITY' ? '#a7f3d0' : '#ddd6fe'}`,
                  }}>
                    {derivedCategory}
                  </span>
                </div>
                {templates.length > 0 ? (
                  <select
                    value={selectedTemplateName}
                    onChange={(e) => {
                      setSelectedTemplateName(e.target.value);
                      setTemplateBody(e.target.value);
                    }}
                    style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontWeight: 500, outline: 'none' }}
                  >
                    {templates
                      .filter((t) => String(t.status || '').toUpperCase() === 'APPROVED' && t.isActive !== false)
                      .map((t) => (
                        <option key={t.id || t.name} value={t.name}>
                          {t.name} ({t.category})
                        </option>
                      ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    value={templateBody}
                    onChange={(e) => setTemplateBody(e.target.value)}
                    placeholder="Enter approved Meta template name (e.g., hello_world)"
                    style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '10px', border: '1px solid #cbd5e1', outline: 'none' }}
                  />
                )}
              </div>

              {/* Variable Mapping when selected Meta template has {{1}}, {{2}} */}
              {activeTemplateObj && activeTemplateObj.variableCount > 0 && (
                <div style={{ padding: '0.85rem', backgroundColor: '#f8fafc', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontWeight: 600, color: '#334155', marginBottom: '0.5rem' }}>
                    Map Template Variables ({activeTemplateObj.variableCount})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {Array.from({ length: activeTemplateObj.variableCount }, (_, idx) => {
                      const varKey = String(idx + 1);
                      const chosen = variableMappings[varKey] || 'name';
                      return (
                        <div key={varKey} style={{ display: 'grid', gridTemplateColumns: '70px 1fr 1fr', gap: '0.5rem', alignItems: 'center' }}>
                          <code style={{ backgroundColor: '#eef2ff', color: '#4338ca', padding: '0.3rem 0.5rem', borderRadius: '6px', textAlign: 'center', fontWeight: 700 }}>{`{{${varKey}}}`}</code>
                          <select
                            value={chosen}
                            onChange={(e) => setVariableMappings((p) => ({ ...p, [varKey]: e.target.value }))}
                            style={{ padding: '0.45rem', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff' }}
                          >
                            {currentVarSources.map((src) => (
                              <option key={src.value} value={src.value}>{src.label}</option>
                            ))}
                          </select>
                          {chosen === 'static' ? (
                            <input
                              type="text"
                              placeholder="Enter static text"
                              value={staticVarValues[varKey] || ''}
                              onChange={(e) => setStaticVarValues((p) => ({ ...p, [varKey]: e.target.value }))}
                              style={{ padding: '0.45rem', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff' }}
                            />
                          ) : (
                            <span style={{ fontSize: '0.72rem', color: '#64748b' }}>Auto-filled per recipient</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {activeTemplateObj?.bodyText && (
                    <div style={{ marginTop: '0.75rem', padding: '0.75rem', borderRadius: '10px', backgroundColor: '#dcfce7', border: '1px solid #86efac' }}>
                      <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#166534', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                        Live WhatsApp Preview
                      </div>
                      <div style={{ fontSize: '0.84rem', color: '#0f172a', whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                        {activeTemplateObj.bodyText.replace(/\{\{(\d+)\}\}/g, (match, num) => {
                          const mapped = variableMappings[num];
                          if (!mapped) return match;
                          if (mapped === 'static') return staticVarValues[num] || match;
                          return `[${mapped}]`;
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Audience Filter Builder */}
              <div style={{ padding: '0.85rem', backgroundColor: '#f8fafc', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                  <span style={{ fontWeight: 600, color: '#334155' }}>Audience Filter</span>
                  <button type="button" onClick={addFilter} style={{ background: 'none', border: 'none', color: '#4f46e5', fontWeight: 600, cursor: 'pointer', fontSize: '0.75rem' }}>
                    + Add Condition
                  </button>
                </div>

                {customFilters.map((filter, idx) => (
                  <div key={filter.id} style={{ display: 'flex', gap: '0.45rem', marginBottom: '0.5rem', alignItems: 'center' }}>
                    {idx > 0 && (
                      <select
                        value={filter.logic}
                        onChange={(e) => updateFilter(filter.id, 'logic', e.target.value)}
                        style={{ padding: '0.45rem', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', width: '68px' }}
                      >
                        <option value="AND">AND</option>
                        <option value="OR">OR</option>
                      </select>
                    )}
                    <select
                      value={filter.field}
                      onChange={(e) => updateFilter(filter.id, 'field', e.target.value)}
                      style={{ flex: 1, padding: '0.45rem', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff' }}
                    >
                      {currentFieldOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                    <select
                      value={filter.operator}
                      onChange={(e) => updateFilter(filter.id, 'operator', e.target.value)}
                      style={{ width: '105px', padding: '0.45rem', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff' }}
                    >
                      <option value="equals">equals</option>
                      <option value="not_equals">not equals</option>
                      <option value="contains">contains</option>
                    </select>
                    {filter.field === 'stageId' && activeStages.length > 0 ? (
                      <select
                        value={filter.value}
                        onChange={(e) => updateFilter(filter.id, 'value', e.target.value)}
                        style={{ flex: 1, padding: '0.45rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff' }}
                      >
                        <option value="">All Stages</option>
                        {activeStages.map((st) => (
                          <option key={st.id} value={st.id}>{st.name}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        placeholder="Value (leave blank for all)"
                        value={filter.value}
                        onChange={(e) => updateFilter(filter.id, 'value', e.target.value)}
                        style={{ flex: 1, padding: '0.45rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff' }}
                      />
                    )}
                    {customFilters.length > 1 && (
                      <button type="button" onClick={() => removeFilter(filter.id)} style={{ border: 'none', background: '#fee2e2', color: '#b91c1c', borderRadius: '6px', padding: '0.35rem 0.55rem', cursor: 'pointer', fontWeight: 700 }}>
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Live Audience & Cost Preview Box */}
              <div style={{ padding: '0.9rem 1rem', borderRadius: '12px', backgroundColor: '#eef2ff', border: '1px solid #c7d2fe', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                <div>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#4338ca' }}>Live Audience Preview</div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0f172a', marginTop: '0.15rem', fontFamily: 'var(--font-outfit)' }}>
                    {isLoadingPreview
                      ? 'Calculating audience...'
                      : previewData
                        ? `${previewData.validCount} Valid Recipients (${previewData.duplicatesRemoved} duplicates, ${previewData.invalidSkipped} invalid skipped)`
                        : 'Select filters to preview'}
                  </div>
                  {previewData && !previewData.hasSufficientBalance && (
                    <div style={{ fontSize: '0.72rem', color: '#be123c', fontWeight: 600, marginTop: '0.2rem' }}>
                      Insufficient wallet balance (Available: ₹{previewData.walletBalance.toFixed(2)})
                    </div>
                  )}
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 500 }}>Estimated Deduction</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#4338ca', fontFamily: 'var(--font-outfit)', fontVariantNumeric: 'tabular-nums' }}>
                    ₹{previewData ? Number(previewData.estimatedCost || 0).toFixed(2) : '0.00'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setShowCreateModal(false)} style={{ padding: '0.65rem 1.2rem', backgroundColor: '#ffffff', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '10px', cursor: 'pointer', fontWeight: 600 }}>
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || (previewData && previewData.validCount === 0)}
                  style={{ padding: '0.65rem 1.4rem', background: theme.accentGradient, color: '#ffffff', border: 'none', borderRadius: '10px', cursor: 'pointer', fontWeight: 600, opacity: isSubmitting ? 0.7 : 1 }}
                >
                  {isSubmitting ? 'Launching...' : 'Launch Broadcast'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 2: CREATE META TEMPLATE                                       */}
      {/* =================================================================== */}
      {showTemplateModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.5)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: '1rem' }}>
          <div style={{ background: '#ffffff', padding: '2rem', borderRadius: '20px', maxWidth: '540px', width: '100%', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div>
                <h2 style={{ margin: 0, fontFamily: 'var(--font-outfit)', fontSize: '1.25rem', fontWeight: 700, color: theme.textPrimary }}>Create Meta WhatsApp Template</h2>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: theme.textSecondary }}>Submits directly to Meta WABA for approval (1–5 mins)</p>
              </div>
              <button onClick={() => setShowTemplateModal(false)} style={{ border: 'none', background: 'transparent', fontSize: '1.1rem', cursor: 'pointer', color: '#64748b' }}>✕</button>
            </div>

            <form onSubmit={handleCreateTemplate} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.8rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>Template Name</label>
                  <input
                    type="text"
                    required
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="e.g., morning_quote_v1"
                    style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontFamily: 'monospace' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>Category &amp; Language</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 85px', gap: '0.4rem' }}>
                    <select value={tplCategory} onChange={(e) => setTplCategory(e.target.value)} style={{ padding: '0.55rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontWeight: 600 }}>
                      <option value="UTILITY">Utility</option>
                      <option value="MARKETING">Marketing</option>
                    </select>
                    <select value={tplLanguage} onChange={(e) => setTplLanguage(e.target.value)} style={{ padding: '0.55rem', borderRadius: '10px', border: '1px solid #cbd5e1' }}>
                      <option value="en_US">en_US</option>
                      <option value="en">en</option>
                      <option value="hi">hi</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                  <label style={{ fontWeight: 600, color: '#334155' }}>Body Text</label>
                  <button type="button" onClick={insertNextVariable} style={{ border: '1px solid #c7d2fe', backgroundColor: '#eef2ff', color: '#4338ca', borderRadius: '6px', padding: '0.2rem 0.55rem', fontSize: '0.7rem', fontWeight: 600, cursor: 'pointer' }}>
                    + Insert Variable ({`{{${tplVarCount + 1}}}`})
                  </button>
                </div>
                <textarea
                  ref={tplBodyRef}
                  rows={3}
                  required
                  value={tplBodyText}
                  onChange={(e) => setTplBodyText(e.target.value)}
                  style={{ width: '100%', padding: '0.65rem 0.75rem', borderRadius: '10px', border: '1px solid #cbd5e1', outline: 'none' }}
                />
              </div>

              {tplVarCount > 0 && (
                <div style={{ padding: '0.75rem', backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '10px' }}>
                  <div style={{ fontWeight: 600, color: '#92400e', marginBottom: '0.45rem' }}>
                    Mandatory Sample Values ({tplVarCount} required by Meta)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.5rem' }}>
                    {Array.from({ length: tplVarCount }, (_, i) => (
                      <input
                        key={i}
                        type="text"
                        required
                        value={tplSampleValues[i] || ''}
                        onChange={(e) => {
                          const next = [...tplSampleValues];
                          next[i] = e.target.value;
                          setTplSampleValues(next);
                        }}
                        placeholder={`{{${i + 1}}} sample`}
                        style={{ padding: '0.45rem 0.6rem', borderRadius: '8px', border: '1px solid #fde68a', backgroundColor: '#ffffff' }}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setShowTemplateModal(false)} style={{ padding: '0.65rem 1.2rem', backgroundColor: '#ffffff', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '10px', cursor: 'pointer', fontWeight: 600 }}>
                  Cancel
                </button>
                <button type="submit" disabled={isSubmittingTpl} style={{ padding: '0.65rem 1.4rem', background: theme.accentGradient, color: '#ffffff', border: 'none', borderRadius: '10px', cursor: 'pointer', fontWeight: 600 }}>
                  {isSubmittingTpl ? 'Submitting...' : 'Submit to Meta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
