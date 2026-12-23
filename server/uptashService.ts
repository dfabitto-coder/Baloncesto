import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Redis } from '@upstash/redis';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CONFIG_FILE_PATH = path.resolve(__dirname, '../uptash-config.json');

export interface UptashConfig {
  url: string;
  token: string;
  updatedAt?: string;
}

export interface UserEmailData {
  email: string;
  displayName?: string;
  settings?: any;
  calibration?: any;
  bankroll?: any;
  bets?: any[];
  updatedAt?: string;
}

let cachedRedisClient: Redis | null = null;
let lastConfigUrl = '';
let lastConfigToken = '';

export function parseUptashInput(rawUrl: string, rawToken = ''): { url: string; token: string } {
  let url = (rawUrl || '').trim();
  let token = (rawToken || '').trim();

  const redisUriMatch = url.match(/rediss?:\/\/(?:([^:]+):)?([^@]+)@([^:/]+)(?::\d+)?/i);
  if (redisUriMatch) {
    const extractedToken = redisUriMatch[2];
    const host = redisUriMatch[3];
    url = `https://${host}`;
    if (!token && extractedToken) {
      token = extractedToken;
    }
  } else {
    if (url.includes('upstash.io') && !url.startsWith('http://') && !url.startsWith('https://')) {
      url = `https://${url}`;
    }
    if (url.startsWith('http://')) {
      url = url.replace('http://', 'https://');
    }
  }

  return { url, token };
}

export function getActiveUptashConfig(): UptashConfig {
  const envUrl = process.env.UPSTASH_REDIS_REST_URL || process.env.UPSTASH_URL || '';
  const envToken = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.UPSTASH_TOKEN || '';

  if (envUrl && envToken) {
    const parsed = parseUptashInput(envUrl, envToken);
    return { url: parsed.url, token: parsed.token, updatedAt: 'env' };
  }

  try {
    if (fs.existsSync(CONFIG_FILE_PATH)) {
      const raw = fs.readFileSync(CONFIG_FILE_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed.url && parsed.token) {
        const normalized = parseUptashInput(parsed.url, parsed.token);
        return {
          url: normalized.url,
          token: normalized.token,
          updatedAt: parsed.updatedAt
        };
      }
    }
  } catch (e) {}

  return { url: '', token: '' };
}

export function saveUptashConfig(url: string, token: string): UptashConfig {
  const normalized = parseUptashInput(url, token);
  const config: UptashConfig = {
    url: normalized.url,
    token: normalized.token,
    updatedAt: new Date().toISOString()
  };

  try {
    fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(config, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[Uptash] Error saving uptash-config.json:', err);
  }

  cachedRedisClient = null;
  lastConfigUrl = '';
  lastConfigToken = '';

  return config;
}

export function getRedisClient(): Redis | null {
  const config = getActiveUptashConfig();
  if (!config.url || !config.token) {
    return null;
  }

  if (cachedRedisClient && lastConfigUrl === config.url && lastConfigToken === config.token) {
    return cachedRedisClient;
  }

  try {
    const normalized = parseUptashInput(config.url, config.token);
    if (!normalized.url.startsWith('https://')) {
      console.warn('[Uptash] URL must start with https://:', normalized.url);
      return null;
    }

    cachedRedisClient = new Redis({
      url: normalized.url,
      token: normalized.token,
    });
    lastConfigUrl = config.url;
    lastConfigToken = config.token;
    return cachedRedisClient;
  } catch (err) {
    console.error('[Uptash] Error initializing Redis client:', err);
    return null;
  }
}

export async function pingUptash(): Promise<{ ok: boolean; latencyMs?: number; error?: string }> {
  const client = getRedisClient();
  if (!client) {
    return { ok: false, error: 'Uptash Redis no está configurado (falta URL y Token)' };
  }

  const start = Date.now();
  try {
    const pong = await client.ping();
    const latencyMs = Date.now() - start;
    if (pong === 'PONG' || pong) {
      return { ok: true, latencyMs };
    }
    return { ok: false, error: 'Respuesta inesperada de Redis: ' + String(pong) };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
}

function sanitizeEmailKey(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-zA-Z0-9]/g, '_');
}

export async function getUserDataFromUptash(email: string): Promise<UserEmailData | null> {
  const client = getRedisClient();
  if (!client) return null;

  const cleanEmail = email.trim().toLowerCase();
  const key = `nba:user:${sanitizeEmailKey(cleanEmail)}`;

  try {
    const data = await client.get<UserEmailData>(key);
    return data || null;
  } catch (err) {
    console.warn(`[Uptash] Error fetching data for ${cleanEmail}:`, err);
    return null;
  }
}

export async function saveUserDataToUptash(email: string, data: Partial<UserEmailData>): Promise<boolean> {
  const client = getRedisClient();
  if (!client) return false;

  const cleanEmail = email.trim().toLowerCase();
  const key = `nba:user:${sanitizeEmailKey(cleanEmail)}`;

  try {
    const existing = (await client.get<UserEmailData>(key)) || { email: cleanEmail };
    const merged: UserEmailData = {
      ...existing,
      ...data,
      email: cleanEmail,
      updatedAt: new Date().toISOString()
    };

    await client.set(key, merged);
    await client.sadd('nba:users:list', cleanEmail);

    return true;
  } catch (err) {
    console.warn(`[Uptash] Error saving data for ${cleanEmail}:`, err);
    return false;
  }
}

export async function getAllUsersFromUptash(): Promise<string[]> {
  const client = getRedisClient();
  if (!client) return [];

  try {
    const members = await client.smembers('nba:users:list');
    return Array.isArray(members) ? members : [];
  } catch (err) {
    return [];
  }
}

export async function getNotificationConfigFromUptash(): Promise<any | null> {
  const client = getRedisClient();
  if (!client) return null;

  try {
    const data = await client.get('nba:config:notifications');
    return data || null;
  } catch (err) {
    return null;
  }
}

export async function saveNotificationConfigToUptash(config: any): Promise<boolean> {
  const client = getRedisClient();
  if (!client) return false;

  try {
    await client.set('nba:config:notifications', {
      ...config,
      updatedAt: new Date().toISOString()
    });
    return true;
  } catch (err) {
    return false;
  }
}

// -------------------------------------------------------------
// 👇 NUEVAS FUNCIONES PARA GUARDAR APUESTAS DEL BOT
// -------------------------------------------------------------

const LEGACY_PENDING_BETS_KEY = 'nba:pending_bets';
const PENDING_BETS_MONTHS_KEY = 'nba:pending_bets:months';
const LEGACY_TELEGRAM_HISTORY_KEY = 'telegram_history';
const TELEGRAM_HISTORY_MONTHS_KEY = 'telegram_history:months';

export function getUpstashMonthKey(dateInput?: string | number | Date): string {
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

async function readMonthlyCollection(
  legacyKey: string,
  monthsSetKey: string,
  month?: string
): Promise<any[]> {
  const client = getRedisClient();
  if (!client) return [];

  if (month) {
    const data = await client.get<any[]>(`${legacyKey}:${month}`);
    return Array.isArray(data) ? data : [];
  }

  const rawMonths = await client.smembers(monthsSetKey);
  const months = Array.isArray(rawMonths) ? rawMonths.filter(Boolean) : [];
  const keys = [...months.map((m) => `${legacyKey}:${m}`), legacyKey];
  const results = await Promise.all(keys.map((k) => client.get<any[]>(k).catch(() => null)));

  const byId = new Map<string, any>();
  const noIdItems: any[] = [];

  // Process legacy last so monthly keys always take precedence when deduplicating
  for (let i = results.length - 1; i >= 0; i--) {
    const arr = results[i];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (!item) continue;
      if (item.id) byId.set(String(item.id), item);
      else noIdItems.push(item);
    }
  }

  return [...Array.from(byId.values()), ...noIdItems];
}

export async function savePendingBetsToUptash(bets: any[]): Promise<boolean> {
  const client = getRedisClient();
  if (!client || !Array.isArray(bets) || bets.length === 0) return Boolean(client);

  try {
    const grouped = groupByMonth(bets, (b) => b?.gameDate || b?.timestamp);
    const nowMs = Date.now();

    for (const [monthKey, monthBets] of grouped.entries()) {
      const redisKey = `${LEGACY_PENDING_BETS_KEY}:${monthKey}`;
      const existing = (await client.get<any[]>(redisKey)) || [];
      const incomingById = new Map<string, any>();
      for (const b of monthBets) {
        if (b?.id) incomingById.set(b.id, b);
      }

      let updatedExisting = false;
      const refreshedExisting = existing.map((prev: any) => {
        const latest = incomingById.get(prev?.id);
        if (!latest || prev.resultStatus !== 'PENDING') return prev;
        const tipMs = prev.gameDate ? new Date(prev.gameDate).getTime() : 0;
        if (tipMs > 0 && nowMs >= tipMs) return prev;
        const latestOdds = Number(latest.bookOdds);
        const openOdds = Number(prev.bookOdds);
        if (!latestOdds || !openOdds || latestOdds === prev.closingOdds) return prev;
        updatedExisting = true;
        return {
          ...prev,
          closingOdds: latestOdds,
          clvPct: Number(((openOdds / latestOdds - 1) * 100).toFixed(2))
        };
      });

      const existingIds = new Set(existing.map((b: any) => b.id));
      const newBets = monthBets.filter((b: any) => !existingIds.has(b.id));

      if (newBets.length === 0 && !updatedExisting) continue;

      const merged = [...newBets, ...refreshedExisting];
      await client.set(redisKey, merged);
      await client.sadd(PENDING_BETS_MONTHS_KEY, monthKey);
    }

    return true;
  } catch (err) {
    console.warn('[Uptash] Error saving pending bets:', err);
    return false;
  }
}

export async function getPendingBetsFromUptash(month?: string): Promise<any[]> {
  try {
    return await readMonthlyCollection(LEGACY_PENDING_BETS_KEY, PENDING_BETS_MONTHS_KEY, month);
  } catch (err) {
    return [];
  }
}

export async function clearPendingBetsFromUptash(): Promise<boolean> {
  const client = getRedisClient();
  if (!client) return false;
  try {
    const rawMonths = await client.smembers(PENDING_BETS_MONTHS_KEY);
    const months = Array.isArray(rawMonths) ? rawMonths.filter(Boolean) : [];
    const keysToDelete = [
      LEGACY_PENDING_BETS_KEY,
      PENDING_BETS_MONTHS_KEY,
      ...months.map((m) => `${LEGACY_PENDING_BETS_KEY}:${m}`)
    ];
    await Promise.all(keysToDelete.map((k) => client.del(k)));
    return true;
  } catch (err) {
    return false;
  }
}

export async function migrateAccountsToUptash(accounts: UserEmailData[]): Promise<{
  success: boolean;
  migratedCount: number;
  emails: string[];
  error?: string;
}> {
  const client = getRedisClient();
  if (!client) {
    return {
      success: false,
      migratedCount: 0,
      emails: [],
      error: 'Uptash Redis no está configurado. Conéctalo antes de migrar.'
    };
  }

  try {
    let count = 0;
    const migratedEmails: string[] = [];

    for (const acc of accounts) {
      if (!acc.email || !acc.email.includes('@')) continue;
      const cleanEmail = acc.email.trim().toLowerCase();
      const key = `nba:user:${sanitizeEmailKey(cleanEmail)}`;

      const payload: UserEmailData = {
        email: cleanEmail,
        displayName: acc.displayName || cleanEmail.split('@')[0],
        settings: acc.settings,
        calibration: acc.calibration,
        bankroll: acc.bankroll,
        bets: Array.isArray(acc.bets) ? acc.bets : [],
        updatedAt: new Date().toISOString()
      };

      await client.set(key, payload);
      await client.sadd('nba:users:list', cleanEmail);
      count++;
      migratedEmails.push(cleanEmail);
    }

    return {
      success: true,
      migratedCount: count,
      emails: migratedEmails
    };
  } catch (err: any) {
    return {
      success: false,
      migratedCount: 0,
      emails: [],
      error: err?.message || String(err)
    };
  }
}

export async function overwritePendingBetsToUptash(bets: any[]): Promise<boolean> {
  const client = getRedisClient();
  if (!client) return false;

  try {
    const safeBets = Array.isArray(bets) ? bets : [];
    const grouped = groupByMonth(safeBets, (b) => b?.gameDate || b?.timestamp);
    for (const [monthKey, monthBets] of grouped.entries()) {
      await client.set(`${LEGACY_PENDING_BETS_KEY}:${monthKey}`, monthBets);
      await client.sadd(PENDING_BETS_MONTHS_KEY, monthKey);
    }
    return true;
  } catch (err) {
    console.warn('[Uptash] Error overwriting pending bets:', err);
    return false;
  }
}

export async function getSettledBetsFromUptash(limit: number = 100): Promise<any[]> {
  try {
    const data = await getPendingBetsFromUptash();
    if (!Array.isArray(data)) return [];

    const settled = data.filter(b => b.resultStatus === 'WIN' || b.resultStatus === 'LOSS');

    settled.sort((a, b) => {
      const dateA = new Date(a.timestamp || a.gameDate || 0).getTime();
      const dateB = new Date(b.timestamp || b.gameDate || 0).getTime();
      return dateB - dateA;
    });

    return settled.slice(0, limit);
  } catch (err) {
    console.warn('[Uptash] Error getting settled bets:', err);
    return [];
  }
}

/**
 * Qualified bets for probability calibration:
 * Only settled picks that passed user filters AND had real market odds/lines.
 */
export async function getQualifiedCalibrationBetsFromUptash(limit?: number): Promise<any[]> {
  try {
    const [pendingData, telegramData] = await Promise.all([
      getPendingBetsFromUptash(),
      getTelegramHistoryFromUptash()
    ]);

    const byId = new Map<string, any>();

    if (Array.isArray(pendingData)) {
      for (const b of pendingData) {
        if (
          b &&
          (b.resultStatus === 'WIN' || b.resultStatus === 'LOSS') &&
          b.hasRealOdds === true &&
          (typeof b.rawModelProb === 'number' || typeof b.modelProb === 'number')
        ) {
          byId.set(b.id, b);
        }
      }
    }

    if (Array.isArray(telegramData)) {
      for (const h of telegramData) {
        if (
          h &&
          (h.status === 'ganado' || h.status === 'perdido') &&
          h.hasRealOdds === true &&
          (typeof h.rawModelProb === 'number' || typeof h.modelProb === 'number') &&
          !byId.has(h.id)
        ) {
          byId.set(h.id, {
            id: h.id,
            gameId: h.gameId || '',
            marketType: h.marketType || 'MONEYLINE',
            selection: h.selectionName || '',
            bookOdds: h.odds,
            closingOdds: typeof h.closingOdds === 'number' && h.closingOdds > 1 ? h.closingOdds : undefined,
            impliedProb: typeof h.impliedProb === 'number' ? h.impliedProb : (h.odds > 1 ? Number(((1 / h.odds) * 100).toFixed(2)) : undefined),
            modelProb: h.modelProb ?? h.rawModelProb,
            rawModelProb: typeof h.rawModelProb === 'number' ? h.rawModelProb : h.modelProb,
            resultStatus: h.status === 'ganado' ? 'WIN' : 'LOSS',
            hasRealOdds: true,
            passedFilter: true,
            timestamp: h.settledAt || h.sentAt
          });
        }
      }
    }

    const list = Array.from(byId.values());
    list.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
    return limit && limit > 0 ? list.slice(0, limit) : list;
  } catch (err) {
    console.warn('[Uptash] Error getting qualified calibration bets:', err);
    return [];
  }
}

// -------------------------------------------------------------
// Deduplicación Persistente de Envíos de Telegram en Upstash
// -------------------------------------------------------------

export async function hasDispatchedSlotInUptash(slotKey: string): Promise<boolean> {
  const client = getRedisClient();
  if (!client || !slotKey) return false;
  try {
    const val = await client.get(`nba:telegram:slot:${slotKey}`);
    return Boolean(val);
  } catch (err) {
    return false;
  }
}

export async function claimDispatchedSlotInUptash(slotKey: string): Promise<'claimed' | 'exists' | 'unavailable'> {
  const client = getRedisClient();
  if (!client || !slotKey) return 'unavailable';
  try {
    const result = await client.set(`nba:telegram:slot:${slotKey}`, new Date().toISOString(), {
      nx: true,
      ex: 60 * 60 * 24 * 7
    });
    return result === 'OK' ? 'claimed' : 'exists';
  } catch (err) {
    console.warn('[Uptash] Error claiming dispatched slot:', err);
    return 'unavailable';
  }
}

export async function releaseDispatchedSlotInUptash(slotKey: string): Promise<void> {
  const client = getRedisClient();
  if (!client || !slotKey) return;
  try {
    await client.del(`nba:telegram:slot:${slotKey}`);
  } catch (err) {}
}

// -------------------------------------------------------------
// Sincronización del Historial de Telegram (Memoria Exclusiva del Bot)
// -------------------------------------------------------------

export async function getTelegramHistoryFromUptash(month?: string): Promise<any[]> {
  try {
    return await readMonthlyCollection(LEGACY_TELEGRAM_HISTORY_KEY, TELEGRAM_HISTORY_MONTHS_KEY, month);
  } catch (err) {
    console.warn('[Uptash] Error getting telegram history:', err);
    return [];
  }
}

export async function getSettledTelegramHistoryFromUptash(limit?: number): Promise<any[]> {
  const history = await getTelegramHistoryFromUptash();
  const settled = history.filter((h) => h && (h.status === 'ganado' || h.status === 'perdido'));
  settled.sort((a, b) => new Date(b.sentAt || 0).getTime() - new Date(a.sentAt || 0).getTime());
  return limit && limit > 0 ? settled.slice(0, limit) : settled;
}

export async function saveTelegramHistoryToUptash(history: any[]): Promise<boolean> {
  const client = getRedisClient();
  if (!client) return false;

  try {
    const safeHistory = Array.isArray(history) ? history : [];
    const grouped = groupByMonth(safeHistory, (h) => h?.gameDate || h?.sentAt);
    for (const [monthKey, monthItems] of grouped.entries()) {
      await client.set(`${LEGACY_TELEGRAM_HISTORY_KEY}:${monthKey}`, monthItems);
      await client.sadd(TELEGRAM_HISTORY_MONTHS_KEY, monthKey);
    }
    return true;
  } catch (err) {
    console.warn('[Uptash] Error saving telegram history:', err);
    return false;
  }
}

// -------------------------------------------------------------
// Persistencia del Estado de Calibración del Modelo
// -------------------------------------------------------------

export async function getModelCalibrationFromUptash(): Promise<any | null> {
  const client = getRedisClient();
  if (!client) return null;

  try {
    const data = await client.get('nba:model:calibration');
    return data || null;
  } catch (err) {
    console.warn('[Uptash] Error reading model calibration:', err);
    return null;
  }
}

export async function saveModelCalibrationToUptash(state: any): Promise<boolean> {
  const client = getRedisClient();
  if (!client) return false;

  try {
    await client.set('nba:model:calibration', {
      ...state,
      updatedAt: new Date().toISOString()
    });
    return true;
  } catch (err) {
    console.warn('[Uptash] Error saving model calibration:', err);
    return false;
  }
}
