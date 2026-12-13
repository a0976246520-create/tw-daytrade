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
  TrendingUp,
  TrendingDown,
  ClipboardPaste,
} from 'lucide-react';

// ============================================================================
// 1. Supabase 連線設定（已填入你的專案網址與 Publishable Key）
// ============================================================================
const SUPABASE_URL = 'https://yvojpeixvftxoavswasn.supabase.co';
const SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable_qUYlpMcZnA8TYZ2pCBv3xg_charTruZ';
const WORKSPACE_ID = 'shared_workspace';

// 群組閱覽暗號（可依需求修改；留空 '' 則群友免輸入暗號即可直接閱覽）
const GROUP_PASSCODE = '';
const ADMIN_EMAIL = 'a0976246520@gmail.com';
const LOCAL_CACHE_KEY = 'tw_daytrade_supabase_cache_v1';

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

// ============================================================================
// 2. 預設策略分類與日期工具
// ============================================================================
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

function formatDisplayDate(dateStr) {
  if (!dateStr) return '';
  return dateStr.replace(/-/g, '/');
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

function formatDirectionBadge(dirs) {
  const hasLong = dirs.includes('long');
  const hasShort = dirs.includes('short');
  if (hasLong && hasShort) return '多空皆可';
  if (hasLong) return '偏多觀察';
  if (hasShort) return '偏空觀察';
  return '未指定';
}

function createEmptyStore() {
  return {
    days: {},
    strategies: [...DEFAULT_STRATEGIES],
    settings: {
      feeDiscount: 2,
      taxMode: 'daytrade_half', // 'daytrade_half' (0.15%) | 'normal_stock' (0.3%)
      includeCost: true,
    },
  };
}

function normalizeStore(raw) {
  const base = createEmptyStore();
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

function loadLocalStore() {
  try {
    const text = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!text) return null;
    return normalizeStore(JSON.parse(text));
  } catch {
    return null;
  }
}

function saveLocalStore(store) {
  try {
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(store));
  } catch {
    // 忽略本機容量限制
  }
}

// ============================================================================
// 3. 損益試算工具（台股手續費 0.1425% × 折數、當沖證交稅 0.15% / 一般 0.3%）
// ============================================================================
function calcTradePnl(target, settings) {
  const entry = Number(target.entryPrice) || 0;
  const exit = Number(target.exitPrice) || 0;
  const lots = Math.max(1, Number(target.lots) || 1);
  const shares = lots * 1000;

  if (!target.result || target.result === 'none' || entry <= 0 || exit <= 0) {
    return {
      grossPnl: 0,
      netPnl: 0,
      returnPct: 0,
      tradeValue: entry * shares,
    };
  }

  const primaryDir = normalizeDirections(target)[0] || 'long';
  const isShort =
    target.tradeSide === 'short' ||
    (target.tradeSide !== 'long' && primaryDir === 'short');

  const grossPnl = isShort
    ? (entry - exit) * shares
    : (exit - entry) * shares;

  const tradeValue = entry * shares;
  const exitValue = exit * shares;

  let feeAndTax = 0;
  if (settings?.includeCost !== false) {
    const discount = (Number(settings?.feeDiscount) || 2) / 10;
    const buyFee = Math.max(20, Math.round(tradeValue * 0.001425 * discount));
    const sellFee = Math.max(20, Math.round(exitValue * 0.001425 * discount));
    const taxRate =
      settings?.taxMode === 'normal_stock' ? 0.003 : 0.0015;
    const tax = Math.round(exitValue * taxRate);
    feeAndTax = buyFee + sellFee + tax;
  }

  const netPnl = Math.round(grossPnl - feeAndTax);
  const returnPct = tradeValue > 0 ? (netPnl / tradeValue) * 100 : 0;

  return { grossPnl, netPnl, returnPct, tradeValue };
}

// ============================================================================
// 4. LINE 劇本簡易解析器
// ============================================================================
function parseLineScriptText(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return null;

  const firstLine = lines[0];
  const codeMatch = firstLine.match(/\b(\d{4,6}[A-Za-z]?)\b/);
  const code = codeMatch ? codeMatch[1] : '2330';
  const name = firstLine
    .replace(code, '')
    .replace(/[:：\-—|\/]+/g, ' ')
    .trim() || '自選標的';

  const directions = [];
  const fullText = lines.join('\n');
  if (/多|做多|偏多|突破|支撐|承接/.test(fullText)) directions.push('long');
  if (/空|做空|偏空|跌破|壓力|壓回/.test(fullText)) directions.push('short');
  if (directions.length === 0) directions.push('long');

  const supportMatch = fullText.match(/撐|支撐[:：]?\s*([0-9.,\s]+)/);
  const resMatch = fullText.match(/壓|壓力[:：]?\s*([0-9.,\s]+)/);
  const entryMatch = fullText.match(/進場|掛單|成本[:：]?\s*([0-9.]+)/);
  const slMatch = fullText.match(/停損|SL[:：]?\s*([0-9.]+)/i);
  const tpMatch = fullText.match(/停利|TP[:：]?\s*([0-9.]+)/i);

  const scriptLines = lines.slice(1);

  return {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    code,
    name,
    directions,
    support: supportMatch ? supportMatch[1].trim() : '',
    resistance: resMatch ? resMatch[1].trim() : '',
    strategy: DEFAULT_STRATEGIES[0],
    script: scriptLines.join('\n') || firstLine,
    entryPrice: entryMatch ? entryMatch[1] : '',
    stopLoss: slMatch ? slMatch[1] : '',
    takeProfit: tpMatch ? tpMatch[1] : '',
    exitPrice: '',
    lots: 1,
    result: 'none',
    chartUrl: '',
  };
}

// ============================================================================
// 5. 緊湊條列式「撐壓檢視」元件（只顯示標的、撐壓、策略、劇本）
// ============================================================================
function CompactSupportResistanceView({ items, onEdit, onDelete, canEdit }) {
  if (!items || items.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-8 text-center text-sm text-slate-400">
        目前日期尚無標的資料。
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-800/90 rounded-xl border border-slate-800 bg-slate-900/80 overflow-hidden">
      {items.map((item) => {
        const dirs = normalizeDirections(item);
        const dirLabel = formatDirectionBadge(dirs);
        const isBoth = dirs.includes('long') && dirs.includes('short');
        const isLongOnly = dirs.includes('long') && !isBoth;

        return (
          <div
            key={item.id}
            className="px-3 py-2 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1.5 hover:bg-slate-800/50 transition-colors"
          >
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
                <span className="font-bold text-amber-400 shrink-0">
                  {item.code} {item.name}
                </span>

                <span
                  className={`text-[11px] px-1.5 py-0.5 rounded font-medium ${
                    isBoth
                      ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                      : isLongOnly
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  }`}
                >
                  {dirLabel}
                </span>

                <span className="text-xs text-emerald-400">
                  撐：<strong className="font-semibold">{item.support || '—'}</strong>
                </span>

                <span className="text-xs text-rose-400">
                  壓：<strong className="font-semibold">{item.resistance || '—'}</strong>
                </span>

                <span className="text-xs text-sky-300">
                  策略：{item.strategy || '—'}
                </span>
              </div>

              {item.script && (
                <div className="text-xs text-slate-300 whitespace-pre-line leading-relaxed pl-2 border-l-2 border-amber-500/50">
                  劇本：{item.script}
                </div>
              )}
            </div>

            {canEdit && (
              <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                <button
                  type="button"
                  onClick={() => onEdit(item)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800"
                  title="編輯"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(item.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                  title="刪除"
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

// ============================================================================
// 6. 主應用程式
// ============================================================================
export default function App() {
  const [store, setStore] = useState(() => loadLocalStore() || createEmptyStore());
  const [selectedDate, setSelectedDate] = useState(() => getTodayStr());
  const [activeTab, setActiveTab] = useState('list'); // 'list' | 'stats'
  const [viewMode, setViewMode] = useState('card'); // 'card' | 'compact_sr' (撐壓條列簡易檢視)
  const [directionFilter, setDirectionFilter] = useState('all'); // 'all' | 'long' | 'short' | 'both'
  const [strategyFilter, setStrategyFilter] = useState('all');

  // 權限與群組暗號狀態
  const [user, setUser] = useState(null);
  const [guestViewMode, setGuestViewMode] = useState(false); // 版主預覽群友視角
  const [passcodeUnlocked, setPasscodeUnlocked] = useState(() => !GROUP_PASSCODE);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeError, setPasscodeError] = useState('');

  // 登入彈窗
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authEmail, setAuthEmail] = useState(ADMIN_EMAIL);
  const [authPassword, setAuthPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // 同步狀態與錯誤訊息（明確回報真實寫入/讀取結果）
  const [syncStatus, setSyncStatus] = useState('idle'); // 'idle' | 'syncing' | 'synced' | 'error'
  const [syncError, setSyncError] = useState('');
  const [lastSyncedAt, setLastSyncedAt] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  // 標的編輯彈窗
  const [editingTarget, setEditingTarget] = useState(null);
  const [showTargetModal, setShowTargetModal] = useState(false);

  // LINE 劇本匯入彈窗
  const [showScriptModal, setShowScriptModal] = useState(false);
  const [scriptRawText, setScriptRawText] = useState('');

  // 盤後走勢圖大圖預覽
  const [previewChartUrl, setPreviewChartUrl] = useState('');

  const fileInputRef = useRef(null);
  const isApplyingRemoteRef = useRef(false);

  const canEdit = Boolean(user) && !guestViewMode;

  function showToast(msg) {
    setToastMsg(msg);
    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(() => setToastMsg(''), 2600);
  }

  // --------------------------------------------------------------------------
  // 7. 核心雲端讀寫函式：直接強制 upsert 至 shared_workspace 並回傳實際結果
  // --------------------------------------------------------------------------
  async function fetchCloudStore(showFeedback = false) {
    if (showFeedback) setSyncStatus('syncing');
    try {
      const { data, error } = await supabase
        .from( 'daytrade_workspace')
        .select('data, updated_at')
        .eq('id', WORKSPACE_ID)
        .maybeSingle();

      if (error) {
        throw new Error(error.message);
      }

      if (data && data.data && Object.keys(data.data).length > 0) {
        const normalized = normalizeStore(data.data);
        isApplyingRemoteRef.current = true;
        setStore(normalized);
        saveLocalStore(normalized);
        window.setTimeout(() => {
          isApplyingRemoteRef.current = false;
        }, 50);
      }

      setSyncStatus('synced');
      setSyncError('');
      if (data?.updated_at) {
        setLastSyncedAt(new Date(data.updated_at).toLocaleTimeString('zh-TW'));
      }
    } catch (err) {
      setSyncStatus('error');
      setSyncError(`雲端讀取失敗：${err?.message || '未知錯誤'}`);
    }
  }

  async function commitStore(nextStore, actionLabel = '已儲存') {
    const normalized = normalizeStore(nextStore);
    setStore(normalized);
    saveLocalStore(normalized);

    // 若尚未登入版主帳號，先存本機並提示
    if (!user) {
      setSyncError('目前尚未登入版主帳號，資料僅存於本機；登入後可同步至雲端與群友。');
      showToast(`${actionLabel}（本機暫存）`);
      return;
    }

    setSyncStatus('syncing');
    setSyncError('');

    try {
      const { data, error } = await supabase
        .from('daytrade_workspace')
        .upsert(
          {
            id: WORKSPACE_ID,
            data: normalized,
            updated_at: new Date().toISOString(),
            updated_by: user.email || ADMIN_EMAIL,
          },
          { onConflict: 'id' }
        )
        .select('id, updated_at')
        .single();

      if (error) {
        throw new Error(error.message);
      }

      setSyncStatus('synced');
      setSyncError('');
      setLastSyncedAt(
        data?.updated_at
          ? new Date(data.updated_at).toLocaleTimeString('zh-TW')
          : new Date().toLocaleTimeString('zh-TW')
      );
      showToast(`${actionLabel}並已同步雲端`);
    } catch (err) {
      setSyncStatus('error');
      const reason = err?.message || '寫入被拒絕或網路異常';
      setSyncError(`Supabase 儲存失敗：${reason}`);
      showToast('雲端寫入失敗，請看上方紅字提示');
    }
  }

  // 初始化 Auth、初次讀取、Realtime 訂閱與群友定時輪詢
  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (active) setUser(data?.session?.user || null);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (active) setUser(session?.user || null);
      }
    );

    fetchCloudStore(true);

    const channel = supabase
      .channel('daytrade_workspace_realtime')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'daytrade_workspace',
          filter: `id=eq.${WORKSPACE_ID}`,
        },
        (payload) => {
          if (!active || isApplyingRemoteRef.current) return;
          const nextData = payload.new?.data;
          if (nextData && typeof nextData === 'object') {
            const normalized = normalizeStore(nextData);
            setStore(normalized);
            saveLocalStore(normalized);
            setSyncStatus('synced');
            setSyncError('');
            setLastSyncedAt(new Date().toLocaleTimeString('zh-TW'));
          }
        }
      )
      .subscribe();

    // 群友端每 15 秒主動拉取一次，確保分頁或群友裝置不漏資料
    const pollTimer = window.setInterval(() => {
      if (active && !isApplyingRemoteRef.current) {
        fetchCloudStore(false);
      }
    }, 15000);

    return () => {
      active = false;
      authListener?.subscription?.unsubscribe();
      supabase.removeChannel(channel);
      window.clearInterval(pollTimer);
    };
  }, []);

  // --------------------------------------------------------------------------
  // 8. 登入 / 登出 / 群組暗號
  // --------------------------------------------------------------------------
  async function handleAdminLogin(e) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: authEmail.trim(),
        password: authPassword,
      });
      if (error) throw error;
      setUser(data.user);
      setGuestViewMode(false);
      setShowAuthModal(false);
      setAuthPassword('');
      showToast('版主登入成功');
      // 登入後若本機有資料且雲端為空，可立即同步
      await fetchCloudStore(false);
    } catch (err) {
      setAuthError(err?.message || '登入失敗，請檢查信箱與密碼');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    setUser(null);
    setGuestViewMode(false);
    showToast('已登出版主帳號');
  }

  function handleUnlockPasscode(e) {
    e.preventDefault();
    if (passcodeInput.trim() === GROUP_PASSCODE) {
      setPasscodeUnlocked(true);
      setPasscodeError('');
      fetchCloudStore(true);
    } else {
      setPasscodeError('群組暗號不正確，請重新輸入');
    }
  }

  // --------------------------------------------------------------------------
  // 9. 標的 CRUD 與盤後結算
  // --------------------------------------------------------------------------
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

  const availableDates = useMemo(() => {
    return Object.keys(store.days || {})
      .filter((d) => Array.isArray(store.days[d]) && store.days[d].length > 0)
      .sort((a, b) => b.localeCompare(a));
  }, [store.days]);

  function openNewTargetModal() {
    setEditingTarget({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      code: '',
      name: '',
      directions: ['long'], // 支援複選 ['long']、['short'] 或 ['long', 'short']
      support: '',
      resistance: '',
      strategy: store.strategies?.[0] || DEFAULT_STRATEGIES[0],
      script: '',
      entryPrice: '',
      stopLoss: '',
      takeProfit: '',
      exitPrice: '',
      lots: 1,
      result: 'none', // 'none' | 'win' | 'loss'
      chartUrl: '',
    });
    setShowTargetModal(true);
  }

  function openEditTargetModal(target) {
    setEditingTarget({
      ...target,
      directions: normalizeDirections(target),
    });
    setShowTargetModal(true);
  }

  function toggleEditingDirection(dirKey) {
    setEditingTarget((prev) => {
      if (!prev) return prev;
      const current = normalizeDirections(prev);
      const exists = current.includes(dirKey);
      const next = exists
        ? current.filter((d) => d !== dirKey)
        : [...current, dirKey];
      // 至少保留一個方向
      return {
        ...prev,
        directions: next.length > 0 ? next : [dirKey],
      };
    });
  }

  async function handleSaveTarget(e) {
    e.preventDefault();
    if (!editingTarget) return;
    const cleanCode = String(editingTarget.code || '').trim().toUpperCase();
    if (!cleanCode) {
      showToast('請先輸入股票代號');
      return;
    }

    const normalizedItem = {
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
    const existsIndex = currentList.findIndex((t) => t.id === normalizedItem.id);
    const nextList =
      existsIndex >= 0
        ? currentList.map((t, idx) => (idx === existsIndex ? normalizedItem : t))
        : [normalizedItem, ...currentList];

    const nextStore = {
      ...store,
      days: {
        ...store.days,
        [selectedDate]: nextList,
      },
    };

    setShowTargetModal(false);
    setEditingTarget(null);
    await commitStore(nextStore, existsIndex >= 0 ? '已更新標的' : '已新增標的');
  }

  async function handleDeleteTarget(targetId) {
    const currentList = Array.isArray(store.days?.[selectedDate])
      ? store.days[selectedDate]
      : [];
    const nextList = currentList.filter((t) => t.id !== targetId);
    const nextStore = {
      ...store,
      days: {
        ...store.days,
        [selectedDate]: nextList,
      },
    };
    await commitStore(nextStore, '已刪除標的');
  }

  async function handleQuickResult(targetId, nextResult) {
    const currentList = Array.isArray(store.days?.[selectedDate])
      ? store.days[selectedDate]
      : [];
    const nextList = currentList.map((t) =>
      t.id === targetId ? { ...t, result: nextResult } : t
    );
    const nextStore = {
      ...store,
      days: {
        ...store.days,
        [selectedDate]: nextList,
      },
    };
    await commitStore(nextStore, '已更新盤後判定');
  }

  async function handleImportScript(e) {
    e.preventDefault();
    const parsed = parseLineScriptText(scriptRawText);
    if (!parsed) {
      showToast('請先貼上劇本文字');
      return;
    }
    const currentList = Array.isArray(store.days?.[selectedDate])
      ? store.days[selectedDate]
      : [];
    const nextStore = {
      ...store,
      days: {
        ...store.days,
        [selectedDate]: [parsed, ...currentList],
      },
    };
    setShowScriptModal(false);
    setScriptRawText('');
    await commitStore(nextStore, '已匯入 LINE 劇本');
  }

  // --------------------------------------------------------------------------
  // 10. 統計數據與備份匯出/匯入
  // --------------------------------------------------------------------------
  const dayStats = useMemo(() => {
    let winCount = 0;
    let lossCount = 0;
    let totalNetPnl = 0;
    let totalValue = 0;

    dayTargets.forEach((t) => {
      const calc = calcTradePnl(t, store.settings);
      if (t.result === 'win') winCount += 1;
      if (t.result === 'loss') lossCount += 1;
      if (t.result === 'win' || t.result === 'loss') {
        totalNetPnl += calc.netPnl;
        totalValue += calc.tradeValue;
      }
    });

    const settled = winCount + lossCount;
    const winRate = settled > 0 ? ((winCount / settled) * 100).toFixed(1) : '0.0';
    const avgReturnPct =
      totalValue > 0 ? ((totalNetPnl / totalValue) * 100).toFixed(2) : '0.00';

    return {
      totalCount: dayTargets.length,
      winCount,
      lossCount,
      winRate,
      totalNetPnl,
      totalValue,
      avgReturnPct,
    };
  }, [dayTargets, store.settings]);

  const allHistoryStats = useMemo(() => {
    const rows = Object.entries(store.days || {})
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([dateKey, items]) => {
        const list = Array.isArray(items) ? items : [];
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
          date: dateKey,
          count: list.length,
          wins,
          losses,
          winRate: settled > 0 ? ((wins / settled) * 100).toFixed(1) : '0.0',
          netPnl,
        };
      });

    const totalNetPnl = rows.reduce((acc, r) => acc + r.netPnl, 0);
    const totalWins = rows.reduce((acc, r) => acc + r.wins, 0);
    const totalLosses = rows.reduce((acc, r) => acc + r.losses, 0);
    const totalSettled = totalWins + totalLosses;

    return {
      rows,
      totalNetPnl,
      totalWins,
      totalLosses,
      overallWinRate:
        totalSettled > 0 ? ((totalWins / totalSettled) * 100).toFixed(1) : '0.0',
    };
  }, [store.days, store.settings]);

  function handleCopyReport() {
    const lines = [
      `【${formatDisplayDate(selectedDate)} 台股當沖規劃與盤後戰報】`,
      `標的數：${dayStats.totalCount} 檔｜勝 ${dayStats.winCount} / 敗 ${dayStats.lossCount}（勝率 ${dayStats.winRate}%）｜淨損益 ${dayStats.totalNetPnl >= 0 ? '+' : ''}${dayStats.totalNetPnl} 元`,
      '------------------------------------',
      ...filteredTargets.map((t) => {
        const dirText = formatDirectionBadge(normalizeDirections(t));
        const calc = calcTradePnl(t, store.settings);
        const resText =
          t.result === 'win'
            ? `盈 (${calc.netPnl >= 0 ? '+' : ''}${calc.netPnl})`
            : t.result === 'loss'
            ? `虧 (${calc.netPnl})`
            : '待驗證';
        return `• ${t.code} ${t.name || ''} [${dirText}] 撐:${t.support || '—'} / 壓:${t.resistance || '—'}｜${t.strategy || ''}｜${resText}`;
      }),
    ];
    navigator.clipboard?.writeText(lines.join('\n'));
    showToast('已複製群組戰報文字');
  }

  function handleExportJson() {
    const blob = new Blob([JSON.stringify(store, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tw-daytrade-backup-${selectedDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已下載 JSON 備份檔');
  }

  async function handleImportJsonFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = normalizeStore(JSON.parse(text));
      await commitStore(parsed, '已還原 JSON 備份');
    } catch {
      showToast('備份檔格式不正確');
    } finally {
      e.target.value = '';
    }
  }

  // --------------------------------------------------------------------------
  // 11. 群組暗號鎖定畫面
  // --------------------------------------------------------------------------
  if (!passcodeUnlocked && !user) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl space-y-4">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-lg">
            <Lock className="w-5 h-5" />
            <span>群組閱覽驗證</span>
          </div>
          <p className="text-sm text-slate-400">
            請輸入群組暗號查看當沖規劃與盤後績效，或由版主登入管理。
          </p>
          <form onSubmit={handleUnlockPasscode} className="space-y-3">
            <input
              type="password"
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value)}
              placeholder="輸入群組暗號"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
            />
            {passcodeError && (
              <p className="text-xs text-rose-400">{passcodeError}</p>
            )}
            <button
              type="submit"
              className="w-full rounded-lg bg-amber-500 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400"
            >
              進入群組看板
            </button>
          </form>
          <button
            type="button"
            onClick={() => {
              setPasscodeUnlocked(true);
              setShowAuthModal(true);
            }}
            className="w-full text-xs text-slate-400 hover:text-amber-300 underline"
          >
            我是版主，前往登入
          </button>
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // 12. 主畫面渲染
  // --------------------------------------------------------------------------
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-14">
      {/*  Toast 通知 */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg">
          {toastMsg}
        </div>
      )}

      {/* 頂部導覽列 */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 font-black">
              當
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-white">
                台股當沖規劃與盤後績效表
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${
                    syncStatus === 'error'
                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                      : syncStatus === 'syncing'
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      syncStatus === 'error'
                        ? 'bg-rose-400'
                        : syncStatus === 'syncing'
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-emerald-400'
                    }`}
                  />
                  {syncStatus === 'error'
                    ? '同步異常'
                    : syncStatus === 'syncing'
                    ? '同步中...'
                    : 'Supabase 即時同步'}
                </span>
                {lastSyncedAt && <span>更新：{lastSyncedAt}</span>}
                <button
                  type="button"
                  onClick={() => fetchCloudStore(true)}
                  className="inline-flex items-center gap-1 text-slate-300 hover:text-amber-300"
                  title="立即重新拉取雲端資料"
                >
                  <RefreshCw className="w-3 h-3" />
                  重整雲端
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs sm:text-sm text-white focus:border-amber-400 focus:outline-none"
            />

            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 hover:border-slate-500"
            >
              <Download className="w-3.5 h-3.5" />
              備份
            </button>

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 hover:border-slate-500"
                >
                  <Upload className="w-3.5 h-3.5" />
                  還原
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  onChange={handleImportJsonFile}
                  className="hidden"
                />
              </>
            )}

            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => setGuestViewMode((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                    guestViewMode
                      ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                      : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  {guestViewMode ? '結束群友視角' : '預覽群友視角'}
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  登出
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                <Unlock className="w-3.5 h-3.5" />
                版主管理登入
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-4 space-y-4">
        {/* 明確顯示雲端錯誤原因（不再靜默失敗） */}
        {syncError && (
          <div className="rounded-xl border border-rose-500/50 bg-rose-950/50 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{syncError}</span>
            </div>
            <button
              type="button"
              onClick={() => setSyncError('')}
              className="text-rose-300 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 群友/重開日期提示：若當天沒資料但其他日期有資料，提供一鍵跳轉 */}
        {dayTargets.length === 0 && availableDates.length > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs sm:text-sm text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              {formatDisplayDate(selectedDate)} 尚無標的；最近有紀錄的日期為{' '}
              <strong>{formatDisplayDate(availableDates[0])}</strong>。
            </span>
            <button
              type="button"
              onClick={() => setSelectedDate(availableDates[0])}
              className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              跳轉至 {formatDisplayDate(availableDates[0])}
            </button>
          </div>
        )}

        {/* 主分頁切換 */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium ${
                activeTab === 'list'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Layers className="w-4 h-4" />
              每日標的清單（{dayStats.totalCount}）
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('stats')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium ${
                activeTab === 'stats'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              績效表統計
            </button>
          </div>

          <span className="hidden sm:inline text-xs text-slate-400">
            手續費 {store.settings.feeDiscount} 折｜
            {store.settings.taxMode === 'normal_stock'
              ? '一般證交稅 0.3%'
              : '當沖稅減半 0.15%'}
          </span>
        </div>

        {activeTab === 'list' ? (
          <>
            {/* 當日摘要列 */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                <div className="text-xs text-slate-400">當日標的數</div>
                <div className="text-lg font-bold text-white mt-0.5">
                  {dayStats.totalCount} 檔
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                <div className="text-xs text-slate-400">當日勝率</div>
                <div className="text-lg font-bold text-amber-400 mt-0.5">
                  {dayStats.winRate}%{' '}
                  <span className="text-xs font-normal text-slate-400">
                    ({dayStats.winCount}勝/{dayStats.lossCount}敗)
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                <div className="text-xs text-slate-400">當日加權報酬</div>
                <div className="text-lg font-bold text-sky-300 mt-0.5">
                  {dayStats.avgReturnPct}%
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                <div className="text-xs text-slate-400">當日淨損益</div>
                <div
                  className={`text-lg font-bold mt-0.5 ${
                    dayStats.totalNetPnl > 0
                      ? 'text-rose-400'
                      : dayStats.totalNetPnl < 0
                      ? 'text-emerald-400'
                      : 'text-white'
                  }`}
                >
                  {dayStats.totalNetPnl > 0 ? '+' : ''}
                  {dayStats.totalNetPnl.toLocaleString()} 元
                </div>
              </div>
            </div>

            {/* 篩選與操作工具列 */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {/* 檢視模式切換：完整卡片 / 撐壓條列簡易檢視 */}
                <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('card')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs ${
                      viewMode === 'card'
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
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
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    撐壓簡易條列
                  </button>
                </div>

                {/* 方向篩選 */}
                <select
                  value={directionFilter}
                  onChange={(e) => setDirectionFilter(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-amber-400 focus:outline-none"
                >
                  <option value="all">全部方向</option>
                  <option value="long">含偏多觀察</option>
                  <option value="short">含偏空觀察</option>
                  <option value="both">多空皆可（複選）</option>
                </select>

                {/* 策略篩選 */}
                <select
                  value={strategyFilter}
                  onChange={(e) => setStrategyFilter(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-amber-400 focus:outline-none"
                >
                  <option value="all">所有策略分類</option>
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
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
                >
                  <Copy className="w-3.5 h-3.5" />
                  複製群組戰報
                </button>

                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowScriptModal(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-600/50 bg-emerald-600/20 px-2.5 py-1.5 text-xs text-emerald-200 hover:bg-emerald-600/30"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      貼上 LINE 劇本
                    </button>
                    <button
                      type="button"
                      onClick={openNewTargetModal}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      新增標的
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* 標的清單內容區 */}
            {viewMode === 'compact_sr' ? (
              <CompactSupportResistanceView
                items={filteredTargets}
                onEdit={openEditTargetModal}
                onDelete={handleDeleteTarget}
                canEdit={canEdit}
              />
            ) : filteredTargets.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center space-y-3">
                <p className="text-sm text-slate-400">
                  目前篩選條件下尚無規劃標的。
                </p>
                {canEdit && (
                  <div className="flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowScriptModal(true)}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-slate-200 hover:bg-slate-700"
                    >
                      貼上 LINE 劇本文字
                    </button>
                    <button
                      type="button"
                      onClick={openNewTargetModal}
                      className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                    >
                      + 新增第一檔標的
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTargets.map((item) => {
                  const dirs = normalizeDirections(item);
                  const dirLabel = formatDirectionBadge(dirs);
                  const calc = calcTradePnl(item, store.settings);

                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-slate-800 bg-slate-900/85 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-lg bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-sm font-bold text-amber-400">
                              {item.code}
                            </span>
                            <span className="text-base font-bold text-white">
                              {item.name || '未命名標的'}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-xs text-slate-200">
                              {dirs.includes('long') && (
                                <TrendingUp className="w-3 h-3 text-rose-400" />
                              )}
                              {dirs.includes('short') && (
                                <TrendingDown className="w-3 h-3 text-emerald-400" />
                              )}
                              {dirLabel}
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
                            {item.stopLoss && (
                              <span className="text-slate-300">
                                停損：{item.stopLoss}
                              </span>
                            )}
                            {item.takeProfit && (
                              <span className="text-slate-300">
                                停利：{item.takeProfit}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {item.chartUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewChartUrl(item.chartUrl)}
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-500/20"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              走勢圖
                            </button>
                          )}
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditTargetModal(item)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                修改
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTarget(item.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/20"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                刪除
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {item.script && (
                        <div className="rounded-xl bg-slate-950/80 border border-slate-800/80 px-3 py-2 text-xs text-slate-300 whitespace-pre-line leading-relaxed">
                          {item.script}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-400">盤後判定：</span>
                          {canEdit ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleQuickResult(item.id, 'win')}
                                className={`px-2 py-0.5 rounded ${
                                  item.result === 'win'
                                    ? 'bg-rose-500 text-white font-semibold'
                                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                                }`}
                              >
                                盈
                              </button>
                              <button
                                type="button"
                                onClick={() => handleQuickResult(item.id, 'loss')}
                                className={`px-2 py-0.5 rounded ${
                                  item.result === 'loss'
                                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                                }`}
                              >
                                虧
                              </button>
                              <button
                                type="button"
                                onClick={() => handleQuickResult(item.id, 'none')}
                                className={`px-2 py-0.5 rounded ${
                                  item.result === 'none' || !item.result
                                    ? 'bg-slate-600 text-white font-semibold'
                                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                                }`}
                              >
                                待驗證
                              </button>
                            </>
                          ) : (
                            <span className="text-slate-200 font-medium">
                              {item.result === 'win'
                                ? '盈'
                                : item.result === 'loss'
                                ? '虧'
                                : '盤中待驗證'}
                            </span>
                          )}
                        </div>

                        <div className="text-slate-300">
                          淨損益：
                          <strong
                            className={
                              calc.netPnl > 0
                                ? 'text-rose-400 ml-1'
                                : calc.netPnl < 0
                                ? 'text-emerald-400 ml-1'
                                : 'text-slate-300 ml-1'
                            }
                          >
                            {calc.netPnl > 0 ? '+' : ''}
                            {calc.netPnl} 元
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
          /* 績效表統計分頁 */
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="text-xs text-slate-400">累計勝率</div>
                <div className="text-xl font-bold text-amber-400 mt-1">
                  {allHistoryStats.overallWinRate}%
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="text-xs text-slate-400">累計勝 / 敗</div>
                <div className="text-xl font-bold text-white mt-1">
                  {allHistoryStats.totalWins} 勝 / {allHistoryStats.totalLosses}{' '}
                  敗
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 col-span-2 sm:col-span-1">
                <div className="text-xs text-slate-400">累計淨損益</div>
                <div
                  className={`text-xl font-bold mt-1 ${
                    allHistoryStats.totalNetPnl > 0
                      ? 'text-rose-400'
                      : allHistoryStats.totalNetPnl < 0
                      ? 'text-emerald-400'
                      : 'text-white'
                  }`}
                >
                  {allHistoryStats.totalNetPnl > 0 ? '+' : ''}
                  {allHistoryStats.totalNetPnl.toLocaleString()} 元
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
                    <th className="py-2.5 px-3">當日淨損益</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {allHistoryStats.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-6 text-center text-slate-400 text-xs"
                      >
                        尚無歷史績效紀錄
                      </td>
                    </tr>
                  ) : (
                    allHistoryStats.rows.map((r) => (
                      <tr key={r.date} className="hover:bg-slate-800/40">
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDate(r.date);
                              setActiveTab('list');
                            }}
                            className="text-amber-400 hover:underline font-medium"
                          >
                            {formatDisplayDate(r.date)}
                          </button>
                        </td>
                        <td className="py-2.5 px-3">{r.count} 檔</td>
                        <td className="py-2.5 px-3">
                          {r.wins} / {r.losses}
                        </td>
                        <td className="py-2.5 px-3">{r.winRate}%</td>
                        <td
                          className={`py-2.5 px-3 font-semibold ${
                            r.netPnl > 0
                              ? 'text-rose-400'
                              : r.netPnl < 0
                              ? 'text-emerald-400'
                              : 'text-slate-300'
                          }`}
                        >
                          {r.netPnl > 0 ? '+' : ''}
                          {r.netPnl.toLocaleString()} 元
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* 新增 / 編輯標的彈窗（支援偏多/偏空複選） */}
      {showTargetModal && editingTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveTarget}
            className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-4 my-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">
                {dayTargets.some((t) => t.id === editingTarget.id)
                  ? '編輯標的'
                  : '新增當沖標的'}
              </h2>
              <button
                type="button"
                onClick={() => setShowTargetModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  股票代號 *
                </label>
                <input
                  type="text"
                  required
                  value={editingTarget.code}
                  onChange={(e) =>
                    setEditingTarget((p) => ({ ...p, code: e.target.value }))
                  }
                  placeholder="例如 2330"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  股票名稱
                </label>
                <input
                  type="text"
                  value={editingTarget.name}
                  onChange={(e) =>
                    setEditingTarget((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder="例如 台積電"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            {/* 偏多／偏空觀察複選區 */}
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                觀察方向（可複選：同時勾選代表「多空皆可」）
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
                      onClick={() => toggleEditingDirection(opt.key)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        active
                          ? 'border-amber-400 bg-amber-500 text-slate-950 font-semibold'
                          : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5" />}
                      {opt.label}
                    </button>
                  );
                })}
                <span className="text-xs text-amber-300 ml-1">
                  目前：{formatDirectionBadge(normalizeDirections(editingTarget))}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  支撐價位
                </label>
                <input
                  type="text"
                  value={editingTarget.support}
                  onChange={(e) =>
                    setEditingTarget((p) => ({ ...p, support: e.target.value }))
                  }
                  placeholder="例如 151 / 148"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  壓力價位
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
                  placeholder="例如 162.5 / 168"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                策略分類
              </label>
              <select
                value={editingTarget.strategy}
                onChange={(e) =>
                  setEditingTarget((p) => ({ ...p, strategy: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {(store.strategies || DEFAULT_STRATEGIES).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                操作劇本
              </label>
              <textarea
                rows={3}
                value={editingTarget.script}
                onChange={(e) =>
                  setEditingTarget((p) => ({ ...p, script: e.target.value }))
                }
                placeholder="輸入多空條件、突破/回測劇本..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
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
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white"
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
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white"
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
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white"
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
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-white"
                >
                  <option value="none">待驗證</option>
                  <option value="win">盈</option>
                  <option value="loss">虧</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                盤後走勢圖連結（選填）
              </label>
              <input
                type="url"
                value={editingTarget.chartUrl || ''}
                onChange={(e) =>
                  setEditingTarget((p) => ({ ...p, chartUrl: e.target.value }))
                }
                placeholder="https://..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTargetModal(false)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                儲存並同步
              </button>
            </div>
          </form>
        </div>
      )}

      {/* LINE 劇本貼上彈窗 */}
      {showScriptModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleImportScript}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">貼上 LINE 劇本</h2>
              <button
                type="button"
                onClick={() => setShowScriptModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <textarea
              rows={6}
              value={scriptRawText}
              onChange={(e) => setScriptRawText(e.target.value)}
              placeholder={'2330 台積電\n支撐 980 壓力 1010\n劇本1：開盤站穩 1000 偏多觀察\n劇本2：跌破 985 轉空'}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowScriptModal(false)}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                解析並儲存
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 版主登入彈窗 */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleAdminLogin}
            className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">版主管理登入</h2>
              <button
                type="button"
                onClick={() => setShowAuthModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                版主信箱
              </label>
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">密碼</label>
              <input
                type="password"
                required
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            {authError && (
              <p className="text-xs text-rose-400">{authError}</p>
            )}
            <button
              type="submit"
              disabled={authLoading}
              className="w-full rounded-lg bg-amber-500 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
            >
              {authLoading ? '登入中...' : '登入'}
            </button>
          </form>
        </div>
      )}

      {/* 盤後走勢圖大圖彈窗 */}
      {previewChartUrl && (
        <div
          onClick={() => setPreviewChartUrl('')}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full rounded-2xl border border-slate-700 bg-slate-900 p-3 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-300 truncate">
                {previewChartUrl}
              </span>
              <button
                type="button"
                onClick={() => setPreviewChartUrl('')}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={previewChartUrl}
              alt="盤後走勢圖預覽"
              className="w-full max-h-[75vh] object-contain rounded-lg bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
}
