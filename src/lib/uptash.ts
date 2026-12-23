import { Redis } from '@upstash/redis';
import type { BankrollState, BetAuditLog, FilterPreset, FilterSettings, ModelCalibrationState, PredictionDataSnapshot } from '../types/index.ts';
import type { Currency } from '../utils/currency.ts';

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string | null;
  isCustomEmail?: boolean;
}

export interface CloudUserSettings {
  currency: Currency;
  theme: 'dark' | 'light';
  initialBankroll: number;
  isPaperTrading?: boolean;
  oddsApiKey?: string;
  filters?: FilterSettings;
  presets?: FilterPreset[];
  updatedAt: string;
}

export interface NotificationScheduleConfig {
  enabled: boolean;
  frequency: number; // 1 to 5
  times: string[]; // ["10:00", "16:00", "22:00"]
  timezone: string; // "America/Bogota"
  telegramChatId: string;
  telegramBotToken: string;
  minEdge: number;
  updatedAt?: string;
}

export const DEFAULT_NOTIFICATION_CONFIG: NotificationScheduleConfig = {
  enabled: true,
  frequency: 3,
  times: ['10:00', '16:00', '22:00'],
  timezone: 'America/Bogota',
  telegramChatId: '5768108940',
  telegramBotToken: '8736180052:AAGqIjWCs2stWwZK3BO__Xv3wrOUZwLsbgI',
  minEdge: 1.5,
  updatedAt: new Date().toISOString()
};

// Default connected Uptash database for this application
export const DEFAULT_UPSTASH_URL = 'https://modern-doberman-236675.upstash.io';
export const DEFAULT_UPSTASH_TOKEN = 'gQAAAAAAA5yDAAIgcDEzMTdjMDM1MjIzMTI0ZjM5OGViYzRmNjg0N2RjOWNlYw';

let clientRedisInstance: Redis | null = null;
let lastUsedUrl = '';
let lastUsedToken = '';

export function getClientRedis(): Redis {
  let url = DEFAULT_UPSTASH_URL;
  let token = DEFAULT_UPSTASH_TOKEN;

  try {
    const savedUrl = localStorage.getItem('nba_uptash_url');
    const savedToken = localStorage.getItem('nba_uptash_token');
    if (savedUrl && savedToken) {
      url = savedUrl;
      token = savedToken;
    }
  } catch (e) {}

  if (clientRedisInstance && lastUsedUrl === url && lastUsedToken === token) {
    return clientRedisInstance;
  }

  clientRedisInstance = new Redis({ url, token });
  lastUsedUrl = url;
  lastUsedToken = token;
  return clientRedisInstance;
}

export function getEmailUserId(email: string): string {
  const clean = email.trim().toLowerCase();
  const slug = clean.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 70);
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash << 5) - hash + clean.charCodeAt(i);
    hash |= 0;
  }
  const hashHex = Math.abs(hash).toString(16);
  return `usr_${slug}_${hashHex}`.substring(0, 100);
}

// -------------------------------------------------------------
// Session Management (Universal Multi-Email)
// -------------------------------------------------------------

export function getStoredUserSession(): AppUser | null {
  try {
    const raw = localStorage.getItem('nba_user_session') || localStorage.getItem('nba_firebase_user_session');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.email) {
        return {
          uid: parsed.uid || getEmailUserId(parsed.email),
          email: parsed.email,
          displayName: parsed.displayName || parsed.email.split('@')[0],
          photoURL: parsed.photoURL || null,
          isCustomEmail: true
        };
      }
    }
  } catch (e) {
    // ignore
  }
  
  // FIX: Si no hay sesión guardada, devolvemos null (NO inventamos un usuario)
  return null;
}

export function saveUserSession(user: AppUser): void {
  try {
    localStorage.setItem('nba_user_session', JSON.stringify(user));
    // Also save in known accounts list
    addKnownEmail(user.email);
  } catch (e) {}
}

export function clearUserSession(): void {
  try {
    localStorage.removeItem('nba_user_session');
    localStorage.removeItem('nba_firebase_user_session');
  } catch (e) {}
}

export function getKnownEmails(): string[] {
  try {
    const raw = localStorage.getItem('nba_known_emails');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {}
  // FIX: Si no hay correos guardados, devolvemos un array vacío
  return [];
}

export function addKnownEmail(email: string): void {
  if (!email || !email.includes('@')) return;
  const clean = email.trim().toLowerCase();
  const current = getKnownEmails();
  if (!current.includes(clean)) {
    current.push(clean);
    try {
      localStorage.setItem('nba_known_emails', JSON.stringify(current));
    } catch (e) {}
  }
}

export async function loginWithEmail(email: string): Promise<AppUser> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Por favor ingresa un correo electrónico válido');
  }

  const user: AppUser = {
    uid: getEmailUserId(cleanEmail),
    email: cleanEmail,
    displayName: cleanEmail.split('@')[0],
    photoURL: null,
    isCustomEmail: true
  };

  saveUserSession(user);

  // Sync to Uptash Redis directly (works on Vercel and Express)
  try {
    const redis = getClientRedis();
    const key = `nba:user:${cleanEmail.replace(/[^a-zA-Z0-9]/g, '_')}`;
    const existing = (await redis.get<any>(key)) || {};
    await redis.set(key, { ...existing, email: cleanEmail, displayName: user.displayName, updatedAt: new Date().toISOString() });
    await redis.sadd('nba:users:list', cleanEmail);
  } catch (e) {
    // fallback to backend route if available
    try {
      await fetch(`/api/uptash/user/${encodeURIComponent(cleanEmail)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, displayName: user.displayName })
      });
    } catch (e2) {}
  }

  return user;
}

// -------------------------------------------------------------
// Uptash Serverless Integration Methods
// -------------------------------------------------------------

export async function getUptashStatus(): Promise<{
  configured: boolean;
  connected: boolean;
  latencyMs?: number;
  url?: string;
  usersCount?: number;
  users?: string[];
  error?: string;
}> {
  try {
    const redis = getClientRedis();
    const start = Date.now();
    const pong = await redis.ping();
    const latencyMs = Date.now() - start;

    let users: string[] = [];
    try {
      const members = await redis.smembers('nba:users:list');
      users = Array.isArray(members) ? members : [];
    } catch (e) {}

    return {
      configured: true,
      connected: pong === 'PONG' || Boolean(pong),
      latencyMs,
      url: 'modern-doberman-236675...',
      usersCount: users.length,
      users
    };
  } catch (directErr: any) {
    try {
      const res = await fetch('/api/uptash/status');
      if (res.ok) {
        const json = await res.json();
        if (json.configured) return json;
      }
    } catch (e) {}

    return {
      configured: false,
      connected: false,
      error: directErr?.message || 'Error de conexión con Uptash Redis'
    };
  }
}

export async function saveUptashCredentials(url: string, token: string): Promise<{
  ok: boolean;
  error?: string;
  latencyMs?: number;
}> {
  const cleanUrl = url.trim();
  const cleanToken = token.trim();

  try {
    localStorage.setItem('nba_uptash_url', cleanUrl);
    localStorage.setItem('nba_uptash_token', cleanToken);
  } catch (e) {}

  clientRedisInstance = null;
  lastUsedUrl = '';
  lastUsedToken = '';

  try {
    const redis = new Redis({ url: cleanUrl, token: cleanToken });
    const start = Date.now();
    const pong = await redis.ping();
    const latencyMs = Date.now() - start;

    try {
      await fetch('/api/uptash/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleanUrl, token: cleanToken })
      });
    } catch (e) {}

    return { ok: pong === 'PONG' || Boolean(pong), latencyMs };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Error al conectar con Uptash Redis' };
  }
}

export async function getUserDataFromCloud(email: string): Promise<{
  settings?: CloudUserSettings;
  calibration?: ModelCalibrationState;
  bankroll?: BankrollState;
  bets?: BetAuditLog[];
} | null> {
  const cleanEmail = email.trim().toLowerCase();
  const key = `nba:user:${cleanEmail.replace(/[^a-zA-Z0-9]/g, '_')}`;

  try {
    const redis = getClientRedis();
    const data = await redis.get<any>(key);
    if (data) {
      return data;
    }
  } catch (e) {
    try {
      const res = await fetch(`/api/uptash/user/${encodeURIComponent(cleanEmail)}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          return json.data;
        }
      }
    } catch (e2) {}
  }

  try {
    const raw = localStorage.getItem(`nba_email_data_${cleanEmail}`);
    if (raw) return JSON.parse(raw);
  } catch (e) {}

  return null;
}

export async function saveUserDataToCloud(
  email: string,
  data: {
    settings?: CloudUserSettings;
    calibration?: ModelCalibrationState;
    bankroll?: BankrollState;
    bets?: BetAuditLog[];
  }
): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  const key = `nba:user:${cleanEmail.replace(/[^a-zA-Z0-9]/g, '_')}`;

  try {
    const current = localStorage.getItem(`nba_email_data_${cleanEmail}`);
    const merged = current ? { ...JSON.parse(current), ...data } : data;
    localStorage.setItem(`nba_email_data_${cleanEmail}`, JSON.stringify(merged));
  } catch (e) {}

  try {
    const redis = getClientRedis();
    const existing = (await redis.get<any>(key)) || { email: cleanEmail };
    const merged = {
      ...existing,
      ...data,
      email: cleanEmail,
      updatedAt: new Date().toISOString()
    };
    await redis.set(key, merged);
    await redis.sadd('nba:users:list', cleanEmail);
    return;
  } catch (e) {
    try {
      await fetch(`/api/uptash/user/${encodeURIComponent(cleanEmail)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
    } catch (e2) {}
  }
}

// -------------------------------------------------------------
// Individual Sync Utilities (replacements for Firestore methods)
// -------------------------------------------------------------

export async function saveUserSettingsToCloud(email: string, settings: CloudUserSettings): Promise<void> {
  await saveUserDataToCloud(email, { settings });
}

export async function getUserSettingsFromCloud(email: string): Promise<CloudUserSettings | null> {
  const data = await getUserDataFromCloud(email);
  return data?.settings || null;
}

export async function saveUserCalibrationToCloud(email: string, calibration: ModelCalibrationState): Promise<void> {
  await saveUserDataToCloud(email, { calibration });
}

export async function getUserCalibrationFromCloud(email: string): Promise<ModelCalibrationState | null> {
  const data = await getUserDataFromCloud(email);
  return data?.calibration || null;
}

export async function saveUserBetToCloud(email: string, bet: BetAuditLog): Promise<void> {
  const data = (await getUserDataFromCloud(email)) || {};
  const currentBets = data.bets || [];
  const updatedBets = [bet, ...currentBets.filter((b) => b.id !== bet.id)].slice(0, 100);
  await saveUserDataToCloud(email, { bets: updatedBets });
}

export async function getUserBetsFromCloud(email: string): Promise<BetAuditLog[]> {
  const data = await getUserDataFromCloud(email);
  return data?.bets || [];
}

export async function clearUserBetsInCloud(email: string): Promise<void> {
  await saveUserDataToCloud(email, { bets: [] });
}

// -------------------------------------------------------------
// Telegram Notification Config via Uptash
// -------------------------------------------------------------

export async function saveUserNotificationConfigToCloud(
  _userId: string,
  config: NotificationScheduleConfig
): Promise<void> {
  try {
    localStorage.setItem('nba_notif_enabled', String(config.enabled));
    localStorage.setItem('nba_notif_frequency', String(config.frequency));
    localStorage.setItem('nba_notif_times', JSON.stringify(config.times));
    localStorage.setItem('nba_notif_timezone', config.timezone);
    localStorage.setItem('nba_telegram_chat_id', config.telegramChatId);
    localStorage.setItem('nba_telegram_bot_token', config.telegramBotToken);

    try {
      const redis = getClientRedis();
      await redis.set('nba:config:notifications', {
        ...config,
        updatedAt: new Date().toISOString()
      });
    } catch (e) {}

    await fetch('/api/notifications/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config)
    }).catch(() => {});
  } catch (e) {
    console.warn('[Uptash] Error saving notification config:', e);
  }
}

export async function getUserNotificationConfigFromCloud(_userId?: string): Promise<NotificationScheduleConfig | null> {
  try {
    const redis = getClientRedis();
    const data = await redis.get<any>('nba:config:notifications');
    if (data && data.times) {
      return data;
    }
  } catch (e) {}

  try {
    const res = await fetch('/api/notifications/config');
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.config) {
        return json.config;
      }
    }
  } catch (e) {}

  return null;
}

// -------------------------------------------------------------
// Multi-Account Migration to Uptash
// -------------------------------------------------------------

export async function migrateLocalAndFirebaseDataToUptash(currentEmail: string): Promise<{
  success: boolean;
  migratedCount: number;
  emails: string[];
  error?: string;
}> {
  const emails = getKnownEmails();
  if (!emails.includes(currentEmail)) emails.push(currentEmail);

  let count = 0;
  const migratedEmails: string[] = [];
  const redis = getClientRedis();

  for (const email of emails) {
    const cleanEmail = email.trim().toLowerCase();
    const key = `nba:user:${cleanEmail.replace(/[^a-zA-Z0-9]/g, '_')}`;

    let localData: any = {};
    try {
      const raw = localStorage.getItem(`nba_email_data_${cleanEmail}`);
      if (raw) localData = JSON.parse(raw);
    } catch (e) {}

    let bets: BetAuditLog[] = localData.bets || [];
    if (cleanEmail === currentEmail) {
      try {
        const rawBets = localStorage.getItem('baloncesto_paper_bets');
        if (rawBets && (!bets || bets.length === 0)) {
          bets = JSON.parse(rawBets);
        }
      } catch (e) {}
    }

    const payload = {
      email: cleanEmail,
      displayName: cleanEmail.split('@')[0],
      settings: localData.settings || {
        currency: (localStorage.getItem('baloncesto_currency') as Currency) || 'USD',
        theme: (localStorage.getItem('baloncesto_theme') as 'dark' | 'light') || 'dark',
        initialBankroll: 1000,
        isPaperTrading: false,
        updatedAt: new Date().toISOString()
      },
      calibration: localData.calibration || null,
      bankroll: localData.bankroll || null,
      bets: bets,
      updatedAt: new Date().toISOString()
    };

    try {
      await redis.set(key, payload);
      await redis.sadd('nba:users:list', cleanEmail);
      count++;
      migratedEmails.push(cleanEmail);
    } catch (err: any) {
      console.warn('[Uptash] Error migrating email:', cleanEmail, err);
    }
  }

  return {
    success: count > 0,
    migratedCount: count,
    emails: migratedEmails
  };
}

export function getStoredSavedEmails(): string[] {
  try {
    if (typeof window === 'undefined') return [];
    const saved = localStorage.getItem('uptash_saved_emails');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    }
    const activeSession = getStoredUserSession();
    if (activeSession && activeSession.email) {
      return [activeSession.email];
    }
  } catch (e) {}
  return [];
}

export function saveEmailToList(email: string) {
  try {
    if (typeof window === 'undefined' || !email) return;
    const current = getStoredSavedEmails();
    if (!current.includes(email)) {
      const updated = [...current, email];
      localStorage.setItem('uptash_saved_emails', JSON.stringify(updated));
    }
  } catch (e) {}
}

export async function saveNotificationConfigToUptash(updates: any): Promise<boolean> {
  try {
    const redis = getClientRedis();
    const existing = (await redis.get<any>('nba:config:notifications')) || {};
    const merged = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString()
    };
    await redis.set('nba:config:notifications', merged);
    return true;
  } catch (error) {
    console.error('❌ Error crítico guardando en Upstash:', error);
    return false;
  }
}

// -------------------------------------------------------------
// 👇 FUNCIONES CORREGIDAS: Conexión directa a Redis (sin pasar por Vercel)
// -------------------------------------------------------------

const LEGACY_PENDING_BETS_KEY = 'nba:pending_bets';
const PENDING_BETS_MONTHS_KEY = 'nba:pending_bets:months';
const LEGACY_TELEGRAM_HISTORY_KEY = 'telegram_history';
const TELEGRAM_HISTORY_MONTHS_KEY = 'telegram_history:months';

function getUpstashMonthKey(dateInput?: string | number | Date): string {
  const parsed = dateInput ? new Date(dateInput) : new Date();
  const d = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function groupByMonth<T>(items: T[], getDate: (item: T) => string | undefined): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const item of items) {
    const mk = getUpstashMonthKey(getDate(item));
    const list = grouped.get(mk) || [];
    list.push(item);
    grouped.set(mk, list);
  }
  return grouped;
}

async function readMonthlyCollectionClient<T>(
  legacyKey: string,
  monthsSetKey: string,
  month?: string
): Promise<T[]> {
  const redis = getClientRedis();
  if (month) {
    const data = await redis.get<T[]>(`${legacyKey}:${month}`);
    return Array.isArray(data) ? data : [];
  }

  const rawMonths = await redis.smembers(monthsSetKey);
  const months = Array.isArray(rawMonths) ? rawMonths.filter(Boolean) : [];
  const keys = [...months.map((m) => `${legacyKey}:${m}`), legacyKey];
  const results = await Promise.all(keys.map((k) => redis.get<T[]>(k).catch(() => null)));

  const byId = new Map<string, T>();
  const noIdItems: T[] = [];

  for (let i = results.length - 1; i >= 0; i--) {
    const arr = results[i];
    if (!Array.isArray(arr)) continue;
    for (const item of arr as any[]) {
      if (!item) continue;
      if (item.id) byId.set(String(item.id), item);
      else noIdItems.push(item);
    }
  }

  return [...Array.from(byId.values()), ...noIdItems];
}

export async function getPendingBetsFromUptash(month?: string): Promise<any[]> {
  try {
    return await readMonthlyCollectionClient<any>(LEGACY_PENDING_BETS_KEY, PENDING_BETS_MONTHS_KEY, month);
  } catch (error) {
    console.error('Error al leer pendientes directamente de Upstash:', error);
    return [];
  }
}

export async function clearPendingBetsFromUptash(): Promise<boolean> {
  try {
    const redis = getClientRedis();
    const rawMonths = await redis.smembers(PENDING_BETS_MONTHS_KEY);
    const months = Array.isArray(rawMonths) ? rawMonths.filter(Boolean) : [];
    const keysToDelete = [
      LEGACY_PENDING_BETS_KEY,
      PENDING_BETS_MONTHS_KEY,
      ...months.map((m) => `${LEGACY_PENDING_BETS_KEY}:${m}`)
    ];
    await Promise.all(keysToDelete.map((k) => redis.del(k)));
    return true;
  } catch (error) {
    console.error('Error al borrar pendientes de Upstash:', error);
    return false;
  }
}

// -------------------------------------------------------------
// 👇 PASO 1 NUEVO: Historial de Alertas de Telegram
// -------------------------------------------------------------

export interface TelegramHistoryRecord {
  id: string;
  gameId?: string;
  gameDate?: string;
  matchName: string;
  selectionName: string;
  marketType?: 'MONEYLINE' | 'SPREAD' | 'TOTAL' | 'TEAM_TOTAL' | 'QUARTERS_HALVES' | 'PLAYER_PROPS' | 'TEAM_PROPS';
  marketLabel?: string;
  line?: number | null;
  bookmaker?: string;
  odds: number;
  closingOdds?: number;
  clvPct?: number;
  modelProb?: number;
  rawModelProb?: number;
  impliedProb?: number;
  edge?: number;
  suggestedStake?: number;
  quantScore?: number;
  isSharp?: boolean;
  hasRealOdds?: boolean;
  oddsTier?: 'FAVORITE' | 'BALANCED' | 'UNDERDOG';
  dataSnapshot?: PredictionDataSnapshot;
  sentAt: string;
  status: 'pendiente' | 'ganado' | 'perdido';
  pnl?: number;
  actualScore?: string;
  settledAt?: string;
}

export async function getTelegramHistoryFromUptash(month?: string): Promise<TelegramHistoryRecord[]> {
  try {
    return await readMonthlyCollectionClient<TelegramHistoryRecord>(
      LEGACY_TELEGRAM_HISTORY_KEY,
      TELEGRAM_HISTORY_MONTHS_KEY,
      month
    );
  } catch (error) {
    console.error('Error al leer telegram_history de Upstash:', error);
    return [];
  }
}

export async function saveTelegramHistoryToUptash(history: TelegramHistoryRecord[]): Promise<boolean> {
  try {
    const redis = getClientRedis();
    const safeHistory = Array.isArray(history) ? history : [];
    const grouped = groupByMonth(safeHistory, (h) => h?.gameDate || h?.sentAt);
    for (const [monthKey, monthItems] of grouped.entries()) {
      await redis.set(`${LEGACY_TELEGRAM_HISTORY_KEY}:${monthKey}`, monthItems);
      await redis.sadd(TELEGRAM_HISTORY_MONTHS_KEY, monthKey);
    }
    return true;
  } catch (error) {
    console.error('Error al guardar telegram_history en Upstash:', error);
    return false;
  }
}
// Agrega esto al final de src/lib/uptash.ts
export async function clearTelegramHistoryFromUptash(): Promise<boolean> {
  try {
    const redis = getClientRedis();
    const rawMonths = await redis.smembers(TELEGRAM_HISTORY_MONTHS_KEY);
    const months = Array.isArray(rawMonths) ? rawMonths.filter(Boolean) : [];
    const keysToDelete = [
      LEGACY_TELEGRAM_HISTORY_KEY,
      TELEGRAM_HISTORY_MONTHS_KEY,
      ...months.map((m) => `${LEGACY_TELEGRAM_HISTORY_KEY}:${m}`)
    ];
    await Promise.all(keysToDelete.map((k) => redis.del(k)));
    return true;
  } catch (error) {
    console.error('Error al borrar telegram_history de Upstash:', error);
    return false;
  }
}
