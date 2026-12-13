import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://yvojpeixvftxoavswasn.supabase.co';
const SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable_qUYlpMcZnA8TYZ2pCBv3xg_charTruZ';
const WORKSPACE_ID = 'shared_workspace';
const ADMIN_EMAIL = 'a0976246520@gmail.com';
const GROUP_PASSCODE = '';
const LOCAL_CACHE_KEY = 'tw_daytrade_final_v2';

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});

const DEFAULT_STRATEGIES = [
  '開高壓回 / 突破追價',
  '回測撐壓不破 / 跌破轉空',
  '均線糾結突破 / 爆量長紅',
  '尾盤強勢 / 弱勢續航',
  '自訂策略',
];

const DIRECTION_OPTIONS = [
  { key: 'long', label: '偏多觀察' },
  { key: 'short', label: '偏空觀察' },
];

function getTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateLabel(dateStr) {
  return dateStr ? dateStr.replace(/-/g, '/') : '';
}

function normalizeDirections(item) {
  if (Array.isArray(item?.directions) && item.directions.length > 0) {
    return item.directions.filter((d) => d === 'long' || d === 'short');
  }
  if (item?.direction === 'long' || item?.direction === 'short') {
    return [item.direction];
  }
  return ['long'];
}

function formatDirectionText(dirs) {
  const hasLong = dirs.includes('long');
  const hasShort = dirs.includes('short');
  if (hasLong && hasShort) return '多空皆可';
  if (hasLong) return '偏多觀察';
  if (hasShort) return '偏空觀察';
  return '未指定';
}

function createDefaultStore() {
  return {
    days: {},
    strategies: [...DEFAULT_STRATEGIES],
    settings: {
      feeDiscount: 2,
      taxMode: 'daytrade_half',
      includeCost: true,
    },
  };
}

function normalizeStore(raw) {
  const base = createDefaultStore();
  if (!raw || typeof raw !== 'object') return base;
  return {
    days: raw.days && typeof raw.days === 'object' ? raw.days : {},
    strategies:
      Array.isArray(raw.strategies) && raw.strategies.length > 0
        ? raw.strategies
        : base.strategies,
    settings: {
      feeDiscount:
        typeof raw.settings?.feeDiscount === 'number'
          ? raw.settings.feeDiscount
          : 2,
      taxMode: raw.settings?.taxMode || 'daytrade_half',
      includeCost:
        typeof raw.settings?.includeCost === 'boolean'
          ? raw.settings.includeCost
          : true,
    },
  };
}

function readLocalCache() {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    return raw ? normalizeStore(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeLocalCache(data) {
  try {
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(data));
  } catch {}
}

function calcTradePnl(item, settings) {
  const entry = Number(item.entryPrice) || 0;
  const exit = Number(item.exitPrice) || 0;
  const lots = Math.max(1, Number(item.lots) || 1);
  const shares = lots * 1000;
  const tradeValue = entry * shares;

  if (!item.result || item.result === 'none' || entry <= 0 || exit <= 0) {
    return { netPnl: 0, tradeValue };
  }

  const isShort = normalizeDirections(item)[0] === 'short';
  const gross = isShort ? (entry - exit) * shares : (exit - entry) * shares;

  let cost = 0;
  if (settings?.includeCost !== false) {
    const disc = (Number(settings?.feeDiscount) || 2) / 10;
    const buyFee = Math.max(20, Math.round(tradeValue * 0.001425 * disc));
    const sellFee = Math.max(20, Math.round(exit * shares * 0.001425 * disc));
    const taxRate = settings?.taxMode === 'normal_stock' ? 0.003 : 0.0015;
    const tax = Math.round(exit * shares * taxRate);
    cost = buyFee + sellFee + tax;
  }

  return { netPnl: Math.round(gross - cost), tradeValue };
}

function parseLineScript(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return null;

  const first = lines[0];
  const codeMatch = first.match(/\b(\d{4,6}[A-Za-z]?)\b/);
  const code = codeMatch ? codeMatch[1] : '2330';
  const name =
    first.replace(code, '').replace(/[:：\-—|\/]+/g, ' ').trim() || '自選標的';

  const full = lines.join('\n');
  const directions = [];
  if (/多|做多|偏多|突破|支撐|承接/.test(full)) directions.push('long');
  if (/空|做空|偏空|跌破|壓力|壓回/.test(full)) directions.push('short');
  if (!directions.length) directions.push('long');

  const supMatch = full.match(/撐|支撐[:：]?\s*([0-9.,\s]+)/);
  const resMatch = full.match(/壓|壓力[:：]?\s*([0-9.,\s]+)/);
  const entryMatch = full.match(/進場|掛單|成本[:：]?\s*([0-9.]+)/);
  const exitMatch = full.match(/出場[:：]?\s*([0-9.]+)/);

  return {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    code,
    name,
    directions,
    support: supMatch ? supMatch[1].trim() : '',
    resistance: resMatch ? resMatch[1].trim() : '',
    strategy: DEFAULT_STRATEGIES[0],
    script: lines.slice(1).join('\n') || first,
    entryPrice: entryMatch ? entryMatch[1] : '',
    exitPrice: exitMatch ? exitMatch[1] : '',
    lots: 1,
    result: 'none',
    chartUrl: '',
  };
}

function withTimeout(promise, ms = 5000) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      window.setTimeout(() => reject(new Error('連線逾時，請稍後再試')), ms)
    ),
  ]);
}

function CompactSupportResistanceList({ items, canEdit, onEdit, onDelete }) {
  if (!items.length) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 text-center text-sm text-slate-400">
        目前日期尚無標的資料。
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900/90">
      {items.map((item) => {
        const dirText = formatDirectionText(normalizeDirections(item));
        return (
          <div
            key={item.id}
            className="px-3 py-2 flex items-start justify-between gap-2 hover:bg-slate-800/40"
          >
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm">
                <span className="font-bold text-amber-400">
                  {item.code} {item.name}
                </span>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200">
                  {dirText}
                </span>
                <span className="text-xs text-emerald-400">
                  撐：{item.support || '—'}
                </span>
                <span className="text-xs text-rose-400">
                  壓：{item.resistance || '—'}
                </span>
                <span className="text-xs text-sky-300">
                  策略：{item.strategy || '—'}
                </span>
              </div>
              {item.script && (
                <div className="text-xs text-slate-300 whitespace-pre-line pl-2 border-l-2 border-amber-500/50">
                  劇本：{item.script}
                </div>
              )}
            </div>

            {canEdit && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onEdit(item)}
                  className="px-2 py-1 rounded text-xs text-slate-300 hover:text-amber-300 hover:bg-slate-800"
                >
                  編輯
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(item.id)}
                  className="px-2 py-1 rounded text-xs text-slate-300 hover:text-rose-400 hover:bg-slate-800"
                >
                  刪除
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function App() {
  const [store, setStore] = useState(() => readLocalCache() || createDefaultStore());
  const [selectedDate, setSelectedDate] = useState(() => getTodayStr());
  const [activeTab, setActiveTab] = useState('list');
  const [viewMode, setViewMode] = useState('card');
  const [directionFilter, setDirectionFilter] = useState('all');
  const [strategyFilter, setStrategyFilter] = useState('all');

  const [user, setUser] = useState(null);
  const [guestPreview, setGuestPreview] = useState(false);
  const [unlocked, setUnlocked] = useState(() => !GROUP_PASSCODE);
  const [passInput, setPassInput] = useState('');
  const [passError, setPassError] = useState('');

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authEmail, setAuthEmail] = useState(ADMIN_EMAIL);
  const [authPassword, setAuthPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [syncState, setSyncState] = useState('idle');
  const [syncError, setSyncError] = useState('');
  const [lastSyncedAt, setLastSyncedAt] = useState('');
  const [toast, setToast] = useState('');

  const [editingTarget, setEditingTarget] = useState(null);
  const [showTargetModal, setShowTargetModal] = useState(false);
  const [showScriptModal, setShowScriptModal] = useState(false);
  const [scriptText, setScriptText] = useState('');
  const [previewChartUrl, setPreviewChartUrl] = useState('');

  const fileInputRef = useRef(null);
  const toastTimerRef = useRef(null);
  const remoteApplyingRef = useRef(false);

  const canEdit = Boolean(user) && !guestPreview;

  function showToast(msg) {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2500);
  }

  async function pullCloudWorkspace(showSyncing = false) {
    if (showSyncing) setSyncState('syncing');
    try {
      const { data, error } = await withTimeout(
        supabase
          .from('daytrade_workspace')
          .select('data, updated_at')
          .eq('id', WORKSPACE_ID)
          .maybeSingle(),
        5000
      );

      if (error) throw new Error(error.message);

      if (data?.data && Object.keys(data.data).length > 0) {
        const next = normalizeStore(data.data);
        remoteApplyingRef.current = true;
        setStore(next);
        writeLocalCache(next);
        window.setTimeout(() => {
          remoteApplyingRef.current = false;
        }, 50);
      }

      setSyncState('synced');
      setSyncError('');
      if (data?.updated_at) {
        setLastSyncedAt(new Date(data.updated_at).toLocaleTimeString('zh-TW'));
      }
    } catch (err) {
      setSyncState('error');
      setSyncError(`雲端讀取失敗：${err?.message || '未知錯誤'}`);
    }
  }

  async function saveWorkspace(nextRaw, label = '已儲存') {
    const next = normalizeStore(nextRaw);
    setStore(next);
    writeLocalCache(next);

    let activeUser = user;
    try {
      const { data: sessionData } = await withTimeout(
        supabase.auth.getSession(),
        3000
      );
      activeUser = sessionData?.session?.user || user;
    } catch {}

    if (!activeUser) {
      setSyncError(
        '尚未登入版主帳號，資料目前僅存於本機；登入後才會寫入 Supabase 並同步群友。'
      );
      showToast(`${label}（本機暫存）`);
      return;
    }

    setSyncState('syncing');
    setSyncError('');

    try {
      const { data, error } = await withTimeout(
        supabase
          .from('daytrade_workspace')
          .upsert(
            {
              id: WORKSPACE_ID,
              data: next,
              updated_at: new Date().toISOString(),
              updated_by: activeUser.email || ADMIN_EMAIL,
            },
            { onConflict: 'id' }
          )
          .select('id, updated_at')
          .single(),
        6000
      );

      if (error) throw new Error(error.message);

      setSyncState('synced');
      setSyncError('');
      setLastSyncedAt(
        data?.updated_at
          ? new Date(data.updated_at).toLocaleTimeString('zh-TW')
          : new Date().toLocaleTimeString('zh-TW')
      );
      showToast(`${label}並已同步雲端`);
    } catch (err) {
      setSyncState('error');
      setSyncError(
        `Supabase 儲存失敗：${err?.message || '寫入被拒絕或網路異常'}`
      );
      showToast('雲端寫入失敗，請看上方紅字');
    }
  }

  useEffect(() => {
    let alive = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (alive) setUser(data?.session?.user || null);
      })
      .catch(() => {});

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (alive) setUser(session?.user || null);
      }
    );

    pullCloudWorkspace(true);

    const channel = supabase
      .channel('daytrade_workspace_live')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'daytrade_workspace',
          filter: `id=eq.${WORKSPACE_ID}`,
        },
        (payload) => {
          if (!alive || remoteApplyingRef.current) return;
          if (payload.new?.data && typeof payload.new.data === 'object') {
            const next = normalizeStore(payload.new.data);
            setStore(next);
            writeLocalCache(next);
            setSyncState('synced');
            setSyncError('');
            setLastSyncedAt(new Date().toLocaleTimeString('zh-TW'));
          }
        }
      )
      .subscribe();

    const pollInterval = window.setInterval(() => {
      if (alive && !remoteApplyingRef.current) {
        pullCloudWorkspace(false);
      }
    }, 15000);

    return () => {
      alive = false;
      authListener?.subscription?.unsubscribe();
      supabase.removeChannel(channel);
      window.clearInterval(pollInterval);
    };
  }, []);

  async function handleAdminLogin(e) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    try {
      const { data, error } = await withTimeout(
        supabase.auth.signInWithPassword({
          email: authEmail.trim(),
          password: authPassword,
        }),
        6000
      );
      if (error) throw error;
      setUser(data.user);
      setGuestPreview(false);
      setShowAuthModal(false);
      setAuthPassword('');
      showToast('版主登入成功');
      await pullCloudWorkspace(false);
    } catch (err) {
      setAuthError(err?.message || '登入失敗');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut().catch(() => {});
    setUser(null);
    setGuestPreview(false);
    showToast('已登出');
  }

  function handleUnlockPasscode(e) {
    e.preventDefault();
    if (passInput.trim() === GROUP_PASSCODE) {
      setUnlocked(true);
      setPassError('');
      pullCloudWorkspace(true);
    } else {
      setPassError('暗號錯誤');
    }
  }

  const dayTargets = useMemo(() => {
    const list = store.days?.[selectedDate];
    return Array.isArray(list) ? list : [];
  }, [store.days, selectedDate]);

  const filteredTargets = useMemo(() => {
    return dayTargets.filter((item) => {
      const dirs = normalizeDirections(item);
      if (directionFilter === 'long' && !dirs.includes('long')) return false;
      if (directionFilter === 'short' && !dirs.includes('short')) return false;
      if (
        directionFilter === 'both' &&
        !(dirs.includes('long') && dirs.includes('short'))
      ) {
        return false;
      }
      if (strategyFilter !== 'all' && item.strategy !== strategyFilter) {
        return false;
      }
      return true;
    });
  }, [dayTargets, directionFilter, strategyFilter]);

  const datesWithData = useMemo(() => {
    return Object.keys(store.days || {})
      .filter((d) => Array.isArray(store.days[d]) && store.days[d].length > 0)
      .sort((a, b) => b.localeCompare(a));
  }, [store.days]);

  function openNewTarget() {
    setEditingTarget({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      code: '',
      name: '',
      directions: ['long'],
      support: '',
      resistance: '',
      strategy: store.strategies?.[0] || DEFAULT_STRATEGIES[0],
      script: '',
      entryPrice: '',
      exitPrice: '',
      lots: 1,
      result: 'none',
      chartUrl: '',
    });
    setShowTargetModal(true);
  }

  function openEditTarget(item) {
    setEditingTarget({ ...item, directions: normalizeDirections(item) });
    setShowTargetModal(true);
  }

  function toggleDirection(key) {
    setEditingTarget((prev) => {
      if (!prev) return prev;
      const current = normalizeDirections(prev);
      const exists = current.includes(key);
      const next = exists
        ? current.filter((d) => d !== key)
        : [...current, key];
      return { ...prev, directions: next.length ? next : [key] };
    });
  }

  async function handleSaveTarget(e) {
    e.preventDefault();
    if (!editingTarget) return;
    const cleanCode = String(editingTarget.code || '').trim().toUpperCase();
    if (!cleanCode) {
      showToast('請輸入股票代號');
      return;
    }

    const item = {
      ...editingTarget,
      code: cleanCode,
      name: String(editingTarget.name || '').trim(),
      directions: normalizeDirections(editingTarget),
      support: String(editingTarget.support || '').trim(),
      resistance: String(editingTarget.resistance || '').trim(),
      script: String(editingTarget.script || '').trim(),
      chartUrl: String(editingTarget.chartUrl || '').trim(),
    };

    const currentList = Array.isArray(store.days?.[selectedDate])
      ? store.days[selectedDate]
      : [];
    const existsIdx = currentList.findIndex((t) => t.id === item.id);
    const nextList =
      existsIdx >= 0
        ? currentList.map((t, i) => (i === existsIdx ? item : t))
        : [item, ...currentList];

    setShowTargetModal(false);
    setEditingTarget(null);
    await saveWorkspace(
      { ...store, days: { ...store.days, [selectedDate]: nextList } },
      existsIdx >= 0 ? '已更新標的' : '已新增標的'
    );
  }

  async function handleDeleteTarget(id) {
    const currentList = Array.isArray(store.days?.[selectedDate])
      ? store.days[selectedDate]
      : [];
    await saveWorkspace(
      {
        ...store,
        days: {
          ...store.days,
          [selectedDate]: currentList.filter((t) => t.id !== id),
        },
      },
      '已刪除標的'
    );
  }

  async function handleResultChange(id, result) {
    const currentList = Array.isArray(store.days?.[selectedDate])
      ? store.days[selectedDate]
      : [];
    await saveWorkspace(
      {
        ...store,
        days: {
          ...store.days,
          [selectedDate]: currentList.map((t) =>
            t.id === id ? { ...t, result } : t
          ),
        },
      },
      '已更新盤後判定'
    );
  }

  async function handleImportScript(e) {
    e.preventDefault();
    const parsed = parseLineScript(scriptText);
    if (!parsed) return;
    const currentList = Array.isArray(store.days?.[selectedDate])
      ? store.days[selectedDate]
      : [];
    setShowScriptModal(false);
    setScriptText('');
    await saveWorkspace(
      { ...store, days: { ...store.days, [selectedDate]: [parsed, ...currentList] } },
      '已匯入劇本'
    );
  }

  const dayStats = useMemo(() => {
    let wins = 0;
    let losses = 0;
    let netPnl = 0;
    dayTargets.forEach((t) => {
      const c = calcTradePnl(t, store.settings);
      if (t.result === 'win') wins += 1;
      if (t.result === 'loss') losses += 1;
      if (t.result === 'win' || t.result === 'loss') netPnl += c.netPnl;
    });
    const settled = wins + losses;
    return {
      count: dayTargets.length,
      wins,
      losses,
      winRate: settled ? ((wins / settled) * 100).toFixed(1) : '0.0',
      netPnl,
    };
  }, [dayTargets, store.settings]);

  const totalStats = useMemo(() => {
    const rows = Object.entries(store.days || {})
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, arr]) => {
        const list = Array.isArray(arr) ? arr : [];
        let wins = 0;
        let losses = 0;
        let netPnl = 0;
        list.forEach((t) => {
          const c = calcTradePnl(t, store.settings);
          if (t.result === 'win') wins += 1;
          if (t.result === 'loss') losses += 1;
          if (t.result === 'win' || t.result === 'loss') netPnl += c.netPnl;
        });
        const settled = wins + losses;
        return {
          date,
          count: list.length,
          wins,
          losses,
          winRate: settled ? ((wins / settled) * 100).toFixed(1) : '0.0',
          netPnl,
        };
      });

    const netPnl = rows.reduce((s, r) => s + r.netPnl, 0);
    const wins = rows.reduce((s, r) => s + r.wins, 0);
    const losses = rows.reduce((s, r) => s + r.losses, 0);
    const settled = wins + losses;

    return {
      rows,
      netPnl,
      wins,
      losses,
      winRate: settled ? ((wins / settled) * 100).toFixed(1) : '0.0',
    };
  }, [store.days, store.settings]);

  function handleCopyReport() {
    const txt = [
      `【${formatDateLabel(selectedDate)} 當沖規劃與績效】`,
      `標的 ${dayStats.count} 檔｜${dayStats.wins}勝/${dayStats.losses}敗（勝率 ${dayStats.winRate}%）｜淨損益 ${dayStats.netPnl >= 0 ? '+' : ''}${dayStats.netPnl} 元`,
      ...filteredTargets.map(
        (t) =>
          `• ${t.code} ${t.name || ''} [${formatDirectionText(normalizeDirections(t))}] 撐:${t.support || '—'} / 壓:${t.resistance || '—'}｜${t.strategy || ''}`
      ),
    ].join('\n');
    navigator.clipboard?.writeText(txt);
    showToast('已複製戰報');
  }

  function handleExportJson() {
    const blob = new Blob([JSON.stringify(store, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tw-daytrade-${selectedDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已下載備份');
  }

  async function handleImportJson(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const parsed = normalizeStore(JSON.parse(await f.text()));
      await saveWorkspace(parsed, '已還原備份');
    } catch {
      showToast('備份檔格式錯誤');
    } finally {
      e.target.value = '';
    }
  }

  if (!unlocked && !user) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlockPasscode}
          className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-3"
        >
          <div className="font-bold text-amber-400">群組暗號驗證</div>
          <input
            type="password"
            value={passInput}
            onChange={(e) => setPassInput(e.target.value)}
            placeholder="輸入群組暗號"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          />
          {passError && <p className="text-xs text-rose-400">{passError}</p>}
          <button
            type="submit"
            className="w-full rounded-lg bg-amber-500 py-2 text-sm font-semibold text-slate-950"
          >
            進入看板
          </button>
          <button
            type="button"
            onClick={() => {
              setUnlocked(true);
              setShowAuthModal(true);
            }}
            className="w-full text-xs text-slate-400 underline"
          >
            版主登入
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-12">
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 rounded-xl bg-amber-500 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-950 shadow-lg">
          {toast}
        </div>
      )}

      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-base sm:text-lg font-bold text-white">
              台股當沖規劃與盤後績效表
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5">
              <span
                className={`px-2 py-0.5 rounded-full border ${
                  syncState === 'error'
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                    : syncState === 'syncing'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                }`}
              >
                {syncState === 'error'
                  ? '同步異常'
                  : syncState === 'syncing'
                  ? '同步中...'
                  : 'Supabase 已連線'}
              </span>
              {lastSyncedAt && <span>最後同步：{lastSyncedAt}</span>}
              <button
                type="button"
                onClick={() => pullCloudWorkspace(true)}
                className="underline hover:text-amber-300"
              >
                重整雲端
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs sm:text-sm"
            />
            <button
              type="button"
              onClick={handleExportJson}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs"
            >
              備份
            </button>
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs"
                >
                  還原
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  onChange={handleImportJson}
                  className="hidden"
                />
              </>
            )}
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => setGuestPreview((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                    guestPreview
                      ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                      : 'border-slate-700 bg-slate-900'
                  }`}
                >
                  {guestPreview ? '結束群友視角' : '群友視角'}
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300"
                >
                  登出
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
              >
                版主登入
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-4 space-y-4">
        {syncError && (
          <div className="rounded-xl border border-rose-500/50 bg-rose-950/50 px-4 py-2.5 text-xs sm:text-sm text-rose-200 flex items-center justify-between gap-2">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={() => setSyncError('')}
              className="text-rose-300 hover:text-white"
            >
              ✕
            </button>
          </div>
        )}

        {dayTargets.length === 0 && datesWithData.length > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs sm:text-sm text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              {formatDateLabel(selectedDate)} 尚無標的；最近有資料日期為{' '}
              <strong>{formatDateLabel(datesWithData[0])}</strong>
            </span>
            <button
              type="button"
              onClick={() => setSelectedDate(datesWithData[0])}
              className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-slate-950"
            >
              前往 {formatDateLabel(datesWithData[0])}
            </button>
          </div>
        )}

        <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`rounded-lg px-3.5 py-2 text-sm ${
              activeTab === 'list'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'bg-slate-900 text-slate-300'
            }`}
          >
            每日標的清單（{dayStats.count}）
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('stats')}
            className={`rounded-lg px-3.5 py-2 text-sm ${
              activeTab === 'stats'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'bg-slate-900 text-slate-300'
            }`}
          >
            績效表統計
          </button>
        </div>

        {activeTab === 'list' ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                <div className="text-xs text-slate-400">當日標的</div>
                <div className="text-lg font-bold">{dayStats.count} 檔</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                <div className="text-xs text-slate-400">當日勝率</div>
                <div className="text-lg font-bold text-amber-400">
                  {dayStats.winRate}%{' '}
                  <span className="text-xs font-normal text-slate-400">
                    ({dayStats.wins}勝/{dayStats.losses}敗)
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 col-span-2 sm:col-span-1">
                <div className="text-xs text-slate-400">當日淨損益</div>
                <div
                  className={`text-lg font-bold ${
                    dayStats.netPnl > 0
                      ? 'text-rose-400'
                      : dayStats.netPnl < 0
                      ? 'text-emerald-400'
                      : ''
                  }`}
                >
                  {dayStats.netPnl > 0 ? '+' : ''}
                  {dayStats.netPnl.toLocaleString()} 元
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('card')}
                    className={`rounded-md px-2.5 py-1 text-xs ${
                      viewMode === 'card'
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-300'
                    }`}
                  >
                    完整卡片
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('compact_sr')}
                    className={`rounded-md px-2.5 py-1 text-xs ${
                      viewMode === 'compact_sr'
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-300'
                    }`}
                  >
                    撐壓簡易條列
                  </button>
                </div>

                <select
                  value={directionFilter}
                  onChange={(e) => setDirectionFilter(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs"
                >
                  <option value="all">全部方向</option>
                  <option value="long">含偏多</option>
                  <option value="short">含偏空</option>
                  <option value="both">多空皆可</option>
                </select>

                <select
                  value={strategyFilter}
                  onChange={(e) => setStrategyFilter(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs"
                >
                  <option value="all">所有策略</option>
                  {(store.strategies || DEFAULT_STRATEGIES).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyReport}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs"
                >
                  複製戰報
                </button>
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowScriptModal(true)}
                      className="rounded-lg border border-emerald-600/50 bg-emerald-600/20 px-2.5 py-1.5 text-xs text-emerald-200"
                    >
                      貼上劇本
                    </button>
                    <button
                      type="button"
                      onClick={openNewTarget}
                      className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
                    >
                      + 新增標的
                    </button>
                  </>
                )}
              </div>
            </div>

            {viewMode === 'compact_sr' ? (
              <CompactSupportResistanceList
                items={filteredTargets}
                canEdit={canEdit}
                onEdit={openEditTarget}
                onDelete={handleDeleteTarget}
              />
            ) : filteredTargets.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center space-y-3">
                <p className="text-sm text-slate-400">目前尚無規劃標的。</p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={openNewTarget}
                    className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950"
                  >
                    + 新增第一檔標的
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTargets.map((item) => {
                  const dirs = normalizeDirections(item);
                  const pnl = calcTradePnl(item, store.settings);
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-slate-800 bg-slate-900/85 p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-sm font-bold text-amber-400">
                              {item.code}
                            </span>
                            <span className="font-bold text-white">
                              {item.name}
                            </span>
                            <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-200">
                              {formatDirectionText(dirs)}
                            </span>
                            <span className="text-xs text-sky-300">
                              {item.strategy}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs">
                            <span className="text-emerald-400">
                              支撐：<strong>{item.support || '未設'}</strong>
                            </span>
                            <span className="text-rose-400">
                              壓力：<strong>{item.resistance || '未設'}</strong>
                            </span>
                            {item.entryPrice && (
                              <span className="text-slate-300">
                                進場：{item.entryPrice}
                              </span>
                            )}
                            {item.exitPrice && (
                              <span className="text-slate-300">
                                出場：{item.exitPrice}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {item.chartUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewChartUrl(item.chartUrl)}
                              className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs text-sky-300"
                            >
                              走勢圖
                            </button>
                          )}
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditTarget(item)}
                                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs"
                              >
                                修改
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTarget(item.id)}
                                className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-300"
                              >
                                刪除
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {item.script && (
                        <div className="rounded-xl bg-slate-950/80 border border-slate-800/80 px-3 py-2 text-xs text-slate-300 whitespace-pre-line">
                          {item.script}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-400">判定：</span>
                          {canEdit ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleResultChange(item.id, 'win')}
                                className={`px-2 py-0.5 rounded ${
                                  item.result === 'win'
                                    ? 'bg-rose-500 text-white font-semibold'
                                    : 'bg-slate-800 text-slate-300'
                                }`}
                              >
                                盈
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleResultChange(item.id, 'loss')
                                }
                                className={`px-2 py-0.5 rounded ${
                                  item.result === 'loss'
                                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                                    : 'bg-slate-800 text-slate-300'
                                }`}
                              >
                                虧
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleResultChange(item.id, 'none')
                                }
                                className={`px-2 py-0.5 rounded ${
                                  !item.result || item.result === 'none'
                                    ? 'bg-slate-600 text-white font-semibold'
                                    : 'bg-slate-800 text-slate-300'
                                }`}
                              >
                                待驗證
                              </button>
                            </>
                          ) : (
                            <span>
                              {item.result === 'win'
                                ? '盈'
                                : item.result === 'loss'
                                ? '虧'
                                : '待驗證'}
                            </span>
                          )}
                        </div>

                        <div>
                          淨損益：
                          <strong
                            className={
                              pnl.netPnl > 0
                                ? 'text-rose-400'
                                : pnl.netPnl < 0
                                ? 'text-emerald-400'
                                : ''
                            }
                          >
                            {pnl.netPnl > 0 ? '+' : ''}
                            {pnl.netPnl} 元
                          </strong>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="text-xs text-slate-400">累計勝率</div>
                <div className="text-xl font-bold text-amber-400 mt-1">
                  {totalStats.winRate}%
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="text-xs text-slate-400">累計勝敗</div>
                <div className="text-xl font-bold mt-1">
                  {totalStats.wins}勝 / {totalStats.losses}敗
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="text-xs text-slate-400">累計淨損益</div>
                <div
                  className={`text-xl font-bold mt-1 ${
                    totalStats.netPnl > 0
                      ? 'text-rose-400'
                      : totalStats.netPnl < 0
                      ? 'text-emerald-400'
                      : ''
                  }`}
                >
                  {totalStats.netPnl > 0 ? '+' : ''}
                  {totalStats.netPnl.toLocaleString()} 元
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">日期</th>
                    <th className="py-2.5 px-3">標的數</th>
                    <th className="py-2.5 px-3">勝/敗</th>
                    <th className="py-2.5 px-3">勝率</th>
                    <th className="py-2.5 px-3">淨損益</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {totalStats.rows.map((r) => (
                    <tr key={r.date}>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDate(r.date);
                            setActiveTab('list');
                          }}
                          className="text-amber-400 hover:underline"
                        >
                          {formatDateLabel(r.date)}
                        </button>
                      </td>
                      <td className="py-2.5 px-3">{r.count} 檔</td>
                      <td className="py-2.5 px-3">
                        {r.wins}/{r.losses}
                      </td>
                      <td className="py-2.5 px-3">{r.winRate}%</td>
                      <td
                        className={`py-2.5 px-3 font-semibold ${
                          r.netPnl > 0
                            ? 'text-rose-400'
                            : r.netPnl < 0
                            ? 'text-emerald-400'
                            : ''
                        }`}
                      >
                        {r.netPnl > 0 ? '+' : ''}
                        {r.netPnl.toLocaleString()} 元
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {showTargetModal && editingTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveTarget}
            className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-3 my-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-white">標的設定</h2>
              <button
                type="button"
                onClick={() => setShowTargetModal(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  代號 *
                </label>
                <input
                  type="text"
                  required
                  value={editingTarget.code}
                  onChange={(e) =>
                    setEditingTarget((p) => ({ ...p, code: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  名稱
                </label>
                <input
                  type="text"
                  value={editingTarget.name}
                  onChange={(e) =>
                    setEditingTarget((p) => ({ ...p, name: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                偏多／偏空觀察（可複選）
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {DIRECTION_OPTIONS.map((opt) => {
                  const active = normalizeDirections(editingTarget).includes(
                    opt.key
                  );
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => toggleDirection(opt.key)}
                      className={`rounded-lg border px-3 py-1.5 text-xs ${
                        active
                          ? 'border-amber-400 bg-amber-500 text-slate-950 font-semibold'
                          : 'border-slate-700 bg-slate-950 text-slate-300'
                      }`}
                    >
                      {active ? `✓ ${opt.label}` : opt.label}
                    </button>
                  );
                })}
                <span className="text-xs text-amber-300">
                  {formatDirectionText(normalizeDirections(editingTarget))}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  支撐
                </label>
                <input
                  type="text"
                  value={editingTarget.support}
                  onChange={(e) =>
                    setEditingTarget((p) => ({ ...p, support: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  壓力
                </label>
                <input
                  type="text"
                  value={editingTarget.resistance}
                  onChange={(e) =>
                    setEditingTarget((p) => ({
                      ...p,
                      resistance: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">策略</label>
              <select
                value={editingTarget.strategy}
                onChange={(e) =>
                  setEditingTarget((p) => ({ ...p, strategy: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              >
                {(store.strategies || DEFAULT_STRATEGIES).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">劇本</label>
              <textarea
                rows={3}
                value={editingTarget.script}
                onChange={(e) =>
                  setEditingTarget((p) => ({ ...p, script: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  進場價
                </label>
                <input
                  type="number"
                  step="any"
                  value={editingTarget.entryPrice}
                  onChange={(e) =>
                    setEditingTarget((p) => ({
                      ...p,
                      entryPrice: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  出場價
                </label>
                <input
                  type="number"
                  step="any"
                  value={editingTarget.exitPrice}
                  onChange={(e) =>
                    setEditingTarget((p) => ({
                      ...p,
                      exitPrice: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  張數
                </label>
                <input
                  type="number"
                  min="1"
                  value={editingTarget.lots}
                  onChange={(e) =>
                    setEditingTarget((p) => ({ ...p, lots: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  判定
                </label>
                <select
                  value={editingTarget.result || 'none'}
                  onChange={(e) =>
                    setEditingTarget((p) => ({ ...p, result: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm"
                >
                  <option value="none">待驗證</option>
                  <option value="win">盈</option>
                  <option value="loss">虧</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                走勢圖連結
              </label>
              <input
                type="url"
                value={editingTarget.chartUrl || ''}
                onChange={(e) =>
                  setEditingTarget((p) => ({ ...p, chartUrl: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTargetModal(false)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-300"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950"
              >
                儲存並同步
              </button>
            </div>
          </form>
        </div>
      )}

      {showScriptModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleImportScript}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-white">貼上 LINE 劇本</h2>
              <button
                type="button"
                onClick={() => setShowScriptModal(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <textarea
              rows={5}
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
              placeholder={'2330 台積電\n支撐 980 壓力 1010\n劇本1：開盤站穩 1000 偏多觀察'}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowScriptModal(false)}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950"
              >
                匯入並儲存
              </button>
            </div>
          </form>
        </div>
      )}

      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleAdminLogin}
            className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-white">版主管理登入</h2>
              <button
                type="button"
                onClick={() => setShowAuthModal(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <input
              type="email"
              required
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              placeholder="密碼"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
            {authError && <p className="text-xs text-rose-400">{authError}</p>}
            <button
              type="submit"
              disabled={authLoading}
              className="w-full rounded-lg bg-amber-500 py-2 text-sm font-semibold text-slate-950"
            >
              {authLoading ? '登入中...' : '登入'}
            </button>
          </form>
        </div>
      )}

      {previewChartUrl && (
        <div
          onClick={() => setPreviewChartUrl('')}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full rounded-2xl border border-slate-700 bg-slate-900 p-3 space-y-2"
          >
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewChartUrl('')}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <img
              src={previewChartUrl}
              alt="走勢圖預覽"
              className="w-full max-h-[75vh] object-contain rounded-lg bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
}
