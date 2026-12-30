import { espnClient } from './espnClient.ts';
import { buildPredictionDataSnapshot, generateAllMarketRecommendations } from './predictionEngine.ts';
import { auditManager } from './auditAndBankroll.ts';
import { BetRecommendation, FilterSettings, BetAuditLog } from '../src/types/index.ts';
import { formatStake } from '../src/utils/currency.ts';
import { getColombiaGameTimeInfo } from '../src/utils/colombiaTime.ts';
import {
  savePendingBetsToUptash,
  getSettledTelegramHistoryFromUptash,
  getTelegramHistoryFromUptash,
  saveTelegramHistoryToUptash,
  getUpstashMonthKey,
  claimDispatchedSlotInUptash,
  releaseDispatchedSlotInUptash
} from './uptashService.ts';

export interface TelegramAlertConfig {
  enabled: boolean;
  frequency: number;
  times: string[];
  timezone: string;
  telegramChatId: string;
  telegramBotToken: string;
  minEdge: number;
  filters?: Partial<FilterSettings>;
  bankroll?: number; 
  lastRunDateHour?: string;
  updatedAt?: string;
}

export const DEFAULT_TELEGRAM_CONFIG: TelegramAlertConfig = {
  enabled: true,
  frequency: 1,
  times: ['16:00'], 
  timezone: 'America/Bogota',
  telegramChatId: '5768108940',
  telegramBotToken: '8736180052:AAGqIjWCs2stWwZK3BO__Xv3wrOUZwLsbgI',
  minEdge: 1.5,
  bankroll: 12.5,
  updatedAt: new Date().toISOString()
};

let activeTelegramConfig: TelegramAlertConfig = { ...DEFAULT_TELEGRAM_CONFIG };
const dispatchedSlots = new Set<string>();

export function getActiveTelegramConfig(): TelegramAlertConfig {
  return activeTelegramConfig;
}

export function setActiveTelegramConfig(config: Partial<TelegramAlertConfig>): TelegramAlertConfig {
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

export async function fetchNotificationConfigFromUptash(): Promise<Partial<TelegramAlertConfig> | null> {
  try {
    const { getNotificationConfigFromUptash } = await import('./uptashService.ts');
    const cloudConfig = await getNotificationConfigFromUptash();
    if (cloudConfig) {
      const rawTimes = cloudConfig.times;
      const parsedTimes = Array.isArray(rawTimes)
        ? rawTimes
        : typeof rawTimes === 'string'
        ? rawTimes.split(',').map((t: string) => t.trim()).filter(Boolean)
        : undefined;

      return {
        enabled: cloudConfig.enabled ?? true,
        frequency: Number(cloudConfig.frequency) || parsedTimes?.length || 1,
        times: parsedTimes,
        timezone: cloudConfig.timezone || 'America/Bogota',
        telegramChatId: cloudConfig.telegramChatId || DEFAULT_TELEGRAM_CONFIG.telegramChatId,
        telegramBotToken: cloudConfig.telegramBotToken || DEFAULT_TELEGRAM_CONFIG.telegramBotToken,
        minEdge: Number(cloudConfig.minEdge) || 1.5,
        filters: cloudConfig.filters,
        bankroll: Number(cloudConfig.bankroll) || 12.5, 
        updatedAt: cloudConfig.updatedAt
      };
    }
  } catch (e) {
    // Ignore and fallback
  }
  return null;
}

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

export function getOddsTier(odds: number): 'FAVORITE' | 'BALANCED' | 'UNDERDOG' {
  if (odds < 1.75) return 'FAVORITE';
  if (odds <= 2.3) return 'BALANCED';
  return 'UNDERDOG';
}

function inferMarketTypeFromHistory(bet: any): string | null {
  if (bet?.marketType) return String(bet.marketType);
  if (typeof bet?.id === 'string') {
    const parts = bet.id.split('-');
    if (parts.length >= 2 && parts[1]) return parts[1];
  }
  return null;
}

export function formatPickForTelegram(
  bet: BetRecommendation,
  timezone = 'America/Bogota',
  rank?: number,
  quantScore?: number,
  useOddsApi: boolean = false,
  marketWeight: number = 1.0,
  segmentSampleCount?: number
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

  const paceProjected = bet.factors?.paceProjected || 0;
  const restAdv = bet.factors?.fatigueAdvantagePts || 0;
  const restNote = restAdv !== 0 ? `• Ventaja descanso/fatiga: ${restAdv > 0 ? `+${restAdv}` : restAdv} pts\n` : '';
  const rankTitle = rank ? `🏀 <b>TOP #${rank}  NBA </b>` : `🟢 <b> NBA </b>`;
  const weightMeta =
    typeof segmentSampleCount === 'number'
      ? `Peso Segmento: x${marketWeight} (${segmentSampleCount} muestras)`
      : `Peso Mercado: x${marketWeight}`;
  const scoreLine = quantScore !== undefined ? `• Score Cuantitativo: <b>${quantScore}</b> (${weightMeta})\n` : '';

  const sourceLabel = useOddsApi ? 'The Odds API (En Vivo)' : 'ESPN (Real)';

  return `${rankTitle}

🏀 <b>Partido:</b> ${awayName} @ ${homeName}
⏰ <b>🇨🇴 Hora Colombia:</b> ${timeInfo.dateLabelCol}, ${timeInfo.startTimeCol} (⏳ ${timeInfo.countdownText})
🎯 <b>Mercado:</b> ${bet.marketLabel}
📌 <b>Selección:</b> <code>${bet.selection}</code>

📡 <b>Fuente de Cuotas:</b> ${sourceLabel}
📊 <b>Cuota de Valor:</b> ${bestOdds.toFixed(2)} (${bestBook})
📈 <b>Probabilidad Real Modelo:</b> ${bet.modelProb.toFixed(1)}% (Implícita Casa: ${bet.bookImpliedProb.toFixed(1)}%)
💎 <b>Edge (+EV):</b> ${bet.edge >= 0 ? `+${bet.edge.toFixed(2)}%` : `${bet.edge.toFixed(2)}%`}

💰 <b>Dimensionamiento Kelly (25% Fraccional, tope 3%):</b>
• Stake sugerido: <b>${stakeCOP}</b> / <b>${stakeUSD}</b> (${kellyPct}% del Bankroll)

🔍 <b>Factores Cuantitativos Clave:</b>
${scoreLine}• Ritmo proyectado: ${paceProjected} posesiones/48m
${restNote}• Fuente stats: ${bet.factors?.statsSource || 'N/A'}
• Confianza matemática: ${bet.confidenceScore || 75}/100`;
}

export const MIN_SEGMENT_SAMPLES = 25;

interface SegmentAccumulator {
  wins: number;
  losses: number;
  pnl: number;
  wagered: number;
  expectedWinSum: number;
}

export function selectTopPicksFromPool(
  recommendations: BetRecommendation[],
  settledTelegramHistory: any[],
  limit = 2
): Array<{
  rank: number;
  bet: BetRecommendation;
  quantScore: number;
  marketWeight: number;
  segmentSampleCount: number;
  segmentLabel: string;
}> {
  if (!recommendations || recommendations.length === 0) return [];

  // 1. Calcular rendimiento histórico EXCLUSIVAMENTE desde picks liquidados de Telegram
  const segmentStats: Record<string, SegmentAccumulator> = {};
  const marketStats: Record<string, SegmentAccumulator> = {};

  for (const bet of settledTelegramHistory || []) {
    const isWin = bet?.status === 'ganado' || bet?.resultStatus === 'WIN';
    const isLoss = bet?.status === 'perdido' || bet?.resultStatus === 'LOSS';
    if (!isWin && !isLoss) continue;

    const mType = inferMarketTypeFromHistory(bet);
    if (!mType) continue;

    const odds = Number(bet.odds || bet.bookOdds) || 1.9;
    const tier = bet.oddsTier || getOddsTier(odds);
    const segKey = `${mType}:${tier}`;
    const stake = Number(bet.suggestedStake || bet.actualStake) || 10;
    const expectedWin =
      typeof bet.modelProb === 'number' && bet.modelProb > 1 && bet.modelProb < 99
        ? bet.modelProb / 100
        : Math.min(0.95, Math.max(0.05, 1 / odds));

    for (const [bucket, key] of [
      [segmentStats, segKey],
      [marketStats, mType]
    ] as const) {
      if (!bucket[key]) {
        bucket[key] = { wins: 0, losses: 0, pnl: 0, wagered: 0, expectedWinSum: 0 };
      }
      bucket[key].wagered += stake;
      bucket[key].expectedWinSum += expectedWin;
      if (isWin) {
        bucket[key].wins++;
        bucket[key].pnl += stake * (odds - 1);
      } else {
        bucket[key].losses++;
        bucket[key].pnl -= stake;
      }
    }
  }

  // 2. Peso suave por segmento con mínimo muestral (>= 25 apuestas) y tope [0.85, 1.15]
  const getSegmentWeight = (
    marketType: string,
    odds: number
  ): { weight: number; sampleCount: number; segmentLabel: string } => {
    const tier = getOddsTier(odds);
    const segKey = `${marketType}:${tier}`;
    const seg = segmentStats[segKey];
    const segTotal = seg ? seg.wins + seg.losses : 0;
    const mkt = marketStats[marketType];
    const mktTotal = mkt ? mkt.wins + mkt.losses : 0;

    const chosen = segTotal >= MIN_SEGMENT_SAMPLES ? seg : mktTotal >= MIN_SEGMENT_SAMPLES ? mkt : null;
    const chosenLabel = segTotal >= MIN_SEGMENT_SAMPLES ? segKey : marketType;
    const total = chosen ? chosen.wins + chosen.losses : segTotal || mktTotal;

    if (!chosen || total < MIN_SEGMENT_SAMPLES) {
      return { weight: 1.0, sampleCount: total, segmentLabel: segKey };
    }

    const winRate = chosen.wins / total;
    const expectedWinRate = chosen.expectedWinSum / total;
    const roi = chosen.wagered > 0 ? chosen.pnl / chosen.wagered : 0;
    const confidence = 0.25 + 0.75 * Math.min(1, (total - MIN_SEGMENT_SAMPLES) / 50);
    const signal = (winRate - expectedWinRate) * 0.8 + roi * 0.4;
    const rawWeight = 1.0 + Math.max(-0.15, Math.min(0.15, signal * confidence));
    const clampedWeight = Number(Math.min(1.15, Math.max(0.85, rawWeight)).toFixed(3));

    return { weight: clampedWeight, sampleCount: total, segmentLabel: chosenLabel };
  };

  // 3. Calcular QuantScore aplicando el peso suave por segmento (sin señales Sharp/Trampa inventadas)
  const scored = recommendations.map((bet) => {
    const { weight, sampleCount, segmentLabel } = getSegmentWeight(bet.marketType, bet.bookOdds);
    const confNorm = (bet.confidenceScore || 75) * 0.25;

    const baseScore =
      bet.modelProb * 0.55 +
      bet.edge * 2.2 +
      bet.evPct * 0.4 +
      confNorm;

    const quantScore = Number(Math.min(99.5, Math.max(25.0, baseScore * weight)).toFixed(1));

    return {
      bet,
      quantScore,
      marketWeight: weight,
      segmentSampleCount: sampleCount,
      segmentLabel
    };
  });

  scored.sort((a, b) => b.quantScore - a.quantScore);

  // 4. Deduplicar estrictamente por partido (gameId) para garantizar Top 2 de partidos distintos
  const selected: typeof scored = [];
  const usedGameIds = new Set<string>();

  for (const item of scored) {
    if (!usedGameIds.has(item.bet.gameId)) {
      usedGameIds.add(item.bet.gameId);
      selected.push(item);
    }
    if (selected.length === limit) break;
  }

  // Solo permitir un 2do mercado del mismo partido si hay menos de `limit` partidos disponibles en toda la jornada
  if (selected.length < limit) {
    const usedMarketKeys = new Set(selected.map((s) => `${s.bet.gameId}-${s.bet.marketType}`));
    for (const item of scored) {
      const mKey = `${item.bet.gameId}-${item.bet.marketType}`;
      if (!usedMarketKeys.has(mKey) && !selected.some((s) => s.bet.id === item.bet.id)) {
        usedMarketKeys.add(mKey);
        selected.push(item);
      }
      if (selected.length === limit) break;
    }
  }

  return selected.slice(0, limit).map((item, idx) => ({
    rank: idx + 1,
    bet: item.bet,
    quantScore: item.quantScore,
    marketWeight: item.marketWeight,
    segmentSampleCount: item.segmentSampleCount,
    segmentLabel: item.segmentLabel
  }));
}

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

      if (dispatchedSlots.has(slotKey)) {
        continue;
      }

      const currentTotalMin = Number(hourStr) * 60 + Number(minuteStr);
      const targetTotalMin = Number(tHour) * 60 + Number(tMin);
      const diffMinutes = (currentTotalMin - targetTotalMin + 1440) % 1440;

      // Margen amplio de 6 horas (360 min) para absorber retrasos de cola en GitHub Actions (sin duplicar gracias a Upstash)
      if (diffMinutes >= 0 && diffMinutes <= 360) {
        return {
          isMatch: true,
          matchedSlot: normSlot,
          slotKey,
          currentLocalTime,
          currentHour: currentHourOnly
        };
      }
    }

    return { isMatch: false, currentLocalTime, currentHour: currentHourOnly };
  } catch (e) {
    return { isMatch: false, currentLocalTime: 'unknown', currentHour: 'unknown' };
  }
}

let isRunningTelegramCheck = false;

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
      executed: false, alreadyDispatched: true, reason: 'Verificación de Telegram ya en curso.',
      scheduledHours: [], currentLocalTime: '', gamesEvaluated: 0, picksCount: 0, sentCount: 0, picksSent: []
    };
  }

  isRunningTelegramCheck = true;
  try {
    if (options?.syncFromFirestore || (options as any)?.syncFromCloud) {
      const cloudCfg = await fetchNotificationConfigFromUptash();
      if (cloudCfg) {
        const localUpdated = activeTelegramConfig.updatedAt ? new Date(activeTelegramConfig.updatedAt).getTime() : 0;
        const cloudUpdated = cloudCfg.updatedAt ? new Date(cloudCfg.updatedAt).getTime() : Date.now();
        if (cloudUpdated >= localUpdated || !options?.config) {
          setActiveTelegramConfig(cloudCfg);
        }
      }
    }

    const cfg = { ...activeTelegramConfig, ...(options?.config || {}) };

    if (!options?.force && cfg.enabled === false) {
      return { executed: false, reason: 'Notificaciones desactivadas.', scheduledHours: [], currentLocalTime: '', gamesEvaluated: 0, picksCount: 0, sentCount: 0, picksSent: [] };
    }

    const timesList = (Array.isArray(cfg.times) ? cfg.times : String(cfg.times).split(','))
      .map((t) => t.trim()).filter(Boolean);

    const { isMatch, matchedSlot, slotKey, currentLocalTime } = isCurrentHourScheduled(
      timesList, cfg.timezone || 'America/Bogota'
    );

    const effectiveSlotKey = options?.slotKey || slotKey;

    if (effectiveSlotKey && dispatchedSlots.has(effectiveSlotKey)) {
      return { executed: false, alreadyDispatched: true, reason: `Horario ya enviado.`, scheduledHours: timesList, currentLocalTime, gamesEvaluated: 0, picksCount: 0, sentCount: 0, picksSent: [] };
    }

    if (!options?.force && !isMatch) {
      return { executed: false, reason: `La hora actual no coincide.`, scheduledHours: timesList, currentLocalTime, gamesEvaluated: 0, picksCount: 0, sentCount: 0, picksSent: [] };
    }

    if (effectiveSlotKey && !options?.force) {
      const claimStatus = await claimDispatchedSlotInUptash(effectiveSlotKey);
      if (claimStatus === 'exists') {
        dispatchedSlots.add(effectiveSlotKey);
        return { executed: false, alreadyDispatched: true, reason: `Horario ya enviado (verificado en Upstash).`, scheduledHours: timesList, currentLocalTime, gamesEvaluated: 0, picksCount: 0, sentCount: 0, picksSent: [] };
      }
    }

    if (effectiveSlotKey) dispatchedSlots.add(effectiveSlotKey);

    // Memoria de aprendizaje exclusiva de picks liquidados enviados a Telegram (sin límite artificial)
    const [historicalTelegramBets, allTelegramHistory] = await Promise.all([
      getSettledTelegramHistoryFromUptash(),
      getTelegramHistoryFromUptash()
    ]);
    const alreadySentIds = new Set<string>(allTelegramHistory.map((h: any) => String(h?.id || '')));
    console.log(`🧠 Memoria Telegram cargada: ${historicalTelegramBets.length} picks liquidados.`);

    const { data: scoreboard } = await espnClient.getScoreboard(undefined, false, false);
    const injuriesMap = await espnClient.getInjuries();

    const allInjuries: any[] = [];
    for (const [teamAbbrev, injs] of Object.entries(injuriesMap)) {
      for (const inj of injs) allInjuries.push({ ...inj, team: teamAbbrev });
    }

    // Nunca usar partidos inventados de contingencia si ESPN no devuelve datos reales
    const events = Array.isArray(scoreboard?.events) ? scoreboard.events : [];
    if (events.length === 0) {
      if (effectiveSlotKey && !options?.force) {
        await releaseDispatchedSlotInUptash(effectiveSlotKey);
        dispatchedSlots.delete(effectiveSlotKey);
      }
      return {
        executed: true,
        reason: 'Sin partidos reales de ESPN disponibles; no se envió ningún pick.',
        scheduledHours: timesList,
        currentLocalTime,
        gamesEvaluated: 0,
        picksCount: 0,
        sentCount: 0,
        picksSent: []
      };
    }

    const bankrollAmount = cfg.bankroll || 12.5;
    const bankroll = { currentBankroll: bankrollAmount, initialBankroll: bankrollAmount };

    const allPreRecs: BetRecommendation[] = [];
    const allActiveRecs: BetRecommendation[] = [];
    let evaluatedGamesCount = 0;
    const gameSkipReasons = {
      completed: 0,
      in3QPlus: 0,
      noL10Stats: 0,
      noRealOdds: 0
    };

    for (const event of events) {
      const rawState = event.status?.type?.state || 'pre';
      const isCompleted = event.status?.type?.completed || rawState === 'post' || rawState === 'final';
      if (isCompleted) {
        gameSkipReasons.completed++;
        continue;
      }

      const period = event.status?.period || 0;
      if (rawState === 'in' && period >= 3) {
        gameSkipReasons.in3QPlus++;
        continue; 
      }

      const comp = event.competitions?.[0];
      const homeComp = comp?.competitors?.find((c: any) => c.homeAway === 'home');
      const awayComp = comp?.competitors?.find((c: any) => c.homeAway === 'away');
      const homeAbbrev = homeComp?.team?.abbreviation || 'NBA';
      const awayAbbrev = awayComp?.team?.abbreviation || 'NBA';

      const realHome = (event as any)?._realStats?.home;
      const realAway = (event as any)?._realStats?.away;
      if (!realHome || !realAway || realHome.l10SampleCount < 3 || realAway.l10SampleCount < 3) {
        gameSkipReasons.noL10Stats++;
        continue;
      }

      const matchInjuries = allInjuries.filter((i) => i.team === homeAbbrev || i.team === awayAbbrev);
      const recs = generateAllMarketRecommendations(event, matchInjuries, bankroll.currentBankroll);
      if (recs.length === 0) {
        gameSkipReasons.noRealOdds++;
      }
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

    const activeFilters = cfg.filters;
    const effectiveMinEdge = typeof activeFilters?.minEdge === 'number' ? activeFilters.minEdge : (cfg.minEdge || 1.5);
    const pickSkipReasons: Record<string, number> = {};
    const skipPick = (reason: string) => {
      pickSkipReasons[reason] = (pickSkipReasons[reason] || 0) + 1;
      return false;
    };

    const filterFn = (b: BetRecommendation) => {
      const timeInfo = getColombiaGameTimeInfo(b.gameDate, b.status, b.gameId, b.period, b.clock);
      if (timeInfo.dateLabelCol !== 'Hoy') return skipPick('noHoy');

      if (b.status === 'in' && b.period && b.period >= 3) {
        return skipPick('enVivo3Q+');
      }

      // Solo mercados 100% evaluables, con datos reales de ESPN y cuotas reales de casa
      const safeTelegramMarkets = ['MONEYLINE', 'SPREAD', 'TOTAL', 'TEAM_TOTAL'];
      if (!safeTelegramMarkets.includes(b.marketType)) {
        return skipPick('mercadoNoSoportado');
      }
      if (b.hasRealOdds !== true) {
        return skipPick('sinCuotaReal');
      }
      if (!b.factors?.statsSource || b.factors.statsSource === 'FALLBACK') {
        return skipPick('statsFallback');
      }

      if (activeFilters?.mode === 'HIGH_PROB') {
        if (typeof activeFilters?.minProb === 'number' && b.modelProb < activeFilters.minProb) return skipPick('bajoMinProb');
      } else {
        if (b.edge < effectiveMinEdge) return skipPick('bajoMinEdge');
        if (b.evPct <= 0) return skipPick('evNoPositivo');
      }
      if (typeof activeFilters?.minOdds === 'number' && b.bookOdds < activeFilters.minOdds) return skipPick('cuotaMenorMin');
      if (typeof activeFilters?.maxOdds === 'number' && b.bookOdds > activeFilters.maxOdds) return skipPick('cuotaMayorMax');
      if (Array.isArray(activeFilters?.selectedMarkets) && activeFilters.selectedMarkets.length > 0) {
        if (!activeFilters.selectedMarkets.includes(b.marketType)) return skipPick('mercadoNoSeleccionado');
      }
      if (typeof activeFilters?.minConfidence === 'number') {
        const normalizedConf = b.confidenceScore <= 10 ? b.confidenceScore * 10 : b.confidenceScore;
        const targetMinConf = activeFilters.minConfidence <= 10 ? activeFilters.minConfidence * 10 : activeFilters.minConfidence;
        if (normalizedConf < targetMinConf) return skipPick('bajaConfianza');
      }
      if (activeFilters?.onlyInjuryGames) {
        const injs = b.injuries && b.injuries.length > 0 ? b.injuries : b.factors?.keyInjuries || [];
        const hasOutOrGtd = injs.some((i) => i.status === 'Out' || i.status === 'GTD' || i.status === 'Day-To-Day');
        if (!hasOutOrGtd) return skipPick('sinLesiones');
      }
      if (activeFilters?.preferredBookmaker && activeFilters.preferredBookmaker !== 'ALL') {
        const prefKey = activeFilters.preferredBookmaker.toLowerCase() as keyof NonNullable<BetRecommendation['bookmakers']>;
        const prefOdds = b.bookmakers ? (b.bookmakers[prefKey] as number | undefined) : undefined;
        const isBestOrCompetitive = b.bookmakers?.bestBook === activeFilters.preferredBookmaker || (typeof prefOdds === 'number' && prefOdds >= b.bookOdds);
        if (!isBestOrCompetitive) return skipPick('otraCasa');
      }
      return true;
    };

    const filteredPool = candidatePool.filter(filterFn);
    const filteredIds = new Set(filteredPool.map((b) => b.id));

    // Guardado de tablero general para auditoría web (Top Mercados / Historial), etiquetando filtro y cuotas reales
    if (candidatePool.length > 0) {
      const betsToSave: BetAuditLog[] = candidatePool.map((bet) => ({
        id: `${bet.gameId}-${bet.marketType}-${bet.selection.replace(/[^a-zA-Z0-9]/g, '')}`,
        gameId: bet.gameId,
        gameDate: bet.gameDate,
        match: `${bet.awayTeam?.name || 'Away'} @ ${bet.homeTeam?.name || 'Home'}`,
        marketType: bet.marketType,
        marketLabel: bet.marketLabel,
        selection: bet.selection,
        line: typeof bet.line === 'number' ? bet.line : null,
        bookmaker: bet.bookmakers?.bestBook || 'ESPN Consensus',
        bookOdds: bet.bookOdds,
        modelProb: bet.modelProb,
        rawModelProb: typeof bet.rawModelProb === 'number' ? bet.rawModelProb : bet.modelProb,
        impliedProb: bet.bookImpliedProb || 50,
        edge: bet.edge,
        suggestedStake: bet.suggestedStake,
        actualStake: bet.suggestedStake,
        resultStatus: 'PENDING',
        pnl: 0,
        simulated: true,
        hasRealOdds: Boolean(bet.hasRealOdds),
        passedFilter: filteredIds.has(bet.id),
        dataSnapshot: buildPredictionDataSnapshot(bet),
        timestamp: new Date().toISOString()
      }));

      await savePendingBetsToUptash(betsToSave);
    }

    // Excluir picks que ya fueron enviados anteriormente en Upstash
    const unsentFilteredPool = filteredPool.filter((bet) => {
      const detId = `${bet.gameId}-${bet.marketType}-${bet.selection.replace(/[^a-zA-Z0-9]/g, '')}`;
      if (alreadySentIds.has(detId)) {
        return skipPick('yaEnviado');
      }
      return true;
    });

    const gameSkipsText = Object.entries(gameSkipReasons)
      .filter(([, count]) => count > 0)
      .map(([k, count]) => `${k}=${count}`)
      .join(', ');
    const pickSkipsText = Object.entries(pickSkipReasons)
      .map(([k, count]) => `${k}=${count}`)
      .join(', ');
    console.log(
      `🔎 Filtro Telegram | Partidos: ${events.length} (descartados: ${gameSkipsText || 'ninguno'}) | Picks: ${candidatePool.length} candidatos -> ${filteredPool.length} filtrados -> ${unsentFilteredPool.length} nuevos (descartados: ${pickSkipsText || 'ninguno'})`
    );

    // Selección Top 2 deduplicada por partido usando memoria exclusiva de Telegram
    const topPicksToSend = selectTopPicksFromPool(unsentFilteredPool, historicalTelegramBets, 2);

    if (topPicksToSend.length === 0) {
      return { executed: true, reason: 'No hay nuevas propuestas con datos y cuotas reales.', scheduledHours: timesList, currentLocalTime, gamesEvaluated: evaluatedGamesCount, picksCount: 0, sentCount: 0, picksSent: [] };
    }

    const picksSent: string[] = [];
    let sentCount = 0;

    const hasOddsApi = Boolean(espnClient.getOddsApiKey() || (process.env.ODDS_API_KEY && process.env.ODDS_API_KEY.trim().length > 5));

    for (const item of topPicksToSend) {
      const text = formatPickForTelegram(
        item.bet,
        cfg.timezone,
        item.rank,
        item.quantScore,
        hasOddsApi,
        item.marketWeight,
        item.segmentSampleCount
      );

      let result = await sendTelegramMessage(cfg.telegramBotToken, cfg.telegramChatId, text);
      if (!result.ok) {
        console.error(
          `⚠️ Fallo enviando TOP #${item.rank} (${item.bet.marketLabel}: ${item.bet.selection}): ${result.error || 'Error desconocido'}. Reintentando...`
        );
        await new Promise((res) => setTimeout(res, 1000));
        result = await sendTelegramMessage(cfg.telegramBotToken, cfg.telegramChatId, text);
      }

      if (result.ok) {
        sentCount++;
        picksSent.push(
          `Top #${item.rank} (${item.bet.marketLabel}): ${item.bet.selection} (+${item.bet.edge}% Edge, Peso ${item.segmentLabel}: x${item.marketWeight})`
        );

        try {
          const newRecord = {
            id: `${item.bet.gameId}-${item.bet.marketType}-${item.bet.selection.replace(/[^a-zA-Z0-9]/g, '')}`,
            gameId: item.bet.gameId,
            gameDate: item.bet.gameDate,
            matchName: `${item.bet.awayTeam?.name || 'Away'} @ ${item.bet.homeTeam?.name || 'Home'}`,
            selectionName: item.bet.selection,
            marketType: item.bet.marketType,
            marketLabel: item.bet.marketLabel,
            line: typeof item.bet.line === 'number' ? item.bet.line : null,
            bookmaker: item.bet.bookmakers?.bestBook || 'ESPN Consensus',
            odds: item.bet.bookOdds,
            modelProb: item.bet.modelProb,
            rawModelProb: typeof item.bet.rawModelProb === 'number' ? item.bet.rawModelProb : item.bet.modelProb,
            impliedProb: item.bet.bookImpliedProb,
            edge: item.bet.edge,
            suggestedStake: item.bet.suggestedStake,
            quantScore: item.quantScore,
            hasRealOdds: Boolean(item.bet.hasRealOdds),
            oddsTier: getOddsTier(item.bet.bookOdds),
            dataSnapshot: buildPredictionDataSnapshot(item.bet),
            sentAt: new Date().toISOString(),
            status: 'pendiente' as const
          };

          const recordMonth = getUpstashMonthKey(newRecord.gameDate || newRecord.sentAt);
          const existingMonthHistory = await getTelegramHistoryFromUptash(recordMonth);
          if (!existingMonthHistory.some((h: any) => h.id === newRecord.id)) {
            existingMonthHistory.push(newRecord);
            await saveTelegramHistoryToUptash(existingMonthHistory);
            alreadySentIds.add(newRecord.id);
          }
        } catch (historyErr) {
          console.error('❌ Error guardando historial de Telegram:', historyErr);
        }
      } else {
        console.error(
          `❌ Error definitivo enviando TOP #${item.rank} (${item.bet.marketLabel}: ${item.bet.selection}): ${result.error || 'Error desconocido'}`
        );
      }
      await new Promise((res) => setTimeout(res, 350));
    }

    // Si todos los envíos fallaron por red/Telegram, liberar el slot para permitir reintento
    if (sentCount === 0 && topPicksToSend.length > 0 && effectiveSlotKey && !options?.force) {
      await releaseDispatchedSlotInUptash(effectiveSlotKey);
      dispatchedSlots.delete(effectiveSlotKey);
    }

    return { executed: true, scheduledHours: timesList, currentLocalTime, gamesEvaluated: evaluatedGamesCount, picksCount: topPicksToSend.length, sentCount, picksSent };
  } finally {
    isRunningTelegramCheck = false;
  }
}
