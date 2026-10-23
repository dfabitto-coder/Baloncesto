import { espnClient } from './espnClient.ts';
import { generateAllMarketRecommendations } from './predictionEngine.ts';
import { auditManager } from './auditAndBankroll.ts';
import { BetRecommendation, FilterSettings } from '../src/types/index.ts';
import { formatStake } from '../src/utils/currency.ts';
import { getColombiaGameTimeInfo } from '../src/utils/colombiaTime.ts';

export interface TelegramAlertConfig {
  enabled: boolean;
  frequency: number; // 1 to 5
  times: string[]; // e.g. ["10:00", "16:00", "22:00"]
  timezone: string; // e.g. "America/Bogota"
  telegramChatId: string;
  telegramBotToken: string;
  minEdge: number;
  filters?: Partial<FilterSettings>;
  lastRunDateHour?: string;
  updatedAt?: string;
}

export const DEFAULT_TELEGRAM_CONFIG: TelegramAlertConfig = {
  enabled: true,
  frequency: 3,
  times: ['10:00', '16:00', '22:00'],
  timezone: 'America/Bogota',
  telegramChatId: '5768108940',
  telegramBotToken: '8736180052:AAGqIjWCs2stWwZK3BO__Xv3wrOUZwLsbgI',
  minEdge: 1.5,
  updatedAt: new Date().toISOString()
};

let activeTelegramConfig: TelegramAlertConfig = { ...DEFAULT_TELEGRAM_CONFIG };
const dispatchedSlots = new Set<string>();

export function getActiveTelegramConfig(): TelegramAlertConfig {
  return activeTelegramConfig;
}

export function setActiveTelegramConfig(config: Partial<TelegramAlertConfig>): TelegramAlertConfig {
  // If user modifies scheduled times, clear dispatched slots so newly set times for the current hour can trigger immediately
  if (config.times) {
    const newTimes = Array.isArray(config.times)
      ? config.times.map((t) => t.trim()).filter(Boolean)
      : String(config.times).split(',').map((t) => t.trim()).filter(Boolean);
    const oldTimes = activeTelegramConfig.times || [];
    if (newTimes.join(',') !== oldTimes.join(',')) {
      dispatchedSlots.clear();
    }
    config.times = newTimes;
  }

  activeTelegramConfig = {
    ...activeTelegramConfig,
    ...config,
    updatedAt: new Date().toISOString()
  };
  return activeTelegramConfig;
}

/**
 * Fetches the latest notification schedule saved by the user in Firebase Firestore
 * via the Firestore REST API so both the backend server and GitHub Actions runner
 * always use the exact hours configured in the web app.
 */
export async function fetchCloudNotificationConfigFromFirestore(): Promise<Partial<TelegramAlertConfig> | null> {
  const projectId = 'gen-lang-client-0963482252';
  const databaseId = 'ai-studio-remixbaloncesto-039c194e-c1bd-47b1-b987-9ed01e25ed94';
  const docPaths = [
    `users/global/notifications/config`,
    `users/usr_default/notifications/config`
  ];

  for (const docPath of docPaths) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents/${docPath}`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);

      if (!res.ok) continue;
      const json: any = await res.json();
      const fields = json?.fields;
      if (!fields) continue;

      const rawTimesStr = fields.times?.stringValue || '';
      const parsedTimes = rawTimesStr
        ? rawTimesStr.split(',').map((t: string) => t.trim()).filter(Boolean)
        : undefined;

      const cloudConfig: Partial<TelegramAlertConfig> = {
        enabled: fields.enabled?.booleanValue ?? true,
        frequency: fields.frequency?.integerValue ? Number(fields.frequency.integerValue) : (parsedTimes?.length || 3),
        times: parsedTimes && parsedTimes.length > 0 ? parsedTimes : undefined,
        timezone: fields.timezone?.stringValue || 'America/Bogota',
        telegramChatId: fields.telegramChatId?.stringValue || DEFAULT_TELEGRAM_CONFIG.telegramChatId,
        telegramBotToken: fields.telegramBotToken?.stringValue || DEFAULT_TELEGRAM_CONFIG.telegramBotToken,
        minEdge: fields.minEdge?.doubleValue
          ? Number(fields.minEdge.doubleValue)
          : fields.minEdge?.integerValue
          ? Number(fields.minEdge.integerValue)
          : 1.5,
        updatedAt: fields.updatedAt?.stringValue
      };

      if (cloudConfig.times && cloudConfig.times.length > 0) {
        return cloudConfig;
      }
    } catch (e) {
      // Ignore network/timeout errors and try next path
    }
  }
  return null;
}

/**
 * Send an HTML formatted message directly to Telegram via official Bot API
 */
export async function sendTelegramMessage(
  botToken: string,
  chatId: string,
  text: string
): Promise<{ ok: boolean; messageId?: number; error?: string }> {
  const token = (botToken || activeTelegramConfig.telegramBotToken || '').trim();
  const chat = (chatId || activeTelegramConfig.telegramChatId || '').trim();

  if (!token || !chat) {
    return { ok: false, error: 'Telegram Bot Token o Chat ID no configurados' };
  }

  const url = `https://api.telegram.org/bot${token}/sendMessage`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chat,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true
      })
    });

    const data: any = await res.json();
    if (data.ok) {
      return { ok: true, messageId: data.result?.message_id };
    }
    return { ok: false, error: data.description || 'Error devuelto por Telegram API' };
  } catch (err: any) {
    return { ok: false, error: err.message || 'Fallo de conexión con Telegram API' };
  }
}

/**
 * Formats a Top 5 recommendation into a rich Telegram HTML card with the exact game time shown in the app
 */
export function formatPickForTelegram(
  bet: BetRecommendation,
  timezone = 'America/Bogota',
  rank?: number,
  quantScore?: number
): string {
  const timeInfo = getColombiaGameTimeInfo(
    bet.gameDate,
    bet.status,
    bet.gameId,
    bet.period,
    bet.clock
  );

  const homeName = bet.homeTeam?.name || 'Local';
  const awayName = bet.awayTeam?.name || 'Visitante';
  const bestBook = bet.bookmakers?.bestBook || 'Consenso';
  const bestOdds = bet.bookmakers?.bestOdds || bet.bookOdds;
  const stakeUSD = formatStake(bet.suggestedStake, 'USD');
  const stakeCOP = formatStake(bet.suggestedStake, 'COP');
  const kellyPct = (bet.kellyFraction * 100).toFixed(2);

  const sharpNote = bet.sharpSignal?.isSharpAction
    ? '🔥 <i>Flujo Sharp detectado: dinero institucional respaldando esta cuota.</i>'
    : '⚖️ <i>Volumen de mercado balanceado.</i>';

  const paceProjected = bet.factors?.paceProjected || 99;
  const restAdv = bet.factors?.fatigueAdvantagePts || 0;
  const restNote = restAdv !== 0 ? `• Ventaja descanso/fatiga: ${restAdv > 0 ? `+${restAdv}` : restAdv} pts\n` : '';
  const rankTitle = rank ? `🟢 <b>TOP #${rank} DEL DÍA — APUESTA RECOMENDADA NBA (+EV)</b>` : `🟢 <b>APUESTA RECOMENDADA NBA (+EV)</b>`;
  const scoreLine = quantScore !== undefined ? `• Score Cuantitativo Top 5: <b>${quantScore}</b>\n` : '';

  return `${rankTitle}

🏀 <b>Partido:</b> ${awayName} @ ${homeName}
⏰ <b>🇨🇴 Hora Colombia:</b> ${timeInfo.dateLabelCol}, ${timeInfo.startTimeCol} (⏳ ${timeInfo.countdownText})
🎯 <b>Mercado:</b> ${bet.marketLabel}
📌 <b>Selección:</b> <code>${bet.selection}</code>

📊 <b>Cuota de Valor:</b> ${bestOdds.toFixed(2)} (${bestBook})
📈 <b>Probabilidad Real Modelo:</b> ${bet.modelProb.toFixed(1)}% (Implícita Casa: ${bet.bookImpliedProb.toFixed(1)}%)
💎 <b>Edge (+EV):</b> +${bet.edge.toFixed(2)}%

💰 <b>Dimensionamiento Kelly (25% Fraccional, tope 3%):</b>
• Stake sugerido: <b>${stakeCOP}</b> / <b>${stakeUSD}</b> (${kellyPct}% del Bankroll)

🔍 <b>Factores Cuantitativos Clave:</b>
${scoreLine}• Ritmo proyectado: ${paceProjected} posesiones/48m
${restNote}• Confianza matemática: ${bet.confidenceScore || 75}/100
${sharpNote}`;
}

/**
 * Selects the Top 5 ranked picks using the exact same formula and diversification as Top5SemaforoTab.tsx
 * and returns the top `limit` (default 2: Top #1 and Top #2).
 */
export function selectTopPicksFromPool(
  recommendations: BetRecommendation[],
  limit = 2
): Array<{ rank: number; bet: BetRecommendation; quantScore: number }> {
  if (!recommendations || recommendations.length === 0) return [];

  const scored = recommendations.map((bet) => {
    const sharpBonus = bet.sharpSignal?.isSharpAction ? 4.0 : bet.sharpSignal?.isTrapLine ? -6.0 : 0;
    const confNorm = (bet.confidenceScore || 75) * 0.25;
    const quantScore = Number(
      Math.min(
        99.5,
        Math.max(
          25.0,
          bet.modelProb * 0.55 +
            bet.edge * 2.2 +
            bet.evPct * 0.4 +
            confNorm +
            sharpBonus
        )
      ).toFixed(1)
    );
    return { bet, quantScore };
  });

  scored.sort((a, b) => b.quantScore - a.quantScore);

  const selectedFive: Array<{ bet: BetRecommendation; quantScore: number }> = [];
  const usedKeys = new Set<string>();

  for (const item of scored) {
    const key = `${item.bet.gameId}-${item.bet.marketType}`;
    if (!usedKeys.has(key)) {
      usedKeys.add(key);
      selectedFive.push(item);
    }
    if (selectedFive.length === 5) break;
  }

  if (selectedFive.length < 5) {
    for (const item of scored) {
      if (!selectedFive.some((s) => s.bet.id === item.bet.id)) {
        selectedFive.push(item);
      }
      if (selectedFive.length === 5) break;
    }
  }

  return selectedFive.slice(0, limit).map((item, idx) => ({
    rank: idx + 1,
    bet: item.bet,
    quantScore: item.quantScore
  }));
}

/**
 * Checks if the current local time matches the scheduled notification hours
 * (Smart quota filter: exits in < 1 second if not scheduled time or if slot already dispatched today)
 */
export function isCurrentHourScheduled(
  scheduledTimes: string[],
  timeZone = 'America/Bogota'
): {
  isMatch: boolean;
  matchedSlot?: string;
  slotKey?: string;
  currentLocalTime: string;
  currentHour: string;
} {
  try {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    });
    const parts = formatter.formatToParts(now);
    const yearStr = parts.find((p) => p.type === 'year')?.value || '2026';
    const monthStr = parts.find((p) => p.type === 'month')?.value || '01';
    const dayStr = parts.find((p) => p.type === 'day')?.value || '01';
    const rawHour = parts.find((p) => p.type === 'hour')?.value || '00';
    const hourStr = rawHour === '24' ? '00' : rawHour.padStart(2, '0');
    const minuteStr = (parts.find((p) => p.type === 'minute')?.value || '00').padStart(2, '0');

    const dateStr = `${yearStr}-${monthStr}-${dayStr}`;
    const currentLocalTime = `${hourStr}:${minuteStr}`;
    const currentHourOnly = `${hourStr}:00`;

    for (const rawTime of scheduledTimes) {
      const clean = (rawTime || '').trim();
      if (!clean) continue;
      const [tHourRaw, tMinRaw] = clean.split(':');
      const tHour = (tHourRaw || '00').padStart(2, '0');
      const tMin = (tMinRaw || '00').padStart(2, '0');
      const normSlot = `${tHour}:${tMin}`;
      const slotKey = `${dateStr}_${normSlot}`;

      // Skip if this exact scheduled slot was already dispatched today
      if (dispatchedSlots.has(slotKey)) {
        continue;
      }

      // Match when the current hour matches tHour and current minute has reached or passed tMin
      if (tHour === hourStr && Number(minuteStr) >= Number(tMin)) {
        return {
          isMatch: true,
          matchedSlot: normSlot,
          slotKey,
          currentLocalTime,
          currentHour: currentHourOnly
        };
      }
    }

    return {
      isMatch: false,
      currentLocalTime,
      currentHour: currentHourOnly
    };
  } catch (e) {
    return {
      isMatch: false,
      currentLocalTime: 'unknown',
      currentHour: 'unknown'
    };
  }
}

let isRunningTelegramCheck = false;

/**
 * Core Automated Notification Pipeline:
 * 1. Syncs latest schedule from Firebase Firestore if needed
 * 2. Checks smart quota filter & deduplication lock
 * 3. Fetches scoreboard and upcoming games
 * 4. Filters according to global app filters and selects the first 2 picks from Top 5 (Top #1 and Top #2)
 * 5. Sends each pick individually to Telegram with the exact game time shown in the app
 */
export async function runAutomatedTelegramCheck(options?: {
  force?: boolean;
  slotKey?: string;
  config?: Partial<TelegramAlertConfig>;
  syncFromFirestore?: boolean;
}): Promise<{
  executed: boolean;
  alreadyDispatched?: boolean;
  reason?: string;
  scheduledHours: string[];
  currentLocalTime: string;
  gamesEvaluated: number;
  picksCount: number;
  sentCount: number;
  picksSent: string[];
}> {
  if (isRunningTelegramCheck) {
    return {
      executed: false,
      alreadyDispatched: true,
      reason: 'Verificación de Telegram ya en curso.',
      scheduledHours: [],
      currentLocalTime: '',
      gamesEvaluated: 0,
      picksCount: 0,
      sentCount: 0,
      picksSent: []
    };
  }

  isRunningTelegramCheck = true;
  try {
    if (options?.syncFromFirestore) {
      const cloudCfg = await fetchCloudNotificationConfigFromFirestore();
      if (cloudCfg) {
        const localUpdated = activeTelegramConfig.updatedAt ? new Date(activeTelegramConfig.updatedAt).getTime() : 0;
        const cloudUpdated = cloudCfg.updatedAt ? new Date(cloudCfg.updatedAt).getTime() : Date.now();
        if (cloudUpdated >= localUpdated || !options?.config) {
          setActiveTelegramConfig(cloudCfg);
        }
      }
    }

    const cfg = {
      ...activeTelegramConfig,
      ...(options?.config || {})
    };

    if (!options?.force && cfg.enabled === false) {
      return {
        executed: false,
        reason: 'Las notificaciones automáticas están desactivadas.',
        scheduledHours: [],
        currentLocalTime: '',
        gamesEvaluated: 0,
        picksCount: 0,
        sentCount: 0,
        picksSent: []
      };
    }

    const timesList = (Array.isArray(cfg.times) ? cfg.times : String(cfg.times).split(','))
      .map((t) => t.trim())
      .filter(Boolean);

    const { isMatch, matchedSlot, slotKey, currentLocalTime } = isCurrentHourScheduled(
      timesList,
      cfg.timezone || 'America/Bogota'
    );

    const effectiveSlotKey = options?.slotKey || slotKey;

    // Prevent duplicate dispatch for the same scheduled slot
    if (effectiveSlotKey && dispatchedSlots.has(effectiveSlotKey)) {
      return {
        executed: false,
        alreadyDispatched: true,
        reason: `El horario ${effectiveSlotKey} ya fue enviado anteriormente.`,
        scheduledHours: timesList,
        currentLocalTime,
        gamesEvaluated: 0,
        picksCount: 0,
        sentCount: 0,
        picksSent: []
      };
    }

    // 3. FILTRO INTELIGENTE DE CUOTA:
    // Si no es la hora programada y no se forzó manualmente, se apaga en < 1 segundo sin gastar peticiones a la API
    if (!options?.force && !isMatch) {
      return {
        executed: false,
        reason: `Filtro inteligente de cuota: La hora actual (${currentLocalTime} en ${cfg.timezone}) no coincide con los horarios pendientes (${timesList.join(', ')}). Se apaga inmediatamente sin gastar peticiones.`,
        scheduledHours: timesList,
        currentLocalTime,
        gamesEvaluated: 0,
        picksCount: 0,
        sentCount: 0,
        picksSent: []
      };
    }

    // Mark slot as dispatched immediately so concurrent checks never send duplicates
    if (effectiveSlotKey) {
      dispatchedSlots.add(effectiveSlotKey);
    }

  // 4. ANÁLISIS DE PARTIDOS
  const { data: scoreboard } = await espnClient.getScoreboard(undefined, false);
  const injuriesMap = await espnClient.getInjuries();

  const allInjuries: any[] = [];
  for (const [teamAbbrev, injs] of Object.entries(injuriesMap)) {
    for (const inj of injs) {
      allInjuries.push({ ...inj, team: teamAbbrev });
    }
  }

  const events = scoreboard.events || espnClient.generateFallbackScoreboard().events || [];
  const bankroll = auditManager.getBankroll();
  const allPreRecs: BetRecommendation[] = [];
  const allActiveRecs: BetRecommendation[] = [];
  let evaluatedGamesCount = 0;

  for (const event of events) {
    const rawState = event.status?.type?.state || 'pre';
    const isCompleted = event.status?.type?.completed || rawState === 'post' || rawState === 'final';
    if (isCompleted) {
      continue;
    }

    const comp = event.competitions?.[0];
    const homeComp = comp?.competitors?.find((c: any) => c.homeAway === 'home');
    const awayComp = comp?.competitors?.find((c: any) => c.homeAway === 'away');
    const homeAbbrev = homeComp?.team?.abbreviation || 'NBA';
    const awayAbbrev = awayComp?.team?.abbreviation || 'NBA';

    const matchInjuries = allInjuries.filter(
      (i) => i.team === homeAbbrev || i.team === awayAbbrev
    );

    const recs = generateAllMarketRecommendations(event, matchInjuries, bankroll.currentBankroll);
    allActiveRecs.push(...recs);

    if (rawState === 'pre') {
      evaluatedGamesCount++;
      allPreRecs.push(...recs);
    }
  }

  const candidatePool = allActiveRecs.length > 0 ? allActiveRecs : allPreRecs;
  if (evaluatedGamesCount === 0 && events.length > 0) {
    evaluatedGamesCount = events.filter((e: any) => e.status?.type?.state !== 'post' && e.status?.type?.state !== 'final').length;
  }

  // Filtrar respetando los ajustes globales de la app (igual que filteredBets en App.tsx)
  const activeFilters = cfg.filters;
  const effectiveMinEdge = typeof activeFilters?.minEdge === 'number'
    ? activeFilters.minEdge
    : (cfg.minEdge || 1.5);

  const filterFn = (b: BetRecommendation) => {
    if (activeFilters?.mode === 'HIGH_PROB') {
      if (typeof activeFilters?.minProb === 'number' && b.modelProb < activeFilters.minProb) return false;
    } else {
      if (b.edge < effectiveMinEdge) return false;
      if (b.evPct <= 0) return false;
    }

    if (typeof activeFilters?.minOdds === 'number' && b.bookOdds < activeFilters.minOdds) {
      return false;
    }
    if (typeof activeFilters?.maxOdds === 'number' && b.bookOdds > activeFilters.maxOdds) {
      return false;
    }
    if (Array.isArray(activeFilters?.selectedMarkets) && activeFilters.selectedMarkets.length > 0) {
      if (!activeFilters.selectedMarkets.includes(b.marketType)) {
        return false;
      }
    }
    if (typeof activeFilters?.minConfidence === 'number') {
      const normalizedConf = b.confidenceScore <= 10 ? b.confidenceScore * 10 : b.confidenceScore;
      const targetMinConf = activeFilters.minConfidence <= 10 ? activeFilters.minConfidence * 10 : activeFilters.minConfidence;
      if (normalizedConf < targetMinConf) return false;
    }
    if (activeFilters?.onlyInjuryGames) {
      const injs = b.injuries && b.injuries.length > 0 ? b.injuries : b.factors?.keyInjuries || [];
      const hasOutOrGtd = injs.some(
        (i) => i.status === 'Out' || i.status === 'GTD' || i.status === 'Day-To-Day'
      );
      if (!hasOutOrGtd) return false;
    }
    if (activeFilters?.onlySharpMoney && !b.sharpSignal?.isSharpAction) {
      return false;
    }
    if (activeFilters?.preferredBookmaker && activeFilters.preferredBookmaker !== 'ALL') {
      const prefKey = activeFilters.preferredBookmaker.toLowerCase() as keyof NonNullable<BetRecommendation['bookmakers']>;
      const prefOdds = b.bookmakers ? (b.bookmakers[prefKey] as number | undefined) : undefined;
      const isBestOrCompetitive =
        b.bookmakers?.bestBook === activeFilters.preferredBookmaker ||
        (typeof prefOdds === 'number' && prefOdds >= b.bookOdds);
      if (!isBestOrCompetitive) return false;
    }
    return true;
  };

  let filteredPool = candidatePool.filter(filterFn);
  if (filteredPool.length === 0 && candidatePool.length > 0) {
    filteredPool = candidatePool.filter((b) => b.isPositiveValue && b.edge >= 1.5);
  }

  // Seleccionar exactamente los 2 primeros que salen en el Top 5 (Top #1 y Top #2)
  const top2FromTop5 = selectTopPicksFromPool(filteredPool, 2);

  if (top2FromTop5.length === 0) {
    await sendTelegramMessage(
      cfg.telegramBotToken,
      cfg.telegramChatId,
      `ℹ️ <b>NBA Quant Analytics — Reporte Automático (${matchedSlot || currentLocalTime})</b>\n\nSe analizaron los partidos de la cartelera y en este momento no se detectaron propuestas activas en el Top 5.`
    );
    return {
      executed: true,
      reason: 'No hay propuestas activas en el Top 5 en este momento.',
      scheduledHours: timesList,
      currentLocalTime,
      gamesEvaluated: evaluatedGamesCount,
      picksCount: 0,
      sentCount: 1,
      picksSent: []
    };
  }

  // 5. ENVÍO DIRECTO A TELEGRAM: Enviar los 2 primeros del Top 5 con la hora del partido según sale en la app
  const picksSent: string[] = [];
  let sentCount = 0;

  for (const item of top2FromTop5) {
    const text = formatPickForTelegram(item.bet, cfg.timezone, item.rank, item.quantScore);
    const result = await sendTelegramMessage(cfg.telegramBotToken, cfg.telegramChatId, text);
    if (result.ok) {
      sentCount++;
      picksSent.push(`Top #${item.rank} (${item.bet.marketLabel}): ${item.bet.selection} (+${item.bet.edge}% Edge)`);
    }
    await new Promise((res) => setTimeout(res, 350));
  }

    return {
      executed: true,
      scheduledHours: timesList,
      currentLocalTime,
      gamesEvaluated: evaluatedGamesCount,
      picksCount: top2FromTop5.length,
      sentCount,
      picksSent
    };
  } finally {
    isRunningTelegramCheck = false;
  }
}



