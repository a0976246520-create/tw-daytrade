import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  Plus,
  Trash2,
  Edit3,
  Check,
  X,
  Copy,
  Download,
  Upload,
  Lock,
  Unlock,
  Eye,
  LogOut,
  RefreshCw,
  AlertTriangle,
  Layers,
  List,
  BarChart3,
  Image as ImageIcon,
  ClipboardPaste,
} from 'lucide-react';

const SUPABASE_URL = 'https://yvojpeixvftxoavswasn.supabase.co';
const SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable_qUYlpMcZnA8TYZ2pCBv3xg_charTruZ';
const WORKSPACE_ID = 'shared_workspace';
const ADMIN_EMAIL = 'a0976246520@gmail.com';
const GROUP_PASSCODE = '';
const LOCAL_CACHE_KEY = 'tw_daytrade_supabase_clean_v1';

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

function fmtDate(d) {
  return d ? d.replace(/-/g, '/') : '';
}

function getDirs(item) {
  if (Array.isArray(item?.directions) && item.directions.length > 0) {
    return item.directions.filter((x) => x === 'long' || x === 'short');
  }
  if (item?.direction === 'long' || item?.direction === 'short') {
    return [item.direction];
  }
  return ['long'];
}

function getDirLabel(dirs) {
  const hasLong = dirs.includes('long');
  const hasShort = dirs.includes('short');
  if (hasLong && hasShort) return '多空皆可';
  if (hasLong) return '偏多觀察';
  if (hasShort) return '偏空觀察';
  return '未指定';
}

function emptyStore() {
  return {
    days: {},
    strategies: [...DEFAULT_STRATEGIES],
    settings: { feeDiscount: 2, taxMode: 'daytrade_half', includeCost: true },
  };
}

function cleanStore(raw) {
  const base = emptyStore();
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

function readLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    return raw ? cleanStore(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeLocal(data) {
  try {
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(data));
  } catch {}
}

function calcPnl(item, settings) {
  const entry = Number(item.entryPrice) || 0;
  const exit = Number(item.exitPrice) || 0;
  const lots = Math.max(1, Number(item.lots) || 1);
  const shares = lots * 1000;
  const tradeValue = entry * shares;

  if (!item.result || item.result === 'none' || entry <= 0 || exit <= 0) {
    return { netPnl: 0, tradeValue };
  }

  const isShort = getDirs(item)[0] === 'short';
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

function parseScript(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return null;

  const first = lines[0];
  const codeMatch = first.match(/\b(\d{4,6}[A-Za-z]?)\b/);
  const code = codeMatch ? codeMatch[1] : '2330';
  const name =
    first.replace(code, '').replace(/[:：\-—|\/]+/g, ' ').trim() || '自選標的';

  const all = lines.join('\n');
  const directions = [];
  if (/多|做多|偏多|突破|支撐|承接/.test(all)) directions.push('long');
  if (/空|做空|偏空|跌破|壓力|壓回/.test(all)) directions.push('short');
  if (!directions.length) directions.push('long');

  const supMatch = all.match(/撐|支撐[:：]?\s*([0-9.,\s]+)/);
  const resMatch = all.match(/壓|壓力[:：]?\s*([0-9.,\s]+)/);
  const entryMatch = all.match(/進場|掛單|成本[:：]?\s*([0-9.]+)/);
  const slMatch = all.match(/停損|SL[:：]?\s*([0-9.]+)/i);
  const tpMatch = all.match(/停利|TP[:：]?\s*([0-9.]+)/i);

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
    stopLoss: slMatch ? slMatch[1] : '',
    takeProfit: tpMatch ? tpMatch[1] : '',
    exitPrice: '',
    lots: 1,
    result: 'none',
    chartUrl: '',
  };
}

function CompactList({ items, canEdit, onEdit, onDelete }) {
  if (!items.length) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 text-center text-sm text-slate-400">
        目前日期尚無標的資料。
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900/85">
      {items.map((item) => {
        const dirs = getDirs(item);
        const label = getDirLabel(dirs);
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
                  {label}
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
                  className="p-1.5 rounded text-slate-400 hover:text-amber-300 hover:bg-slate-800"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(item.id)}
                  className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                >
                  <Trash2 className="w-3.5 h-3.5" />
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
  const [store, setStore] = useState(() => readLocal() || emptyStore());
  const [selectedDate, setSelectedDate] = useState(() => getTodayStr());
  const [activeTab, setActiveTab] = useState('list');
  const [viewMode, setViewMode] = useState('card');
  const [dirFilter, setDirFilter] = useState('all');
  const [stratFilter, setStratFilter] = useState('all');

  const [user, setUser] = useState(null);
  const [guestMode, setGuestMode] = useState(false);
  const [unlocked, setUnlocked] = useState(() => !GROUP_PASSCODE);
  const [passInput, setPassInput] = useState('');
  const [passErr, setPassErr] = useState('');

  const [showAuth, setShowAuth] = useState(false);
  const [email, setEmail] = useState(ADMIN_EMAIL);
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authErr, setAuthErr] = useState('');

  const [syncState, setSyncState] = useState('idle');
  const [syncErr, setSyncErr] = useState('');
  const [syncedAt, setSyncedAt] = useState('');
  const [toast, setToast] = useState('');

  const [editing, setEditing] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [showScript, setShowScript] = useState(false);
  const [scriptText, setScriptText] = useState('');
  const [chartPreview, setChartPreview] = useState('');

  const fileRef = useRef(null);
  const toastTimer = useRef(null);
  const remoteLock = useRef(false);

  const canEdit = Boolean(user) && !guestMode;

  function notify(msg) {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2500);
  }

  async function pullCloud(showLoading = false) {
    if (showLoading) setSyncState('syncing');
    try {
      const { data, error } = await supabase
        .from('daytrade_workspace')
        .select('data, updated_at')
        .eq('id', WORKSPACE_ID)
        .maybeSingle();

      if (error) throw new Error(error.message);

      if (data?.data && Object.keys(data.data).length > 0) {
        const next = cleanStore(data.data);
        remoteLock.current = true;
        setStore(next);
        writeLocal(next);
        window.setTimeout(() => {
          remoteLock.current = false;
        }, 50);
      }

      setSyncState('synced');
      setSyncErr('');
      if (data?.updated_at) {
        setSyncedAt(new Date(data.updated_at).toLocaleTimeString('zh-TW'));
      }
    } catch (err) {
      setSyncState('error');
      setSyncErr(`讀取失敗：${err?.message || '未知錯誤'}`);
    }
  }

  async function saveStore(nextRaw, label = '已儲存') {
    const next = cleanStore(nextRaw);
    setStore(next);
    writeLocal(next);

    const { data: sessData } = await supabase.auth.getSession();
    const activeUser = sessData?.session?.user || user;

    if (!activeUser) {
      setSyncErr('尚未登入版主帳號，資料僅存於本機；登入後才會寫入雲端與分享給群友。');
      notify(`${label}（本機暫存）`);
      return;
    }

    setSyncState('syncing');
    setSyncErr('');

    try {
      const { data, error } = await supabase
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
        .single();

      if (error) throw new Error(error.message);

      setSyncState('synced');
      setSyncErr('');
      setSyncedAt(
        data?.updated_at
          ? new Date(data.updated_at).toLocaleTimeString('zh-TW')
          : new Date().toLocaleTimeString('zh-TW')
      );
      notify(`${label}並已同步`);
    } catch (err) {
      setSyncState('error');
      setSyncErr(`Supabase 寫入失敗：${err?.message || '權限或網路錯誤'}`);
      notify('儲存失敗，請看上方紅字');
    }
  }

  useEffect(() => {
    let alive = true;

    supabase.auth.getSession().then(({ data }) => {
      if (alive) setUser(data?.session?.user || null);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_ev, session) => {
      if (alive) setUser(session?.user || null);
    });

    pullCloud(true);

    const channel = supabase
      .channel('workspace_sync_channel')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'daytrade_workspace',
          filter: `id=eq.${WORKSPACE_ID}`,
        },
        (payload) => {
          if (!alive || remoteLock.current) return;
          if (payload.new?.data && typeof payload.new.data === 'object') {
            const next = cleanStore(payload.new.data);
            setStore(next);
            writeLocal(next);
            setSyncState('synced');
            setSyncErr('');
            setSyncedAt(new Date().toLocaleTimeString('zh-TW'));
          }
        }
      )
      .subscribe();

    const poll = window.setInterval(() => {
      if (alive && !remoteLock.current) pullCloud(false);
    }, 15000);

    return () => {
      alive = false;
      sub?.subscription?.unsubscribe();
      supabase.removeChannel(channel);
      window.clearInterval(poll);
    };
  }, []);

  async function onLogin(e) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthErr('');
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      setUser(data.user);
      setGuestMode(false);
      setShowAuth(false);
      setPassword('');
      notify('版主登入成功');
      await pullCloud(false);
    } catch (err) {
      setAuthErr(err?.message || '登入失敗');
    } finally {
      setAuthBusy(false);
    }
  }

  async function onLogout() {
    await supabase.auth.signOut();
    setUser(null);
    setGuestMode(false);
    notify('已登出');
  }

  function onUnlock(e) {
    e.preventDefault();
    if (passInput.trim() === GROUP_PASSCODE) {
      setUnlocked(true);
      setPassErr('');
      pullCloud(true);
    } else {
      setPassErr('暗號錯誤');
    }
  }

  const dayList = useMemo(() => {
    const arr = store.days?.[selectedDate];
    return Array.isArray(arr) ? arr : [];
  }, [store.days, selectedDate]);

  const filteredList = useMemo(() => {
    return dayList.filter((item) => {
      const dirs = getDirs(item);
      if (dirFilter === 'long' && !dirs.includes('long')) return false;
      if (dirFilter === 'short' && !dirs.includes('short')) return false;
      if (dirFilter === 'both' && !(dirs.includes('long') && dirs.includes('short')))
        return false;
      if (stratFilter !== 'all' && item.strategy !== stratFilter) return false;
      return true;
    });
  }, [dayList, dirFilter, stratFilter]);

  const datesWithData = useMemo(() => {
    return Object.keys(store.days || {})
      .filter((d) => Array.isArray(store.days[d]) && store.days[d].length > 0)
      .sort((a, b) => b.localeCompare(a));
  }, [store.days]);

  function openAdd() {
    setEditing({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      code: '',
      name: '',
      directions: ['long'],
      support: '',
      resistance: '',
      strategy: store.strategies?.[0] || DEFAULT_STRATEGIES[0],
      script: '',
      entryPrice: '',
      stopLoss: '',
      takeProfit: '',
      exitPrice: '',
      lots: 1,
      result: 'none',
      chartUrl: '',
    });
    setShowModal(true);
  }

  function openEdit(item) {
    setEditing({ ...item, directions: getDirs(item) });
    setShowModal(true);
  }

  function toggleDir(key) {
    setEditing((prev) => {
      if (!prev) return prev;
      const cur = getDirs(prev);
      const exists = cur.includes(key);
      const next = exists ? cur.filter((x) => x !== key) : [...cur, key];
      return { ...prev, directions: next.length ? next : [key] };
    });
  }

  async function onSaveItem(e) {
    e.preventDefault();
    if (!editing) return;
    const code = String(editing.code || '').trim().toUpperCase();
    if (!code) {
      notify('請輸入股票代號');
      return;
    }

    const item = {
      ...editing,
      code,
      name: String(editing.name || '').trim(),
      directions: getDirs(editing),
      support: String(editing.support || '').trim(),
      resistance: String(editing.resistance || '').trim(),
      script: String(editing.script || '').trim(),
      chartUrl: String(editing.chartUrl || '').trim(),
    };

    const cur = Array.isArray(store.days?.[selectedDate])
      ? store.days[selectedDate]
      : [];
    const idx = cur.findIndex((x) => x.id === item.id);
    const nextDay =
      idx >= 0 ? cur.map((x, i) => (i === idx ? item : x)) : [item, ...cur];

    setShowModal(false);
    setEditing(null);
    await saveStore(
      { ...store, days: { ...store.days, [selectedDate]: nextDay } },
      idx >= 0 ? '已更新標的' : '已新增標的'
    );
  }

  async function onDeleteItem(id) {
    const cur = Array.isArray(store.days?.[selectedDate])
      ? store.days[selectedDate]
      : [];
    await saveStore(
      {
        ...store,
        days: { ...store.days, [selectedDate]: cur.filter((x) => x.id !== id) },
      },
      '已刪除標的'
    );
  }

  async function onSetResult(id, result) {
    const cur = Array.isArray(store.days?.[selectedDate])
      ? store.days[selectedDate]
      : [];
    await saveStore(
      {
        ...store,
        days: {
          ...store.days,
          [selectedDate]: cur.map((x) => (x.id === id ? { ...x, result } : x)),
        },
      },
      '已更新判定'
    );
  }

  async function onAddScript(e) {
    e.preventDefault();
    const parsed = parseScript(scriptText);
    if (!parsed) return;
    const cur = Array.isArray(store.days?.[selectedDate])
      ? store.days[selectedDate]
      : [];
    setShowScript(false);
    setScriptText('');
    await saveStore(
      { ...store, days: { ...store.days, [selectedDate]: [parsed, ...cur] } },
      '已匯入劇本'
    );
  }

  const daySummary = useMemo(() => {
    let wins = 0;
    let losses = 0;
    let netPnl = 0;
    let value = 0;
    dayList.forEach((t) => {
      const c = calcPnl(t, store.settings);
      if (t.result === 'win') wins += 1;
      if (t.result === 'loss') losses += 1;
      if (t.result === 'win' || t.result === 'loss') {
        netPnl += c.netPnl;
        value += c.tradeValue;
      }
    });
    const settled = wins + losses;
    return {
      count: dayList.length,
      wins,
      losses,
      winRate: settled ? ((wins / settled) * 100).toFixed(1) : '0.0',
      retPct: value ? ((netPnl / value) * 100).toFixed(2) : '0.00',
      netPnl,
    };
  }, [dayList, store.settings]);

  const historySummary = useMemo(() => {
    const rows = Object.entries(store.days || {})
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, items]) => {
        const arr = Array.isArray(items) ? items : [];
        let wins = 0;
        let losses = 0;
        let netPnl = 0;
        arr.forEach((t) => {
          const c = calcPnl(t, store.settings);
          if (t.result === 'win') wins += 1;
          if (t.result === 'loss') losses += 1;
          if (t.result === 'win' || t.result === 'loss') netPnl += c.netPnl;
        });
        const settled = wins + losses;
        return {
          date,
          count: arr.length,
          wins,
          losses,
          winRate: settled ? ((wins / settled) * 100).toFixed(1) : '0.0',
          netPnl,
        };
      });

    const totalNetPnl = rows.reduce((s, r) => s + r.netPnl, 0);
    const totalWins = rows.reduce((s, r) => s + r.wins, 0);
    const totalLosses = rows.reduce((s, r) => s + r.losses, 0);
    const totalSettled = totalWins + totalLosses;

    return {
      rows,
      totalNetPnl,
      totalWins,
      totalLosses,
      overallWinRate: totalSettled
        ? ((totalWins / totalSettled) * 100).toFixed(1)
        : '0.0',
    };
  }, [store.days, store.settings]);

  function onCopyReport() {
    const text = [
      `【${fmtDate(selectedDate)} 當沖規劃與績效】`,
      `標的 ${daySummary.count} 檔｜${daySummary.wins}勝/${daySummary.losses}敗（勝率 ${daySummary.winRate}%）｜淨損益 ${daySummary.netPnl >= 0 ? '+' : ''}${daySummary.netPnl} 元`,
      ...filteredList.map(
        (t) =>
          `• ${t.code} ${t.name || ''} [${getDirLabel(getDirs(t))}] 撐:${t.support || '—'} / 壓:${t.resistance || '—'}｜${t.strategy || ''}`
      ),
    ].join('\n');
    navigator.clipboard?.writeText(text);
    notify('已複製戰報');
  }

  function onExport() {
    const blob = new Blob([JSON.stringify(store, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tw-daytrade-${selectedDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('已匯出備份');
  }

  async function onImportFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const parsed = cleanStore(JSON.parse(await f.text()));
      await saveStore(parsed, '已還原備份');
    } catch {
      notify('JSON 格式錯誤');
    } finally {
      e.target.value = '';
    }
  }

  if (!unlocked && !user) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <form
          onSubmit={onUnlock}
          className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-3"
        >
          <div className="flex items-center gap-2 text-amber-400 font-bold">
            <Lock className="w-4 h-4" />
            <span>群組暗號驗證</span>
          </div>
          <input
            type="password"
            value={passInput}
            onChange={(e) => setPassInput(e.target.value)}
            placeholder="輸入群組暗號"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          />
          {passErr && <p className="text-xs text-rose-400">{passErr}</p>}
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
              setShowAuth(true);
            }}
            className="w-full text-xs text-slate-400 hover:text-amber-300 underline"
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
              {syncedAt && <span>最後同步：{syncedAt}</span>}
              <button
                type="button"
                onClick={() => pullCloud(true)}
                className="inline-flex items-center gap-1 hover:text-amber-300"
              >
                <RefreshCw className="w-3 h-3" />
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
              onClick={onExport}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs hover:border-slate-500"
            >
              <Download className="w-3.5 h-3.5" />
              備份
            </button>
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs hover:border-slate-500"
                >
                  <Upload className="w-3.5 h-3.5" />
                  還原
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json"
                  onChange={onImportFile}
                  className="hidden"
                />
              </>
            )}
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => setGuestMode((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${
                    guestMode
                      ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                      : 'border-slate-700 bg-slate-900'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  {guestMode ? '結束群友視角' : '群友視角'}
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  登出
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuth(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
              >
                <Unlock className="w-3.5 h-3.5" />
                版主登入
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-4 space-y-4">
        {syncErr && (
          <div className="rounded-xl border border-rose-500/50 bg-rose-950/50 px-4 py-2.5 text-xs sm:text-sm text-rose-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{syncErr}</span>
            </div>
            <button type="button" onClick={() => setSyncErr('')}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {dayList.length === 0 && datesWithData.length > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs sm:text-sm text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              {fmtDate(selectedDate)} 尚無標的；最近有資料日期為{' '}
              <strong>{fmtDate(datesWithData[0])}</strong>
            </span>
            <button
              type="button"
              onClick={() => setSelectedDate(datesWithData[0])}
              className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-slate-950"
            >
              前往 {fmtDate(datesWithData[0])}
            </button>
          </div>
        )}

        <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm ${
              activeTab === 'list'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'bg-slate-900 text-slate-300'
            }`}
          >
            <Layers className="w-4 h-4" />
            每日標的清單（{daySummary.count}）
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('stats')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm ${
              activeTab === 'stats'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'bg-slate-900 text-slate-300'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            績效表統計
          </button>
        </div>

        {activeTab === 'list' ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                <div className="text-xs text-slate-400">當日標的</div>
                <div className="text-lg font-bold">{daySummary.count} 檔</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                <div className="text-xs text-slate-400">當日勝率</div>
                <div className="text-lg font-bold text-amber-400">
                  {daySummary.winRate}%{' '}
                  <span className="text-xs font-normal text-slate-400">
                    ({daySummary.wins}勝/{daySummary.losses}敗)
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                <div className="text-xs text-slate-400">加權報酬</div>
                <div className="text-lg font-bold text-sky-300">
                  {daySummary.retPct}%
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                <div className="text-xs text-slate-400">當日淨損益</div>
                <div
                  className={`text-lg font-bold ${
                    daySummary.netPnl > 0
                      ? 'text-rose-400'
                      : daySummary.netPnl < 0
                      ? 'text-emerald-400'
                      : ''
                  }`}
                >
                  {daySummary.netPnl > 0 ? '+' : ''}
                  {daySummary.netPnl.toLocaleString()} 元
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('card')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs ${
                      viewMode === 'card'
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-300'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    完整卡片
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('compact_sr')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs ${
                      viewMode === 'compact_sr'
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-300'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    撐壓簡易條列
                  </button>
                </div>

                <select
                  value={dirFilter}
                  onChange={(e) => setDirFilter(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs"
                >
                  <option value="all">全部方向</option>
                  <option value="long">含偏多</option>
                  <option value="short">含偏空</option>
                  <option value="both">多空皆可</option>
                </select>

                <select
                  value={stratFilter}
                  onChange={(e) => setStratFilter(e.target.value)}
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
                  onClick={onCopyReport}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs"
                >
                  <Copy className="w-3.5 h-3.5" />
                  複製戰報
                </button>
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowScript(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-600/50 bg-emerald-600/20 px-2.5 py-1.5 text-xs text-emerald-200"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      貼上劇本
                    </button>
                    <button
                      type="button"
                      onClick={openAdd}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      新增標的
                    </button>
                  </>
                )}
              </div>
            </div>

            {viewMode === 'compact_sr' ? (
              <CompactList
                items={filteredList}
                canEdit={canEdit}
                onEdit={openEdit}
                onDelete={onDeleteItem}
              />
            ) : filteredList.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center space-y-3">
                <p className="text-sm text-slate-400">目前尚無規劃標的。</p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={openAdd}
                    className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950"
                  >
                    + 新增第一檔標的
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredList.map((item) => {
                  const dirs = getDirs(item);
                  const pnl = calcPnl(item, store.settings);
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
                              {getDirLabel(dirs)}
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
                              onClick={() => setChartPreview(item.chartUrl)}
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs text-sky-300"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              走勢圖
                            </button>
                          )}
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(item)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                修改
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteItem(item.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-300"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
                                onClick={() => onSetResult(item.id, 'win')}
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
                                onClick={() => onSetResult(item.id, 'loss')}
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
                                onClick={() => onSetResult(item.id, 'none')}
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
                  {historySummary.overallWinRate}%
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="text-xs text-slate-400">累計勝敗</div>
                <div className="text-xl font-bold mt-1">
                  {historySummary.totalWins}勝 / {historySummary.totalLosses}敗
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="text-xs text-slate-400">累計淨損益</div>
                <div
                  className={`text-xl font-bold mt-1 ${
                    historySummary.totalNetPnl > 0
                      ? 'text-rose-400'
                      : historySummary.totalNetPnl < 0
                      ? 'text-emerald-400'
                      : ''
                  }`}
                >
                  {historySummary.totalNetPnl > 0 ? '+' : ''}
                  {historySummary.totalNetPnl.toLocaleString()} 元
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
                  {historySummary.rows.map((r) => (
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
                          {fmtDate(r.date)}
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

      {showModal && editing && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={onSaveItem}
            className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-3 my-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-white">標的設定</h2>
              <button type="button" onClick={() => setShowModal(false)}>
                <X className="w-5 h-5 text-slate-400" />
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
                  value={editing.code}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, code: e.target.value }))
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
                  value={editing.name}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, name: e.target.value }))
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
                  const active = getDirs(editing).includes(opt.key);
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => toggleDir(opt.key)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs ${
                        active
                          ? 'border-amber-400 bg-amber-500 text-slate-950 font-semibold'
                          : 'border-slate-700 bg-slate-950 text-slate-300'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5" />}
                      {opt.label}
                    </button>
                  );
                })}
                <span className="text-xs text-amber-300">
                  {getDirLabel(getDirs(editing))}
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
                  value={editing.support}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, support: e.target.value }))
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
                  value={editing.resistance}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, resistance: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">策略</label>
              <select
                value={editing.strategy}
                onChange={(e) =>
                  setEditing((p) => ({ ...p, strategy: e.target.value }))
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
                value={editing.script}
                onChange={(e) =>
                  setEditing((p) => ({ ...p, script: e.target.value }))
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
                  value={editing.entryPrice}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, entryPrice: e.target.value }))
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
                  value={editing.exitPrice}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, exitPrice: e.target.value }))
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
                  value={editing.lots}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, lots: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  判定
                </label>
                <select
                  value={editing.result || 'none'}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, result: e.target.value }))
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
                value={editing.chartUrl || ''}
                onChange={(e) =>
                  setEditing((p) => ({ ...p, chartUrl: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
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

      {showScript && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={onAddScript}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-white">貼上 LINE 劇本</h2>
              <button type="button" onClick={() => setShowScript(false)}>
                <X className="w-5 h-5 text-slate-400" />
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
                onClick={() => setShowScript(false)}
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

      {showAuth && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={onLogin}
            className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-white">版主管理登入</h2>
              <button type="button" onClick={() => setShowAuth(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="密碼"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
            {authErr && <p className="text-xs text-rose-400">{authErr}</p>}
            <button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-lg bg-amber-500 py-2 text-sm font-semibold text-slate-950"
            >
              {authBusy ? '登入中...' : '登入'}
            </button>
          </form>
        </div>
      )}

      {chartPreview && (
        <div
          onClick={() => setChartPreview('')}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full rounded-2xl border border-slate-700 bg-slate-900 p-3 space-y-2"
          >
            <div className="flex justify-end">
              <button type="button" onClick={() => setChartPreview('')}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <img
              src={chartPreview}
              alt="走勢圖預覽"
              className="w-full max-h-[75vh] object-contain rounded-lg bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
}
