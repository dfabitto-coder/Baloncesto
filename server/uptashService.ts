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

export async function savePendingBetsToUptash(bets: any[]): Promise<boolean> {
  const client = getRedisClient();
  if (!client) return false;

  try {
    const existing = (await client.get<any[]>('nba:pending_bets')) || [];
    const incomingById = new Map<string, any>();
    for (const b of bets) {
      if (b?.id) incomingById.set(b.id, b);
    }

    let updatedExisting = false;
    const nowMs = Date.now();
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
    const newBets = bets.filter((b: any) => !existingIds.has(b.id));

    if (newBets.length === 0 && !updatedExisting) return true;

    const merged = [...newBets, ...refreshedExisting];
    await client.set('nba:pending_bets', merged);
    return true;
  } catch (err) {
    console.warn('[Uptash] Error saving pending bets:', err);
    return false;
  }
}

export async function getPendingBetsFromUptash(): Promise<any[]> {
  const client = getRedisClient();
  if (!client) return [];

  try {
    const data = await client.get<any[]>('nba:pending_bets');
    return Array.isArray(data) ? data : [];
  } catch (err) {
    return [];
  }
}

export async function clearPendingBetsFromUptash(): Promise<boolean> {
  const client = getRedisClient();
  if (!client) return false;
  try {
    await client.del('nba:pending_bets');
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
    await client.set('nba:pending_bets', Array.isArray(bets) ? bets : []);
    return true;
  } catch (err) {
    console.warn('[Uptash] Error overwriting pending bets:', err);
    return false;
  }
}

export async function getSettledBetsFromUptash(limit: number = 100): Promise<any[]> {
  const client = getRedisClient();
  if (!client) return [];

  try {
    const data = await client.get<any[]>('nba:pending_bets');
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
  const client = getRedisClient();
  if (!client) return [];

  try {
    const [pendingData, telegramData] = await Promise.all([
      client.get<any[]>('nba:pending_bets'),
      client.get<any[]>('telegram_history')
    ]);

    const byId = new Map<string, any>();

    if (Array.isArray(pendingData)) {
      for (const b of pendingData) {
        if (
          b &&
          (b.resultStatus === 'WIN' || b.resultStatus === 'LOSS') &&
          b.passedFilter === true &&
          b.hasRealOdds === true &&
          typeof b.modelProb === 'number'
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
          typeof h.modelProb === 'number' &&
          !byId.has(h.id)
        ) {
          byId.set(h.id, {
            id: h.id,
            gameId: h.gameId || '',
            marketType: h.marketType || 'MONEYLINE',
            bookOdds: h.odds,
            closingOdds: typeof h.closingOdds === 'number' && h.closingOdds > 1 ? h.closingOdds : undefined,
            impliedProb: typeof h.impliedProb === 'number' ? h.impliedProb : (h.odds > 1 ? Number(((1 / h.odds) * 100).toFixed(2)) : undefined),
            modelProb: h.modelProb,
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

export async function getTelegramHistoryFromUptash(): Promise<any[]> {
  const client = getRedisClient();
  if (!client) return [];

  try {
    const data = await client.get<any[]>('telegram_history');
    return Array.isArray(data) ? data : [];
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
    await client.set('telegram_history', Array.isArray(history) ? history : []);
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
