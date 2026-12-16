"use client";

import React, { useState, useEffect, useRef } from 'react';

import LeadIntakeForm from '@/components/LeadIntakeForm';

const QUICK_EMOJIS = [
  '😀', '😂', '😊', '🥰', '😍', '😎', '🤔', '😅', '😭', '😡',
  '👋', '👍', '👎', '👏', '🙌', '🙏', '🤝', '💪', '❤️', '🔥',
  '⭐', '💯', '🎉', '🚀', '✅', '❌', '⚡', '💡', '📞', '📧',
  '📅', '⏰', '💰', '🧾', '📦', '🚚', '💼', '🏢'
];


export default function WhatsAppWebClone({ currentUser }) {
  // Check Admin / Manager rights
  const isAdmin = Boolean(
    currentUser?.profile?.name === 'Admin' ||
    currentUser?.role === 'Admin' ||
    currentUser?.profile?.canAccessSettings ||
    currentUser?.isSuperAdmin
  );

  const [conversations, setConversations] = useState([]);
  const [isLoadingChats, setIsLoadingChats] = useState(true);
  const [chatViewMode, setChatViewMode] = useState('all'); // 'all' | 'unread' | 'unassigned' | 'open'
  const [searchQuery, setSearchQuery] = useState('');
  const [activeLeadId, setActiveLeadId] = useState(null);
  const [messageInput, setMessageInput] = useState('');
  const [showContactInfo, setShowContactInfo] = useState(true);
  const [rightTab, setRightTab] = useState('account'); // 'account' | 'deals'
  const [crmContext, setCrmContext] = useState({ account: null, lead: null, deals: [], contacts: [] });
  const [isLoadingContext, setIsLoadingContext] = useState(false);
  const [localChats, setLocalChats] = useState({});
  const [localNotes, setLocalNotes] = useState({});
  const [noteMode, setNoteMode] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [isAddLeadOpen, setIsAddLeadOpen] = useState(false);


  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);


  const [orgUsers, setOrgUsers] = useState([]);
  const [transferTargetId, setTransferTargetId] = useState('');
  const [transferHandoverNote, setTransferHandoverNote] = useState('');
  const [isTransferring, setIsTransferring] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [metaTemplates, setMetaTemplates] = useState([]);
  const [selectedTemplateName, setSelectedTemplateName] = useState('');
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);

  const imageInputRef = useRef(null);
  const docInputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const pendingReadIdsRef = useRef(new Set());

  const markConversationAsRead = async (lead) => {
    if (!lead?.id || !lead?.phone) return;
    pendingReadIdsRef.current.add(lead.id);
    setConversations(prev => prev.map(c => c.id === lead.id ? { ...c, unread: 0 } : c));
    try {
      const { fetchAuthSession } = await import('aws-amplify/auth');
      const { tokens } = await fetchAuthSession();
      await fetch('/api/whatsapp/read', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(tokens ? { Authorization: `Bearer ${tokens.idToken.toString()}` } : {}),
        },
        body: JSON.stringify({ phone: lead.phone }),
      });
    } catch (err) {
      console.error('Failed to mark conversation as read:', err);
    } finally {
      pendingReadIdsRef.current.delete(lead.id);
    }
  };

  useEffect(() => {
    const loadConversations = async () => {
      try {
        const { fetchAuthSession } = await import('aws-amplify/auth');
        const { tokens } = await fetchAuthSession();
        if (!tokens) return;

        const res = await fetch('/api/whatsapp/conversations', {
          headers: { Authorization: `Bearer ${tokens.idToken.toString()}` },
        });
        if (res.ok) {
          const data = await res.json();
          const list = (data.conversations || []).map((c) =>
            pendingReadIdsRef.current.has(c.id) ? { ...c, unread: 0 } : c
          );
          setConversations(list);
          setActiveLeadId(prev => prev || (list[0]?.id ?? null));
        }

        const tplRes = await fetch('/api/whatsapp/templates', {
          headers: { Authorization: `Bearer ${tokens.idToken.toString()}` },
        });
        if (tplRes.ok) {
          const tplData = await tplRes.json();
          const approved = (tplData.templates || [])
            .filter((t) => String(t.status || '').toUpperCase() === 'APPROVED' && t.isActive !== false)
            .map((t) => ({
              name: t.name,
              label: `${t.name} (${t.category})`,
              category: t.category,
              preview: t.bodyText || '',
            }));
          setMetaTemplates(approved);
          if (approved.length > 0) setSelectedTemplateName((prev) => prev || approved[0].name);
        }
      } catch (err) {
        console.error('Failed to load conversations:', err);
      } finally {
        setIsLoadingChats(false);
      }
    };

    loadConversations();
    const interval = setInterval(loadConversations, 5000);
    return () => clearInterval(interval);
  }, []);

  // Filter leads based on toggle view mode (Normal reps always only see assigned)
  const visibleLeads = conversations.filter(lead => {
    // Search query match
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matches = (lead.name || '').toLowerCase().includes(q) || (lead.phone || '').includes(q);
      if (!matches) return false;
    }

    // Role-based visibility + 4 Shared Inbox filters
    if (!isAdmin && !lead.isMyLead) return false;
    if (chatViewMode === 'unread') return (lead.unread || 0) > 0;
    if (chatViewMode === 'unassigned') return !lead.assignedToId;
    if (chatViewMode === 'my_chats') return Boolean(lead.isMyLead);
    return true;
  });

  const activeLead = visibleLeads.find(l => l.id === activeLeadId) || visibleLeads[0];
  const activeChats = activeLead ? (localChats[activeLead.id] || []) : [];

  const isOpen24h = (() => {
    const lastIn = activeLead?.lastInboundAt ? new Date(activeLead.lastInboundAt).getTime() : 0;
    return lastIn ? 24 * 60 * 60 * 1000 - (Date.now() - lastIn) > 0 : false;
  })();

  useEffect(() => {
    if (!activeLead?.id) return;
    const t = setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 100);
    return () => clearTimeout(t);
  }, [activeLead?.id, activeChats.length]);

  // Fetch linked Account, Deals & Contacts for the active chat
  useEffect(() => {
    if (!activeLead?.phone) {
      setCrmContext({ account: null, lead: null, deals: [], contacts: [] });
      return;
    }

    const fetchContext = async () => {
      setIsLoadingContext(true);
      try {
        const { fetchAuthSession } = await import('aws-amplify/auth');
        const { tokens } = await fetchAuthSession();
        if (!tokens) return;

        const params = new URLSearchParams({
          phone: activeLead.phone || '',
          accountId: activeLead.accountId || '',
          leadId: activeLead.leadId || '',
        });

        const res = await fetch(`/api/whatsapp/context?${params.toString()}`, {
          headers: { Authorization: `Bearer ${tokens.idToken.toString()}` },
        });
        if (res.ok) {
          const data = await res.json();
          setCrmContext({
            account: data.account || null,
            lead: data.lead || null,
            deals: data.deals || [],
            contacts: data.contacts || [],
          });
        }
      } catch (err) {
        console.error('Error fetching WhatsApp CRM context:', err);
      } finally {
        setIsLoadingContext(false);
      }
    };

    fetchContext();
  }, [activeLead?.id, activeLead?.phone, activeLead?.accountId, activeLead?.leadId]);



  // Fetch real-time chats from backend
  useEffect(() => {
    if (!activeLead) return;

    const fetchChats = async () => {
      try {
        const res = await fetch(`/api/whatsapp/messages?phone=${activeLead.phone}`);
        if (!res.ok) return;
        const data = await res.json();

        if (data.messages && data.messages.length > 0) {
          const formattedMessages = data.messages.map(m => ({
            id: m.id,
            sender: m.direction === 'inbound' ? 'them' : 'us',
            text: m.body,
            time: new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            dateKey: new Date(m.createdAt).toDateString(),
            rawDate: m.createdAt,
            status: m.status
          }));

          setLocalChats(prev => ({ ...prev, [activeLead.id]: formattedMessages }));
        }
        if (Array.isArray(data.notes)) {
          setLocalNotes(prev => ({ ...prev, [activeLead.id]: data.notes }));
        }
      } catch (error) {
        console.error("Error fetching chats:", error);
      }
    };

    fetchChats();
    const interval = setInterval(fetchChats, 3000);
    return () => clearInterval(interval);
  }, [activeLead?.id, activeLead?.phone]);

  const handleSendMessage = async () => {
    if (!messageInput.trim() || !activeLead) return;

    if (noteMode) {
      try {
        const { fetchAuthSession } = await import('aws-amplify/auth');
        const { tokens } = await fetchAuthSession();
        const res = await fetch('/api/whatsapp/notes', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(tokens ? { Authorization: `Bearer ${tokens.idToken.toString()}` } : {}),
          },
          body: JSON.stringify({ phone: activeLead.phone, body: messageInput.trim() }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.note) {
            setLocalNotes(prev => ({
              ...prev,
              [activeLead.id]: [...(prev[activeLead.id] || []), data.note],
            }));
            setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
          }
          setMessageInput('');
        }
      } catch (err) {
        console.error('Failed to add internal note:', err);
      }
      return;
    }

    const now = new Date();
    const newMsg = {
      id: Date.now().toString(),
      sender: 'us',
      text: messageInput,
      rawDate: now.toISOString(),
      dateKey: now.toDateString(),
      time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'sent'
    };

    setLocalChats(prev => ({
      ...prev,
      [activeLead.id]: [...(prev[activeLead.id] || []), newMsg]
    }));

    const sentMessage = messageInput;
    setMessageInput('');

    try {
      const { fetchAuthSession } = await import('aws-amplify/auth');
      const { tokens } = await fetchAuthSession();
      const headers = { 'Content-Type': 'application/json' };
      if (tokens) {
        headers['Authorization'] = `Bearer ${tokens.idToken.toString()}`;
      }

      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to: activeLead.phone,
          type: 'text',
          textBody: sentMessage
        }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        alert("Failed to send: " + (errorData.error || "Unknown Error"));
      }
    } catch (error) {
      console.error(error);
      alert("Error sending message");
    }
  };

  const handleFileUpload = async (file, mediaType) => {
    if (!file || !activeLead) return;
    setShowAttachMenu(false);
    setIsUploadingMedia(true);

    try {
      const { fetchAuthSession } = await import('aws-amplify/auth');
      const { tokens } = await fetchAuthSession();
      if (!tokens) throw new Error('Not authenticated');
      const idToken = tokens.idToken.toString();

      // 1. Get S3 Presigned URL
      const presignRes = await fetch(
        `/api/upload-url?file=${encodeURIComponent(file.name)}&fileType=${encodeURIComponent(file.type || 'application/octet-stream')}&folder=whatsapp`
      );
      if (!presignRes.ok) throw new Error('Failed to get upload URL');
      const { uploadUrl, fileUrl } = await presignRes.json();

      // 2. Upload file directly to S3
      const uploadRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      if (!uploadRes.ok) throw new Error('S3 upload failed');

      // 3. Send via WhatsApp Cloud API
      const sendRes = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          to: activeLead.phone,
          type: mediaType,
          mediaUrl: fileUrl,
          fileName: file.name,
        }),
      });

      if (!sendRes.ok) {
        const errData = await sendRes.json();
        throw new Error(errData.error || 'Failed to send media');
      }

      setLocalChats((prev) => ({
        ...prev,
        [activeLead.id]: [
          ...(prev[activeLead.id] || []),
          {
            id: Date.now().toString(),
            sender: 'us',
            text: mediaType === 'image' ? `[Image: ${file.name}]` : `[Document: ${file.name}]`,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            status: 'sent',
          },
        ],
      }));
    } catch (error) {
      console.error('Media upload/send error:', error);
      alert('Failed to send attachment: ' + error.message);
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const handleSendTemplate = async () => {
    if (!activeLead) return;
    const tpl = metaTemplates.find((t) => t.name === selectedTemplateName) || metaTemplates[0];
    if (!tpl) return;

    try {
      const { fetchAuthSession } = await import('aws-amplify/auth');
      const { tokens } = await fetchAuthSession();
      if (!tokens) throw new Error('Not authenticated');

      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${tokens.idToken.toString()}`,
        },
        body: JSON.stringify({
          to: activeLead.phone,
          type: 'template',
          templateName: tpl.name,
          category: tpl.category,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send template');

      setLocalChats((prev) => ({
        ...prev,
        [activeLead.id]: [
          ...(prev[activeLead.id] || []),
          {
            id: Date.now().toString(),
            sender: 'us',
            text: `[Template: ${tpl.name}]`,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            status: 'sent',
          },
        ],
      }));
      setShowTemplateModal(false);
    } catch (error) {
      console.error('Template send error:', error);
      alert('Failed to send template: ' + error.message);
    }
  };

  return (
    <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', height: '100vh', backgroundColor: '#d1d7db', overflow: 'hidden', width: '100%', fontFamily: '"Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif' }}>

      {/* WhatsApp Web Classic Green Strip */}

      {/* Main WhatsApp Window */}
      <main style={{ position: 'relative', zIndex: 1, display: 'flex', margin: '0 auto', width: '100%', maxWidth: '1600px', height: '100vh', backgroundColor: '#ffffff', boxShadow: '0 6px 18px rgba(11,20,26,.05)' }}>

        {/* LEFT PANE (Chats List) */}
        <div style={{ width: '30%', minWidth: '350px', maxWidth: '400px', borderRight: '1px solid #e9edef', display: 'flex', flexDirection: 'column', backgroundColor: '#ffffff' }}>

          {/* Header */}
          <header style={{ height: '59px', backgroundColor: '#f0f2f5', padding: '10px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, borderBottom: '1px solid #e9edef' }}>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.01em' }}>
              WhatsApp
            </h2>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 12px', borderRadius: '999px', backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', color: '#047857', fontSize: '12px', fontWeight: 600 }}>
              <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#10b981' }} />
              Connected
            </span>
          </header>

          {/* ADMIN-ONLY VISIBILITY TOGGLE BAR */}
          {isAdmin && (
            <div style={{
              display: 'flex',
              padding: '8px 12px',
              gap: '6px',
              backgroundColor: '#f8fafc',
              borderBottom: '1px solid #e9edef'
            }}>
              {[
                { key: 'all', label: 'All' },
                { key: 'unread', label: 'Unread' },
                { key: 'unassigned', label: 'Unassigned' },
                { key: 'my_chats', label: 'My Chats' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setChatViewMode(tab.key)}
                  style={{
                    flex: 1,
                    padding: '6px 8px',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    borderRadius: '20px',
                    border: 'none',
                    backgroundColor: chatViewMode === tab.key ? '#00a884' : 'transparent',
                    color: chatViewMode === tab.key ? '#ffffff' : '#64748b',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {/* Search Bar */}
          <div style={{ padding: '7px 12px', borderBottom: '1px solid #f2f2f2', display: 'flex', alignItems: 'center', backgroundColor: '#ffffff', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', backgroundColor: '#f0f2f5', borderRadius: '8px', padding: '0 12px', width: '100%', height: '35px' }}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="#54656f"><path d="M15.009 13.805h-.636l-.22-.219a5.184 5.184 0 001.256-3.386 5.207 5.207 0 10-5.207 5.208 5.183 5.183 0 003.385-1.255l.221.22v.635l4.004 3.999 1.194-1.195-3.997-4.007zm-4.808 0a3.605 3.605 0 110-7.21 3.605 3.605 0 010 7.21z"></path></svg>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search or start new chat"
                style={{ border: 'none', backgroundColor: 'transparent', outline: 'none', marginLeft: '15px', width: '100%', fontSize: '14px', color: '#111b21' }}
              />
            </div>
          </div>

          {/* Chat List */}
          <div style={{ overflowY: 'auto', flex: 1, backgroundColor: '#ffffff' }}>
            {visibleLeads.length === 0 ? (
              <div style={{ padding: '2rem 1rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.88rem' }}>
                No active conversations found.
              </div>
            ) : (
              visibleLeads.map((lead, idx) => (
                <div
                  key={lead.id}
                  onClick={() => {
                    setActiveLeadId(lead.id);
                    if (lead.unread > 0) {
                      markConversationAsRead(lead);
                    }
                  }}
                  style={{
                    display: 'flex', alignItems: 'center', padding: '0 12px 0 13px', height: '72px', cursor: 'pointer',
                    backgroundColor: activeLead?.id === lead.id ? '#f0f2f5' : '#ffffff',
                    transition: 'background-color 0.15s ease'
                  }}
                  onMouseEnter={(e) => { if (activeLead?.id !== lead.id) e.currentTarget.style.backgroundColor = '#f5f6f6' }}
                  onMouseLeave={(e) => { if (activeLead?.id !== lead.id) e.currentTarget.style.backgroundColor = '#ffffff' }}
                >
                  <div style={{ width: '49px', height: '49px', borderRadius: '50%', overflow: 'hidden', marginRight: '15px', flexShrink: 0 }}>
                    <img src={`https://ui-avatars.com/api/?name=${lead.name.replace(' ', '+')}&background=random`} alt="Avatar" style={{ width: '100%', height: '100%' }} />
                  </div>
                  <div style={{ flex: 1, borderBottom: (idx === visibleLeads.length - 1) ? 'none' : '1px solid #f2f2f2', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <h4 style={{ margin: 0, fontSize: '16px', fontWeight: 500, color: '#111b21' }}>{lead.name}</h4>
                      <span style={{ fontSize: '12px', color: lead.unread > 0 ? '#00a884' : '#667781' }}>
                        {lead.lastMsgTime ? new Date(lead.lastMsgTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
                      <p style={{ margin: 0, fontSize: '13px', color: '#667781', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '180px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {lead.lastMsgDirection === 'outbound' && (
                          <svg viewBox="0 0 16 11" width="14" height="10" fill="none" stroke={lead.lastMsgStatus === 'read' ? '#53bdeb' : '#667781'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                            <path d="M1 5.5L4.5 9L11 2" />
                            <path d="M5 5.5L8.5 9L15 2" />
                          </svg>
                        )}
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{lead.lastMsg}</span>
                      </p>
                      {lead.unread > 0 && (
                        <span style={{ backgroundColor: '#00a884', color: '#ffffff', fontSize: '12px', padding: '0 6px', borderRadius: '10px', minWidth: '20px', textAlign: 'center', fontWeight: 500 }}>{lead.unread}</span>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* RIGHT PANE (Chat Canvas) */}
        {activeLead ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', backgroundColor: '#efeae2', backgroundImage: 'linear-gradient(rgba(239, 234, 226, 0.55), rgba(239, 234, 226, 0.55)), url("/wa-doodle-light.png")', backgroundSize: '400px auto', backgroundRepeat: 'repeat' }}>

            {/* Chat Header */}
            <header style={{ minHeight: '59px', height: 'auto', backgroundColor: '#f0f2f5', padding: '8px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', borderBottom: '1px solid #e9edef', zIndex: 10 }}>
              <div
                style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', minWidth: 0 }}
                onClick={() => setShowContactInfo(!showContactInfo)}
              >
                <div style={{ width: '40px', height: '40px', borderRadius: '50%', overflow: 'hidden', marginRight: '15px' }}>
                  <img src={`https://ui-avatars.com/api/?name=${activeLead.name.replace(' ', '+')}&background=random`} alt="Active Contact" style={{ width: '100%', height: '100%' }} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 500, color: '#111b21' }}>{activeLead.name}</h3>
                  <span style={{ fontSize: '13px', color: '#667781' }}>{activeLead.phone}</span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', color: '#54656f', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {(() => {
                  const lastIn = activeLead.lastInboundAt ? new Date(activeLead.lastInboundAt).getTime() : 0;
                  const diffMs = lastIn ? 24 * 60 * 60 * 1000 - (nowMs - lastIn) : -1;
                  const isOpen24h = diffMs > 0;
                  const hrs = isOpen24h ? Math.floor(diffMs / 3600000) : 0;
                  const mins = isOpen24h ? Math.floor((diffMs % 3600000) / 60000) : 0;
                  const secs = isOpen24h ? Math.floor((diffMs % 60000) / 1000) : 0;
                  return (
                    <span
                      title="Meta 24-hour customer service window"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        fontSize: '11.5px',
                        fontWeight: 500,
                        color: isOpen24h ? '#047857' : '#b91c1c',
                        padding: '2px 6px',
                      }}
                    >
                      <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: isOpen24h ? '#10b981' : '#ef4444' }} />
                      {isOpen24h ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}` : '24h Expired'}
                    </span>
                  );
                })()}
                {activeLead.assignedToName && (
                  <span style={{ fontSize: '11.5px', fontWeight: 500, color: '#475569', padding: '2px 6px' }}>
                    Owner: <strong style={{ color: '#0f172a', fontWeight: 600 }}>{activeLead.assignedToName}</strong>
                  </span>
                )}
                <button
                  onClick={async () => {
                    setShowTransferModal(true);
                    if (orgUsers.length === 0) {
                      try {
                        const { fetchAuthSession } = await import('aws-amplify/auth');
                        const { tokens } = await fetchAuthSession();
                        if (!tokens) return;
                        const res = await fetch('/api/users', {
                          headers: { Authorization: `Bearer ${tokens.idToken.toString()}` },
                        });
                        if (res.ok) {
                          const uData = await res.json();
                          setOrgUsers(Array.isArray(uData) ? uData : uData.users || []);
                        }
                      } catch { }
                    }
                  }}
                  style={{
                    border: '1px solid #c7d2fe',
                    cursor: 'pointer',
                    color: '#4338ca',
                    fontSize: '12px',
                    fontWeight: 600,
                    padding: '6px 12px',
                    borderRadius: '8px',
                    backgroundColor: '#eef2ff'
                  }}
                >
                  Transfer
                </button>
                <button
                  onClick={() => setShowTemplateModal(true)}
                  style={{
                    border: '1px solid #6ee7b7',
                    cursor: 'pointer',
                    color: '#047857',
                    fontSize: '12px',
                    fontWeight: 600,
                    padding: '6px 12px',
                    borderRadius: '8px',
                    backgroundColor: '#ecfdf5'
                  }}
                >
                  Send Template
                </button>
                <button
                  onClick={() => setShowContactInfo(!showContactInfo)}
                  style={{
                    border: '1px solid #d1d5db',
                    cursor: 'pointer',
                    color: showContactInfo ? '#00a884' : '#54656f',
                    fontSize: '12px',
                    fontWeight: 600,
                    padding: '6px 12px',
                    borderRadius: '8px',
                    backgroundColor: showContactInfo ? '#ecfdf5' : '#ffffff'
                  }}
                >
                  {showContactInfo ? 'Hide Account Info' : 'Show Account Info'}
                </button>
              </div>
            </header>

            {/* Messages Scroll Area */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '20px 5%' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {(() => {
                  const noteItems = (localNotes[activeLead.id] || []).map((n) => ({
                    ...n,
                    _isNote: true,
                    rawDate: n.createdAt,
                    dateKey: new Date(n.createdAt).toDateString(),
                    time: new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  }));
                  const timeline = [...activeChats, ...noteItems].sort(
                    (a, b) => new Date(a.rawDate || 0).getTime() - new Date(b.rawDate || 0).getTime()
                  );
                  return timeline.map((item, idx) => {
                    const showDate = idx === 0 || (item.dateKey && item.dateKey !== timeline[idx - 1]?.dateKey);
                    let dateLabel = '';
                    if (showDate && item.rawDate) {
                      const d = new Date(item.rawDate);
                      const todayStr = new Date().toDateString();
                      const yestStr = new Date(Date.now() - 86400000).toDateString();
                      if (item.dateKey === todayStr) dateLabel = 'Today';
                      else if (item.dateKey === yestStr) dateLabel = 'Yesterday';
                      else dateLabel = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
                    }
                    return (
                      <React.Fragment key={item.id}>
                        {showDate && dateLabel && (
                          <div style={{ alignSelf: 'center', margin: '6px 0', padding: '4px 12px', borderRadius: '8px', backgroundColor: '#ffffff', boxShadow: '0 1px 0.5px rgba(11,20,26,.13)', fontSize: '12px', fontWeight: 500, color: '#54656f' }}>
                            {dateLabel}
                          </div>
                        )}
                        {item._isNote ? (
                          <div
                            style={{
                              alignSelf: item.type === 'SYSTEM' ? 'center' : 'flex-end',
                              backgroundColor: item.type === 'SYSTEM' ? '#f1f5f9' : '#fef9c3',
                              border: `1px solid ${item.type === 'SYSTEM' ? '#cbd5e1' : '#fde047'}`,
                              padding: item.type === 'SYSTEM' ? '4px 12px' : '7px 10px 5px 10px',
                              borderRadius: item.type === 'SYSTEM' ? '999px' : '8px',
                              maxWidth: item.type === 'SYSTEM' ? '85%' : '65%',
                              fontSize: item.type === 'SYSTEM' ? '11.5px' : '13px',
                              color: item.type === 'SYSTEM' ? '#475569' : '#713f12',
                            }}
                          >
                            {item.type !== 'SYSTEM' && (
                              <div style={{ fontSize: '10.5px', fontWeight: 700, marginBottom: '2px', color: '#a16207' }}>
                                Internal Note • {item.authorName || 'Team'}
                              </div>
                            )}
                            <div>{item.body}</div>
                            {item.type !== 'SYSTEM' && (
                              <div style={{ textAlign: 'right', fontSize: '10px', color: '#a16207', marginTop: '2px' }}>
                                {item.time}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div
                            style={{
                              alignSelf: item.sender === 'us' ? 'flex-end' : 'flex-start',
                              backgroundColor: item.sender === 'us' ? '#d9fdd3' : '#ffffff',
                              padding: '6px 9px 5px 10px',
                              borderRadius: '8px',
                              boxShadow: '0 1px 0.5px rgba(11,20,26,.13)',
                              maxWidth: '65%',
                              minWidth: '80px',
                            }}
                          >
                            <div style={{ fontSize: '14.2px', color: '#111b21', wordBreak: 'break-word', lineHeight: '19px' }}>
                              {item.text}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px', marginTop: '2px' }}>
                              <span style={{ fontSize: '10.5px', color: '#667781' }}>{item.time}</span>
                              {item.sender === 'us' && (
                                <svg viewBox="0 0 16 11" width="15" height="11" fill="none" stroke={item.status === 'read' ? '#53bdeb' : '#667781'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M1 5.5L4.5 9L11 2" />
                                  <path d="M5 5.5L8.5 9L15 2" />
                                </svg>
                              )}
                            </div>
                          </div>
                        )}
                      </React.Fragment>
                    );
                  });
                })()}
                <div ref={messagesEndRef} />
              </div>
            </div>

            {/* Input Bar with Emoji Picker & Attachment Clip */}
            <footer style={{ position: 'relative', height: '62px', backgroundColor: '#f0f2f5', padding: '5px 16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              {/* Hidden File Inputs */}
              <input
                ref={docInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file, 'document');
                  e.target.value = '';
                }}
              />
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file, 'image');
                  e.target.value = '';
                }}
              />

              {/* Floating Emoji Picker */}
              {showEmojiPicker && (
                <div style={{ position: 'absolute', bottom: '68px', left: '16px', backgroundColor: '#ffffff', borderRadius: '14px', boxShadow: '0 10px 25px rgba(0,0,0,0.15)', border: '1px solid #e5e7eb', padding: '12px', zIndex: 30, width: '240px' }}>
                  <div style={{ fontSize: '10px', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '8px' }}>Emojis</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '8px', textAlign: 'center', fontSize: '18px' }}>
                    {QUICK_EMOJIS.map((emoji) => (
                      <span
                        key={emoji}
                        onClick={() => setMessageInput((prev) => prev + emoji)}
                        style={{ cursor: 'pointer', padding: '2px' }}
                      >
                        {emoji}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Floating Attachment Menu */}
              {showAttachMenu && (
                <div style={{ position: 'absolute', bottom: '68px', left: '54px', backgroundColor: '#ffffff', borderRadius: '14px', boxShadow: '0 10px 25px rgba(0,0,0,0.15)', border: '1px solid #e5e7eb', padding: '8px', zIndex: 30, width: '200px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <button
                    onClick={() => docInputRef.current?.click()}
                    style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 10px', border: 'none', background: 'transparent', borderRadius: '8px', cursor: 'pointer', fontSize: '12px', fontWeight: 600, color: '#334155', textAlign: 'left' }}
                  >
                    <span>📄</span> Document / PDF
                  </button>
                  <button
                    onClick={() => imageInputRef.current?.click()}
                    style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 10px', border: 'none', background: 'transparent', borderRadius: '8px', cursor: 'pointer', fontSize: '12px', fontWeight: 600, color: '#334155', textAlign: 'left' }}
                  >
                    <span>🖼️</span> Photos
                  </button>
                  <button
                    onClick={() => { setShowAttachMenu(false); setShowTemplateModal(true); }}
                    style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 10px', border: 'none', background: 'transparent', borderRadius: '8px', cursor: 'pointer', fontSize: '12px', fontWeight: 600, color: '#047857', textAlign: 'left' }}
                  >
                    <span>📋</span> Meta Template
                  </button>
                </div>
              )}

              {/* Emoji Button */}
              <button
                onClick={() => { setShowAttachMenu(false); setShowEmojiPicker((p) => !p); }}
                title="Emojis"
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#54656f', padding: '8px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><path d="M8 14s1.5 2 4 2 4-2 4-2" /><line x1="9" y1="9" x2="9.01" y2="9" /><line x1="15" y1="9" x2="15.01" y2="9" /></svg>
              </button>

              <button
                type="button"
                onClick={() => setNoteMode((p) => !p)}
                title="Toggle Internal Team Note (not sent to customer)"
                style={{
                  border: `1px solid ${noteMode ? '#f59e0b' : '#cbd5e1'}`,
                  backgroundColor: noteMode ? '#fef3c7' : '#ffffff',
                  color: noteMode ? '#b45309' : '#475569',
                  borderRadius: '8px',
                  padding: '6px 10px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {noteMode ? 'Note ✕' : '📝 Note'}
              </button>

              {!isOpen24h && !noteMode ? (
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#fef2f2', padding: '7px 12px', borderRadius: '8px', border: '1px solid #fecaca', gap: '8px' }}>
                  <span style={{ fontSize: '12.5px', color: '#991b1b', fontWeight: 500 }}>
                    24h window expired. Send a Meta Template to re-initiate chat.
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTemplateModal(true)}
                    style={{ padding: '6px 12px', borderRadius: '6px', border: 'none', backgroundColor: '#00a884', color: '#ffffff', fontSize: '12px', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}
                  >
                    Send Template
                  </button>
                </div>
              ) : (
                <>
                  <input
                    type="text"
                    placeholder={noteMode ? 'Write internal team note (not sent to customer)...' : 'Type a message'}
                    value={messageInput}
                    onChange={(e) => setMessageInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleSendMessage() }}
                    style={{ flex: 1, height: '42px', border: noteMode ? '1px solid #f59e0b' : 'none', backgroundColor: noteMode ? '#fffbeb' : '#ffffff', borderRadius: '8px', padding: '9px 12px', fontSize: '15px', color: '#111b21', outline: 'none' }}
                  />
                  <button
                    onClick={handleSendMessage}
                    style={{ backgroundColor: noteMode ? '#d97706' : '#00a884', border: 'none', width: '42px', height: '42px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#ffffff' }}
                  >
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M1.101 21.757L23.8 12.028 1.101 2.3l.011 7.912 13.623 1.816-13.623 1.817-.011 7.912z"></path></svg>
                  </button>
                </>
              )}
            </footer>

          </div>
        ) : (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f0f2f5', color: '#64748b' }}>
            Select a conversation to start messaging
          </div>
        )}

        {/* RIGHT PANEL: 2-TAB ACCOUNT DETAILS & DEALS + CONTACTS */}
        {showContactInfo && activeLead && (() => {
          const acc = crmContext.account;
          const leadInfo = crmContext.lead;
          const deals = crmContext.deals || [];
          const contacts = crmContext.contacts || [];
          const totalPipeline = deals.reduce((sum, d) => sum + (Number(d.dealValue) || 0), 0);

          const formatINR = (val) => {
            if (val === null || val === undefined || val === '') return '—';
            return '₹' + Number(val).toLocaleString('en-IN');
          };

          return (
            <aside style={{ width: '380px', flexShrink: 0, backgroundColor: '#ffffff', borderLeft: '1px solid #e9edef', display: 'flex', flexDirection: 'column', height: '100%' }}>
              {/* 2-Tab Header */}
              <div style={{ height: '54px', borderBottom: '1px solid #e5e7eb', backgroundColor: '#f8fafc', display: 'flex', alignItems: 'center', padding: '0 12px', gap: '6px', flexShrink: 0 }}>
                <button
                  onClick={() => setRightTab('account')}
                  style={{
                    flex: 1, padding: '10px 6px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', border: 'none', background: 'transparent',
                    color: rightTab === 'account' ? '#00a884' : '#64748b',
                    borderBottom: rightTab === 'account' ? '2px solid #00a884' : '2px solid transparent'
                  }}
                >
                  Account Details
                </button>
                <button
                  onClick={() => setRightTab('deals')}
                  style={{
                    flex: 1, padding: '10px 6px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', border: 'none', background: 'transparent',
                    color: rightTab === 'deals' ? '#00a884' : '#64748b',
                    borderBottom: rightTab === 'deals' ? '2px solid #00a884' : '2px solid transparent'
                  }}
                >
                  Deals &amp; Contacts ({deals.length})
                </button>
                <button
                  onClick={() => setShowContactInfo(false)}
                  title="Close Panel"
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b', fontSize: '14px', padding: '6px' }}
                >
                  ✕
                </button>
              </div>

              {/* Panel Body */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '16px', fontSize: '12px' }}>
                {isLoadingContext ? (
                  <div style={{ textAlign: 'center', padding: '32px 12px', color: '#94a3b8' }}>
                    Loading Account 360°...
                  </div>
                ) : rightTab === 'account' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    {/* Account Identity Card */}
                    <div style={{ background: 'linear-gradient(135deg, #0f172a, #1e293b)', color: '#ffffff', borderRadius: '12px', padding: '16px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <div>
                          <span style={{ fontSize: '10px', color: '#34d399', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block' }}>
                            {acc ? 'Account Name' : 'Lead / Contact'}
                          </span>
                          <h3 style={{ margin: '2px 0 4px 0', fontSize: '15px', fontWeight: 700 }}>
                            {acc?.accountName || activeLead.companyName || activeLead.name}
                          </h3>
                          <p style={{ margin: 0, fontSize: '11px', color: '#cbd5e1' }}>
                            Industry: <strong style={{ color: '#ffffff' }}>{acc?.industry || 'Not specified'}</strong>
                          </p>
                        </div>
                        <span style={{ padding: '2px 8px', backgroundColor: 'rgba(16, 185, 129, 0.2)', color: '#34d399', border: '1px solid rgba(16, 185, 129, 0.4)', borderRadius: '6px', fontSize: '10px', fontWeight: 700 }}>
                          {acc?.status || activeLead.stage || 'Active'}
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '12px', paddingTop: '12px', borderTop: '1px solid rgba(148, 163, 184, 0.25)', fontSize: '11px' }}>
                        <div>
                          <span style={{ fontSize: '10px', color: '#94a3b8', display: 'block' }}>Owner</span>
                          <span style={{ fontWeight: 700, color: '#e2e8f0' }}>{acc?.owner || leadInfo?.owner || activeLead.owner || 'Unassigned'}</span>
                        </div>
                        <div>
                          <span style={{ fontSize: '10px', color: '#94a3b8', display: 'block' }}>Stage</span>
                          <span style={{ fontWeight: 700, color: '#34d399' }}>{acc?.stage?.name || leadInfo?.stage?.name || activeLead.stage || '—'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Metrics Row: annualRevenue & teamSize */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                      <div style={{ padding: '12px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
                        <span style={{ fontSize: '10px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', display: 'block' }}>Annual Revenue</span>
                        <span style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a' }}>{formatINR(acc?.annualRevenue)}</span>
                      </div>
                      <div style={{ padding: '12px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
                        <span style={{ fontSize: '10px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', display: 'block' }}>Team Size</span>
                        <span style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a' }}>
                          {acc?.teamSize ? `${acc.teamSize} Employees` : '—'}
                        </span>
                      </div>
                    </div>

                    {!activeLead.isInCrm && (
                      <button
                        type="button"
                        onClick={() => setIsAddLeadOpen(true)}
                        style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: 'none', backgroundColor: '#4f46e5', color: '#ffffff', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer' }}
                      >
                        + Add as Lead
                      </button>
                    )}

                    {/* Primary Contact Info */}
                    <div style={{ padding: '14px', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <h4 style={{ margin: 0, fontSize: '12px', fontWeight: 700, color: '#0f172a' }}>Primary Contact Info</h4>

                      <div>
                        <span style={{ fontSize: '10px', color: '#94a3b8', display: 'block' }}>Key Contact Person</span>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
                          <span style={{ fontWeight: 700, color: '#1e293b' }}>{acc?.contactPerson || activeLead.name}</span>
                          <span style={{ fontSize: '9px', backgroundColor: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>In WhatsApp</span>
                        </div>
                      </div>

                      <div>
                        <span style={{ fontSize: '10px', color: '#94a3b8', display: 'block' }}>Phone</span>
                        <span style={{ fontWeight: 600, color: '#1e293b' }}>{acc?.primaryContact || activeLead.phone}</span>
                      </div>

                      <div>
                        <span style={{ fontSize: '10px', color: '#94a3b8', display: 'block' }}>Email</span>
                        <span style={{ fontWeight: 600, color: '#2563eb' }}>{acc?.email || leadInfo?.email || '—'}</span>
                      </div>

                      <div>
                        <span style={{ fontSize: '10px', color: '#94a3b8', display: 'block' }}>Website</span>
                        {acc?.website ? (
                          <a href={acc.website.startsWith('http') ? acc.website : `https://${acc.website}`} target="_blank" rel="noreferrer" style={{ fontWeight: 600, color: '#2563eb', textDecoration: 'none' }}>
                            {acc.website} ↗
                          </a>
                        ) : (
                          <span style={{ color: '#64748b' }}>—</span>
                        )}
                      </div>

                      <div style={{ paddingTop: '8px', borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                        <span style={{ color: '#64748b' }}>Last Activity:</span>
                        <span style={{ fontWeight: 600, color: '#1e293b' }}>
                          {(acc?.lastActivityDate || leadInfo?.lastActivityDate)
                            ? new Date(acc?.lastActivityDate || leadInfo?.lastActivityDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                            : '—'}
                        </span>
                      </div>
                    </div>

                    {/* Parent Account */}
                    {acc?.parentAccount && (
                      <div style={{ padding: '12px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <span style={{ fontSize: '10px', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600, display: 'block' }}>Parent Company</span>
                          <span style={{ fontWeight: 700, color: '#1e293b' }}>{acc.parentAccount}</span>
                        </div>
                        <span style={{ fontSize: '10px', backgroundColor: '#f5f3ff', color: '#6d28d9', padding: '2px 8px', borderRadius: '6px', fontWeight: 700, border: '1px solid #ddd6fe' }}>Parent</span>
                      </div>
                    )}
                  </div>
                ) : (
                  /* TAB 2: DEALS & CONTACTS TOGETHER */
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                    {/* Section 1: Active Deals */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <span style={{ fontWeight: 700, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                          Active Deals ({deals.length})
                        </span>
                      </div>

                      {deals.length === 0 ? (
                        <div style={{ padding: '12px', backgroundColor: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '10px', color: '#64748b', textAlign: 'center' }}>
                          No deals linked yet.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          {deals.map((deal) => (
                            <div key={deal.id} style={{ padding: '12px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                                <div>
                                  <div style={{ fontWeight: 700, color: '#0f172a' }}>{deal.dealName || 'Untitled Deal'}</div>
                                  <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>Owner: {deal.owner || 'Unassigned'}</div>
                                </div>
                                <span style={{ padding: '2px 8px', backgroundColor: '#f3e8ff', color: '#6b21a8', borderRadius: '6px', fontSize: '10px', fontWeight: 700 }}>
                                  {deal.stage?.name || 'Open'}
                                </span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px', paddingTop: '8px', borderTop: '1px solid #e2e8f0' }}>
                                <span style={{ fontWeight: 700, fontSize: '13px', color: '#0f172a' }}>{formatINR(deal.dealValue)}</span>
                                {deal.probability !== null && deal.probability !== undefined && (
                                  <span style={{ fontSize: '11px', fontWeight: 600, color: '#047857' }}>{deal.probability}% Probability</span>
                                )}
                              </div>
                            </div>
                          ))}

                          <div style={{ padding: '10px 12px', backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontWeight: 600, color: '#065f46' }}>Total Deals Pipeline:</span>
                            <span style={{ fontWeight: 700, fontSize: '13px', color: '#047857' }}>{formatINR(totalPipeline)}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Section 2: Company Contacts & Persons (Directly Underneath Deals) */}
                    <div style={{ paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <span style={{ fontWeight: 700, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                          Company Contacts ({contacts.length})
                        </span>
                      </div>

                      {contacts.length === 0 ? (
                        <div style={{ padding: '12px', backgroundColor: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '10px', color: '#64748b', textAlign: 'center' }}>
                          No other company contacts linked.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          {contacts.map((c) => {
                            const cName = c.fullName || [c.firstName, c.lastName].filter(Boolean).join(' ').trim() || c.phone || 'Contact';
                            const isCurrentChat = activeLead.leadId === c.id || (c.phone && activeLead.phone?.endsWith(c.phone.slice(-10)));
                            return (
                              <div
                                key={c.id}
                                style={{
                                  padding: '10px 12px',
                                  backgroundColor: isCurrentChat ? '#ecfdf5' : '#f8fafc',
                                  border: isCurrentChat ? '1px solid #6ee7b7' : '1px solid #e2e8f0',
                                  borderRadius: '10px',
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: '8px'
                                }}
                              >
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <span style={{ truncate: true }}>{cName}</span>
                                    {isCurrentChat && (
                                      <span style={{ fontSize: '9px', backgroundColor: '#00a884', color: '#ffffff', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>
                                        Active Chat
                                      </span>
                                    )}
                                  </div>
                                  <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>
                                    {c.phone || c.email || 'No contact info'}
                                  </div>
                                </div>
                                {!isCurrentChat && c.phone && (
                                  <button
                                    onClick={() => {
                                      const found = conversations.find((conv) => conv.leadId === c.id);
                                      if (found) setActiveLeadId(found.id);
                                    }}
                                    title="Switch to Chat"
                                    style={{ border: '1px solid #e2e8f0', backgroundColor: '#ffffff', color: '#00a884', borderRadius: '6px', padding: '4px 8px', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}
                                  >
                                    Chat
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </aside>
          );
        })()}

      </main>

      {/* META TEMPLATE PICKER MODAL */}
      {showTemplateModal && activeLead && (() => {
        const activeTpl = metaTemplates.find((t) => t.name === selectedTemplateName) || metaTemplates[0];
        return (
          <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.55)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
            <div style={{ backgroundColor: '#ffffff', borderRadius: '16px', maxWidth: '460px', width: '100%', padding: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.25)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>Send Meta WhatsApp Template</h3>
                  <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>Recipient: {activeLead.name} ({activeLead.phone})</p>
                </div>
                <button onClick={() => setShowTemplateModal(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: '16px', color: '#64748b' }}>✕</button>
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Select Approved Template</label>
                <select
                  value={selectedTemplateName}
                  onChange={(e) => setSelectedTemplateName(e.target.value)}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', outline: 'none' }}
                >
                  {metaTemplates.length === 0 ? (
                    <option value="">No approved active templates found</option>
                  ) : metaTemplates.map((t) => (
                    <option key={t.name} value={t.name}>{t.label}</option>
                  ))}
                </select>
              </div>

              <div style={{ padding: '12px', backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '10px', marginBottom: '16px' }}>
                <span style={{ fontSize: '10px', fontWeight: 700, color: '#065f46', textTransform: 'uppercase' }}>Template Preview</span>
                <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#1e293b', lineHeight: 1.5 }}>{activeTpl.preview}</p>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button onClick={() => setShowTemplateModal(false)} style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid #e2e8f0', backgroundColor: '#ffffff', fontSize: '12px', fontWeight: 600, color: '#475569', cursor: 'pointer' }}>
                  Cancel
                </button>
                <button onClick={handleSendTemplate} style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', backgroundColor: '#00a884', fontSize: '12px', fontWeight: 600, color: '#ffffff', cursor: 'pointer' }}>
                  Send Template
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      {/* Transfer Chat Modal */}
      {showTransferModal && activeLead && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.5)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60, padding: '16px' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', padding: '20px', maxWidth: '420px', width: '100%', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.15)' }}>
            <h3 style={{ margin: '0 0 6px 0', fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>Transfer Chat</h3>
            <p style={{ margin: '0 0 14px 0', fontSize: '12.5px', color: '#64748b' }}>
              Assign <strong>{activeLead.name}</strong> ({activeLead.phone}) to another team member. SLA timer will reset automatically.
            </p>
            <div style={{ marginBottom: '12px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>Select Team Member</label>
              <select
                value={transferTargetId}
                onChange={(e) => setTransferTargetId(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', backgroundColor: '#ffffff' }}
              >
                <option value="">Choose a user...</option>
                {orgUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name || u.email} {u.role ? `(${u.role})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>Internal Handover Note (Optional)</label>
              <textarea
                rows={3}
                placeholder="Context for the next agent (not sent to customer)..."
                value={transferHandoverNote}
                onChange={(e) => setTransferHandoverNote(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', resize: 'vertical' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #e2e8f0', backgroundColor: '#ffffff', fontSize: '12px', fontWeight: 600, color: '#475569', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!transferTargetId || isTransferring}
                onClick={async () => {
                  setIsTransferring(true);
                  try {
                    const { fetchAuthSession } = await import('aws-amplify/auth');
                    const { tokens } = await fetchAuthSession();
                    const res = await fetch('/api/whatsapp/transfer', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        ...(tokens ? { Authorization: `Bearer ${tokens.idToken.toString()}` } : {}),
                      },
                      body: JSON.stringify({
                        phone: activeLead.phone,
                        targetUserId: transferTargetId,
                        handoverNote: transferHandoverNote,
                      }),
                    });
                    if (res.ok) {
                      const data = await res.json();
                      setConversations(prev => prev.map(c => c.id === activeLead.id ? { ...c, assignedToId: data.assignedToId, assignedToName: data.assignedToName } : c));
                      setShowTransferModal(false);
                      setTransferTargetId('');
                      setTransferHandoverNote('');
                    }
                  } catch (err) {
                    console.error('Transfer failed:', err);
                  } finally {
                    setIsTransferring(false);
                  }
                }}
                style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', backgroundColor: '#4f46e5', fontSize: '12px', fontWeight: 600, color: '#ffffff', cursor: 'pointer', opacity: !transferTargetId || isTransferring ? 0.6 : 1 }}
              >
                {isTransferring ? 'Transferring...' : 'Confirm Transfer'}
              </button>
            </div>
          </div>
        </div>
      )}
      <LeadIntakeForm
        isOpen={isAddLeadOpen}
        onClose={() => setIsAddLeadOpen(false)}
        initialPhone={activeLead?.phone || ''}
        onSave={async (leadPayload) => {
          const { fetchAuthSession } = await import('aws-amplify/auth');
          const { tokens } = await fetchAuthSession();
          const res = await fetch('/api/leads', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(tokens ? { Authorization: `Bearer ${tokens.idToken.toString()}` } : {}),
            },
            body: JSON.stringify(leadPayload),
          });
          if (res.ok) {
            setConversations((prev) =>
              prev.map((c) => (c.id === activeLead?.id ? { ...c, isInCrm: true } : c))
            );
            setIsAddLeadOpen(false);
          }
        }}
      />
    </div>
  );
}
