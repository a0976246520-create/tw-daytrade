import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Plus,
  Calendar,
  Copy,
  CheckCircle2,
  XCircle,
  MinusCircle,
  Sparkles,
  Trash2,
  Edit3,
  Calculator,
  ArrowUpRight,
  ArrowDownRight,
  ArrowLeftRight,
  FileText,
  X,
  RotateCcw,
  Target,
  BarChart3,
  ClipboardList,
  Eye,
  Lock,
  Unlock,
  KeyRound,
  Layers,
  Award,
  Wallet,
  Percent,
  FolderPlus,
  Settings2,
  LogIn,
  LogOut,
  Cloud,
  Image as ImageIcon,
  ExternalLink,
  Download,
  ChevronLeft,
  ChevronRight,
  Search,
  AlertTriangle
} from 'lucide-react';

// =========================================================================
// 群組與版主權限設定區
// 1. ADMIN_EMAILS: 允許編輯資料的版主信箱清單 (全小寫)。
// 2. GROUP_PASSCODE: 群組查看暗號。設為 '' 代表群友點開可直接看；設為 '8888' 則需輸入暗號。
// =========================================================================
const ADMIN_EMAILS = [
  'a0976246520@gmail.com'
];
const GROUP_PASSCODE = '5388';

// 您的 Supabase 專案連線設定 (零外部套件依賴，原生 REST API 連線)
const SUPABASE_URL = 'https://yvojpeixvftxoavswasn.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_qUYlpMcZnA8TYZ2pCBv3xg_charTruZ';
const WORKSPACE_TABLE = 'daytrade_workspace';
const WORKSPACE_ID = 'shared_workspace';
const SUPABASE_SESSION_STORAGE_KEY = 'tw_daytrade_supabase_session_v1';
// 取得最近一個交易日（週六、週日自動對齊週五，平日帶入當日）
function getDefaultTradingDateStr() {
  const now = new Date();
  const day = now.getDay(); // 0 = 週日, 6 = 週六
  if (day === 0) {
    now.setDate(now.getDate() - 2);
  } else if (day === 6) {
    now.setDate(now.getDate() - 1);
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
// 取得資料中「有標的的最新日期」（開啟網頁時自動跳到該日）
function getLatestDateWithItems(storeData) {
  if (!storeData || typeof storeData !== 'object') return null;
  const dates = Object.keys(storeData)
    .filter((d) => (storeData[d]?.items?.length || 0) > 0)
    .sort()
    .reverse();
  return dates[0] || null;
}
// 原生 Supabase Auth & PostgREST 輕量客戶端 (免安裝 @supabase/supabase-js 即可在任何環境編譯)
const supabaseRest = {
  getStoredSession() {
    try {
      const raw = localStorage.getItem(SUPABASE_SESSION_STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },
  setStoredSession(session) {
    try {
      if (session) {
        localStorage.setItem(SUPABASE_SESSION_STORAGE_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SUPABASE_SESSION_STORAGE_KEY);
      }
    } catch (e) {
      console.error(e);
    }
  },
  async signInWithPassword({ email, password }) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email, password })
    });
    const json = await res.json();
    if (!res.ok) {
      return {
        data: null,
        error: { message: json.error_description || json.msg || json.message || '帳號或密碼錯誤' }
      };
    }
    this.setStoredSession(json);
    return { data: { user: json.user, session: json }, error: null };
  },
  async refreshSession(refreshToken) {
    if (!refreshToken) return null;
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ refresh_token: refreshToken })
      });
      if (!res.ok) {
        this.setStoredSession(null);
        return null;
      }
      const json = await res.json();
      this.setStoredSession(json);
      return json;
    } catch {
      return null;
    }
  },
  async getValidSession() {
    const session = this.getStoredSession();
    if (!session || !session.access_token) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (session.expires_at && session.expires_at - 60 < nowSec) {
      return await this.refreshSession(session.refresh_token);
    }
    return session;
  },
  async signOut() {
    const session = this.getStoredSession();
    this.setStoredSession(null);
    if (session?.access_token) {
      try {
        await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${session.access_token}`
          }
        });
      } catch {
        // ignore network error on logout
      }
    }
  },
  async fetchWorkspace() {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/${WORKSPACE_TABLE}?id=eq.${encodeURIComponent(WORKSPACE_ID)}&select=data,updated_at`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          Accept: 'application/json'
        }
      }
    );
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw { code: errJson.code || String(res.status), message: errJson.message || res.statusText };
    }
    const rows = await res.json();
    return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  },
  async upsertWorkspace(rowPayload, accessToken) {
    const token = accessToken || SUPABASE_ANON_KEY;
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${WORKSPACE_TABLE}?on_conflict=id`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify(rowPayload)
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw { code: errJson.code || String(res.status), message: errJson.message || res.statusText };
    }
    return true;
  }
};

// 預設 5 大核心策略分類
const DEFAULT_STRATEGIES = [
  '開高壓力回落(空)',
  '回測壓力位不過(空)',
  '突破壓力回踩轉撐(多)',
  '回踩支撐不破(多)',
  '低開支撐轉壓(空)'
];

// 統一正規化多空方向陣列 (支援複選 LONG + SHORT，並相容舊版單選 direction 欄位)
const getNormalizedDirections = (item) => {
  if (Array.isArray(item?.directions) && item.directions.length > 0) {
    const valid = item.directions.filter((d) => d === 'LONG' || d === 'SHORT');
    if (valid.length > 0) return Array.from(new Set(valid));
  }
  if (item?.direction === 'BOTH') return ['LONG', 'SHORT'];
  if (item?.direction === 'LONG') return ['LONG'];
  return ['SHORT'];
};

const getDirectionDisplay = (item) => {
  const dirs = getNormalizedDirections(item);
  const hasLong = dirs.includes('LONG');
  const hasShort = dirs.includes('SHORT');
  if (hasLong && hasShort) {
    return {
      key: 'BOTH',
      label: '多空皆可',
      shortLabel: '多空',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35'
    };
  }
  if (hasLong) {
    return {
      key: 'LONG',
      label: '偏多觀察',
      shortLabel: '偏多',
      badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/35'
    };
  }
  return {
    key: 'SHORT',
    label: '偏空觀察',
    shortLabel: '偏空',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
  };
};

const splitScriptLines = (noteText) => {
  if (!noteText) return [];
  const normalized = String(noteText)
    .replace(/\s*\/\s*(?=【)/g, '\n')
    .replace(/\s*\|\s*(?=【)/g, '\n')
    .replace(/([^\n])\s*(?=【劇本\d+】)/g, '$1\n');
  return normalized
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
};

const resolveChartPreviewUrl = (rawUrl) => {
  const url = String(rawUrl || '').trim();
  if (!url) return { type: 'NONE', src: '', original: '' };

  const driveFileMatch = url.match(/drive\.google\.com\/file\/d\/([^/]+)/);
  if (driveFileMatch && driveFileMatch[1]) {
    return {
      type: 'IMAGE',
      src: `https://lh3.googleusercontent.com/d/${driveFileMatch[1]}`,
      original: url
    };
  }
  const driveOpenMatch = url.match(/drive\.google\.com\/open\?id=([^&]+)/);
  if (driveOpenMatch && driveOpenMatch[1]) {
    return {
      type: 'IMAGE',
      src: `https://lh3.googleusercontent.com/d/${driveOpenMatch[1]}`,
      original: url
    };
  }

  const tvSnapMatch = url.match(/^https?:\/\/(?:www\.)?tradingview\.com\/x\/([a-zA-Z0-9]+)\/?$/);
  if (tvSnapMatch && tvSnapMatch[1]) {
    const id = tvSnapMatch[1];
    return {
      type: 'IMAGE',
      src: `https://s3.tradingview.com/snapshots/${id[0].toLowerCase()}/${id}.png`,
      original: url
    };
  }

  return {
    type: 'IMAGE',
    src: url,
    original: url
  };
};

const formatDateOffset = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
};

const getEmptyInitialData = (todayStr) => ({
  [todayStr]: {
    date: todayStr,
    items: []
  }
});

const roundToTwTick = (price) => {
  if (!price || isNaN(price)) return 0;
  const p = Number(price);
  if (p < 10) return Math.round(p * 100) / 100;
  if (p < 50) return Math.round(p * 20) / 20;
  if (p < 100) return Math.round(p * 10) / 10;
  if (p < 500) return Math.round(p * 2) / 2;
  if (p < 1000) return Math.round(p);
  return Math.round(p / 5) * 5;
};

const recalculateRiskLevels = (item) => {
  const dirs = getNormalizedDirections(item);
  const primaryDirection =
    dirs.includes('SHORT') && !dirs.includes('LONG')
      ? 'SHORT'
      : dirs.includes('LONG') && !dirs.includes('SHORT')
      ? 'LONG'
      : item.direction === 'LONG'
      ? 'LONG'
      : 'SHORT';

  const entry = parseFloat(item.entryPrice) || 0;
  const isShort = primaryDirection === 'SHORT';
  let slPrice = parseFloat(item.slPrice) || 0;
  let slPercent = parseFloat(item.slPercent) || 0;
  let tpPrice = parseFloat(item.tpPrice) || 0;
  let tpPercent = parseFloat(item.tpPercent) || 0;

  if (entry > 0) {
    if (item.slMode === 'PERCENT') {
      const rawSl = isShort
        ? entry * (1 + slPercent / 100)
        : entry * (1 - slPercent / 100);
      slPrice = roundToTwTick(rawSl);
    } else {
      slPercent = isShort
        ? ((slPrice - entry) / entry) * 100
        : ((entry - slPrice) / entry) * 100;
      slPercent = Math.round(slPercent * 100) / 100;
    }

    if (item.tpMode === 'PERCENT') {
      const rawTp = isShort
        ? entry * (1 - tpPercent / 100)
        : entry * (1 + tpPercent / 100);
      tpPrice = roundToTwTick(rawTp);
    } else {
      tpPercent = isShort
        ? ((entry - tpPrice) / entry) * 100
        : ((tpPrice - entry) / entry) * 100;
      tpPercent = Math.round(tpPercent * 100) / 100;
    }
  }

  return {
    ...item,
    directions: dirs,
    direction: primaryDirection,
    slPrice,
    slPercent,
    tpPrice,
    tpPercent
  };
};

const getItemSettlement = (item, costConfig, performanceMode = 'ACTIVE') => {
  const isPassive = performanceMode === 'PASSIVE';
  const effectiveStatus = isPassive
    ? item.passiveStatus || 'PENDING'
    : item.status || 'PENDING';
  const effectiveExitRaw = isPassive
    ? item.passiveExitPrice
    : item.actualExitPrice;

  const entry = parseFloat(item.entryPrice) || 0;
  const lots = Math.max(0.001, parseFloat(item.lots) || 1);
  const shares = Math.round(lots * 1000);
  const positionValueNtd = Math.round(entry * shares);

  if ((effectiveStatus !== 'WIN' && effectiveStatus !== 'LOSS') || entry <= 0) {
    return {
      shares,
      positionValueNtd,
      exitPrice: 0,
      grossPct: 0,
      netPct: 0,
      costPct: 0,
      netNtd: 0,
      costNtd: 0
    };
  }

  const actual = parseFloat(effectiveExitRaw);
  const exitPrice =
    !isNaN(actual) && actual > 0
      ? actual
      : effectiveStatus === 'WIN'
      ? parseFloat(item.tpPrice) || entry
      : parseFloat(item.slPrice) || entry;

  const rawPriceDiff =
    item.direction === 'SHORT' ? entry - exitPrice : exitPrice - entry;
  const grossNtd = rawPriceDiff * shares;
  const grossPct =
    positionValueNtd > 0
      ? Math.round((grossNtd / positionValueNtd) * 10000) / 100
      : 0;

  const feeRate = costConfig.includeCost
    ? 0.001425 * (costConfig.feeDiscount / 10)
    : 0;
  const taxRate = costConfig.includeCost ? costConfig.taxRatePct / 100 : 0;

  const entryValue = entry * shares;
  const exitValue = exitPrice * shares;
  const entryFee = Math.floor(entryValue * feeRate);
  const exitFee = Math.floor(exitValue * feeRate);
  const sellValue = item.direction === 'SHORT' ? entryValue : exitValue;
  const taxNtd = Math.floor(sellValue * taxRate);

  const costNtd = entryFee + exitFee + taxNtd;
  const netNtd = Math.round(grossNtd - costNtd);
  const netPct =
    positionValueNtd > 0
      ? Math.round((netNtd / positionValueNtd) * 10000) / 100
      : 0;
  const costPct =
    positionValueNtd > 0
      ? Math.round((costNtd / positionValueNtd) * 10000) / 100
      : 0;

  return {
    shares,
    positionValueNtd,
    exitPrice,
    grossPct,
    netPct,
    costPct,
    netNtd,
    costNtd
  };
};


// 狀態顏色（台股慣例：盈=紅、虧=綠；無操作=灰、待驗證=黃）
const STATUS_BADGE = {
  WIN: 'bg-rose-500 text-white border-rose-300',
  LOSS: 'bg-emerald-500 text-slate-950 border-emerald-300',
  NO_TRADE: 'bg-slate-600 text-white border-slate-400',
  PENDING: 'bg-amber-400 text-slate-950 border-amber-200'
};
const STATUS_LABEL = { WIN: '盈', LOSS: '虧', NO_TRADE: '無操作', PENDING: '待驗證' };

// 無操作原因分類（僅兩類；欄位為空含舊資料一律預設未到關鍵位，只需改點盤前刪單）
const NO_TRADE_REASONS = [
  { key: 'NOT_REACHED', label: '未到關鍵位' },
  { key: 'PREMARKET_DELETE', label: '盤前刪單' }
];
const getItemModeNoTradeReason = (item, mode = 'ACTIVE') => {
  const value = mode === 'PASSIVE' ? item.passiveNoTradeReason : item.noTradeReason;
  return value === 'PREMARKET_DELETE' ? value : 'NOT_REACHED';
};
const getNoTradeReasonLabel = (reasonKey) =>
  NO_TRADE_REASONS.find((r) => r.key === reasonKey)?.label || '';

// 資料檢查（只警告、不改資料）；mode 為目前績效模式
const getItemWarnings = (item, costConfig, mode) => {
  const warnings = [];
  const status = mode === 'PASSIVE' ? item.passiveStatus || 'PENDING' : item.status || 'PENDING';
  const entry = parseFloat(item.entryPrice) || 0;
  const sl = parseFloat(item.slPrice) || 0;
  const tp = parseFloat(item.tpPrice) || 0;
  const dirs = getNormalizedDirections(item);
  const isShortOnly = dirs.includes('SHORT') && !dirs.includes('LONG');
  const isLongOnly = dirs.includes('LONG') && !dirs.includes('SHORT');
  if (entry >= 400) warnings.push(`股價 ${entry} ≥ 400`);
  const position = entry * (parseFloat(item.lots) || 1) * 1000;
  if (position > 1500000) warnings.push(`單檔額度 $${Math.round(position).toLocaleString()} 超過 150 萬`);
  if (sl <= 0) warnings.push('停損價為 0 或未設');
  if (tp <= 0) warnings.push('停利價為 0 或未設');
  if (entry > 0 && sl > 0) {
    if (isLongOnly && sl >= entry) warnings.push('做多但停損價 ≥ 進場價（方向錯誤）');
    if (isShortOnly && sl <= entry) warnings.push('做空但停損價 ≤ 進場價（方向錯誤）');
    const slDist = Math.abs(((sl - entry) / entry) * 100);
    if (slDist < 0.7 || slDist > 1.8) warnings.push(`停損距離 ${slDist.toFixed(2)}% 不在 0.7%–1.8%`);
  }
  if (entry > 0 && tp > 0) {
    if (isLongOnly && tp <= entry) warnings.push('做多但停利價 ≤ 進場價（方向錯誤）');
    if (isShortOnly && tp >= entry) warnings.push('做空但停利價 ≥ 進場價（方向錯誤）');
  }
  if (status === 'WIN' || status === 'LOSS') {
    const settled = getItemSettlement(item, costConfig, mode);
    if (status === 'WIN' && settled.netNtd < 0) warnings.push(`標記盈但結算損益為負（$${settled.netNtd.toLocaleString()}）`);
    if (status === 'LOSS' && settled.netNtd > 0) warnings.push(`標記虧但結算損益為正（+$${settled.netNtd.toLocaleString()}）`);
  }
  const exitRaw = mode === 'PASSIVE' ? item.passiveExitPrice : item.actualExitPrice;
  if (status === 'NO_TRADE' && parseFloat(exitRaw) > 0) warnings.push('無操作卻填了實際出場價');
  return warnings;
};

// 盯盤 vs 不盯盤逐日累計損益對照圖（基本版）
function CumulativeModeChart({ store, costConfig }) {
  const series = useMemo(() => {
    const dates = Object.keys(store).sort();
    let cumActive = 0;
    let cumPassive = 0;
    const activePts = [];
    const passivePts = [];
    dates.forEach((date) => {
      const items = store[date]?.items || [];
      const hasActive = items.some((i) => i.status && i.status !== 'PENDING');
      const hasPassive = items.some((i) => i.passiveStatus && i.passiveStatus !== 'PENDING');
      if (hasActive) {
        cumActive += items.reduce((a, i) => a + getItemSettlement(i, costConfig, 'ACTIVE').netNtd, 0);
        activePts.push({ date, value: cumActive });
      }
      if (hasPassive) {
        cumPassive += items.reduce((a, i) => a + getItemSettlement(i, costConfig, 'PASSIVE').netNtd, 0);
        passivePts.push({ date, value: cumPassive });
      }
    });
    return { activePts, passivePts };
  }, [store, costConfig]);

  const allDates = Array.from(new Set([...series.activePts, ...series.passivePts].map((d) => d.date))).sort();
  if (allDates.length === 0) {
    return <div className="py-8 text-center text-slate-500 text-sm">尚無已結算資料可繪製對照圖</div>;
  }
  const values = [...series.activePts, ...series.passivePts].map((d) => d.value).concat([0]);
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const span = maxV - minV || 1;
  const W = 900, H = 280, PAD = 36;
  const x = (date) => PAD + (allDates.indexOf(date) / Math.max(1, allDates.length - 1)) * (W - PAD * 2);
  const y = (v) => H - PAD - ((v - minV) / span) * (H - PAD * 2);
  const line = (pts) => pts.map((d) => `${x(d.date)},${y(d.value)}`).join(' ');
  const fmt = (v) => `${v > 0 ? '+' : ''}$${Math.round(v).toLocaleString()}`;
  const lastActive = series.activePts[series.activePts.length - 1];
  const lastPassive = series.passivePts[series.passivePts.length - 1];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-4 text-xs mb-2">
        <span className="flex items-center gap-1.5"><span className="inline-block w-4 h-1 rounded bg-sky-400" />盯盤累計{lastActive ? ` ${fmt(lastActive.value)}（至 ${lastActive.date}）` : '：無資料'}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-4 h-1 rounded bg-violet-400" />不盯盤累計{lastPassive ? ` ${fmt(lastPassive.value)}（至 ${lastPassive.date}）` : '：無資料'}</span>
        <span className="text-slate-500">不盯盤僅計入已有不盯盤紀錄的日期，未輸入日期不畫平線</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="盯盤與不盯盤累計損益對照圖">
        <line x1={PAD} x2={W - PAD} y1={y(0)} y2={y(0)} stroke="#475569" strokeDasharray="4 4" />
        <text x={4} y={y(maxV) + 4} fill="#94a3b8" fontSize="11" fontFamily="monospace">{fmt(maxV)}</text>
        <text x={4} y={y(minV) + 4} fill="#94a3b8" fontSize="11" fontFamily="monospace">{fmt(minV)}</text>
        <text x={PAD} y={H - 8} fill="#94a3b8" fontSize="11" fontFamily="monospace">{allDates[0]}</text>
        <text x={W - PAD} y={H - 8} fill="#94a3b8" fontSize="11" fontFamily="monospace" textAnchor="end">{allDates[allDates.length - 1]}</text>
        {series.activePts.length > 1 && <polyline points={line(series.activePts)} fill="none" stroke="#38bdf8" strokeWidth="2.5" />}
        {series.passivePts.length > 1 && <polyline points={line(series.passivePts)} fill="none" stroke="#a78bfa" strokeWidth="2.5" />}
        {series.activePts.map((d) => (
          <circle key={`a-${d.date}`} cx={x(d.date)} cy={y(d.value)} r="3.5" fill="#38bdf8"><title>{`${d.date} 盯盤累計 ${fmt(d.value)}`}</title></circle>
        ))}
        {series.passivePts.map((d) => (
          <circle key={`p-${d.date}`} cx={x(d.date)} cy={y(d.value)} r="3.5" fill="#a78bfa"><title>{`${d.date} 不盯盤累計 ${fmt(d.value)}`}</title></circle>
        ))}
      </svg>
    </div>
  );
}

const parseLineWatchlistText = (rawText) => {
  const lines = rawText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const parsedItems = [];
  let currentItem = null;
  let detectedDirs = new Set();
  const stockStartRegex = /^(\d{4,6})\s+([^\d\s/]+)\s+(.+)$/;

 const finalizeCurrent = () => {
    if (!currentItem) return;
    const dirsArr = detectedDirs.size > 0 ? Array.from(detectedDirs) : ['SHORT'];
    currentItem.directions = dirsArr;

    // 優先抓【劇本1】判斷主要策略（沒有【劇本1】就看整段劇本）
    const scriptLines = (currentItem.note || '').split('\n');
    const firstScript =
      scriptLines.find((s) => s.includes('【劇本1】')) || currentItem.note || '';

    let primaryDir = null; // 強制依【劇本1】決定主要觀察方向

    if (firstScript.includes('開高突破') && firstScript.includes('壓回')) {
      currentItem.strategy = '開高壓力回落(空)';
      primaryDir = 'SHORT';
    } else if (
      firstScript.includes('低開') &&
      (firstScript.includes('上不去') || firstScript.includes('上不來'))
    ) {
      currentItem.strategy = '低開支撐轉壓(空))';
      primaryDir = 'SHORT';
    } else if (
      firstScript.includes('回測') &&
      (firstScript.includes('上不來') || firstScript.includes('上不去'))
    ) {
      currentItem.strategy = '回測壓力位不過(空)';
      primaryDir = 'SHORT';
    } else if (firstScript.includes('開過/突破') || firstScript.includes('回踩站穩')) {
      currentItem.strategy = '突破壓力回踩轉撐(多)';
      primaryDir = 'LONG';
    } else if (firstScript.includes('回踩') && firstScript.includes('有撐')) {
      currentItem.strategy = '回踩支撐不破(多)';
      primaryDir = 'LONG';
    }

    // 有辨識出【劇本1】策略就以它為主方向；否則沿用原本判斷
    if (primaryDir) {
      currentItem.direction = primaryDir;
      // 讓 directions 陣列裡「主方向」排在第一個，畫面標籤也會優先顯示主方向
      currentItem.directions = [
        primaryDir,
        ...dirsArr.filter((d) => d !== primaryDir),
      ];
    } else {
      currentItem.direction =
        dirsArr.includes('LONG') && !dirsArr.includes('SHORT') ? 'LONG' : 'SHORT';
    }

    parsedItems.push(recalculateRiskLevels(currentItem));
  };

  lines.forEach((line) => {
    // 自動略過 ● 大標題、「代碼 名稱...」表頭、純日期/編號雜訊（如 1117-2），不塞進劇本
    if (
      line.startsWith('●') ||
      (line.includes('代碼') && line.includes('名稱')) ||
      line.includes('壓力1') ||
      line.includes('支撐1') ||
      /^\d{3,4}-\d+$/.test(line)
    ) {
      return;
    }
    const match = !line.startsWith('【') ? line.match(stockStartRegex) : null;

    if (match) {
      finalizeCurrent();
      detectedDirs = new Set();

      const [, code, name, restLevels] = match;
      let resPart = '';
      let supPart = '';

      if (restLevels.includes('/')) {
        const slashIdx = restLevels.indexOf('/');
        resPart = restLevels.slice(0, slashIdx).trim();
        supPart = restLevels.slice(slashIdx + 1).trim();
      } else {
        const tokens = restLevels.split(/\s+/).filter(Boolean);
        resPart = tokens[0] || '';
        supPart = tokens.slice(1).join(' ') || '';
      }

      const firstSupMatch = supPart.match(/(\d+(?:\.\d+)?)/);
      const firstResMatch = resPart.match(/(\d+(?:\.\d+)?)/);
      const defaultEntry = firstSupMatch
        ? parseFloat(firstSupMatch[1])
        : firstResMatch
        ? parseFloat(firstResMatch[1])
        : 0;

      currentItem = {
        id: `parsed-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        code,
        name,
        directions: ['SHORT'],
        direction: 'SHORT',
        resistance: resPart,
        support: supPart,
        strategy: '低開支撐轉壓(空)',
        note: '',
        chartUrl: '',
        entryPrice: defaultEntry,
        lots: 1,
        slMode: 'PERCENT',
        slPercent: 1.15,
        slPrice: 0,
        tpMode: 'PERCENT',
        tpPercent: 3.5,
        tpPrice: 0,
        status: 'PENDING',
        actualExitPrice: ''
      };
    } else if (currentItem) {
      currentItem.note = currentItem.note ? `${currentItem.note}\n${line}` : line;

      const scriptEntryMatch = line.match(
        /(?:低開|回踩|回測|突破|開高)\s*(\d+(?:\.\d+)?)/
      );
      if (scriptEntryMatch && !currentItem.entryPrice) {
        currentItem.entryPrice = parseFloat(scriptEntryMatch[1]);
      }

      if (line.includes('開高') && (line.includes('回落') || line.includes('不過'))) {
        detectedDirs.add('SHORT');
        currentItem.strategy = '開高壓力回落(空)';
      }
      if (
        line.includes('壓力') &&
        (line.includes('不過') || line.includes('上不來'))
      ) {
        detectedDirs.add('SHORT');
        currentItem.strategy = '回測壓力位不過(空)';
      }
      if (
        line.includes('突破') &&
        (line.includes('轉撐') || line.includes('回踩'))
      ) {
        detectedDirs.add('LONG');
        currentItem.strategy = '突破壓力回踩轉撐(多)';
      }
      if (line.includes('有撐') || line.includes('不破')) {
        detectedDirs.add('LONG');
        currentItem.strategy = '回踩支撐不破(多)';
      }
      if (line.includes('低開') || line.includes('上不來')) {
        detectedDirs.add('SHORT');
        currentItem.strategy = '低開支撐轉壓(空)';
      }
    }
  });

  finalizeCurrent();

  return parsedItems;
};

export default function App() {
  
  const todayStr = useMemo(() => formatDateOffset(0), []);

  const [store, setStore] = useState(() => {
    try {
      const saved = localStorage.getItem('tw_daytrade_tracker_final_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Object.keys(parsed).length > 0) return parsed;
      }
    } catch (e) {
      console.error('Failed to load localStorage', e);
    }
    return getEmptyInitialData(todayStr);
  });

  const [strategies, setStrategies] = useState(() => {
    try {
      const savedStrats = localStorage.getItem('tw_daytrade_strategies_final_v1');
      if (savedStrats) {
        const parsed = JSON.parse(savedStrats);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.error('Failed to load strategies', e);
    }
    return DEFAULT_STRATEGIES;
  });

  const [feeDiscountInput, setFeeDiscountInput] = useState(() => {
    try {
      const savedFee = localStorage.getItem('tw_daytrade_fee_discount_v3');
      if (savedFee !== null) return savedFee;
    } catch (e) {
      console.error(e);
    }
    return '2';
  });

  const [taxRatePct, setTaxRatePct] = useState(() => {
    try {
      const savedTax = localStorage.getItem('tw_daytrade_tax_rate_v3');
      if (savedTax !== null) return parseFloat(savedTax);
    } catch (e) {
      console.error(e);
    }
    return 0.15;
  });

  const [includeCost, setIncludeCost] = useState(true);

  const [unlockedCode, setUnlockedCode] = useState(() => {
    if (!GROUP_PASSCODE) return '';
    try {
      return localStorage.getItem('tw_daytrade_group_passcode_v1') || '';
    } catch (e) {
      return '';
    }
  });
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeError, setPasscodeError] = useState('');

  // Supabase 登入狀態與雲端同步狀態
  const [currentUser, setCurrentUser] = useState(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState('connecting');
  const [lastErrorDetail, setLastErrorDetail] = useState('');
  const [isAdminLoginModalOpen, setIsAdminLoginModalOpen] = useState(false);
  const [adminEmailInput, setAdminEmailInput] = useState(ADMIN_EMAILS[0] || '');
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [adminLoginError, setAdminLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState('WATCHLIST');
  const [viewMode, setViewMode] = useState('ALL');
  const [performanceMode, setPerformanceMode] = useState('ACTIVE'); // ACTIVE: 盯盤, PASSIVE: 不盯盤
  const [showMobileBar, setShowMobileBar] = useState(false); // 手機精簡固定列：往下滑才出現
  useEffect(() => {
    const onScroll = () => setShowMobileBar(window.scrollY > 240);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
   const getItemModeStatus = useCallback(
    (item, mode = performanceMode) =>
      mode === 'PASSIVE'
        ? item.passiveStatus || 'PENDING'
        : item.status || 'PENDING',
    [performanceMode]
  );

  const getItemModeChartUrl = useCallback(
    (item, mode = performanceMode) =>
      mode === 'PASSIVE' ? item.passiveChartUrl || '' : item.chartUrl || '',
    [performanceMode]
  );
  const isAuthorizedAdmin = useMemo(() => {
    if (!currentUser) return false;
    const normalizedWhitelist = ADMIN_EMAILS.map((e) =>
      e.trim().toLowerCase()
    ).filter(Boolean);
    if (normalizedWhitelist.length === 0) return true;
    const userEmail = (currentUser.email || '').trim().toLowerCase();
    return normalizedWhitelist.includes(userEmail);
  }, [currentUser]);

  const isGroupUnlocked = useMemo(() => {
    if (!GROUP_PASSCODE) return true;
    if (isAuthorizedAdmin) return true;
    return unlockedCode === GROUP_PASSCODE;
  }, [unlockedCode, isAuthorizedAdmin]);

  // 電腦版統計列固定：即時量測頂部導覽列實際高度，統計列貼齊其下方，避免寫死高度造成重疊/跳動
  const headerRef = useRef(null);
  const [headerHeight, setHeaderHeight] = useState(132);
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return undefined;
    const update = () => setHeaderHeight(Math.round(el.getBoundingClientRect().height));
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isGroupUnlocked]);
  const [manualReadOnlyPreview, setManualReadOnlyPreview] = useState(false);
  const isAdminMode = isAuthorizedAdmin && !manualReadOnlyPreview;

  const [selectedDate, setSelectedDate] = useState(
    () => getLatestDateWithItems(store) || getDefaultTradingDateStr()
  );
  // 使用者手動切換日期後，不再自動跳到最新資料日
  const userChangedDateRef = useRef(false);
  const hasAutoJumpedToLatestRef = useRef(false);

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [directionFilter, setDirectionFilter] = useState('ALL');
  const [strategyFilter, setStrategyFilter] = useState('ALL');
  const [statsScope, setStatsScope] = useState('ALL_TIME');
  const [rangeStartDate, setRangeStartDate] = useState(todayStr);
  const [rangeEndDate, setRangeEndDate] = useState(todayStr);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isPasteModalOpen, setIsPasteModalOpen] = useState(false);
  const [isStrategyModalOpen, setIsStrategyModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [previewChartItem, setPreviewChartItem] = useState(null);
  const [pasteText, setPasteText] = useState('');
  const [toastMsg, setToastMsg] = useState(null);
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyStart, setHistoryStart] = useState('');
  const [historyEnd, setHistoryEnd] = useState('');
  const [showWarnings, setShowWarnings] = useState(false);

  const latestPayloadRef = useRef({
    store,
    strategies,
    feeDiscountInput,
    taxRatePct,
    includeCost
  });
  latestPayloadRef.current = {
    store,
    strategies,
    feeDiscountInput,
    taxRatePct,
    includeCost
  };

  const localMutationSeqRef = useRef(0);
  const lastSyncedSeqRef = useRef(0);
  const isSavingRef = useRef(false);
  const debounceTimerRef = useRef(null);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3800);
  }, []);

  const saveLocalCache = useCallback((payload) => {
    try {
      localStorage.setItem(
        'tw_daytrade_tracker_final_v1',
        JSON.stringify(payload.store)
      );
      localStorage.setItem(
        'tw_daytrade_strategies_final_v1',
        JSON.stringify(payload.strategies)
      );
      localStorage.setItem(
        'tw_daytrade_fee_discount_v3',
        String(payload.feeDiscountInput)
      );
      localStorage.setItem(
        'tw_daytrade_tax_rate_v3',
        String(payload.taxRatePct)
      );
    } catch (e) {
      console.error('Failed to save local cache', e);
    }
  }, []);

  const applyRemoteWorkspaceData = useCallback(
    (remoteData) => {
      if (!remoteData || typeof remoteData !== 'object') return;
      const remoteSeq = Number(remoteData.mutationSeq || 0);
      if (remoteSeq > 0 && remoteSeq < localMutationSeqRef.current) {
        return;
      }
      if (remoteSeq > lastSyncedSeqRef.current) {
        lastSyncedSeqRef.current = remoteSeq;
      }

      if (
        remoteData.store &&
        typeof remoteData.store === 'object' &&
        Object.keys(remoteData.store).length > 0
      ) {
        setStore(remoteData.store);
        setSelectedDate((prev) => {
          // 首次載入雲端資料時，自動跳到有標的的最新日期；
          // 使用者已手動切換日期則不覆蓋，之後輪詢也不再自動跳
          if (!userChangedDateRef.current && !hasAutoJumpedToLatestRef.current) {
            hasAutoJumpedToLatestRef.current = true;
            const latest = getLatestDateWithItems(remoteData.store);
            if (latest) return latest;
          }
          if (remoteData.store[prev]) return prev;
          const keys = Object.keys(remoteData.store).sort().reverse();
          return keys.includes(todayStr) ? todayStr : keys[0] || todayStr;
        });
      }

      if (
        Array.isArray(remoteData.strategies) &&
        remoteData.strategies.length > 0
      ) {
        setStrategies(remoteData.strategies);
      }
      if (remoteData.feeDiscountInput !== undefined) {
        setFeeDiscountInput(String(remoteData.feeDiscountInput));
      }
      if (remoteData.taxRatePct !== undefined) {
        setTaxRatePct(Number(remoteData.taxRatePct));
      }
      if (typeof remoteData.includeCost === 'boolean') {
        setIncludeCost(remoteData.includeCost);
      }

      saveLocalCache({
        store: remoteData.store || latestPayloadRef.current.store,
        strategies: remoteData.strategies || latestPayloadRef.current.strategies,
        feeDiscountInput:
          remoteData.feeDiscountInput !== undefined
            ? String(remoteData.feeDiscountInput)
            : latestPayloadRef.current.feeDiscountInput,
        taxRatePct:
          remoteData.taxRatePct !== undefined
            ? Number(remoteData.taxRatePct)
            : latestPayloadRef.current.taxRatePct
      });
    },
    [todayStr, saveLocalCache]
  );

  // 初始化檢查本地保存的 Supabase 版主登入工作階段
  useEffect(() => {
    let mounted = true;
    supabaseRest.getValidSession().then((session) => {
      if (!mounted) return;
      setCurrentUser(session?.user || null);
      if (session?.user) {
        setManualReadOnlyPreview(false);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // 初始讀取與定時輪詢 Supabase 雲端資料 (每 8 秒自動同步最新內容)
  useEffect(() => {
    let mounted = true;

    const syncFromCloud = async (isInitial = false) => {
      try {
        const row = await supabaseRest.fetchWorkspace();
        if (!mounted) return;
        setCloudSyncStatus('synced');
        setLastErrorDetail('');
        if (row?.data) {
          applyRemoteWorkspaceData(row.data);
        }
      } catch (err) {
        if (!mounted) return;
        if (isInitial) {
          console.error('Supabase fetch error:', err);
          setCloudSyncStatus('error');
          setLastErrorDetail(`[${err?.code || 'SUPABASE_READ'}] ${err?.message || '讀取失敗'}`);
        }
      }
    };

    syncFromCloud(true);
    const intervalId = setInterval(() => {
      syncFromCloud(false);
    }, 8000);

    return () => {
      mounted = false;
      clearInterval(intervalId);
    };
  }, [applyRemoteWorkspaceData]);

  const executeCloudWrite = useCallback(
    async (explicitPayload = null) => {
      const payload = explicitPayload || latestPayloadRef.current;
      saveLocalCache(payload);

      const session = await supabaseRest.getValidSession();
      const activeUser = session?.user || currentUser;

      const whitelistLower = ADMIN_EMAILS.map((e) =>
        e.trim().toLowerCase()
      ).filter(Boolean);
      const userEmailLower = (activeUser?.email || '').trim().toLowerCase();
      const canWriteCloud =
        Boolean(activeUser) &&
        Boolean(session?.access_token) &&
        (whitelistLower.length === 0 || whitelistLower.includes(userEmailLower));

      if (!canWriteCloud) {
        if (!activeUser) {
          showToast('已暫存於本機；請先點擊右上角「版主登入」以同步雲端');
        }
        return false;
      }

      if (isSavingRef.current) return false;
      const targetSeq = localMutationSeqRef.current;
      if (targetSeq <= lastSyncedSeqRef.current && explicitPayload === null) {
        return true;
      }

      isSavingRef.current = true;
      setCloudSyncStatus('saving');

      try {
        await supabaseRest.upsertWorkspace(
          {
            id: WORKSPACE_ID,
            data: {
              store: payload.store,
              strategies: payload.strategies,
              feeDiscountInput: payload.feeDiscountInput,
              taxRatePct: payload.taxRatePct,
              includeCost: payload.includeCost,
              mutationSeq: targetSeq
            },
            updated_at: new Date().toISOString(),
            updated_by: activeUser.email || activeUser.id
          },
          session.access_token
        );

        lastSyncedSeqRef.current = Math.max(lastSyncedSeqRef.current, targetSeq);
        setLastErrorDetail('');
        setCloudSyncStatus('synced');
        return true;
      } catch (err) {
        console.error('Supabase upsert error:', err);
        const errCode = err?.code || '';
        const msgText = `${errCode ? `[${errCode}] ` : ''}${
          err?.message || '寫入權限或資料表尚未建立'
        }`;
        setLastErrorDetail(msgText);
        setCloudSyncStatus('error');
        showToast(`雲端儲存失敗：${msgText}`);
        return false;
      } finally {
        isSavingRef.current = false;
      }
    },
    [currentUser, saveLocalCache, showToast]
  );

  // 排程寫入：合併 500ms 內的連續輸入為單一次寫入
  const scheduleCloudSync = useCallback(
    (overridePatch = {}, immediate = false) => {
      const merged = {
        ...latestPayloadRef.current,
        ...overridePatch
      };
      latestPayloadRef.current = merged;
      saveLocalCache(merged);
      localMutationSeqRef.current += 1;

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      if (immediate) {
        return executeCloudWrite(merged);
      }

      debounceTimerRef.current = setTimeout(() => {
        executeCloudWrite(latestPayloadRef.current);
      }, 500);
      return Promise.resolve(true);
    },
    [executeCloudWrite, saveLocalCache]
  );

  const handleExportLocalBackup = () => {
    try {
      const blob = new Blob(
        [JSON.stringify(latestPayloadRef.current, null, 2)],
        { type: 'application/json' }
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `daytrade-backup-${todayStr}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('已下載本機備份檔 (.json)');
    } catch (e) {
      console.error(e);
      showToast('匯出備份失敗');
    }
  };

  const handleUnlockPasscode = (e) => {
    e.preventDefault();
    if (passcodeInput.trim() === GROUP_PASSCODE) {
      setUnlockedCode(GROUP_PASSCODE);
      setPasscodeError('');
      try {
        localStorage.setItem('tw_daytrade_group_passcode_v1', GROUP_PASSCODE);
      } catch (err) {
        console.error(err);
      }
      showToast('群組暗號驗證成功，已進入當沖規劃表');
    } else {
      setPasscodeError('群組暗號錯誤，請向群組版主索取最新暗號');
    }
  };

  const handleLockPasscode = () => {
    setUnlockedCode('');
    setPasscodeInput('');
    try {
      localStorage.removeItem('tw_daytrade_group_passcode_v1');
    } catch (err) {
      console.error(err);
    }
    showToast('已鎖定群組畫面');
  };

  const handleOpenAdminLogin = () => {
    setAdminLoginError('');
    setIsAdminLoginModalOpen(true);
  };

  const handleAdminPasswordLogin = async (e) => {
    e.preventDefault();
    setAdminLoginError('');
    setIsLoggingIn(true);
    try {
      const { data, error } = await supabaseRest.signInWithPassword({
        email: adminEmailInput.trim(),
        password: adminPasswordInput
      });
      if (error) {
        setAdminLoginError(`登入失敗：${error.message}`);
        return;
      }
      setCurrentUser(data.user || null);
      setManualReadOnlyPreview(false);
      setIsAdminLoginModalOpen(false);
      setAdminPasswordInput('');
      const emailLower = (data.user?.email || '').trim().toLowerCase();
      const whitelistLower = ADMIN_EMAILS.map((em) =>
        em.trim().toLowerCase()
      ).filter(Boolean);
      if (whitelistLower.length > 0 && !whitelistLower.includes(emailLower)) {
        showToast(`此帳號 (${data.user?.email}) 非授權版主，僅可唯讀檢視`);
      } else {
        showToast(`已登入版主帳號：${data.user?.email}`);
      }
    } catch (err) {
      setAdminLoginError(`登入異常：${err?.message || '請稍後再試'}`);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleAdminLogout = async () => {
    try {
      await supabaseRest.signOut();
      setCurrentUser(null);
      showToast('已登出版主帳號，切換為群友唯讀模式');
    } catch (err) {
      console.error('Sign-out failed:', err);
    }
  };

  const handleAddStrategyOption = (newStratName) => {
    if (!isAdminMode) return false;
    const trimmed = String(newStratName || '').trim();
    if (!trimmed) return false;
    if (strategies.includes(trimmed)) {
      showToast(`策略「${trimmed}」已存在`);
      return true;
    }
    const nextStrategies = [...strategies, trimmed];
    setStrategies(nextStrategies);
    scheduleCloudSync({ strategies: nextStrategies }, true);
    showToast(`已新增策略分類：「${trimmed}」`);
    return true;
  };

  const handleDeleteStrategyOption = (targetStrat) => {
    if (!isAdminMode) return;
    if (strategies.length <= 1) {
      showToast('至少需保留 1 個策略分類');
      return;
    }
    const nextStrategies = strategies.filter((s) => s !== targetStrat);
    setStrategies(nextStrategies);
    if (strategyFilter === targetStrat) {
      setStrategyFilter('ALL');
    }
    scheduleCloudSync({ strategies: nextStrategies }, true);
    showToast(`已刪除策略：「${targetStrat}」`);
  };

  const handleResetDefaultStrategies = () => {
    if (!isAdminMode) return;
    setStrategies(DEFAULT_STRATEGIES);
    setStrategyFilter('ALL');
    scheduleCloudSync({ strategies: DEFAULT_STRATEGIES }, true);
    showToast('已還原預設 5 大策略分類');
  };

  const costConfig = useMemo(() => {
    const num = parseFloat(String(feeDiscountInput).replace(/[^\d.]/g, ''));
    const validDiscount = isNaN(num) || num < 0 ? 0 : num;
    const roundTripFeePct = includeCost
      ? 0.1425 * (validDiscount / 10) * 2
      : 0;
    const effectiveTaxPct = includeCost ? taxRatePct : 0;
    return {
      includeCost,
      feeDiscount: validDiscount,
      taxRatePct: effectiveTaxPct,
      totalCostPct:
        Math.round((roundTripFeePct + effectiveTaxPct) * 10000) / 10000
    };
  }, [feeDiscountInput, taxRatePct, includeCost]);

  const handleFeeDiscountChange = (e) => {
    if (!isAdminMode) return;
    const raw = e.target.value;
    if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
      setFeeDiscountInput(raw);
      scheduleCloudSync({ feeDiscountInput: raw }, false);
    }
  };

  const handleFeeDiscountBlur = () => {
    if (!isAdminMode) return;
    const normalized =
      feeDiscountInput.trim() === ''
        ? '2'
        : !isNaN(parseFloat(feeDiscountInput))
        ? String(parseFloat(feeDiscountInput))
        : '2';
    setFeeDiscountInput(normalized);
    scheduleCloudSync({ feeDiscountInput: normalized }, true);
  };

  const currentDayData = useMemo(() => {
    return (
      store[selectedDate] || {
        date: selectedDate,
        items: []
      }
    );
  }, [store, selectedDate]);

  const allDates = useMemo(() => {
    const set = new Set([...Object.keys(store), selectedDate]);
    return Array.from(set).sort().reverse();
  }, [store, selectedDate]);

  const datesWithItems = useMemo(
    () => Object.keys(store).filter((d) => (store[d]?.items?.length || 0) > 0).sort(),
    [store]
  );
  const prevDataDate = [...datesWithItems].reverse().find((d) => d < selectedDate) || null;
  const nextDataDate = datesWithItems.find((d) => d > selectedDate) || null;

  const dayWarnings = useMemo(() => {
    const map = {};
    const codeCount = {};
    currentDayData.items.forEach((i) => { codeCount[i.code] = (codeCount[i.code] || 0) + 1; });
    currentDayData.items.forEach((item) => {
      const w = getItemWarnings(item, costConfig, performanceMode);
      if (codeCount[item.code] > 1) w.push(`同日重複代碼 ${item.code}（${codeCount[item.code]} 檔）`);
      if (w.length) map[item.id] = w;
    });
    const latest = getLatestDateWithItems(store);
    let oldPendingCount = 0;
    Object.keys(store).forEach((d) => {
      if (latest && d < latest) {
        oldPendingCount += (store[d]?.items || []).filter(
          (i) => (performanceMode === 'PASSIVE' ? i.passiveStatus || 'PENDING' : i.status || 'PENDING') === 'PENDING'
        ).length;
      }
    });
    return { map, count: Object.values(map).reduce((a, w) => a + w.length, 0), oldPendingCount, latest };
  }, [currentDayData.items, costConfig, performanceMode, store]);

  const historyResults = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return null;
    const rows = [];
    Object.keys(store).sort().reverse().forEach((date) => {
      if (historyStart && date < historyStart) return;
      if (historyEnd && date > historyEnd) return;
      (store[date]?.items || []).forEach((item) => {
        if (String(item.code).toLowerCase().includes(q) || String(item.name || '').toLowerCase().includes(q)) {
          rows.push({ ...item, date });
        }
      });
    });
    const summarize = (mode) => {
      const exec = rows.filter((r) => ['WIN', 'LOSS'].includes(mode === 'PASSIVE' ? r.passiveStatus : r.status));
      const wins = exec.filter((r) => (mode === 'PASSIVE' ? r.passiveStatus : r.status) === 'WIN').length;
      return {
        executed: exec.length,
        winRate: exec.length ? Math.round((wins / exec.length) * 1000) / 10 : 0,
        netNtd: exec.reduce((a, r) => a + getItemSettlement(r, costConfig, mode).netNtd, 0)
      };
    };
    return { rows, active: summarize('ACTIVE'), passive: summarize('PASSIVE') };
  }, [historyQuery, historyStart, historyEnd, store, costConfig]);

  const updateDayData = useCallback(
    (updater, successToast = '', immediate = true) => {
      if (!isAdminMode) {
        showToast('目前非版主編輯模式，請先登入版主帳號');
        return;
      }
      const prevStore = latestPayloadRef.current.store;
      const existing = prevStore[selectedDate] || {
        date: selectedDate,
        items: []
      };
      const nextStore = {
        ...prevStore,
        [selectedDate]: updater(existing)
      };
      setStore(nextStore);
      scheduleCloudSync({ store: nextStore }, immediate).then((ok) => {
        if (ok && successToast) {
          showToast(successToast);
        }
      });
    },
    [isAdminMode, selectedDate, scheduleCloudSync, showToast]
  );

  const handleDateChange = (newDate) => {
    if (!newDate) return;
    userChangedDateRef.current = true;
    setSelectedDate(newDate);
    if (isAdminMode && !store[newDate]) {
      const nextStore = {
        ...store,
        [newDate]: {
          date: newDate,
          items: []
        }
      };
      setStore(nextStore);
      scheduleCloudSync({ store: nextStore }, true);
    }
  };

  const handleCopyFromPrevious = () => {
    if (!isAdminMode) return;
    const otherDates = allDates.filter(
      (d) => d !== selectedDate && (store[d]?.items?.length || 0) > 0
    );
    if (otherDates.length === 0) {
      showToast('找不到其他有紀錄的日期可複製');
      return;
    }
    const sourceDate = otherDates[0];
    const cloned = store[sourceDate].items.map((item, idx) => ({
      ...item,
      id: `clone-${Date.now()}-${idx}`,
      status: 'PENDING',
      actualExitPrice: ''
    }));
    updateDayData(
      (day) => ({
        ...day,
        items: [...day.items, ...cloned]
      }),
      `已從 ${sourceDate} 複製 ${cloned.length} 檔標的`,
      true
    );
  };

  const handleResetDemo = () => {
    if (!isAdminMode) return;
    const emptyData = getEmptyInitialData(todayStr);
    setStore(emptyData);
    setSelectedDate(todayStr);
    scheduleCloudSync({ store: emptyData }, true);
    showToast('已清空所有標的資料，可開始新增每日規劃');
  };

  const dayStats = useMemo(() => {
    const items = currentDayData.items;
    const totalCount = items.length;
    const winItems = items.filter((i) => getItemModeStatus(i) === 'WIN');
    const lossItems = items.filter((i) => getItemModeStatus(i) === 'LOSS');
    const noTradeItems = items.filter((i) => getItemModeStatus(i) === 'NO_TRADE');
    const pendingItems = items.filter((i) => getItemModeStatus(i) === 'PENDING');
    const executedCount = winItems.length + lossItems.length;
    const winRate =
      executedCount > 0
        ? Math.round((winItems.length / executedCount) * 1000) / 10
        : 0;

    let totalExecutedCapital = 0;
    let estimatedNtd = 0;
    items.forEach((item) => {
      const itemStatus = getItemModeStatus(item);
      if (itemStatus === 'WIN' || itemStatus === 'LOSS') {
        const settled = getItemSettlement(item, costConfig, performanceMode);
        totalExecutedCapital += settled.positionValueNtd;
        estimatedNtd += settled.netNtd;
      }
    });

    const netPnlPercent =
      totalExecutedCapital > 0
        ? Math.round((estimatedNtd / totalExecutedCapital) * 10000) / 100
        : 0;

    return {
      totalCount,
      winCount: winItems.length,
      lossCount: lossItems.length,
      noTradeCount: noTradeItems.length,
      pendingCount: pendingItems.length,
      executedCount,
      winRate,
      totalExecutedCapital,
      netPnlPercent,
      estimatedNtd
    };
  }, [currentDayData.items, costConfig, performanceMode, getItemModeStatus]);

  const comprehensiveStats = useMemo(() => {
    const sortedAllDates = Object.keys(store).sort().reverse();
    let targetDates = sortedAllDates;

    if (statsScope === 'DAY') {
      targetDates = [selectedDate];
    } else if (statsScope === 'RANGE') {
      const start =
        rangeStartDate && rangeEndDate && rangeStartDate > rangeEndDate
          ? rangeEndDate
          : rangeStartDate;
      const end =
        rangeStartDate && rangeEndDate && rangeStartDate > rangeEndDate
          ? rangeStartDate
          : rangeEndDate;
      targetDates = sortedAllDates.filter((dateKey) => {
        if (start && dateKey < start) return false;
        if (end && dateKey > end) return false;
        return true;
      });
    }

    const allTargetItems = [];
    const dailyBreakdown = [];

    targetDates.forEach((dateKey) => {
      const dayItems = store[dateKey]?.items || [];
      let dayWin = 0;
      let dayLoss = 0;
      let dayNoTrade = 0;
      let dayPending = 0;
      let dayCapital = 0;
      let dayNtd = 0;

      dayItems.forEach((item) => {
        allTargetItems.push({ ...item, date: dateKey });
        const st = getItemModeStatus(item);
        const settled = getItemSettlement(item, costConfig, performanceMode);
        if (st === 'WIN' || st === 'LOSS') {
          dayCapital += settled.positionValueNtd;
          dayNtd += settled.netNtd;
        }
        if (st === 'WIN') dayWin++;
        else if (st === 'LOSS') dayLoss++;
        else if (st === 'NO_TRADE') dayNoTrade++;
        else dayPending++;
      });

      const dayPct =
        dayCapital > 0
          ? Math.round((dayNtd / dayCapital) * 10000) / 100
          : 0;
      const dayExec = dayWin + dayLoss;
      const dayWinRate =
        dayExec > 0 ? Math.round((dayWin / dayExec) * 1000) / 10 : 0;

      if (dayItems.length > 0) {
        dailyBreakdown.push({
          date: dateKey,
          total: dayItems.length,
          executed: dayExec,
          win: dayWin,
          loss: dayLoss,
          noTrade: dayNoTrade,
          pending: dayPending,
          winRate: dayWinRate,
          capitalNtd: dayCapital,
          netPct: dayPct,
          estNtd: dayNtd
        });
      }
    });

    const strategyMap = {};
    allTargetItems.forEach((item) => {
      const key = item.strategy || '未分類策略';
      if (!strategyMap[key]) {
        strategyMap[key] = {
          strategy: key,
          total: 0,
          win: 0,
          loss: 0,
          noTrade: 0,
          capitalNtd: 0,
          estNtd: 0
        };
      }
      const st = getItemModeStatus(item);
      const settled = getItemSettlement(item, costConfig, performanceMode);
      strategyMap[key].total++;
      if (st === 'WIN' || st === 'LOSS') {
        strategyMap[key].capitalNtd += settled.positionValueNtd;
        strategyMap[key].estNtd += settled.netNtd;
      }
      if (st === 'WIN') strategyMap[key].win++;
      else if (st === 'LOSS') strategyMap[key].loss++;
      else if (st === 'NO_TRADE') strategyMap[key].noTrade++;
    });


    const strategyBreakdown = Object.values(strategyMap).map((s) => {
      const exec = s.win + s.loss;
      const netPct =
        s.capitalNtd > 0
          ? Math.round((s.estNtd / s.capitalNtd) * 10000) / 100
          : 0;
      return {
        ...s,
        executed: exec,
        winRate: exec > 0 ? Math.round((s.win / exec) * 1000) / 10 : 0,
        netPct
      };
    });

        const totalWins = allTargetItems.filter((i) => getItemModeStatus(i) === 'WIN');
    const totalLosses = allTargetItems.filter((i) => getItemModeStatus(i) === 'LOSS');
    const totalNoTrades = allTargetItems.filter((i) => getItemModeStatus(i) === 'NO_TRADE');
    const noTradeReasonCounts = {
      NOT_REACHED: totalNoTrades.filter(
        (i) => getItemModeNoTradeReason(i, performanceMode) === 'NOT_REACHED'
      ).length,
      PREMARKET_DELETE: totalNoTrades.filter(
        (i) => getItemModeNoTradeReason(i, performanceMode) === 'PREMARKET_DELETE'
      ).length
    };
    const totalExecuted = totalWins.length + totalLosses.length;
    const overallWinRate =
      totalExecuted > 0
        ? Math.round((totalWins.length / totalExecuted) * 1000) / 10
        : 0;

    const avgWinPct =
      totalWins.length > 0
        ? Math.round(
            (totalWins.reduce(
              (acc, i) => acc + getItemSettlement(i, costConfig, performanceMode).netPct,
              0
            ) /
              totalWins.length) *
              100
          ) / 100
        : 0;

    const avgLossPct =
      totalLosses.length > 0
        ? Math.round(
            (totalLosses.reduce(
              (acc, i) => acc + getItemSettlement(i, costConfig, performanceMode).netPct,
              0
            ) /
              totalLosses.length) *
              100
          ) / 100
        : 0;

    const totalCapitalNtd = allTargetItems.reduce((acc, i) => {
      const st = getItemModeStatus(i);
      return st === 'WIN' || st === 'LOSS'
        ? acc + getItemSettlement(i, costConfig, performanceMode).positionValueNtd
        : acc;
    }, 0);

    const estNtd = allTargetItems.reduce(
      (acc, i) => acc + getItemSettlement(i, costConfig, performanceMode).netNtd,
      0
    );

    const netPct =
      totalCapitalNtd > 0
        ? Math.round((estNtd / totalCapitalNtd) * 10000) / 100
        : 0;

    return {
      totalPlanned: allTargetItems.length,
      totalExecuted,
      winCount: totalWins.length,
      lossCount: totalLosses.length,
      noTradeCount: totalNoTrades.length,
      noTradeReasonCounts,
      overallWinRate,
      avgWinPct,
      avgLossPct,
      totalCapitalNtd,
      netPct,
      estNtd,
      dailyBreakdown,
      strategyBreakdown,
      executedRecords: allTargetItems.filter((i) => {
        const st = getItemModeStatus(i);
        return st === 'WIN' || st === 'LOSS' || st === 'NO_TRADE';
      })
    };
  }, [
    store,
    selectedDate,
    statsScope,
    rangeStartDate,
    rangeEndDate,
    costConfig,
    performanceMode,
    getItemModeStatus
  ]);

  const filteredItems = useMemo(() => {
    return currentDayData.items.filter((item) => {
      const matchStatus =
        statusFilter === 'ALL' || getItemModeStatus(item) === statusFilter;
      const matchStrategy =
        strategyFilter === 'ALL' || item.strategy === strategyFilter;
      const dirs = getNormalizedDirections(item);
      const matchDirection =
        directionFilter === 'ALL'
          ? true
          : directionFilter === 'BOTH'
          ? dirs.includes('LONG') && dirs.includes('SHORT')
          : dirs.includes(directionFilter);
      return matchStatus && matchStrategy && matchDirection;
    });
  }, [
    currentDayData.items,
    statusFilter,
    strategyFilter,
    directionFilter,
    performanceMode,
    getItemModeStatus
  ]);

  const handleQuickUpdateItem = (id, patch) => {
    if (!isAdminMode) return;
    updateDayData(
      (day) => ({
        ...day,
        items: day.items.map((item) => {
          if (item.id !== id) return item;
          const updated = { ...item, ...patch };
          return recalculateRiskLevels(updated);
        })
      }),
      '',
      false
    );
  };

  // 無操作原因小標籤：僅無操作時顯示，預設未到關鍵位高亮；管理員點選切換，群友唯讀只看原因
  const renderNoTradeReasonChips = (item, itemStatus, variant = 'row') => {
    if (itemStatus !== 'NO_TRADE') return null;
    const reasonKey =
      performanceMode === 'PASSIVE' ? 'passiveNoTradeReason' : 'noTradeReason';
    const currentReason = getItemModeNoTradeReason(item, performanceMode);
    if (!isAdminMode) {
      return (
        <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 text-[11px] font-bold whitespace-nowrap">
          {getNoTradeReasonLabel(currentReason)}
        </span>
      );
    }
    return (
      <div className={variant === 'grid' ? 'grid grid-cols-2 gap-1.5' : 'flex items-center gap-1'}>
        {NO_TRADE_REASONS.map((reason) => (
          <button
            key={reason.key}
            type="button"
            onClick={() =>
              handleQuickUpdateItem(item.id, { [reasonKey]: reason.key })
            }
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap transition ${
              currentReason === reason.key
                ? 'bg-amber-500 text-slate-950 border-amber-300 ring-2 ring-amber-400/50'
                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-amber-300 hover:border-amber-500/40'
            }`}
          >
            {reason.label}
          </button>
        ))}
      </div>
    );
  };

  // 循環切換多空觀察狀態：偏空觀察 -> 偏多觀察 -> 多空皆可 -> 偏空觀察
  const handleCycleDirection = (item) => {
    if (!isAdminMode) return;
    const disp = getDirectionDisplay(item);
    if (disp.key === 'SHORT') {
      handleQuickUpdateItem(item.id, { directions: ['LONG'], direction: 'LONG' });
    } else if (disp.key === 'LONG') {
      handleQuickUpdateItem(item.id, { directions: ['LONG', 'SHORT'], direction: 'SHORT' });
    } else {
      handleQuickUpdateItem(item.id, { directions: ['SHORT'], direction: 'SHORT' });
    }
  };

  const handleDeleteItem = (id) => {
    if (!isAdminMode) return;
    updateDayData(
      (day) => ({
        ...day,
        items: day.items.filter((i) => i.id !== id)
      }),
      '已移除該檔標的並同步至雲端',
      true
    );
  };

  const handleClearDayItems = () => {
    if (!isAdminMode || currentDayData.items.length === 0) return;
    updateDayData(
      (day) => ({
        ...day,
        items: []
      }),
      `已清空 ${selectedDate} 所有規劃標的`,
      true
    );
  };

  const handleSaveModalItem = (formItem) => {
    if (!isAdminMode) return;
    const calculated = recalculateRiskLevels(formItem);
    if (editingItem) {
      updateDayData(
        (day) => ({
          ...day,
          items: day.items.map((i) => (i.id === calculated.id ? calculated : i))
        }),
        `已更新 ${calculated.code} ${calculated.name} 並同步`,
        true
      );
    } else {
      updateDayData(
        (day) => ({
          ...day,
          items: [
            ...day.items,
            {
              ...calculated,
              id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`
            }
          ]
        }),
        `已新增 ${calculated.code} ${calculated.name} 並同步`,
        true
      );
    }
    setIsAddModalOpen(false);
    setEditingItem(null);
  };

  const handleImportParsedText = () => {
    if (!isAdminMode) return;
    const parsed = parseLineWatchlistText(pasteText);
    if (parsed.length === 0) {
      showToast('無法辨識格式，請確認格式如：4916 事欣科 124 / 114 104.5');
      return;
    }
    updateDayData(
      (day) => ({
        ...day,
        items: [...day.items, ...parsed]
      }),
      `成功解析並匯入 ${parsed.length} 檔規劃標的`,
      true
    );
    setPasteText('');
    setIsPasteModalOpen(false);
  };

  // 一鍵複製今日標的到剪貼簿（tw-daytrade-targets v1 JSON），供群益 API 介面一鍵匯入。
  // 僅管理員可用；停損/停利匯出 recalculateRiskLevels 算好的價格，不匯出百分比預設。
  const handleCopyTargetsForApi = () => {
    if (!isAdminMode) return;
    const items = currentDayData.items || [];
    if (items.length === 0) {
      showToast(`${selectedDate} 尚無標的可複製`);
      return;
    }
    const payload = {
      format: 'tw-daytrade-targets',
      version: 1,
      source: 'tw-daytrade',
      date: selectedDate,
      items: items.map((item) => {
        const risk = recalculateRiskLevels(item);
        return {
          code: String(item.code || '').trim(),
          name: item.name || '',
          directions: getNormalizedDirections(item),
          direction: risk.direction,
          strategy: item.strategy || '',
          entryPrice: parseFloat(item.entryPrice) || 0,
          stopPrice: risk.slPrice,
          takeProfitPrice: risk.tpPrice,
          lots: parseFloat(item.lots) || 1
        };
      })
    };
    const text = JSON.stringify(payload);
    const done = () =>
      showToast(`已複製 ${selectedDate} 共 ${items.length} 檔標的，可到 API 介面按「一鍵匯入」`);
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) done();
      else showToast('複製失敗，請確認瀏覽器剪貼簿權限後再試一次');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else {
      fallback();
    }
  };

  const handleCopyGroupReport = () => {
    const costLabel = costConfig.includeCost
      ? `已扣手續費${costConfig.feeDiscount}折+稅${costConfig.taxRatePct}%`
      : '未計交易成本';
    const lines = [
      `📊 【${selectedDate} 當沖規劃與盤後戰報】`,
      `實際進場：${dayStats.executedCount}/${dayStats.totalCount} 檔（無操作 ${dayStats.noTradeCount} 檔）`,
      `勝率：${dayStats.winRate}%（盈 ${dayStats.winCount} / 虧 ${dayStats.lossCount}）`,
      `當日總報酬：${dayStats.netPnlPercent > 0 ? '+' : ''}${dayStats.netPnlPercent.toFixed(
        2
      )}% / ${dayStats.estimatedNtd > 0 ? '+' : ''}$${dayStats.estimatedNtd.toLocaleString()}元（${costLabel}）`,
      `----------------------`
    ];

    currentDayData.items.forEach((item) => {
      const dirInfo = getDirectionDisplay(item);
      const itemStatus = getItemModeStatus(item);
      const statusText =
        itemStatus === 'WIN'
          ? '🔴 盈'
          : itemStatus === 'LOSS'
          ? '🟢 虧'
          : itemStatus === 'NO_TRADE'
          ? '⚪ 無操作'
          : '⏳ 待驗證';
      const settled = getItemSettlement(item, costConfig, performanceMode);
      const lotsLabel = `${item.lots || 1}張`;
      const pctStr =
        itemStatus === 'WIN' || itemStatus === 'LOSS'
          ? ` (${settled.netPct > 0 ? '+' : ''}${settled.netPct.toFixed(2)}% / ${
              settled.netNtd > 0 ? '+' : ''
            }$${settled.netNtd.toLocaleString()})`
          : '';
      lines.push(
        `${item.code} ${item.name} [${dirInfo.shortLabel}] (${lotsLabel})｜${statusText}${pctStr}`
      );
    });

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(lines.join('\n'))
        .then(() =>
          showToast('已複製群組戰報文字，可直接貼上到 LINE 群組！')
        )
        .catch(() => showToast('複製失敗，請手動選取複製'));
    } else {
      showToast('瀏覽器不支援自動複製，請手動複製');
    }
  };

  if (!isGroupUnlocked) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4 font-sans">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <KeyRound className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-white">
                台股當沖規劃與盤後績效表
              </h1>
              <p className="text-xs text-slate-400">
                群組專屬閱覽・請輸入本期群組暗號
              </p>
            </div>
          </div>

          <form onSubmit={handleUnlockPasscode} className="space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                群組通行暗號
              </label>
              <input
                type="password"
                value={passcodeInput}
                onChange={(e) => {
                  setPasscodeInput(e.target.value);
                  setPasscodeError('');
                }}
                placeholder="請輸入群組暗號"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-amber-500"
              />
              {passcodeError && (
                <p className="mt-1.5 text-xs text-rose-400">{passcodeError}</p>
              )}
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold shadow-lg shadow-amber-500/20 transition"
            >
              驗證並進入群組看板
            </button>
          </form>

          <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span>版主直接登入：</span>
            <button
              type="button"
              onClick={handleOpenAdminLogin}
              className="flex items-center gap-1 text-amber-300 hover:text-amber-200 font-semibold"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>版主管理登入</span>
            </button>
          </div>
        </div>

        {isAdminLoginModalOpen && (
          <AdminLoginModal
            email={adminEmailInput}
            password={adminPasswordInput}
            error={adminLoginError}
            isLoggingIn={isLoggingIn}
            onEmailChange={setAdminEmailInput}
            onPasswordChange={setAdminPasswordInput}
            onSubmit={handleAdminPasswordLogin}
            onClose={() => setIsAdminLoginModalOpen(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-16 font-sans selection:bg-amber-500/30 selection:text-amber-200">
      <style>{`.font-mono, input[type="number"], input[type="date"] { font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }`}</style>
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 bg-slate-800 border border-amber-500/40 text-amber-200 px-4 py-3 rounded-xl shadow-2xl text-xs sm:text-sm font-medium animate-fade-in">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {lastErrorDetail && isAuthorizedAdmin && (
        <div className="bg-rose-950/90 border-b border-rose-700/70 text-rose-200 px-4 py-2 text-xs font-mono flex items-center justify-between gap-2">
          <span>Supabase 同步異常：{lastErrorDetail}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportLocalBackup}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/25 hover:bg-amber-500/35 text-amber-200 font-sans font-bold"
            >
              <Download className="w-3.5 h-3.5" />
              下載本機備份
            </button>
            <button
              type="button"
              onClick={() => executeCloudWrite(latestPayloadRef.current)}
              className="px-2.5 py-1 rounded bg-rose-500/30 hover:bg-rose-500/40 text-white font-sans font-bold"
            >
              重試同步
            </button>
          </div>
        </div>
      )}

      {/* 頂部導覽與全域設定列 */}
      <header ref={headerRef} className="sm:sticky sm:top-0 z-30 bg-slate-950/95 backdrop-blur-md border-b border-slate-800/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-slate-950 font-black shadow-lg shadow-amber-500/20">
                <Target className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                    台股當沖規劃與盤後績效表
                  </h1>
                  {!isAdminMode && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30">
                      群友唯讀預覽
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  撐壓劇本規劃・智慧單停損停利・盤後勝率自動結算
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 交易成本設定列 */}
            <div className="hidden sm:flex flex-wrap items-center bg-slate-900 border border-slate-700/80 rounded-xl px-2.5 py-1.5 gap-2">
              <button
                type="button"
                disabled={!isAdminMode}
                onClick={() => {
                  const next = !includeCost;
                  setIncludeCost(next);
                  scheduleCloudSync({ includeCost: next }, true);
                }}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold border transition ${
                  includeCost
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-slate-950 text-slate-400 border-slate-800'
                } ${!isAdminMode ? 'opacity-75 cursor-default' : ''}`}
              >
                <Percent className="w-3 h-3" />
                {includeCost ? '已計稅費' : '未計稅費'}
              </button>

              <div className="flex items-center gap-1 text-xs">
                <span className="text-slate-400">手續費</span>
                <input
                  type="text"
                  inputMode="decimal"
                  disabled={!isAdminMode}
                  value={feeDiscountInput}
                  onChange={handleFeeDiscountChange}
                  onBlur={handleFeeDiscountBlur}
                  aria-label="手續費折數"
                  className="w-11 bg-slate-950 border border-slate-700 rounded-lg px-1.5 py-0.5 font-mono font-bold text-amber-300 text-center focus:outline-none focus:border-amber-400 disabled:opacity-75"
                />
                <span className="text-slate-400">折</span>
              </div>

              <select
                disabled={!isAdminMode}
                value={taxRatePct}
                onChange={(e) => {
                  const nextTax = parseFloat(e.target.value);
                  setTaxRatePct(nextTax);
                  scheduleCloudSync({ taxRatePct: nextTax }, true);
                }}
                aria-label="證交稅率"
                className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-amber-400 disabled:opacity-75"
              >
                <option value={0.15}>當沖稅減半 0.15%</option>
                <option value={0.3}>一般證交稅 0.3%</option>
                <option value={0}>免稅 0%</option>
              </select>

              <span className="hidden sm:inline text-[11px] font-mono text-slate-400">
                單趟成本 {costConfig.totalCostPct}%
              </span>
            </div>

            {/* 交易日期選擇器 */}
            <div className="flex items-center gap-1 bg-slate-900 border border-slate-700/80 rounded-xl px-1.5 py-1">
              <button type="button" disabled={!prevDataDate} onClick={() => prevDataDate && handleDateChange(prevDataDate)} title={prevDataDate ? `前一個有資料日期 ${prevDataDate}` : '沒有更早的有資料日期'} aria-label="前一天（有資料日期）" className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition"><ChevronLeft className="w-4 h-4" /></button>
              <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => handleDateChange(e.target.value)}
                aria-label="選擇交易日期"
                className="bg-transparent font-mono text-xs sm:text-sm font-bold text-white focus:outline-none cursor-pointer"
              />
              <button type="button" disabled={!nextDataDate} onClick={() => nextDataDate && handleDateChange(nextDataDate)} title={nextDataDate ? `下一個有資料日期 ${nextDataDate}` : '沒有更晚的有資料日期'} aria-label="後一天（有資料日期）" className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition"><ChevronRight className="w-4 h-4" /></button>
            </div>

            {currentUser ? (
              <div className="flex items-center gap-1.5">
                {isAuthorizedAdmin && (
                  <button
                    type="button"
                    onClick={() => setManualReadOnlyPreview((v) => !v)}
                    title="模擬分享給群組時，群友看到的唯讀畫面"
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition ${
                      !manualReadOnlyPreview
                        ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                        : 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                    }`}
                  >
                    {!manualReadOnlyPreview ? (
                      <>
                        <Eye className="w-3.5 h-3.5 text-sky-400" />
                        <span className="hidden md:inline">預覽群友視角</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5 text-amber-400" />
                        <span>切回版主編輯</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAdminLogout}
                  title={`已登入：${currentUser.email || ''}`}
                  className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 transition"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-400" />
                  <span className="hidden sm:inline">登出</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleOpenAdminLogin}
                title="版主登入帳號後即可新增、修改與結算"
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold transition"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>版主管理登入</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportLocalBackup}
              title="下載本機 JSON 備份檔"
              className="hidden sm:flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 transition"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden md:inline">備份</span>
            </button>

            <div
              title={
                cloudSyncStatus === 'synced'
                  ? '已連線 Supabase（不限每日讀寫次數），群組畫面即時同步中'
                  : cloudSyncStatus === 'saving'
                  ? '正在儲存至 Supabase 雲端...'
                  : cloudSyncStatus === 'error'
                  ? 'Supabase 連線異常，請確認已執行建表 SQL'
                  : '正在連接 Supabase 雲端資料庫...'
              }
              className="hidden sm:flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-[11px] font-mono"
            >
              <Cloud
                className={`w-3.5 h-3.5 ${
                  cloudSyncStatus === 'synced'
                    ? 'text-emerald-400'
                    : cloudSyncStatus === 'error'
                    ? 'text-rose-400'
                    : 'text-amber-400 animate-pulse'
                }`}
              />
              <span
                className={
                  cloudSyncStatus === 'synced'
                    ? 'text-emerald-300'
                    : cloudSyncStatus === 'error'
                    ? 'text-rose-300'
                    : 'text-slate-400'
                }
              >
                {cloudSyncStatus === 'synced'
                  ? 'Supabase同步'
                  : cloudSyncStatus === 'saving'
                  ? '儲存中'
                  : cloudSyncStatus === 'error'
                  ? '連線異常'
                  : '連線中'}
              </span>
            </div>
          </div>
        </div>

        {/* 主分頁導覽列 */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 border-t border-slate-800/60 bg-slate-900/40">
          <nav className="flex items-center justify-between">
            <div className="flex items-center gap-2 py-2">
              <button
                type="button"
                onClick={() => setActiveTab('WATCHLIST')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
                  activeTab === 'WATCHLIST'
                    ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <ClipboardList className="w-4 h-4" />
                每日標的清單
                <span
                  className={`text-xs font-mono px-1.5 py-0.2 rounded-full ${
                    activeTab === 'WATCHLIST'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {currentDayData.items.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('STATS')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
                  activeTab === 'STATS'
                    ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <BarChart3 className="w-4 h-4" />
                績效表統計
              </button>
            </div>

           <div className="flex items-center gap-2 py-1">
  <span className="text-xs font-semibold text-slate-400">績效模式：</span>
  <div className="inline-flex bg-slate-950 p-1 rounded-xl border border-slate-800">
    <button
      type="button"
      onClick={() => setPerformanceMode('ACTIVE')}
      className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
        performanceMode === 'ACTIVE'
          ? 'bg-sky-500 text-slate-950 shadow'
          : 'text-slate-400 hover:text-white'
      }`}
    >
      盯盤
    </button>
    <button
      type="button"
      onClick={() => setPerformanceMode('PASSIVE')}
      className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
        performanceMode === 'PASSIVE'
          ? 'bg-violet-500 text-white shadow'
          : 'text-slate-400 hover:text-white'
      }`}
    >
      不盯盤
    </button>
  </div>
</div>

          </nav>
        </div>
      </header>

      {/* 手機精簡固定列：往下滑才出現，一行高度，日期切換＋模式切換＋當日淨損益 */}
      <div
        className={`sm:hidden fixed top-0 left-0 right-0 z-40 bg-slate-950/95 backdrop-blur-md border-b border-slate-800 shadow-lg transition-transform duration-200 ${
          showMobileBar ? 'translate-y-0' : '-translate-y-full pointer-events-none'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5 px-2 py-1.5">
          <div className="flex items-center gap-0.5 shrink-0">
            <button type="button" disabled={!prevDataDate} onClick={() => prevDataDate && handleDateChange(prevDataDate)} aria-label="前一天（有資料日期）" className="p-1 rounded-lg text-slate-300 active:bg-slate-800 disabled:opacity-30"><ChevronLeft className="w-4 h-4" /></button>
            <span className="font-mono text-xs font-bold text-white">{selectedDate.slice(5).replace('-', '/')}</span>
            <button type="button" disabled={!nextDataDate} onClick={() => nextDataDate && handleDateChange(nextDataDate)} aria-label="後一天（有資料日期）" className="p-1 rounded-lg text-slate-300 active:bg-slate-800 disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <div className="inline-flex bg-slate-900 p-0.5 rounded-lg border border-slate-800 shrink-0">
            <button type="button" onClick={() => setPerformanceMode('ACTIVE')} className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition ${performanceMode === 'ACTIVE' ? 'bg-sky-500 text-slate-950' : 'text-slate-400'}`}>盯盤</button>
            <button type="button" onClick={() => setPerformanceMode('PASSIVE')} className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition ${performanceMode === 'PASSIVE' ? 'bg-violet-500 text-white' : 'text-slate-400'}`}>不盯盤</button>
          </div>
          <span className={`font-mono text-xs font-extrabold shrink-0 ${dayStats.estimatedNtd > 0 ? 'text-rose-400' : dayStats.estimatedNtd < 0 ? 'text-emerald-400' : 'text-slate-300'}`}>
            {dayStats.estimatedNtd > 0 ? '+' : ''}${dayStats.estimatedNtd.toLocaleString()}
          </span>
        </div>
      </div>

      {/* 分頁一：每日標的清單 */}
      {activeTab === 'WATCHLIST' && (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-3 space-y-3">
          {viewMode !== 'LEVELS' && (
            <div style={{ '--app-header-height': `${headerHeight}px` }} className="grid grid-cols-2 lg:grid-cols-5 gap-2 bg-slate-900 border border-slate-800 rounded-2xl p-2.5 lg:sticky lg:top-[calc(var(--app-header-height)+8px)] lg:z-20 lg:shadow-lg lg:shadow-black/40">
              <div className="flex items-center justify-between lg:justify-start lg:gap-3 px-2">
                <span className="text-xs text-slate-400">當日觸價進場</span>
                <span className="font-mono text-base font-bold text-white">
                  {dayStats.executedCount} / {dayStats.totalCount} 檔
                </span>
              </div>
              <div className="flex items-center justify-between lg:justify-start lg:gap-3 px-2 border-l border-slate-800">
                <span className="text-xs text-slate-400">當日勝率</span>
                <span
                  className={`font-mono text-base font-bold ${
                    dayStats.winRate >= 50 ? 'text-rose-400' : 'text-slate-200'
                  }`}
                >
                  {dayStats.winRate}%
                </span>
              </div>
              <div className="flex items-center justify-between lg:justify-start lg:gap-3 px-2 lg:border-l border-slate-800">
                <span className="text-xs text-slate-400">進場總成交值</span>
                <span className="font-mono text-sm sm:text-base font-bold text-slate-200">
                  ${dayStats.totalExecutedCapital.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center justify-between lg:justify-start lg:gap-3 px-2 border-l border-slate-800">
                <span className="text-xs text-slate-400">當日加權報酬 %</span>
                <span
                  className={`font-mono text-base font-bold ${
                    dayStats.netPnlPercent > 0
                      ? 'text-rose-400'
                      : dayStats.netPnlPercent < 0
                      ? 'text-emerald-400'
                      : 'text-slate-300'
                  }`}
                >
                  {dayStats.netPnlPercent > 0 ? '+' : ''}
                  {dayStats.netPnlPercent.toFixed(2)}%
                </span>
              </div>
              <div className="col-span-2 lg:col-span-1 flex items-center justify-between lg:justify-start lg:gap-3 px-2 lg:border-l border-slate-800 pt-2 lg:pt-0 border-t lg:border-t-0">
                <span className="text-xs text-slate-400">當日淨損益</span>
                <span
                  className={`font-mono text-base font-bold ${
                    dayStats.estimatedNtd > 0
                      ? 'text-rose-400'
                      : dayStats.estimatedNtd < 0
                      ? 'text-emerald-400'
                      : 'text-slate-400'
                  }`}
                >
                  {dayStats.estimatedNtd > 0 ? '+' : ''}$
                  {dayStats.estimatedNtd.toLocaleString()} 元
                </span>
              </div>
            </div>
          )}

          {isAdminMode && (dayWarnings.count > 0 || dayWarnings.oldPendingCount > 0) && (
            <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl px-3 py-2 text-xs">
              <button type="button" onClick={() => setShowWarnings((v) => !v)} className="flex items-center gap-1.5 font-bold text-amber-300">
                <AlertTriangle className="w-4 h-4" />
                資料檢查：當日 {dayWarnings.count} 項警告
                {dayWarnings.oldPendingCount > 0 && <span className="font-normal text-amber-200/80">・舊日期尚有 {dayWarnings.oldPendingCount} 檔待驗證（摘要，不逐檔列）</span>}
                <span className="text-slate-400 font-normal">{showWarnings ? '收合' : '點開看明細'}</span>
              </button>
              {showWarnings && (
                <ul className="mt-2 space-y-1 text-amber-100/90">
                  {currentDayData.items.filter((i) => dayWarnings.map[i.id]).map((i) => (
                    <li key={i.id}><span className="font-mono font-bold">{i.code} {i.name}</span>：{dayWarnings.map[i.id].join('；')}</li>
                  ))}
                  {dayWarnings.count === 0 && <li>當日無警告；舊日期待驗證僅顯示數量摘要。</li>}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-900/60 border border-slate-800 p-3 rounded-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-400 flex items-center gap-1 mr-1">
                <Layers className="w-3.5 h-3.5 text-amber-400" />
                顯示模式：
              </span>
              <div className="inline-flex bg-slate-950 p-1 rounded-xl border border-slate-800">
                {[
                  { key: 'ALL', label: '全顯示', desc: '完整撐壓、智慧單與盈虧' },
                  { key: 'PNL', label: '盈虧顯示', desc: '只看標的與盈/虧/無操作' },
                  { key: 'LEVELS', label: '撐壓顯示', desc: '條列式簡易檢視：標的、撐壓、策略與劇本' }
                ].map((mode) => (
                  <button
                    key={mode.key}
                    type="button"
                    onClick={() => setViewMode(mode.key)}
                    title={mode.desc}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                      viewMode === mode.key
                        ? 'bg-amber-500 text-slate-950 shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              <select
                value={directionFilter}
                onChange={(e) => setDirectionFilter(e.target.value)}
                className="bg-slate-950 border border-slate-700/80 text-slate-300 text-xs rounded-xl px-2.5 py-2 focus:outline-none focus:border-amber-500"
              >
                <option value="ALL">全部方向</option>
                <option value="LONG">含偏多觀察</option>
                <option value="SHORT">含偏空觀察</option>
                <option value="BOTH">僅看多空皆可</option>
              </select>

              {viewMode !== 'LEVELS' && (
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-slate-950 border border-slate-700/80 text-slate-300 text-xs rounded-xl px-2.5 py-2 focus:outline-none focus:border-amber-500"
                >
                  <option value="ALL">全部狀態 ({currentDayData.items.length})</option>
                  <option value="WIN">僅看：盈 ({dayStats.winCount})</option>
                  <option value="LOSS">僅看：虧 ({dayStats.lossCount})</option>
                  <option value="NO_TRADE">僅看：無操作 ({dayStats.noTradeCount})</option>
                  <option value="PENDING">僅看：待驗證 ({dayStats.pendingCount})</option>
                </select>
              )}

              {viewMode !== 'PNL' && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={strategyFilter}
                    onChange={(e) => setStrategyFilter(e.target.value)}
                    className="bg-slate-950 border border-slate-700/80 text-slate-300 text-xs rounded-xl px-2.5 py-2 focus:outline-none focus:border-amber-500"
                  >
                    <option value="ALL">所有策略分類 ({strategies.length})</option>
                    {strategies.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  {isAdminMode && (
                    <button
                      type="button"
                      onClick={() => setIsStrategyModalOpen(true)}
                      title="新增或刪除策略分類"
                      className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700/80 text-xs font-medium text-amber-300 transition"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      <span>策略管理</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* 當日大盤與櫃買 TradingView 走勢圖連結 */}
{(currentDayData?.taiexTvUrl || currentDayData?.otcTvUrl || isAdminMode) && (
  <div className="mb-3 bg-slate-900/90 border border-slate-800 rounded-2xl p-3 sm:p-4 shadow-lg">
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-3">
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-[13px] sm:text-sm font-bold text-white whitespace-nowrap">
          當日大盤 / 櫃買走勢圖 (TradingView)
        </span>
      </div>
      <span className="text-[11px] text-slate-400">
        貼上 TV 圖片連結或快照網址，不佔資料庫空間
      </span>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {/* 欄位 1：加權指數（大盤） */}
      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 min-h-[18px]">
          <span className="text-[11px] sm:text-xs font-bold text-amber-300 whitespace-nowrap shrink-0">大盤（加權/台指）</span>
          {currentDayData?.taiexTvUrl && (
            <a
              href={currentDayData.taiexTvUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-sky-400 hover:underline whitespace-nowrap shrink-0"
            >
              另開原圖 ↗
            </a>
          )}
        </div>

        {isAdminMode && (
          <input
            type="url"
            placeholder="貼上大盤 TradingView 圖片連結..."
            value={currentDayData?.taiexTvUrl || ''}
            onChange={(e) =>
              updateDayData((day) => ({
                ...day,
                taiexTvUrl: e.target.value.trim(),
              }))
            }
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
          />
        )}

        {currentDayData?.taiexTvUrl ? (
          <a
            href={currentDayData.taiexTvUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="block rounded-lg overflow-hidden border border-slate-800 hover:border-amber-500/50 transition"
          >
            <img
              src={currentDayData.taiexTvUrl}
              alt="當日大盤走勢圖"
              className="w-full max-h-[220px] object-contain bg-slate-950"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </a>
        ) : (
          <div className="text-[11px] text-slate-500 py-4 text-center border border-dashed border-slate-800 rounded-lg">
            尚未貼上大盤連結
          </div>
        )}
      </div>

      {/* 欄位 2：櫃買指數（OTC） */}
      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 min-h-[18px]">
          <span className="text-[11px] sm:text-xs font-bold text-emerald-300 whitespace-nowrap shrink-0">櫃買（OTC 指數）</span>
          {currentDayData?.otcTvUrl && (
            <a
              href={currentDayData.otcTvUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-sky-400 hover:underline whitespace-nowrap shrink-0"
            >
              另開原圖 ↗
            </a>
          )}
        </div>

        {isAdminMode && (
          <input
            type="url"
            placeholder="貼上櫃買 TradingView 圖片連結..."
            value={currentDayData?.otcTvUrl || ''}
            onChange={(e) =>
              updateDayData((day) => ({
                ...day,
                otcTvUrl: e.target.value.trim(),
              }))
            }
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
          />
        )}

        {currentDayData?.otcTvUrl ? (
          <a
            href={currentDayData.otcTvUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="block rounded-lg overflow-hidden border border-slate-800 hover:border-emerald-500/50 transition"
          >
            <img
              src={currentDayData.otcTvUrl}
              alt="當日櫃買走勢圖"
              className="w-full max-h-[220px] object-contain bg-slate-950"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </a>
        ) : (
          <div className="text-[11px] text-slate-500 py-4 text-center border border-dashed border-slate-800 rounded-lg">
            尚未貼上櫃買連結
          </div>
        )}
      </div>
    </div>
  </div>
)}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyGroupReport}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-sky-300 transition"
              >
                <Copy className="w-3.5 h-3.5" />
                複製群組戰報
              </button>

              {isAdminMode && (
                <>
                  <button
                    type="button"
                    onClick={handleCopyFromPrevious}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-300 transition"
                  >
                    複製前日清單
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyTargetsForApi}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 text-xs font-semibold transition"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    一鍵複製今日標的
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsPasteModalOpen(true)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-semibold transition"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    貼上 LINE 劇本
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingItem(null);
                      setIsAddModalOpen(true);
                    }}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-lg shadow-amber-500/20 transition"
                  >
                    <Plus className="w-4 h-4" />
                    新增標的
                  </button>

                  {currentDayData.items.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearDayItems}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-semibold transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      清空當日
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="bg-slate-900/50 border border-dashed border-slate-800 rounded-2xl p-12 text-center space-y-3">
              <p className="text-slate-400 text-sm">
                目前篩選條件下尚無規劃標的。
              </p>
              {isAdminMode && (
                <div className="flex justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsPasteModalOpen(true)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-300 border border-slate-700"
                  >
                    貼上 LINE 劇本文字
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingItem(null);
                      setIsAddModalOpen(true);
                    }}
                    className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
                  >
                    + 新增第一檔標的
                  </button>
                </div>
              )}
            </div>
          ) : viewMode === 'PNL' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {filteredItems.map((item) => {
                const itemStatus = getItemModeStatus(item);
                const statusKey = performanceMode === 'PASSIVE' ? 'passiveStatus' : 'status';
                const settled = getItemSettlement(item, costConfig, performanceMode);
                const dirInfo = getDirectionDisplay(item);
                return (
                  <div
                    key={item.id}
                    className="bg-slate-900 border border-slate-800 rounded-2xl px-2.5 py-2 flex items-center justify-between gap-1.5 shadow h-full min-h-[84px]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 flex-nowrap">
                        <span className="font-mono text-sm font-bold text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded-lg border border-amber-500/20 shrink-0">
                          {item.code}
                        </span>
                        <span className="text-[15px] font-bold text-white whitespace-nowrap shrink-0">
                          {item.name}
                        </span>
                        <span
                          className={`px-1 py-0.5 rounded text-[11px] font-bold border shrink-0 whitespace-nowrap ${dirInfo.badgeClass}`}
                        >
                          {dirInfo.shortLabel}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-1 flex-nowrap">
                        <span className="text-[11px] font-mono text-slate-400 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800 shrink-0 whitespace-nowrap">
                          {item.entryPrice}元・{item.lots || 1}張
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[11px] font-bold border shrink-0 whitespace-nowrap ${STATUS_BADGE[itemStatus]}`}>{STATUS_LABEL[itemStatus]}</span>
                        {isAdminMode && dayWarnings.map[item.id] && <span title={dayWarnings.map[item.id].join('；')} className="text-amber-400 shrink-0"><AlertTriangle className="w-4 h-4" /></span>}
                      </div>
                      <div className="mt-1 text-[11px] sm:text-xs font-mono text-slate-400 whitespace-nowrap">
                        {itemStatus === 'WIN' || itemStatus === 'LOSS' ? (
                          <span
                            className={
                              settled.netPct >= 0
                                ? 'text-rose-400 font-bold whitespace-nowrap'
                                : 'text-emerald-400 font-bold whitespace-nowrap'
                            }
                          >
                            結算報酬：{settled.netPct > 0 ? '+' : ''}
                            {settled.netPct.toFixed(2)}% ({settled.netNtd > 0 ? '+' : ''}$
                            {settled.netNtd.toLocaleString()})
                          </span>
                        ) : itemStatus === 'NO_TRADE' ? (
                          <span>
                            {getItemModeNoTradeReason(item, performanceMode) === 'PREMARKET_DELETE'
                              ? '盤前刪單・無操作'
                              : '未觸價・無操作'}
                          </span>
                        ) : (
                          <span>盤中待驗證</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <div className="flex items-center gap-1">
                      {isAdminMode ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickUpdateItem(item.id, {
                                [statusKey]: itemStatus === 'WIN' ? 'PENDING' : 'WIN'
                              })
                            }
                            className={`px-2 py-1.5 rounded-lg text-xs font-bold border transition ${
                              itemStatus === 'WIN'
                                ? 'bg-rose-500 text-white border-rose-400 shadow-md shadow-rose-500/20'
                                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-rose-300'
                            }`}
                          >
                            盈
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickUpdateItem(item.id, {
                                [statusKey]: itemStatus === 'LOSS' ? 'PENDING' : 'LOSS'
                              })
                            }
                            className={`px-2 py-1.5 rounded-lg text-xs font-bold border transition ${
                              itemStatus === 'LOSS'
                                ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-md shadow-emerald-500/20'
                                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-emerald-300'
                            }`}
                          >
                            虧
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickUpdateItem(item.id, {
                                [statusKey]: itemStatus === 'NO_TRADE' ? 'PENDING' : 'NO_TRADE'
                              })
                            }
                            className={`px-2 py-1.5 rounded-lg text-xs font-bold border transition ${
                              itemStatus === 'NO_TRADE'
                                ? 'bg-slate-600 text-white border-slate-300 ring-2 ring-slate-400/60'
                                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                            }`}
                          >
                            無操作
                          </button>
                          <div className="flex items-center gap-0.5 pl-1 ml-0.5 border-l border-slate-800">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingItem(item);
                                setIsAddModalOpen(true);
                              }}
                              title="修改標的"
                              className="p-1 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(item.id)}
                              title="刪除標的"
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </>
                      ) : (
                        <div>
                          {itemStatus === 'WIN' && (
                            <span className="px-3.5 py-1.5 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-500/40 text-xs font-bold">
                              盈
                            </span>
                          )}
                          {itemStatus === 'LOSS' && (
                            <span className="px-3.5 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold">
                              虧
                            </span>
                          )}
                          {itemStatus === 'NO_TRADE' && (
                            <span className="px-3.5 py-1.5 rounded-xl bg-slate-800 text-slate-300 border border-slate-700 text-xs font-bold">
                              無操作
                            </span>
                          )}
                          {itemStatus === 'PENDING' && (
                            <span className="px-3.5 py-1.5 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 text-xs font-bold">
                              待驗證
                            </span>
                          )}
                        </div>
                      )}
                      </div>
                      {renderNoTradeReasonChips(item, itemStatus)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : viewMode === 'LEVELS' ? (
            /* 撐壓簡易條列檢視：緊湊單畫面一目了然（僅顯示標的、偏多/偏空、撐壓、策略、劇本） */
            <div className="bg-slate-900/95 border border-slate-800 rounded-2xl overflow-hidden shadow-lg divide-y divide-slate-800/80">
  {filteredItems.map((item) => {
    const dirInfo = getDirectionDisplay(item);
    const modeChartUrl = getItemModeChartUrl(item);
    return (
      <div
        key={item.id}
        className="px-3.5 py-2.5 hover:bg-slate-800/40 transition flex flex-col lg:flex-row lg:items-center justify-between gap-2 lg:gap-3"
      >
        {/* 主體區：手機版分三層緊湊排列，電腦版(lg:)維持單行橫向檢視 */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-1.5 lg:gap-3 min-w-0 flex-1">
          
          {/* 第 1 層（手機版）：代碼 + 名稱 + 方向標籤 + 手機版走勢圖/編輯/刪除 */}
          <div className="flex items-center justify-between gap-2 shrink-0 lg:min-w-[165px]">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs sm:text-sm font-bold text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/25">
                {item.code}
              </span>
              <span className="text-sm font-bold text-white whitespace-nowrap">
                {item.name}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[11px] font-bold border whitespace-nowrap ${dirInfo.badgeClass}`}
              >
                {dirInfo.label}
              </span>
            </div>

            {/* 手機版專屬右側操作鈕（電腦版隱藏） */}
            {(modeChartUrl || isAdminMode) && (
              <div className="flex lg:hidden items-center gap-1 shrink-0">
                {modeChartUrl && (
                  <button
                    type="button"
                    onClick={() =>
                  setPreviewChartItem({
                    ...item,
                    chartUrl: modeChartUrl,
                    modeLabel: performanceMode === 'PASSIVE' ? '不盯盤' : '盯盤'
                  })
                }
                    title="查看走勢圖"
                    className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[11px] font-semibold"
                  >
                    <ImageIcon className="w-3 h-3" />
                    <span>圖</span>
                  </button>
                )}
                {isAdminMode && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(item);
                        setIsAddModalOpen(true);
                      }}
                      title="修改標的"
                      className="p-1 rounded text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item.id)}
                      title="刪除標的"
                      className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* 第 2 層（手機版）：壓 + 撐 + 策略標籤（水平並排自動換行不擠壓） */}
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs shrink-0">
            <span className="px-2 py-0.5 rounded bg-rose-950/60 text-rose-300 border border-rose-800/40 whitespace-nowrap">
              壓 <strong className="font-bold">{item.resistance || '-'}</strong>
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-800/40 whitespace-nowrap">
              撐 <strong className="font-bold">{item.support || '-'}</strong>
            </span>
            {item.strategy && (
              <span className="font-sans px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-300 border border-sky-500/25 text-xs font-semibold whitespace-nowrap">
                {item.strategy}
              </span>
            )}
          </div>

          {/* 第 3 層（手機版）：完整橫向劇本（手機版佔滿整行寬度，電腦版緊接在策略後方單行顯示） */}
          {item.note && (
            <div className="w-full lg:w-auto lg:flex-1 lg:min-w-0 text-xs text-slate-300 leading-snug break-words whitespace-pre-line lg:whitespace-nowrap lg:truncate pl-2 lg:pl-0 border-l-2 border-amber-500/40 lg:border-l-0">
              {item.note}
            </div>
          )}
        </div>

        {/* 電腦版專屬右側操作鈕（手機版隱藏） */}
        {(modeChartUrl || isAdminMode) && (
          <div className="hidden lg:flex items-center gap-1 shrink-0">
            {modeChartUrl && (
              <button
                type="button"
                onClick={() =>
                      setPreviewChartItem({
                        ...item,
                        chartUrl: modeChartUrl,
                        modeLabel: performanceMode === 'PASSIVE' ? '不盯盤' : '盯盤'
                      })
                    }
                title="查看走勢圖"
                className="flex items-center gap-1 px-2 py-1 rounded bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 text-[11px] font-semibold transition"
              >
                <ImageIcon className="w-3 h-3" />
                <span>圖</span>
              </button>
            )}
            {isAdminMode && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingItem(item);
                    setIsAddModalOpen(true);
                  }}
                  title="修改標的"
                  className="p-1 rounded text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteItem(item.id)}
                  title="刪除標的"
                  className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    );
  })}
</div>
          ) : (
            <div className="space-y-2">
              {filteredItems.map((item) => {
                               const dirInfo = getDirectionDisplay(item);
                const itemStatus = getItemModeStatus(item);
                const modeChartUrl = getItemModeChartUrl(item);
                const settled = getItemSettlement(item, costConfig, performanceMode);
                const statusKey = performanceMode === 'PASSIVE' ? 'passiveStatus' : 'status';
                const rrRatio =
                  item.slPercent > 0
                    ? (Math.abs(item.tpPercent) / Math.abs(item.slPercent)).toFixed(1)
                    : '-';

                const statusBorderMap = {
                  WIN: 'border-l-4 border-l-rose-500',
                  LOSS: 'border-l-4 border-l-emerald-500',
                  NO_TRADE: 'border-l-4 border-l-slate-600 opacity-85',
                  PENDING: 'border-l-4 border-l-amber-400'
                };

                return (
                  <div
                    key={item.id}
                    className={`bg-slate-900/95 border border-slate-800 rounded-2xl p-3 sm:p-3.5 shadow-md hover:border-slate-700 transition ${
                      statusBorderMap[itemStatus] || ''
                    }`}
                  >
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                      <div className="lg:col-span-4 space-y-1.5">
                        <div className="flex items-center justify-between lg:justify-start gap-2.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-base sm:text-lg font-bold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/20">
                              {item.code}
                            </span>
                            <span className="text-base sm:text-lg font-bold text-white">
                              {item.name}
                            </span>
                            <span className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border ${STATUS_BADGE[itemStatus]}`}>{performanceMode === 'PASSIVE' ? '不盯盤' : '盯盤'}・{STATUS_LABEL[itemStatus]}</span>
                            {isAdminMode && dayWarnings.map[item.id] && <span title={dayWarnings.map[item.id].join('；')} className="text-amber-400"><AlertTriangle className="w-4 h-4" /></span>}
                          </div>

                          <button
                            type="button"
                            disabled={!isAdminMode}
                            onClick={() => handleCycleDirection(item)}
                            title={isAdminMode ? '點擊切換：偏空觀察 / 偏多觀察 / 多空皆可' : dirInfo.label}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border transition ${dirInfo.badgeClass}`}
                          >
                            {dirInfo.key === 'BOTH' ? (
                              <>
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                                多空皆可
                              </>
                            ) : dirInfo.key === 'SHORT' ? (
                              <>
                                <ArrowDownRight className="w-3.5 h-3.5" />
                                偏空觀察
                              </>
                            ) : (
                              <>
                                <ArrowUpRight className="w-3.5 h-3.5" />
                                偏多觀察
                              </>
                            )}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                          <span className="px-2 py-1 rounded-md bg-rose-950/60 text-rose-300 border border-rose-800/40">
                            壓力：{item.resistance || '未設'}
                          </span>
                          <span className="px-2 py-1 rounded-md bg-emerald-950/60 text-emerald-300 border border-emerald-800/40">
                            支撐：{item.support || '未設'}
                          </span>
                                                   {modeChartUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewChartItem({
                                  ...item,
                                  chartUrl: modeChartUrl,
                                  modeLabel:
                                    performanceMode === 'PASSIVE' ? '不盯盤' : '盯盤'
                                })
                              }
                              className="font-sans flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/35 font-semibold transition"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              {performanceMode === 'PASSIVE' ? '不盯盤走勢圖' : '盯盤走勢圖'}
                            </button>
                          )}

                        </div>

                        <div className="bg-slate-950/70 border border-slate-800/90 rounded-xl p-2 space-y-0.5">
                          <div className="text-xs font-bold text-sky-300">
                            策略：{item.strategy}
                          </div>
                          {item.note && (
                            <div className="text-xs text-slate-400 leading-relaxed space-y-0.5">
                              {splitScriptLines(item.note).map((line, idx) => (
                                <div key={idx}>{line}</div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="lg:col-span-5 bg-slate-950/70 border border-slate-800/90 rounded-xl p-2 space-y-1.5">
                        <div className="grid grid-cols-3 gap-1.5">
                          <div className="bg-slate-900 px-2 py-1.5 rounded-lg border border-slate-800">
                            <div className="flex items-center justify-between mb-0.5">
                              <label className="text-[10px] sm:text-[11px] text-slate-400 whitespace-nowrap">
                                預掛進場價
                              </label>
                              <div className="flex items-center gap-0.5 text-[10px] font-mono text-amber-300 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800">
                                {isAdminMode ? (
                                  <input
                                    type="number"
                                    step="any"
                                    min="0.001"
                                    value={item.lots ?? 1}
                                    onChange={(e) =>
                                      handleQuickUpdateItem(item.id, {
                                        lots: parseFloat(e.target.value) || 1
                                      })
                                    }
                                    aria-label="交易張數"
                                    className="w-6 bg-transparent text-right font-bold text-amber-300 focus:outline-none"
                                  />
                                ) : (
                                  <span className="font-bold">{item.lots || 1}</span>
                                )}
                                <span className="text-slate-400">張</span>
                              </div>
                            </div>
                            {isAdminMode ? (
                              <input
                                type="number"
                                step="0.05"
                                value={item.entryPrice}
                                onChange={(e) =>
                                  handleQuickUpdateItem(item.id, {
                                    entryPrice: parseFloat(e.target.value) || 0
                                  })
                                }
                                className="w-full bg-transparent font-mono text-sm sm:text-base font-bold text-white focus:outline-none focus:text-amber-300"
                              />
                            ) : (
                              <div className="font-mono text-sm sm:text-base font-bold text-white">
                                {item.entryPrice}
                              </div>
                            )}
                            <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px] text-slate-500 font-mono whitespace-nowrap">
                              <span>比 1:{rrRatio}</span>
                              <span className="text-[9px] sm:text-[10px]">${settled.positionValueNtd.toLocaleString()}</span>
                            </div>
                          </div>

                          <div className="bg-slate-900 px-2 py-1.5 rounded-lg border border-slate-800">
                            <div className="flex items-center justify-between mb-0.5">
                              <span className="text-[11px] text-emerald-400 font-medium">
                                停損 SL
                              </span>
                              {isAdminMode && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleQuickUpdateItem(item.id, {
                                      slMode: item.slMode === 'PERCENT' ? 'PRICE' : 'PERCENT'
                                    })
                                  }
                                  className="text-[10px] px-1.5 rounded bg-slate-800 text-slate-300 hover:bg-slate-700"
                                >
                                  {item.slMode === 'PERCENT' ? '改填價' : '改填%'}
                                </button>
                              )}
                            </div>

                            {isAdminMode ? (
                              item.slMode === 'PERCENT' ? (
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    step="0.05"
                                    value={item.slPercent}
                                    onChange={(e) =>
                                      handleQuickUpdateItem(item.id, {
                                        slPercent: parseFloat(e.target.value) || 0
                                      })
                                    }
                                    className="w-12 bg-slate-800/80 px-1 rounded font-mono text-sm font-bold text-emerald-300 focus:outline-none"
                                  />
                                  <span className="text-xs text-slate-400">%</span>
                                </div>
                              ) : (
                                <input
                                  type="number"
                                  step="0.05"
                                  value={item.slPrice}
                                  onChange={(e) =>
                                    handleQuickUpdateItem(item.id, {
                                      slPrice: parseFloat(e.target.value) || 0
                                    })
                                  }
                                  className="w-full bg-slate-800/80 px-1 rounded font-mono text-sm font-bold text-emerald-300 focus:outline-none"
                                />
                              )
                            ) : (
                              <div className="font-mono text-sm font-bold text-emerald-300">
                                {item.slPrice}
                              </div>
                            )}

                            <div className="mt-0.5 font-mono text-[11px] leading-tight text-slate-400 whitespace-nowrap">
                              {item.slMode === 'PERCENT'
                                ? `觸價 ${item.slPrice}`
                                : `約 ${item.slPercent}%`}
                            </div>
                          </div>

                          <div className="bg-slate-900 px-2 py-1.5 rounded-lg border border-slate-800">
                            <div className="flex items-center justify-between mb-0.5">
                              <span className="text-[11px] text-rose-400 font-medium">
                                停利 TP
                              </span>
                              {isAdminMode && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleQuickUpdateItem(item.id, {
                                      tpMode: item.tpMode === 'PERCENT' ? 'PRICE' : 'PERCENT'
                                    })
                                  }
                                  className="text-[10px] px-1.5 rounded bg-slate-800 text-slate-300 hover:bg-slate-700"
                                >
                                  {item.tpMode === 'PERCENT' ? '改填價' : '改填%'}
                                </button>
                              )}
                            </div>

                            {isAdminMode ? (
                              item.tpMode === 'PERCENT' ? (
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    step="0.1"
                                    value={item.tpPercent}
                                    onChange={(e) =>
                                      handleQuickUpdateItem(item.id, {
                                        tpPercent: parseFloat(e.target.value) || 0
                                      })
                                    }
                                    className="w-12 bg-slate-800/80 px-1 rounded font-mono text-sm font-bold text-rose-300 focus:outline-none"
                                  />
                                  <span className="text-xs text-slate-400">%</span>
                                </div>
                              ) : (
                                <input
                                  type="number"
                                  step="0.05"
                                  value={item.tpPrice}
                                  onChange={(e) =>
                                    handleQuickUpdateItem(item.id, {
                                      tpPrice: parseFloat(e.target.value) || 0
                                    })
                                  }
                                  className="w-full bg-slate-800/80 px-1 rounded font-mono text-sm font-bold text-rose-300 focus:outline-none"
                                />
                              )
                            ) : (
                              <div className="font-mono text-sm font-bold text-rose-300">
                                {item.tpPrice}
                              </div>
                            )}

                            <div className="mt-0.5 font-mono text-[11px] leading-tight text-slate-400 whitespace-nowrap">
                              {item.tpMode === 'PERCENT'
                                ? `目標 ${item.tpPrice}`
                                : `約 ${item.tpPercent}%`}
                            </div>
                          </div>
                        </div>

                        {isAdminMode && (
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-400 pt-0.5">
                            <div className="flex items-center gap-1">
                              <span>快設SL:</span>
                              {[1.1, 1.15, 1.2].map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() =>
                                    handleQuickUpdateItem(item.id, {
                                      slMode: 'PERCENT',
                                      slPercent: v
                                    })
                                  }
                                  className={`px-1.5 py-0.5 rounded font-mono ${
                                    item.slMode === 'PERCENT' && item.slPercent === v
                                      ? 'bg-emerald-500/30 text-emerald-200 border border-emerald-500/40'
                                      : 'bg-slate-800 hover:bg-slate-700'
                                  }`}
                                >
                                  {v}%
                                </button>
                              ))}
                            </div>
                            <div className="flex items-center gap-1">
                              <span>快設TP:</span>
                              {[3.0, 3.5, 4.0].map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() =>
                                    handleQuickUpdateItem(item.id, {
                                      tpMode: 'PERCENT',
                                      tpPercent: v
                                    })
                                  }
                                  className={`px-1.5 py-0.5 rounded font-mono ${
                                    item.tpMode === 'PERCENT' && item.tpPercent === v
                                      ? 'bg-rose-500/30 text-rose-200 border border-rose-500/40'
                                      : 'bg-slate-800 hover:bg-slate-700'
                                  }`}
                                >
                                  {v}%
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="lg:col-span-3 flex flex-col justify-between gap-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-slate-400">
                            盤後結果判定（{performanceMode === 'PASSIVE' ? '不盯盤' : '盯盤'}）
                          </span>
                          {isAdminMode && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingItem(item);
                                  setIsAddModalOpen(true);
                                }}
                                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-xs font-medium text-amber-300 transition"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                修改
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(item.id)}
                                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800/80 hover:bg-rose-500/20 text-xs font-medium text-rose-400 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                刪除
                              </button>
                            </div>
                          )}
                        </div>

                        {isAdminMode ? (
                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickUpdateItem(item.id, {
                                  [statusKey]: itemStatus === 'WIN' ? 'PENDING' : 'WIN'
                                })
                              }
                              className={`py-1.5 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 border transition ${
                                itemStatus === 'WIN'
                                  ? 'bg-rose-500 text-white border-rose-400 shadow-lg shadow-rose-500/40 ring-2 ring-rose-300/70'
                                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-rose-500/40 hover:text-rose-300'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              盈
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleQuickUpdateItem(item.id, {
                                  [statusKey]: itemStatus === 'LOSS' ? 'PENDING' : 'LOSS'
                                })
                              }
                              className={`py-1.5 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 border transition ${
                                itemStatus === 'LOSS'
                                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-lg shadow-emerald-500/40 ring-2 ring-emerald-300/70'
                                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-emerald-500/40 hover:text-emerald-300'
                              }`}
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              虧
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleQuickUpdateItem(item.id, {
                                  [statusKey]: itemStatus === 'NO_TRADE' ? 'PENDING' : 'NO_TRADE'
                                })
                              }
                              className={`py-1.5 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 border transition ${
                                itemStatus === 'NO_TRADE'
                                  ? 'bg-slate-600 text-white border-slate-300 ring-2 ring-slate-400/60'
                                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-600 hover:text-slate-200'
                              }`}
                            >
                              <MinusCircle className="w-3.5 h-3.5" />
                              無操作
                            </button>
                          </div>
                        ) : (
                          <div className="py-1.5 px-3 rounded-xl bg-slate-950 border border-slate-800 text-center text-xs font-bold">
                            {itemStatus === 'WIN' && (
                              <span className="text-rose-400">🔴 結算：盈</span>
                            )}
                            {itemStatus === 'LOSS' && (
                              <span className="text-emerald-400">🟢 結算：虧</span>
                            )}
                            {itemStatus === 'NO_TRADE' && (
                              <span className="text-slate-400">
                                ⚪ 結算：無操作
                                {getNoTradeReasonLabel(
                                  getItemModeNoTradeReason(item, performanceMode)
                                ) &&
                                  `（${getNoTradeReasonLabel(
                                    getItemModeNoTradeReason(item, performanceMode)
                                  )}）`}
                              </span>
                            )}
                            {itemStatus === 'PENDING' && (
                              <span className="text-amber-300">⏳ 盤中待驗證</span>
                            )}
                          </div>
                        )}

                        {isAdminMode && renderNoTradeReasonChips(item, itemStatus, 'grid')}

                        <div className="flex items-center justify-between bg-slate-950/80 px-2.5 py-1.5 rounded-lg border border-slate-800/80 text-xs">
                          <span className="text-slate-400">
                            {itemStatus === 'PENDING'
                              ? '狀態：盤中待驗證'
                              : itemStatus === 'NO_TRADE'
                              ? getItemModeNoTradeReason(item, performanceMode) === 'PREMARKET_DELETE'
                                ? '盤前條件差・手動刪單'
                                : '未到關鍵位不進場'
                              : '結算報酬：'}
                          </span>
                          {itemStatus === 'WIN' || itemStatus === 'LOSS' ? (
                            <div className="text-right font-mono">
                              <span
                                className={`font-bold ${
                                  settled.netPct >= 0 ? 'text-rose-400' : 'text-emerald-400'
                                }`}
                              >
                                {settled.netPct > 0 ? '+' : ''}
                                {settled.netPct.toFixed(2)}%
                              </span>
                              <span
                                className={`ml-1.5 font-bold ${
                                  settled.netNtd > 0
                                    ? 'text-rose-300'
                                    : settled.netNtd < 0
                                    ? 'text-emerald-300'
                                    : 'text-slate-400'
                                }`}
                              >
                                ({settled.netNtd > 0 ? '+' : ''}$
                                {settled.netNtd.toLocaleString()})
                              </span>
                            </div>
                          ) : (
                            <span className="font-mono text-slate-500">0.00% ($0)</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>
      )}

      {/* 分頁二：績效表統計 */}
      {activeTab === 'STATS' && (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 border border-slate-800 p-4 rounded-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <Award className="w-5 h-5 text-amber-400" />
              <h2 className="text-base sm:text-lg font-bold text-white">
                當沖盤後績效統計分析表
              </h2>
              <div className="inline-flex flex-wrap bg-slate-950 p-1 rounded-xl border border-slate-800 ml-0 sm:ml-2 gap-1">
                <button
                  type="button"
                  onClick={() => setStatsScope('ALL_TIME')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                    statsScope === 'ALL_TIME'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  累計全部日期 ({allDates.length}日)
                </button>
                <button
                  type="button"
                  onClick={() => setStatsScope('DAY')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                    statsScope === 'DAY'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  僅看單日 ({selectedDate})
                </button>
                <button
                  type="button"
                  onClick={() => setStatsScope('RANGE')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                    statsScope === 'RANGE'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  自訂區間
                </button>
              </div>

              {statsScope === 'RANGE' && (
                <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 border border-slate-700/80 rounded-xl px-2.5 py-1 text-xs">
                  <span className="text-slate-400">起</span>
                  <input
                    type="date"
                    value={rangeStartDate}
                    onChange={(e) => setRangeStartDate(e.target.value)}
                    aria-label="統計開始日期"
                    className="bg-transparent font-mono text-amber-300 focus:outline-none cursor-pointer"
                  />
                  <span className="text-slate-500">～</span>
                  <span className="text-slate-400">迄</span>
                  <input
                    type="date"
                    value={rangeEndDate}
                    onChange={(e) => setRangeEndDate(e.target.value)}
                    aria-label="統計結束日期"
                    className="bg-transparent font-mono text-amber-300 focus:outline-none cursor-pointer"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyGroupReport}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 text-xs font-semibold transition"
              >
                <Copy className="w-3.5 h-3.5" />
                複製 {selectedDate} 群組戰報
              </button>
              {isAdminMode && (
                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-400 hover:text-white"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  清空清單
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
              <div className="text-xs text-slate-400 mb-1.5">總規劃 vs 實際進場</div>
              <div className="font-mono text-2xl sm:text-3xl font-bold text-white">
                {comprehensiveStats.totalExecuted}{' '}
                <span className="text-sm font-normal text-slate-400">
                  / {comprehensiveStats.totalPlanned} 檔
                </span>
              </div>
              <div className="mt-2 text-xs text-slate-400">
                無操作：{comprehensiveStats.noTradeCount} 檔
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
              <div className="text-xs text-slate-400 mb-1.5">實際操作勝率</div>
              <div
                className={`font-mono text-2xl sm:text-3xl font-bold ${
                  comprehensiveStats.overallWinRate >= 50
                    ? 'text-rose-400'
                    : 'text-slate-200'
                }`}
              >
                {comprehensiveStats.overallWinRate}%
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs font-mono">
                <span className="text-rose-400">盈 {comprehensiveStats.winCount}</span>
                <span className="text-slate-600">|</span>
                <span className="text-emerald-400">虧 {comprehensiveStats.lossCount}</span>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
              <div className="text-xs text-slate-400 mb-1.5">加權總報酬率 %</div>
              <div
                className={`font-mono text-2xl sm:text-3xl font-bold ${
                  comprehensiveStats.netPct > 0
                    ? 'text-rose-400'
                    : comprehensiveStats.netPct < 0
                    ? 'text-emerald-400'
                    : 'text-slate-300'
                }`}
              >
                {comprehensiveStats.netPct > 0 ? '+' : ''}
                {comprehensiveStats.netPct.toFixed(2)}%
              </div>
              <div className="mt-2 text-[11px] font-mono text-slate-400">
                均賺 <span className="text-rose-400">+{comprehensiveStats.avgWinPct}%</span> /
                均賠 <span className="text-emerald-400">{comprehensiveStats.avgLossPct}%</span>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
              <div className="text-xs text-slate-400 mb-1.5">
                實際淨損益 (依各檔股價×張數)
              </div>
              <div
                className={`font-mono text-2xl sm:text-3xl font-bold ${
                  comprehensiveStats.estNtd > 0
                    ? 'text-rose-400'
                    : comprehensiveStats.estNtd < 0
                    ? 'text-emerald-400'
                    : 'text-slate-300'
                }`}
              >
                {comprehensiveStats.estNtd > 0 ? '+' : ''}$
                {comprehensiveStats.estNtd.toLocaleString()}
              </div>
              <div className="mt-2 text-[11px] font-mono text-slate-400">
                累積進場成交值：${comprehensiveStats.totalCapitalNtd.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl px-5 py-3.5 shadow-lg flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs sm:text-sm">
            <span className="font-bold text-white">
              ⚪ 無操作原因分布（{performanceMode === 'PASSIVE' ? '不盯盤' : '盯盤'}）
            </span>
            <span className="font-mono text-slate-300">
              未到關鍵位{' '}
              <b className="text-white">{comprehensiveStats.noTradeReasonCounts.NOT_REACHED}</b> 檔
            </span>
            <span className="font-mono text-slate-300">
              盤前刪單{' '}
              <b className="text-amber-300">
                {comprehensiveStats.noTradeReasonCounts.PREMARKET_DELETE}
              </b>{' '}
              檔
            </span>
            <span className="font-mono text-slate-500">
              共 {comprehensiveStats.noTradeCount} 檔
            </span>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm sm:text-base font-bold text-white">
                📅 每日績效結算統計表
              </h3>
              <span className="text-xs text-slate-400">
                點擊日期列可切換檢視該日標的清單
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-950/80 border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-3 px-4 font-semibold">交易日期</th>
                    <th className="py-3 px-4 font-semibold text-center">規劃檔數</th>
                    <th className="py-3 px-4 font-semibold text-center">實際進場</th>
                    <th className="py-3 px-4 font-semibold text-center">盈 (勝)</th>
                    <th className="py-3 px-4 font-semibold text-center">虧 (敗)</th>
                    <th className="py-3 px-4 font-semibold text-center">無操作</th>
                    <th className="py-3 px-4 font-semibold text-right">當日勝率</th>
                    <th className="py-3 px-4 font-semibold text-right">成交總額</th>
                    <th className="py-3 px-4 font-semibold text-right">當日報酬 %</th>
                    <th className="py-3 px-4 font-semibold text-right">實際損益 (元)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-sm font-mono">
                  {comprehensiveStats.dailyBreakdown.map((row) => (
                    <tr
                      key={row.date}
                      onClick={() => {
                        userChangedDateRef.current = true;
                        setSelectedDate(row.date);
                        setActiveTab('WATCHLIST');
                      }}
                      className="hover:bg-slate-800/50 cursor-pointer transition"
                    >
                      <td className="py-3.5 px-4 font-bold text-amber-300">{row.date}</td>
                      <td className="py-3.5 px-4 text-center text-slate-300">{row.total}</td>
                      <td className="py-3.5 px-4 text-center text-white font-semibold">
                        {row.executed}
                      </td>
                      <td className="py-3.5 px-4 text-center text-rose-400 font-bold">
                        {row.win}
                      </td>
                      <td className="py-3.5 px-4 text-center text-emerald-400 font-bold">
                        {row.loss}
                      </td>
                      <td className="py-3.5 px-4 text-center text-slate-400">
                        {row.noTrade}
                      </td>
                      <td className="py-3.5 px-4 text-right text-slate-200">
                        {row.winRate}%
                      </td>
                      <td className="py-3.5 px-4 text-right text-slate-400">
                        ${row.capitalNtd.toLocaleString()}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-bold ${
                          row.netPct > 0
                            ? 'text-rose-400'
                            : row.netPct < 0
                            ? 'text-emerald-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {row.netPct > 0 ? '+' : ''}
                        {row.netPct.toFixed(2)}%
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-bold ${
                          row.estNtd > 0
                            ? 'text-rose-400'
                            : row.estNtd < 0
                            ? 'text-emerald-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {row.estNtd > 0 ? '+' : ''}${row.estNtd.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg">
            <h3 className="text-sm sm:text-base font-bold text-white mb-2">📈 盯盤 vs 不盯盤逐日累計損益</h3>
            <CumulativeModeChart store={store} costConfig={costConfig} />
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg">
            <h3 className="text-sm sm:text-base font-bold text-white mb-3 flex items-center gap-2"><Search className="w-4 h-4 text-amber-400" />歷史同標的查詢</h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input type="text" value={historyQuery} onChange={(e) => setHistoryQuery(e.target.value)} placeholder="輸入代號或名稱關鍵字，如 6588 / 東典" aria-label="歷史標的搜尋" className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400 w-64" />
              <span className="text-slate-400">起</span>
              <input type="date" value={historyStart} onChange={(e) => setHistoryStart(e.target.value)} aria-label="查詢開始日期" className="bg-slate-950 border border-slate-700 rounded-xl px-2 py-2 font-mono text-amber-300 focus:outline-none" />
              <span className="text-slate-500">～</span>
              <span className="text-slate-400">迄</span>
              <input type="date" value={historyEnd} onChange={(e) => setHistoryEnd(e.target.value)} aria-label="查詢結束日期" className="bg-slate-950 border border-slate-700 rounded-xl px-2 py-2 font-mono text-amber-300 focus:outline-none" />
              {(historyStart || historyEnd) && <button type="button" onClick={() => { setHistoryStart(''); setHistoryEnd(''); }} className="px-2.5 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700">全部日期</button>}
              <span className="text-slate-500">不選日期＝全部日期</span>
            </div>
            {historyResults && (
              <div className="mt-3">
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-mono text-slate-300 mb-2">
                  <span>出現 {historyResults.rows.length} 次</span>
                  <span>盯盤：進場 {historyResults.active.executed}・勝率 {historyResults.active.winRate}%・總損益 <b className={historyResults.active.netNtd >= 0 ? 'text-rose-400' : 'text-emerald-400'}>{historyResults.active.netNtd > 0 ? '+' : ''}${historyResults.active.netNtd.toLocaleString()}</b></span>
                  <span>不盯盤：進場 {historyResults.passive.executed}・勝率 {historyResults.passive.winRate}%・總損益 <b className={historyResults.passive.netNtd >= 0 ? 'text-rose-400' : 'text-emerald-400'}>{historyResults.passive.netNtd > 0 ? '+' : ''}${historyResults.passive.netNtd.toLocaleString()}</b></span>
                </div>
                {historyResults.rows.length === 0 ? (
                  <div className="py-6 text-center text-slate-500 text-sm">此範圍內查無符合標的</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm font-mono">
                      <thead><tr className="bg-slate-950/80 border-b border-slate-800 text-xs text-slate-400">
                        <th className="py-2 px-3">日期</th><th className="py-2 px-3">標的</th><th className="py-2 px-3">方向／策略</th>
                        <th className="py-2 px-3 text-right">進場</th><th className="py-2 px-3 text-right">停損／停利</th>
                        <th className="py-2 px-3 text-center">盯盤</th><th className="py-2 px-3 text-right">盯盤結算</th>
                        <th className="py-2 px-3 text-center">不盯盤</th><th className="py-2 px-3 text-right">不盯盤結算</th>
                      </tr></thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {historyResults.rows.map((rec) => {
                          const aSt = rec.status || 'PENDING';
                          const pSt = rec.passiveStatus || 'PENDING';
                          const aSet = getItemSettlement(rec, costConfig, 'ACTIVE');
                          const pSet = getItemSettlement(rec, costConfig, 'PASSIVE');
                          const cell = (st, set) => ['WIN', 'LOSS'].includes(st) ? <span className={set.netNtd >= 0 ? 'text-rose-400 font-bold' : 'text-emerald-400 font-bold'}>{set.netPct > 0 ? '+' : ''}{set.netPct.toFixed(2)}% ({set.netNtd > 0 ? '+' : ''}${set.netNtd.toLocaleString()})</span> : <span className="text-slate-500">—</span>;
                          return (
                            <tr key={`${rec.date}-${rec.id}`} className="hover:bg-slate-800/40">
                              <td className="py-2 px-3 text-xs text-slate-400">{rec.date}</td>
                              <td className="py-2 px-3 font-sans font-bold text-white"><span className="font-mono text-amber-300 mr-1.5">{rec.code}</span>{rec.name}</td>
                              <td className="py-2 px-3 font-sans text-xs text-slate-300">{getDirectionDisplay(rec).label}<div className="text-slate-500">{rec.strategy}</div></td>
                              <td className="py-2 px-3 text-right">{rec.entryPrice}<span className="text-xs text-slate-400"> ×{rec.lots || 1}張</span></td>
                              <td className="py-2 px-3 text-right text-xs text-slate-400">{rec.slPrice} / {rec.tpPrice}</td>
                              <td className="py-2 px-3 text-center"><span className={`px-2 py-0.5 rounded text-[11px] font-bold border ${STATUS_BADGE[aSt]}`}>{STATUS_LABEL[aSt]}</span></td>
                              <td className="py-2 px-3 text-right">{cell(aSt, aSet)}</td>
                              <td className="py-2 px-3 text-center"><span className={`px-2 py-0.5 rounded text-[11px] font-bold border ${STATUS_BADGE[pSt]}`}>{STATUS_LABEL[pSt]}</span></td>
                              <td className="py-2 px-3 text-right">{cell(pSt, pSet)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
            <div className="px-5 py-4 border-b border-slate-800">
              <h3 className="text-sm sm:text-base font-bold text-white">
                🎯 策略劇本勝率與報酬統計
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-950/80 border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-3 px-4 font-semibold">策略劇本分類</th>
                    <th className="py-3 px-4 font-semibold text-center">進場 / 規劃</th>
                    <th className="py-3 px-4 font-semibold text-center">盈 / 虧 / 無操作</th>
                    <th className="py-3 px-4 font-semibold text-right">策略勝率</th>
                    <th className="py-3 px-4 font-semibold text-right">累積報酬 %</th>
                    <th className="py-3 px-4 font-semibold text-right">預估損益 (元)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-sm">
                  {comprehensiveStats.strategyBreakdown.map((st) => (
                    <tr key={st.strategy} className="hover:bg-slate-800/40">
                      <td className="py-3.5 px-4 font-semibold text-sky-300">
                        {st.strategy}
                      </td>
                      <td className="py-3.5 px-4 text-center font-mono text-slate-200">
                        {st.executed} / {st.total}
                      </td>
                      <td className="py-3.5 px-4 text-center font-mono text-xs">
                        <span className="text-rose-400 font-bold">{st.win}盈</span> /{' '}
                        <span className="text-emerald-400 font-bold">{st.loss}虧</span> /{' '}
                        <span className="text-slate-400">{st.noTrade}無</span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-white">
                        {st.winRate}%
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono font-bold ${
                          st.netPct > 0
                            ? 'text-rose-400'
                            : st.netPct < 0
                            ? 'text-emerald-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {st.netPct > 0 ? '+' : ''}
                        {st.netPct.toFixed(2)}%
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono font-bold ${
                          st.estNtd > 0
                            ? 'text-rose-400'
                            : st.estNtd < 0
                            ? 'text-emerald-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {st.estNtd > 0 ? '+' : ''}${st.estNtd.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
            <div className="px-5 py-4 border-b border-slate-800">
              <h3 className="text-sm sm:text-base font-bold text-white">
                📑 已驗證標的績效明細紀錄
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-950/80 border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-3 px-4 font-semibold">日期</th>
                    <th className="py-3 px-4 font-semibold">標的</th>
                    <th className="py-3 px-4 font-semibold">方向</th>
                    <th className="py-3 px-4 font-semibold text-right">進場價 × 張數</th>
                    <th className="py-3 px-3 text-right">額度</th>
                    <th className="py-3 px-4 font-semibold text-right">停損 / 停利</th>
                    <th className="py-3 px-4 font-semibold text-center">結果</th>
                    <th className="py-3 px-4 font-semibold text-right">單筆報酬 %</th>
                    <th className="py-3 px-4 font-semibold text-right">單筆損益 (元)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-sm font-mono">
                  {comprehensiveStats.executedRecords.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-500 font-sans">
                        尚無已結算（盈 / 虧 / 無操作）的標的紀錄
                      </td>
                    </tr>
                  ) : (
                    comprehensiveStats.executedRecords.map((rec) => {
                      const recStatus = getItemModeStatus(rec);
                      const settled = getItemSettlement(
                        rec,
                        costConfig,
                        performanceMode
                      );
                      const dirInfo = getDirectionDisplay(rec);
                      return (
                        <tr key={`${rec.date}-${rec.id}`} className="hover:bg-slate-800/40">
                          <td className="py-3 px-4 text-xs text-slate-400">{rec.date}</td>
                          <td className="py-3 px-4 font-sans font-bold text-white">
                            <span className="font-mono text-amber-300 mr-1.5">{rec.code}</span>
                            {rec.name}
                          </td>
                          <td className="py-3 px-4 font-sans text-xs">
                            <span
                              className={
                                dirInfo.key === 'BOTH'
                                  ? 'text-amber-300'
                                  : dirInfo.key === 'SHORT'
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }
                            >
                              {dirInfo.label}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right text-slate-200">
                            {rec.entryPrice}{' '}
                            <span className="text-xs text-slate-400">
                              × {rec.lots || 1}張
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right text-amber-300/90 whitespace-nowrap">
                           {(() => {
                           const price = Number(rec.entryPrice || 0);
                           const lots = Number(rec.lots || 1);
                           const amount = Math.round(price * lots * 1000);
                           return amount > 0 ? `$${amount.toLocaleString()}` : '-';
                           })()}
                          </td>
                          <td className="py-3 px-4 text-right text-xs text-slate-400">
                            {rec.slPrice} / {rec.tpPrice}
                          </td>
                          <td className="py-3 px-4 text-center font-sans">
                            {recStatus === 'WIN' && (
                              <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-xs font-bold">
                                盈
                              </span>
                            )}
                            {recStatus === 'LOSS' && (
                              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-xs font-bold">
                                虧
                              </span>
                            )}
                            {recStatus === 'NO_TRADE' && (
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 text-xs">
                                無操作
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-bold ${
                              settled.netPct > 0
                                ? 'text-rose-400'
                                : settled.netPct < 0
                                ? 'text-emerald-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {settled.netPct > 0 ? '+' : ''}
                            {settled.netPct.toFixed(2)}%
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-bold ${
                              settled.netNtd > 0
                                ? 'text-rose-400'
                                : settled.netNtd < 0
                                ? 'text-emerald-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {settled.netNtd > 0 ? '+' : ''}$
                            {settled.netNtd.toLocaleString()}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      )}

      {/* Modal 1: 手動新增 / 詳細編輯標的 */}
      {isAddModalOpen && isAdminMode && (
        <StockFormModal
          initialItem={editingItem}
          strategies={strategies}
          onAddStrategy={handleAddStrategyOption}
          onDeleteStrategy={handleDeleteStrategyOption}
          onClose={() => {
            setIsAddModalOpen(false);
            setEditingItem(null);
          }}
          onSave={handleSaveModalItem}
        />
      )}

      {/* Modal 3: 策略分類管理 */}
      {isStrategyModalOpen && isAdminMode && (
        <StrategyManagerModal
          strategies={strategies}
          onAdd={handleAddStrategyOption}
          onDelete={handleDeleteStrategyOption}
          onReset={handleResetDefaultStrategies}
          onClose={() => setIsStrategyModalOpen(false)}
        />
      )}

      {/* Modal 4: 盤後走勢圖預覽視窗 */}
      {previewChartItem && (
        <ChartPreviewModal
          item={previewChartItem}
          onClose={() => setPreviewChartItem(null)}
        />
      )}

      {/* Modal 5: 版主管理登入視窗 */}
      {isAdminLoginModalOpen && (
        <AdminLoginModal
          email={adminEmailInput}
          password={adminPasswordInput}
          error={adminLoginError}
          isLoggingIn={isLoggingIn}
          onEmailChange={setAdminEmailInput}
          onPasswordChange={setAdminPasswordInput}
          onSubmit={handleAdminPasswordLogin}
          onClose={() => setIsAdminLoginModalOpen(false)}
        />
      )}

      {/* Modal 2: 貼上 LINE 劇本一鍵解析匯入 */}
      {isPasteModalOpen && isAdminMode && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <FileText className="w-5 h-5 text-emerald-400" />
                貼上 LINE 劇本規劃一鍵匯入
              </h2>
              <button
                type="button"
                onClick={() => setIsPasteModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              支援直接貼上群組筆記（有斜線如{' '}
              <code className="text-amber-300">4916 事欣科 124 / 114 104.5</code>{' '}
              或無斜線如{' '}
              <code className="text-amber-300">1802 台玻 65.7 63-63.4 59.2</code>{' '}
              皆可精準拆分），若同時含偏多與偏空劇本會自動標記為「多空皆可」。
            </p>

            <textarea
              rows={8}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={`範例：\n1802 台玻 65.7 63-63.4 59.2\n【劇本1】低開 63-63.4 回測上不來 X\n【劇本2】回踩 63-63.4 有撐 O 看開在哪\n\n4916 事欣科 124 / 114 104.5\n【劇本1】低開 114 回測上不來 X`}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs sm:text-sm font-mono text-slate-200 focus:outline-none focus:border-emerald-500"
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsPasteModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-medium hover:bg-slate-700"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleImportParsedText}
                className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold shadow-lg shadow-emerald-500/20"
              >
                自動解析並匯入
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminLoginModal({
  email,
  password,
  error,
  isLoggingIn,
  onEmailChange,
  onPasswordChange,
  onSubmit,
  onClose
}) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={onSubmit}
        className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5 text-amber-400" />
            <h2 className="text-base sm:text-lg font-bold text-white">
              版主管理登入（Supabase 雲端同步）
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">版主信箱</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => onEmailChange(e.target.value)}
              placeholder="a0976246520@gmail.com"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">版主登入密碼</label>
            <input
              required
              type="password"
              value={password}
              onChange={(e) => onPasswordChange(e.target.value)}
              placeholder="請輸入您在 Supabase 建立的版主密碼"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>
          {error && <p className="text-xs text-rose-400">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-medium hover:bg-slate-700"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={isLoggingIn}
            className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold shadow-lg shadow-amber-500/20"
          >
            {isLoggingIn ? '登入中...' : '確認登入'}
          </button>
        </div>
      </form>
    </div>
  );
}

function StrategyManagerModal({ strategies, onAdd, onDelete, onReset, onClose }) {
  const [newName, setNewName] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    if (onAdd(newName)) {
      setNewName('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Settings2 className="w-5 h-5 text-amber-400" />
            <h2 className="text-base sm:text-lg font-bold text-white">
              策略分類管理（新增 / 刪除）
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            placeholder="輸入新策略名稱，如：開盤八法轉強(多)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm text-white focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            className="flex items-center gap-1 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shrink-0"
          >
            <Plus className="w-4 h-4" />
            新增
          </button>
        </form>

        <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
          {strategies.map((strat, idx) => (
            <div
              key={strat}
              className="flex items-center justify-between bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 text-xs sm:text-sm"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-slate-500 text-xs">{idx + 1}.</span>
                <span className="text-slate-200 font-medium truncate">{strat}</span>
              </div>
              <button
                type="button"
                onClick={() => onDelete(strat)}
                disabled={strategies.length <= 1}
                title="刪除此策略分類"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 disabled:opacity-30 transition shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onReset}
            className="flex items-center gap-1 text-xs text-slate-400 hover:text-amber-300"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            還原預設 5 大類
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}

function StockFormModal({
  initialItem,
  strategies,
  onAddStrategy,
  onDeleteStrategy,
  onClose,
  onSave
}) {
  const [form, setForm] = useState(() => {
    if (initialItem) {
      return {
        lots: 1,
        chartUrl: '',
        passiveStatus: 'PENDING',
        passiveExitPrice: '',
        passiveChartUrl: '',
        ...initialItem,
        directions: getNormalizedDirections(initialItem)
      };
    }
    return recalculateRiskLevels({
      code: '',
      name: '',
      directions: ['SHORT'],
      direction: 'SHORT',
      resistance: '',
      support: '',
      strategy: strategies[0] || DEFAULT_STRATEGIES[0],
      note: '',
      chartUrl: '',
      entryPrice: '',
      lots: 1,
      slMode: 'PERCENT',
      slPercent: 1.15,
      slPrice: 0,
      tpMode: 'PERCENT',
      tpPercent: 3.5,
      tpPrice: 0,
      status: 'PENDING',
      actualExitPrice: ''
    });
  });

  const [isAddingCustomStrategy, setIsAddingCustomStrategy] = useState(false);
  const [customStrategyInput, setCustomStrategyInput] = useState('');

  const handleFieldChange = (patch) => {
    setForm((prev) => recalculateRiskLevels({ ...prev, ...patch }));
  };

  // 複選切換偏多觀察 / 偏空觀察（至少保留一項）
  const handleToggleDirectionOption = (targetDir) => {
    const currentDirs = getNormalizedDirections(form);
    let nextDirs;
    if (currentDirs.includes(targetDir)) {
      if (currentDirs.length <= 1) return;
      nextDirs = currentDirs.filter((d) => d !== targetDir);
    } else {
      nextDirs = [...currentDirs, targetDir];
    }
    const nextPrimary =
      nextDirs.includes('LONG') && !nextDirs.includes('SHORT') ? 'LONG' : 'SHORT';
    handleFieldChange({
      directions: nextDirs,
      direction: nextPrimary
    });
  };

  const handleCreateCustomStrategy = () => {
    const trimmed = customStrategyInput.trim();
    if (!trimmed) return;
    if (onAddStrategy(trimmed)) {
      handleFieldChange({ strategy: trimmed });
      setCustomStrategyInput('');
      setIsAddingCustomStrategy(false);
    }
  };

  const handleRemoveCurrentStrategy = () => {
    if (strategies.length <= 1) return;
    const current = form.strategy;
    const nextFallback = strategies.find((s) => s !== current) || strategies[0];
    onDeleteStrategy(current);
    handleFieldChange({ strategy: nextFallback });
  };

  const applyLevelToTp = (rawLevelStr) => {
    const match = String(rawLevelStr || '').match(/(\d+(?:\.\d+)?)/);
    if (match) {
      handleFieldChange({
        tpMode: 'PRICE',
        tpPrice: parseFloat(match[1])
      });
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.code.trim() || !form.name.trim()) return;
    onSave({
      ...form,
      entryPrice: parseFloat(form.entryPrice) || 0,
      lots: Math.max(0.001, parseFloat(form.lots) || 1)
    });
  };

  const activeDirs = getNormalizedDirections(form);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl space-y-5 my-8"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Calculator className="w-5 h-5 text-amber-400" />
            {initialItem ? '編輯規劃標的與智慧單參數' : '新增當沖規劃標的'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-3">
            <label className="block text-xs text-slate-400 mb-1">股票代碼 *</label>
            <input
              required
              type="text"
              placeholder="例如: 4916"
              value={form.code}
              onChange={(e) => handleFieldChange({ code: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-xs text-slate-400 mb-1">股票名稱 *</label>
            <input
              required
              type="text"
              placeholder="例如: 事欣科"
              value={form.name}
              onChange={(e) => handleFieldChange({ name: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-xs text-slate-400 mb-1">
              偏多 / 偏空觀察（可複選）
            </label>
            <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-700">
              <button
                type="button"
                onClick={() => handleToggleDirectionOption('LONG')}
                className={`py-1.5 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 ${
                  activeDirs.includes('LONG')
                    ? 'bg-rose-500 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {activeDirs.includes('LONG') && '✓ '}偏多觀察
              </button>
              <button
                type="button"
                onClick={() => handleToggleDirectionOption('SHORT')}
                className={`py-1.5 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 ${
                  activeDirs.includes('SHORT')
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {activeDirs.includes('SHORT') && '✓ '}偏空觀察
              </button>
            </div>
            {activeDirs.length === 2 && (
              <div className="mt-1 flex items-center justify-between text-[11px] text-amber-300">
                <span>已選：多空皆可</span>
                <div className="flex items-center gap-1">
                  <span>停損利基準：</span>
                  <button
                    type="button"
                    onClick={() => handleFieldChange({ direction: 'LONG' })}
                    className={`px-1.5 py-0.2 rounded ${
                      form.direction === 'LONG'
                        ? 'bg-rose-500/30 text-rose-200'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    多
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFieldChange({ direction: 'SHORT' })}
                    className={`px-1.5 py-0.2 rounded ${
                      form.direction === 'SHORT'
                        ? 'bg-emerald-500/30 text-emerald-200'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    空
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-rose-300 mb-1">
              關鍵壓力位 (Resistance)
            </label>
            <input
              type="text"
              placeholder="例如: 124"
              value={form.resistance}
              onChange={(e) => handleFieldChange({ resistance: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono text-rose-300 focus:outline-none focus:border-rose-500"
            />
          </div>
          <div>
            <label className="block text-xs text-emerald-300 mb-1">
              關鍵支撐位 (Support)
            </label>
            <input
              type="text"
              placeholder="例如: 114 / 104.5"
              value={form.support}
              onChange={(e) => handleFieldChange({ support: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono text-emerald-300 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6">
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs text-slate-400">策略劇本分類</label>
              <div className="flex items-center gap-2">
                {!isAddingCustomStrategy && strategies.length > 1 && (
                  <button
                    type="button"
                    onClick={handleRemoveCurrentStrategy}
                    title="刪除目前選取的策略分類"
                    className="flex items-center gap-0.5 text-[11px] font-medium text-rose-400 hover:text-rose-300"
                  >
                    <Trash2 className="w-3 h-3" />
                    刪除策略
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsAddingCustomStrategy((v) => !v)}
                  className="flex items-center gap-1 text-[11px] font-semibold text-amber-400 hover:text-amber-300"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  {isAddingCustomStrategy ? '返回選單' : '+ 新增策略'}
                </button>
              </div>
            </div>

            {isAddingCustomStrategy ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  placeholder="輸入自訂策略，例如: 爆量突破追價(多)"
                  value={customStrategyInput}
                  onChange={(e) => setCustomStrategyInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCreateCustomStrategy();
                    }
                  }}
                  className="flex-1 bg-slate-950 border border-amber-500/60 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCreateCustomStrategy}
                  className="px-3 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold shrink-0"
                >
                  加入
                </button>
              </div>
            ) : (
              <select
                value={form.strategy}
                onChange={(e) => handleFieldChange({ strategy: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
              >
                {strategies.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="sm:col-span-4">
            <label className="block text-xs text-amber-300 mb-1">智慧單預掛進場價 *</label>
            <input
              required
              type="number"
              step="0.05"
              placeholder="例如: 114"
              value={form.entryPrice}
              onChange={(e) => handleFieldChange({ entryPrice: e.target.value })}
              className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3 py-2 text-sm font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-slate-300 mb-1">交易張數</label>
            <input
              required
              type="number"
              step="any"
              min="0.001"
              placeholder="1"
              value={form.lots}
              onChange={(e) => handleFieldChange({ lots: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono font-bold text-white text-right focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-950/90 border border-slate-800 p-4 rounded-xl">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-400">
                停損條件 (建議 1.1% - 1.2%)
              </span>
              <div className="flex rounded-lg bg-slate-900 p-0.5 border border-slate-800 text-[11px]">
                <button
                  type="button"
                  onClick={() => handleFieldChange({ slMode: 'PERCENT' })}
                  className={`px-2 py-0.5 rounded ${
                    form.slMode === 'PERCENT' ? 'bg-slate-700 text-white' : 'text-slate-400'
                  }`}
                >
                  %數
                </button>
                <button
                  type="button"
                  onClick={() => handleFieldChange({ slMode: 'PRICE' })}
                  className={`px-2 py-0.5 rounded ${
                    form.slMode === 'PRICE' ? 'bg-slate-700 text-white' : 'text-slate-400'
                  }`}
                >
                  指定價
                </button>
              </div>
            </div>

            {form.slMode === 'PERCENT' ? (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.05"
                  value={form.slPercent}
                  onChange={(e) =>
                    handleFieldChange({ slPercent: parseFloat(e.target.value) || 0 })
                  }
                  className="w-24 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-sm text-emerald-300"
                />
                <span className="text-xs text-slate-400">%</span>
                <span className="ml-auto font-mono text-xs text-slate-300">
                  換算停損價: <strong className="text-emerald-400">{form.slPrice}</strong>
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.05"
                  value={form.slPrice}
                  onChange={(e) =>
                    handleFieldChange({ slPrice: parseFloat(e.target.value) || 0 })
                  }
                  className="w-28 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-sm text-emerald-300"
                />
                <span className="ml-auto font-mono text-xs text-slate-300">
                  約 <strong className="text-emerald-400">{form.slPercent}%</strong>
                </span>
              </div>
            )}

            <div className="flex gap-1.5 pt-1">
              {[1.1, 1.15, 1.2].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => handleFieldChange({ slMode: 'PERCENT', slPercent: pct })}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-slate-300"
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-rose-400">
                停利條件 (3% - 4% 或撐壓位)
              </span>
              <div className="flex rounded-lg bg-slate-900 p-0.5 border border-slate-800 text-[11px]">
                <button
                  type="button"
                  onClick={() => handleFieldChange({ tpMode: 'PERCENT' })}
                  className={`px-2 py-0.5 rounded ${
                    form.tpMode === 'PERCENT' ? 'bg-slate-700 text-white' : 'text-slate-400'
                  }`}
                >
                  %數
                </button>
                <button
                  type="button"
                  onClick={() => handleFieldChange({ tpMode: 'PRICE' })}
                  className={`px-2 py-0.5 rounded ${
                    form.tpMode === 'PRICE' ? 'bg-slate-700 text-white' : 'text-slate-400'
                  }`}
                >
                  指定價
                </button>
              </div>
            </div>

            {form.tpMode === 'PERCENT' ? (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.1"
                  value={form.tpPercent}
                  onChange={(e) =>
                    handleFieldChange({ tpPercent: parseFloat(e.target.value) || 0 })
                  }
                  className="w-24 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-sm text-rose-300"
                />
                <span className="text-xs text-slate-400">%</span>
                <span className="ml-auto font-mono text-xs text-slate-300">
                  換算停利價: <strong className="text-rose-400">{form.tpPrice}</strong>
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.05"
                  value={form.tpPrice}
                  onChange={(e) =>
                    handleFieldChange({ tpPrice: parseFloat(e.target.value) || 0 })
                  }
                  className="w-28 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-sm text-rose-300"
                />
                <span className="ml-auto font-mono text-xs text-slate-300">
                  約 <strong className="text-rose-400">{form.tpPercent}%</strong>
                </span>
              </div>
            )}

            <div className="flex flex-wrap gap-1.5 pt-1">
              {[3.0, 3.5, 4.0].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => handleFieldChange({ tpMode: 'PERCENT', tpPercent: pct })}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-slate-300"
                >
                  {pct}%
                </button>
              ))}
              {form.support && (
                <button
                  type="button"
                  onClick={() => applyLevelToTp(form.support)}
                  className="px-2 py-1 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[11px]"
                >
                  套用支撐價
                </button>
              )}
              {form.resistance && (
                <button
                  type="button"
                  onClick={() => applyLevelToTp(form.resistance)}
                  className="px-2 py-1 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[11px]"
                >
                  套用壓力價
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">
              劇本細節備註（支援多行，【劇本1】【劇本2】將自動上下排列）
            </label>
            <textarea
              rows={2}
              placeholder={`例如:\n【劇本1】低開 114 回測上不來 X\n【劇本2】回踩 114 有撐 O`}
              value={form.note}
              onChange={(e) => handleFieldChange({ note: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

               <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-950/70 border border-slate-800 p-3.5 rounded-xl">
          <div className="space-y-2">
            <div className="text-xs font-bold text-sky-300">
              模式一：盯盤績效（預設主紀錄）
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                盯盤實際出場價 (選填覆寫%)
              </label>
              <input
                type="number"
                step="0.05"
                placeholder="留空則依停損/停利%計"
                value={form.actualExitPrice}
                onChange={(e) => handleFieldChange({ actualExitPrice: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-sky-300 mb-1 flex items-center gap-1">
                <ImageIcon className="w-3.5 h-3.5" />
                盯盤走勢圖連結
              </label>
              <input
                type="url"
                placeholder="https://www.tradingview.com/x/xxxx/"
                value={form.chartUrl || ''}
                onChange={(e) => handleFieldChange({ chartUrl: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-sky-200 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-violet-300">
              模式二：不盯盤績效（智慧單放置收盤）
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                不盯盤實際出場價 (選填覆寫%)
              </label>
              <input
                type="number"
                step="0.05"
                placeholder="留空則依停損/停利%計"
                value={form.passiveExitPrice || ''}
                onChange={(e) => handleFieldChange({ passiveExitPrice: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-violet-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-violet-300 mb-1 flex items-center gap-1">
                <ImageIcon className="w-3.5 h-3.5" />
                不盯盤走勢圖連結
              </label>
              <input
                type="url"
                placeholder="https://www.tradingview.com/x/xxxx/"
                value={form.passiveChartUrl || ''}
                onChange={(e) => handleFieldChange({ passiveChartUrl: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-violet-200 focus:outline-none focus:border-violet-500"
              />
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-semibold transition"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold shadow-lg shadow-amber-500/20 transition"
          >
            儲存標的規劃
          </button>
        </div>
      </form>
    </div>
  );
}

function ChartPreviewModal({ item, onClose }) {
  const [imgLoadFailed, setImgLoadFailed] = useState(false);
  const resolved = useMemo(() => resolveChartPreviewUrl(item?.chartUrl), [item?.chartUrl]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full p-4 sm:p-5 shadow-2xl space-y-3"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-sm sm:text-base font-bold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/20">
              {item.code}
            </span>
            <h3 className="text-base sm:text-lg font-bold text-white truncate">
              {item.name} — 盤後走勢圖覆盤
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={resolved.original}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 text-xs font-semibold transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>開新分頁檢視原圖</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden flex items-center justify-center min-h-[260px] max-h-[75vh]">
          {!imgLoadFailed ? (
            <img
              src={resolved.src}
              alt={`${item.code} ${item.name} 盤後走勢圖`}
              onError={() => setImgLoadFailed(true)}
              className="max-w-full max-h-[72vh] object-contain"
            />
          ) : (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-slate-300">
                此連結為外部網頁格式（或需開啟雲端權限），無法直接內嵌顯示縮圖。
              </p>
              <a
                href={resolved.original}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition"
              >
                <ExternalLink className="w-4 h-4" />
                點此直接開啟走勢圖連結
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
