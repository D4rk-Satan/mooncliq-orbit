"use client";

import React, { useState, useEffect, useMemo } from 'react';

function isRefundTx(tx) {
  return tx.type === 'CREDIT' && String(tx.description || '').toLowerCase().includes('refund');
}

function classifySpendCategory(tx) {
  const desc = String(tx.description || '').toLowerCase();
  if (desc.includes('utility') || desc.includes('task') || desc.includes('invoice') || desc.includes('overdue')) {
    return 'UTILITY';
  }
  return 'MARKETING';
}

export default function WalletDashboard() {
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showRechargeModal, setShowRechargeModal] = useState(false);
  const [rechargeAmount, setRechargeAmount] = useState(1000);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState(null);

  // Passbook & Infographic Filters
  const [ledgerFilter, setLedgerFilter] = useState('ALL'); // 'ALL' | 'CREDIT' | 'DEBIT' | 'REFUND'
  const [searchQuery, setSearchQuery] = useState('');
  const [periodFilter, setPeriodFilter] = useState('30d'); // '30d' | '7d' | 'all'
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  useEffect(() => {
    fetchWalletData();
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    document.body.appendChild(script);
  }, []);

  const getAuthToken = async () => {
    const { fetchAuthSession } = await import('aws-amplify/auth');
    const { tokens } = await fetchAuthSession();
    return tokens;
  };

  const fetchWalletData = async () => {
    setIsLoading(true);
    try {
      const tokens = await getAuthToken();
      if (!tokens) return;
      const headers = { Authorization: `Bearer ${tokens.idToken.toString()}` };

      const [balRes, transRes] = await Promise.all([
        fetch('/api/wallet/balance', { headers }),
        fetch('/api/wallet/transactions', { headers }),
      ]);

      if (balRes.ok) {
        const balData = await balRes.json();
        setBalance(Number(balData.balance || 0));
      }

      if (transRes.ok) {
        const transData = await transRes.json();
        setTransactions(Array.isArray(transData) ? transData : []);
      }
    } catch (err) {
      console.error('Failed to fetch wallet data', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRecharge = async () => {
    if (!window.Razorpay) {
      alert('Razorpay SDK failed to load.');
      return;
    }

    setIsProcessing(true);
    try {
      const tokens = await getAuthToken();
      const idToken = tokens.idToken.toString();
      const payload = tokens.idToken.payload;

      const userEmail = payload.email || '';
      const userName = payload.name || payload['custom:name'] || 'Mooncliq User';

      const res = await fetch('/api/wallet/payment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ amount: rechargeAmount }),
      });

      const orderData = await res.json();
      if (!res.ok) throw new Error(orderData.details || orderData.error || 'Unknown error');

      const options = {
        key: orderData.keyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || 'rzp_test_TLcyKjhq5um2hn',
        amount: orderData.amount,
        currency: orderData.currency,
        name: 'Mooncliq Orbit',
        description: 'Wallet Recharge',
        order_id: orderData.orderId,
        handler: function () {
          setShowRechargeModal(false);
          setIsProcessing(false);
          setTimeout(() => { fetchWalletData(); }, 2000);
          alert('Payment Successful! Wallet will be updated shortly.');
        },
        modal: {
          ondismiss: function () {
            setIsProcessing(false);
          },
        },
        prefill: { name: userName, email: userEmail },
        theme: { color: '#2563eb' },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', function (response) {
        setIsProcessing(false);
        alert(response.error.description);
      });
      rzp.open();
    } catch (error) {
      console.error(error);
      alert(`Failed to initiate payment: ${error.message}`);
      setIsProcessing(false);
    }
  };

  // --- LIVE 30-DAY KPI METRICS ---
  const kpiStats = useMemo(() => {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    let recharged30d = 0;
    let spent30d = 0;
    let refunded30d = 0;

    for (const tx of transactions) {
      const ts = new Date(tx.createdAt).getTime();
      if (ts < cutoff) continue;
      const amt = Number(tx.amount || 0);
      if (tx.type === 'CREDIT') {
        if (isRefundTx(tx)) refunded30d += amt;
        else recharged30d += amt;
      } else {
        spent30d += amt;
      }
    }

    return {
      recharged30d,
      spent30d,
      refunded30d,
      estMarketingMsgs: Math.floor(balance / 0.95),
    };
  }, [transactions, balance]);

  // --- AVAILABLE MONTHS FOR INFOGRAPHIC DROPDOWN ---
  const availableMonths = useMemo(() => {
    const set = new Set([selectedMonth]);
    for (const tx of transactions) {
      const d = new Date(tx.createdAt);
      if (!isNaN(d.getTime())) {
        set.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      }
    }
    return Array.from(set).sort().reverse();
  }, [transactions, selectedMonth]);

  // --- MONTHLY INFOGRAPHIC & 7-DAY SPARKLINE ---
  const infographic = useMemo(() => {
    let mktAmt = 0;
    let utlAmt = 0;
    let monthTxCount = 0;

    for (const tx of transactions) {
      const d = new Date(tx.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (key !== selectedMonth) continue;
      monthTxCount++;
      if (tx.type === 'DEBIT') {
        const amt = Number(tx.amount || 0);
        if (classifySpendCategory(tx) === 'UTILITY') utlAmt += amt;
        else mktAmt += amt;
      }
    }

    const totalNet = mktAmt + utlAmt;
    const circumference = 88; // 2 * pi * 14
    const mktArc = totalNet > 0 ? Math.round((mktAmt / totalNet) * circumference) : 0;
    const utlArc = totalNet > 0 ? Math.max(0, circumference - mktArc) : 0;

    // Last 7 days daily DEBIT spend
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const dayDate = new Date();
      dayDate.setHours(0, 0, 0, 0);
      dayDate.setDate(dayDate.getDate() - i);
      const nextDay = new Date(dayDate);
      nextDay.setDate(nextDay.getDate() + 1);

      const daySpend = transactions
        .filter((tx) => {
          if (tx.type !== 'DEBIT') return false;
          const t = new Date(tx.createdAt).getTime();
          return t >= dayDate.getTime() && t < nextDay.getTime();
        })
        .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);

      days.push({
        label: dayDate.toLocaleDateString('en-US', { weekday: 'narrow' }),
        fullDate: dayDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        spend: daySpend,
        isToday: i === 0,
      });
    }

    const maxDaySpend = Math.max(1, ...days.map((d) => d.spend));

    return {
      mktAmt,
      utlAmt,
      totalNet,
      mktArc,
      utlArc,
      monthTxCount,
      days: days.map((d) => ({
        ...d,
        heightPct: d.spend > 0 ? Math.max(14, Math.round((d.spend / maxDaySpend) * 100)) : 8,
      })),
    };
  }, [transactions, selectedMonth]);

  // --- FILTERED PASSBOOK ROWS ---
  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();
    const cutoff =
      periodFilter === '7d'
        ? now - 7 * 24 * 60 * 60 * 1000
        : periodFilter === '30d'
          ? now - 30 * 24 * 60 * 60 * 1000
          : 0;

    return transactions.filter((tx) => {
      if (cutoff && new Date(tx.createdAt).getTime() < cutoff) return false;
      if (ledgerFilter === 'CREDIT' && tx.type !== 'CREDIT') return false;
      if (ledgerFilter === 'DEBIT' && tx.type !== 'DEBIT') return false;
      if (ledgerFilter === 'REFUND' && !isRefundTx(tx)) return false;
      if (q) {
        const descMatch = String(tx.description || '').toLowerCase().includes(q);
        const refMatch = String(tx.referenceId || tx.id || '').toLowerCase().includes(q);
        if (!descMatch && !refMatch) return false;
      }
      return true;
    });
  }, [transactions, ledgerFilter, searchQuery, periodFilter]);

  const handleExportCsv = () => {
    if (filteredTransactions.length === 0) {
      alert('No transactions to export.');
      return;
    }
    const headers = ['Date', 'Description', 'ReferenceId', 'Type', 'Debit', 'Credit', 'ClosingBalance'];
    const rows = filteredTransactions.map((tx) => {
      const amt = Number(tx.amount || 0).toFixed(2);
      const bal = Number(tx.closingBalance || 0).toFixed(2);
      const isCredit = tx.type === 'CREDIT';
      return [
        new Date(tx.createdAt).toISOString(),
        `"${String(tx.description || '').replace(/"/g, '""')}"`,
        tx.referenceId || tx.id,
        tx.type,
        isCredit ? '0.00' : amt,
        isCredit ? amt : '0.00',
        bal,
      ].join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `mooncliq_wallet_passbook_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const cardStyle = {
    backgroundColor: '#ffffff',
    border: '1px solid #e2e8f0',
    borderRadius: '12px',
    boxShadow: '0 1px 2px 0 rgba(15, 23, 42, 0.04)',
  };

  const primaryBtnStyle = {
    backgroundColor: '#2563eb',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontWeight: 600,
    fontSize: '0.8rem',
  };

  const secondaryBtnStyle = {
    backgroundColor: '#ffffff',
    color: '#334155',
    border: '1px solid #cbd5e1',
    borderRadius: '8px',
    cursor: 'pointer',
    fontWeight: 600,
    fontSize: '0.8rem',
  };

  return (
    <div style={{ padding: '2rem', minHeight: '100vh', backgroundColor: '#f8fafc', fontFamily: 'var(--font-inter)', color: '#0f172a' }}>
      <div style={{ maxWidth: '1240px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

        {/* ================= CRM HEADER ================= */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', paddingBottom: '1rem', borderBottom: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '8px', backgroundColor: '#eff6ff', color: '#2563eb', border: '1px solid #dbeafe', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M21 12a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 12m18 0v6a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 18v-6m18 0V9M3 12V9m18 0a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 9m18 0V6a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 6v3" /></svg>
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a', fontFamily: 'var(--font-outfit)' }}>
                  Wallet &amp; API Usage
                </h1>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.15rem 0.55rem', borderRadius: '9999px', fontSize: '0.68rem', fontWeight: 600, backgroundColor: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0' }}>
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#10b981' }}></span>
                  Active
                </span>
              </div>
              <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                Manage prepaid credits, WhatsApp usage breakdown, and passbook statement.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <button onClick={handleExportCsv} style={{ ...secondaryBtnStyle, padding: '0.55rem 0.9rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
              Export CSV
            </button>
            <button onClick={() => setShowRechargeModal(true)} style={{ ...primaryBtnStyle, padding: '0.55rem 1rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
              Add Funds
            </button>
          </div>
        </div>

        {isLoading ? (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '240px', color: '#64748b', fontSize: '0.9rem' }}>
            Loading wallet &amp; passbook...
          </div>
        ) : (
          <>
            {/* ================= TOP 4 KPI CARDS ================= */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
              <div style={{ ...cardStyle, padding: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <span style={{ fontSize: '0.7rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748b' }}>Available Balance</span>
                  <span style={{ width: '28px', height: '28px', borderRadius: '8px', backgroundColor: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" /></svg>
                  </span>
                </div>
                <div style={{ fontFamily: 'var(--font-outfit)', fontSize: '1.65rem', fontWeight: 700, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
                  ₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div style={{ fontSize: '0.72rem', color: balance < 250 ? '#b91c1c' : '#64748b', marginTop: '0.25rem', fontWeight: balance < 250 ? 600 : 400 }}>
                  {balance < 250 ? 'Low balance — recharge recommended' : `Est. ~${kpiStats.estMarketingMsgs.toLocaleString('en-IN')} marketing msgs left`}
                </div>
              </div>

              <div style={{ ...cardStyle, padding: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <span style={{ fontSize: '0.7rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748b' }}>Total Recharged (30d)</span>
                  <span style={{ width: '28px', height: '28px', borderRadius: '8px', backgroundColor: '#ecfdf5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M7 11l5-5m0 0l5 5m-5-5v12" /></svg>
                  </span>
                </div>
                <div style={{ fontFamily: 'var(--font-outfit)', fontSize: '1.65rem', fontWeight: 700, color: '#059669', fontVariantNumeric: 'tabular-nums' }}>
                  +₹{kpiStats.recharged30d.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.25rem' }}>Verified wallet top-ups</div>
              </div>

              <div style={{ ...cardStyle, padding: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <span style={{ fontSize: '0.7rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748b' }}>Messaging Spend (30d)</span>
                  <span style={{ width: '28px', height: '28px', borderRadius: '8px', backgroundColor: '#f1f5f9', color: '#475569', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M17 13l-5 5m0 0l-5-5m5 5V6" /></svg>
                  </span>
                </div>
                <div style={{ fontFamily: 'var(--font-outfit)', fontSize: '1.65rem', fontWeight: 700, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
                  -₹{kpiStats.spent30d.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.25rem' }}>Outreach &amp; API template sends</div>
              </div>

              <div style={{ ...cardStyle, padding: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <span style={{ fontSize: '0.7rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748b' }}>Auto-Refunded (30d)</span>
                  <span style={{ width: '28px', height: '28px', borderRadius: '8px', backgroundColor: '#fffbeb', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                  </span>
                </div>
                <div style={{ fontFamily: 'var(--font-outfit)', fontSize: '1.65rem', fontWeight: 700, color: '#d97706', fontVariantNumeric: 'tabular-nums' }}>
                  +₹{kpiStats.refunded30d.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.25rem' }}>Credited back on failed sends</div>
              </div>
            </div>

            {/* ================= MAIN 12-COL GRID ================= */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)', gap: '1.25rem', alignItems: 'start' }}>

              {/* LEFT COLUMN (4 cols): VISUAL INFOGRAPHIC + BILLING PROTECTION */}
              <div style={{ gridColumn: 'span 4', display: 'flex', flexDirection: 'column', gap: '1.25rem', minWidth: '280px' }}>
                <div style={{ ...cardStyle, padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 700, color: '#0f172a', fontFamily: 'var(--font-outfit)' }}>Spend &amp; Usage Mix</h3>
                      <p style={{ margin: '0.1rem 0 0 0', fontSize: '0.7rem', color: '#64748b' }}>Breakdown by message category</p>
                    </div>
                    <select
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.35rem 0.55rem', fontSize: '0.72rem', fontWeight: 600, color: '#334155', outline: 'none', cursor: 'pointer' }}
                    >
                      {availableMonths.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>

                  {/* SVG Donut Chart Infographic */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', backgroundColor: '#f8fafc', borderRadius: '10px', padding: '1rem', border: '1px solid #e2e8f0' }}>
                    <div style={{ position: 'relative', width: '92px', height: '92px', flexShrink: 0 }}>
                      <svg viewBox="0 0 36 36" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
                        <circle cx="18" cy="18" r="14" fill="none" stroke="#e2e8f0" strokeWidth="4.2" />
                        {infographic.mktArc > 0 && (
                          <circle cx="18" cy="18" r="14" fill="none" stroke="#2563eb" strokeWidth="4.2" strokeDasharray={`${infographic.mktArc} 88`} strokeLinecap="round" />
                        )}
                        {infographic.utlArc > 0 && (
                          <circle cx="18" cy="18" r="14" fill="none" stroke="#0ea5e9" strokeWidth="4.2" strokeDasharray={`${infographic.utlArc} 88`} strokeDashoffset={`-${infographic.mktArc}`} strokeLinecap="round" />
                        )}
                      </svg>
                      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
                        <span style={{ fontSize: '0.55rem', fontWeight: 600, textTransform: 'uppercase', color: '#94a3b8' }}>Net Spend</span>
                        <span style={{ fontFamily: 'var(--font-outfit)', fontSize: '0.8rem', fontWeight: 700, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
                          ₹{Math.round(infographic.totalNet).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>

                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.55rem', fontSize: '0.75rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#334155', fontWeight: 500 }}>
                          <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: '#2563eb' }}></span>Marketing
                        </span>
                        <span style={{ fontFamily: 'var(--font-outfit)', fontWeight: 700, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
                          ₹{infographic.mktAmt.toFixed(0)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#334155', fontWeight: 500 }}>
                          <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: '#0ea5e9' }}></span>Utility
                        </span>
                        <span style={{ fontFamily: 'var(--font-outfit)', fontWeight: 700, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
                          ₹{infographic.utlAmt.toFixed(0)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#334155', fontWeight: 500 }}>
                          <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: '#10b981' }}></span>24h Replies
                        </span>
                        <span style={{ fontFamily: 'var(--font-outfit)', fontWeight: 700, color: '#059669' }}>Free</span>
                      </div>
                    </div>
                  </div>

                  {/* 7-Day Daily Spend Sparkline Bar Infographic */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', marginBottom: '0.45rem' }}>
                      <span style={{ fontWeight: 600, color: '#334155' }}>7-Day Daily Spend Trend</span>
                      <span style={{ color: '#64748b', fontWeight: 500 }}>{infographic.monthTxCount} txns this month</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '0.45rem', alignItems: 'end', height: '82px', padding: '0.5rem', backgroundColor: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                      {infographic.days.map((d, idx) => (
                        <div key={idx} title={`${d.fullDate}: ₹${d.spend.toFixed(2)}`} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%', gap: '0.2rem' }}>
                          <div style={{ width: '100%', height: `${d.heightPct}%`, backgroundColor: d.isToday ? '#2563eb' : d.spend > 0 ? '#60a5fa' : '#e2e8f0', borderRadius: '4px 4px 0 0', transition: 'height 0.25s ease' }}></div>
                          <span style={{ fontSize: '0.62rem', color: d.isToday ? '#0f172a' : '#94a3b8', fontWeight: d.isToday ? 700 : 500 }}>{d.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Billing Protection Card */}
                <div style={{ ...cardStyle, padding: '1.25rem', fontSize: '0.78rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <h3 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 700, color: '#0f172a', fontFamily: 'var(--font-outfit)' }}>Billing Protection</h3>
                    <span style={{ fontSize: '0.65rem', fontWeight: 600, color: '#047857', backgroundColor: '#ecfdf5', padding: '0.15rem 0.5rem', borderRadius: '6px', border: '1px solid #a7f3d0' }}>Enabled</span>
                  </div>
                  <p style={{ margin: '0 0 0.75rem 0', color: '#64748b', lineHeight: 1.5 }}>
                    Every deduction is atomic. Undelivered campaign messages are automatically credited back to your wallet passbook.
                  </p>
                  <div style={{ paddingTop: '0.65rem', borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748b' }}>Low-Balance Alert Threshold</span>
                    <span style={{ fontWeight: 700, color: '#0f172a' }}>Below ₹250.00</span>
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN (8 cols): BANK-GRADE PASSBOOK (DR / CR / BALANCE) */}
              <div style={{ gridColumn: 'span 8', ...cardStyle, padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', fontFamily: 'var(--font-outfit)' }}>Transaction Passbook</h2>
                    <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.75rem', color: '#64748b' }}>Click any row to view full receipt &amp; reference details.</p>
                  </div>

                  <div style={{ display: 'flex', gap: '0.25rem', backgroundColor: '#f1f5f9', padding: '0.25rem', borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '0.75rem' }}>
                    {[
                      { id: 'ALL', label: 'All' },
                      { id: 'CREDIT', label: 'Credits' },
                      { id: 'DEBIT', label: 'Debits' },
                      { id: 'REFUND', label: 'Refunds' },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        onClick={() => setLedgerFilter(tab.id)}
                        style={{
                          padding: '0.3rem 0.7rem', borderRadius: '6px', border: 'none', cursor: 'pointer',
                          fontWeight: ledgerFilter === tab.id ? 600 : 500,
                          backgroundColor: ledgerFilter === tab.id ? '#ffffff' : 'transparent',
                          color: ledgerFilter === tab.id ? '#2563eb' : '#475569',
                          boxShadow: ledgerFilter === tab.id ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                        }}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Search & Period */}
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search campaign, phone number, or Razorpay ID..."
                    style={{ width: '100%', padding: '0.5rem 0.75rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', fontSize: '0.78rem', outline: 'none' }}
                  />
                  <select
                    value={periodFilter}
                    onChange={(e) => setPeriodFilter(e.target.value)}
                    style={{ padding: '0.5rem 0.75rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', fontSize: '0.78rem', fontWeight: 500, color: '#334155', outline: 'none', cursor: 'pointer' }}
                  >
                    <option value="30d">Last 30 Days</option>
                    <option value="7d">Last 7 Days</option>
                    <option value="all">All Time</option>
                  </select>
                </div>

                {/* Dr / Cr / Balance Table */}
                {filteredTransactions.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#64748b', fontSize: '0.85rem' }}>
                    No matching transactions found.
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.78rem' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', color: '#64748b', fontSize: '0.68rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          <th style={{ padding: '0.65rem 0.75rem' }}>Date &amp; Time</th>
                          <th style={{ padding: '0.65rem 0.75rem' }}>Description</th>
                          <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Debit (Dr)</th>
                          <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Credit (Cr)</th>
                          <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredTransactions.map((tx) => {
                          const isCredit = tx.type === 'CREDIT';
                          const refund = isRefundTx(tx);
                          const amt = Number(tx.amount || 0);
                          const closing = Number(tx.closingBalance || 0);

                          return (
                            <tr
                              key={tx.id}
                              onClick={() => setSelectedReceipt(tx)}
                              style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer' }}
                              onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#f8fafc'; }}
                              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                            >
                              <td style={{ padding: '0.75rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                                {new Date(tx.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                              </td>
                              <td style={{ padding: '0.75rem' }}>
                                <div style={{ fontWeight: 600, color: '#1e293b' }}>{tx.description}</div>
                                <div style={{ marginTop: '0.2rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                  <span style={{
                                    padding: '0.1rem 0.4rem', borderRadius: '4px', fontSize: '0.65rem', fontWeight: 600,
                                    backgroundColor: refund ? '#fffbeb' : isCredit ? '#ecfdf5' : '#f1f5f9',
                                    color: refund ? '#b45309' : isCredit ? '#047857' : '#475569',
                                  }}>
                                    {refund ? 'Refund' : tx.type}
                                  </span>
                                  {tx.referenceId && (
                                    <code style={{ fontSize: '0.68rem', color: '#94a3b8', fontFamily: 'monospace' }}>{tx.referenceId}</code>
                                  )}
                                </div>
                              </td>
                              <td style={{ padding: '0.75rem', textAlign: 'right', fontFamily: 'var(--font-outfit)', fontWeight: 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: !isCredit ? '#0f172a' : '#cbd5e1' }}>
                                {!isCredit ? `₹${amt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}
                              </td>
                              <td style={{ padding: '0.75rem', textAlign: 'right', fontFamily: 'var(--font-outfit)', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: isCredit ? '#059669' : '#cbd5e1' }}>
                                {isCredit ? `+₹${amt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}
                              </td>
                              <td style={{ padding: '0.75rem', textAlign: 'right', fontFamily: 'var(--font-outfit)', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: '#334155' }}>
                                ₹{closing.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* ================= TRANSACTION RECEIPT MODAL ================= */}
      {selectedReceipt && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', backgroundColor: 'rgba(15, 23, 42, 0.45)' }} onClick={() => setSelectedReceipt(null)}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 20px 40px rgba(15,23,42,0.18)', maxWidth: '440px', width: '100%', padding: '1.5rem', fontSize: '0.8rem' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
              <div>
                <h3 style={{ margin: 0, fontFamily: 'var(--font-outfit)', fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>Transaction Receipt</h3>
                <div style={{ fontSize: '0.7rem', color: '#94a3b8', fontFamily: 'monospace', marginTop: '0.15rem' }}>Ref: {selectedReceipt.referenceId || selectedReceipt.id}</div>
              </div>
              <button onClick={() => setSelectedReceipt(null)} style={{ border: 'none', background: 'transparent', fontSize: '1rem', color: '#64748b', cursor: 'pointer', fontWeight: 700 }}>✕</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
                <span style={{ color: '#64748b' }}>Particulars</span>
                <span style={{ fontWeight: 600, color: '#0f172a', textAlign: 'right' }}>{selectedReceipt.description}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Type</span>
                <span style={{ fontWeight: 600, color: '#2563eb' }}>{isRefundTx(selectedReceipt) ? 'Refund (CREDIT)' : selectedReceipt.type}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Timestamp</span>
                <span style={{ fontWeight: 500, color: '#334155' }}>{new Date(selectedReceipt.createdAt).toLocaleString('en-IN')}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '0.65rem', borderTop: '1px solid #f1f5f9' }}>
                <span style={{ color: '#64748b' }}>Amount</span>
                <span style={{ fontFamily: 'var(--font-outfit)', fontSize: '1rem', fontWeight: 700, color: selectedReceipt.type === 'CREDIT' ? '#059669' : '#0f172a' }}>
                  {selectedReceipt.type === 'CREDIT' ? '+' : '-'}₹{Number(selectedReceipt.amount || 0).toFixed(2)}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Closing Wallet Balance</span>
                <span style={{ fontFamily: 'var(--font-outfit)', fontWeight: 700, color: '#334155' }}>
                  ₹{Number(selectedReceipt.closingBalance || 0).toFixed(2)}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.25rem' }}>
              <button onClick={() => setSelectedReceipt(null)} style={{ ...secondaryBtnStyle, padding: '0.5rem 1rem' }}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ================= RAZORPAY RECHARGE MODAL ================= */}
      {showRechargeModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', backgroundColor: 'rgba(15, 23, 42, 0.45)' }} onClick={() => !isProcessing && setShowRechargeModal(false)}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 20px 40px rgba(15,23,42,0.18)', width: '100%', maxWidth: '420px', padding: '1.5rem' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', fontFamily: 'var(--font-outfit)' }}>Add Funds to Wallet</h3>
                <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.75rem', color: '#64748b' }}>Instant credit via Razorpay</p>
              </div>
              <button onClick={() => !isProcessing && setShowRechargeModal(false)} style={{ border: 'none', background: 'transparent', fontSize: '1rem', color: '#64748b', cursor: 'pointer', fontWeight: 700 }}>✕</button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', marginBottom: '1rem' }}>
              {[500, 1000, 5000].map((amt) => {
                const selected = Number(rechargeAmount) === amt;
                return (
                  <button
                    key={amt}
                    onClick={() => setRechargeAmount(amt)}
                    style={{
                      padding: '0.55rem 0', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer',
                      backgroundColor: selected ? '#eff6ff' : '#ffffff',
                      color: selected ? '#1d4ed8' : '#334155',
                      border: selected ? '1px solid #2563eb' : '1px solid #cbd5e1',
                    }}
                  >
                    ₹{amt.toLocaleString('en-IN')}
                  </button>
                );
              })}
            </div>

            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>Custom Amount (INR)</label>
              <input
                type="number"
                value={rechargeAmount}
                onChange={(e) => setRechargeAmount(e.target.value)}
                min="100"
                style={{ width: '100%', padding: '0.6rem 0.75rem', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '1rem', fontWeight: 700, color: '#0f172a', outline: 'none' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button onClick={() => setShowRechargeModal(false)} disabled={isProcessing} style={{ ...secondaryBtnStyle, padding: '0.55rem 1rem' }}>
                Cancel
              </button>
              <button onClick={handleRecharge} disabled={isProcessing} style={{ ...primaryBtnStyle, padding: '0.55rem 1.25rem', opacity: isProcessing ? 0.7 : 1 }}>
                {isProcessing ? 'Processing...' : 'Proceed to Pay'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
