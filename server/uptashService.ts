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

  // If user pasted a redis-cli command or redis connection URI:
  // e.g. "redis-cli --tls -u redis://default:TOKEN@HOST:6379"
  // or "redis://default:TOKEN@HOST:6379" or "rediss://..."
  const redisUriMatch = url.match(/rediss?:\/\/(?:([^:]+):)?([^@]+)@([^:/]+)(?::\d+)?/i);
  if (redisUriMatch) {
    const extractedToken = redisUriMatch[2];
    const host = redisUriMatch[3];
    url = `https://${host}`;
    if (!token && extractedToken) {
      token = extractedToken;
    }
  } else {
    // If user pasted a hostname without protocol: e.g. "modern-doberman-236675.upstash.io"
    if (url.includes('upstash.io') && !url.startsWith('http://') && !url.startsWith('https://')) {
      url = `https://${url}`;
    }
    // Clean trailing slashes or ports if pasted
    if (url.startsWith('http://')) {
      url = url.replace('http://', 'https://');
    }
  }

  return { url, token };
}

export function getActiveUptashConfig(): UptashConfig {
  // 1. Check environment variables first
  const envUrl = process.env.UPSTASH_REDIS_REST_URL || process.env.UPSTASH_URL || '';
  const envToken = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.UPSTASH_TOKEN || '';

  if (envUrl && envToken) {
    const parsed = parseUptashInput(envUrl, envToken);
    return { url: parsed.url, token: parsed.token, updatedAt: 'env' };
  }

  // 2. Check local config file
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
  } catch (e) {
    // ignore
  }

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

  // Invalidate cached client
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

// -------------------------------------------------------------
// User Data Storage & Migration (Multi-Email Support)
// -------------------------------------------------------------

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
    // Get existing data to merge
    const existing = (await client.get<UserEmailData>(key)) || { email: cleanEmail };
    const merged: UserEmailData = {
      ...existing,
      ...data,
      email: cleanEmail,
      updatedAt: new Date().toISOString()
    };

    await client.set(key, merged);

    // Also register in users list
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
    console.warn('[Uptash] Error listing users:', err);
    return [];
  }
}

// -------------------------------------------------------------
// Notification Schedule Storage
// -------------------------------------------------------------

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
    console.warn('[Uptash] Error saving notification config:', err);
    return false;
  }
}

// -------------------------------------------------------------
// Bulk Migration from Firebase/Local to Uptash
// -------------------------------------------------------------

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
