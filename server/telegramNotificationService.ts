import { espnClient } from './espnClient.ts';
import { generateAllMarketRecommendations } from './predictionEngine.ts';
import { auditManager } from './auditAndBankroll.ts';
import { BetRecommendation, FilterSettings, BetAuditLog } from '../src/types/index.ts';
import { formatStake } from '../src/utils/currency.ts';
import { getColombiaGameTimeInfo } from '../src/utils/colombiaTime.ts';
// 👇 Agregamos getRedisClient para poder guardar en telegram_history
import { savePendingBetsToUptash, getSettledBetsFromUptash, getRedisClient } from './uptashService.ts';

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

export function formatPickForTelegram(
  bet: BetRecommendation,
  timezone = 'America/Bogota',
  rank?: number,
  quantScore?: number,
  useOddsApi: boolean = false,
  marketWeight: number = 1.0 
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
  const rankTitle = rank ? `🏀 <b>TOP #${rank}  NBA </b>` : `🟢 <b> NBA </b>`;
  const scoreLine = quantScore !== undefined ? `• Score Cuantitativo: <b>${quantScore}</b> (Peso Mercado: x${marketWeight})\n` : '';
  
  const sourceLabel = useOddsApi ? 'The Odds API (Multicasa)' : 'ESPN (Consenso)';

  return `${rankTitle}

🏀 <b>Partido:</b> ${awayName} @ ${homeName}
⏰ <b>🇨🇴 Hora Colombia:</b> ${timeInfo.dateLabelCol}, ${timeInfo.startTimeCol} (⏳ ${timeInfo.countdownText})
🎯 <b>Mercado:</b> ${bet.marketLabel}
📌 <b>Selección:</b> <code>${bet.selection}</code>

📡 <b>Fuente de Cuotas:</b> ${sourceLabel}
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

// 👇 AQUÍ OCURRE LA MAGIA DEL META-APRENDIZAJE
export function selectTopPicksFromPool(
  recommendations: BetRecommendation[],
  historicalBets: any[],
  limit = 2
): Array<{ rank: number; bet: BetRecommendation; quantScore: number; marketWeight: number }> {
  if (!recommendations || recommendations.length === 0) return [];

  // 1. Calcular estadísticas históricas por mercado
  const marketStats: Record<string, { wins: number; losses: number; pnl: number; wagered: number }> = {};
  
  for (const bet of historicalBets) {
    const mType = bet.marketType;
    if (!marketStats[mType]) marketStats[mType] = { wins: 0, losses: 0, pnl: 0, wagered: 0 };
    
    const stake = Number(bet.actualStake || bet.suggestedStake) || 10;
    marketStats[mType].wagered += stake;

    if (bet.resultStatus === 'WIN') {
      marketStats[mType].wins++;
      marketStats[mType].pnl += stake * (bet.bookOdds - 1);
    } else if (bet.resultStatus === 'LOSS') {
      marketStats[mType].losses++;
      marketStats[mType].pnl -= stake;
    }
  }

  // 2. Función para asignar el peso según el rendimiento
  const getMarketWeight = (marketType: string): number => {
    const stats = marketStats[marketType];
    if (!stats || (stats.wins + stats.losses) < 5) return 1.0; // Si hay menos de 5 partidos, es neutral

    const total = stats.wins + stats.losses;
    const winRate = stats.wins / total;
    const roi = stats.wagered > 0 ? stats.pnl / stats.wagered : 0;

    if (roi > 0.10 && winRate > 0.55) return 1.5; // 🔥 Mercado Caliente
    if (roi < -0.05 || winRate < 0.45) return 0.5; // 🧊 Mercado Frío
    return 1.0; // ⚖️ Mercado Neutral
  };

  // 3. Calcular el nuevo QuantScore aplicando el peso
  const scored = recommendations.map((bet) => {
    const marketWeight = getMarketWeight(bet.marketType);
    const sharpBonus = bet.sharpSignal?.isSharpAction ? 4.0 : bet.sharpSignal?.isTrapLine ? -6.0 : 0;
    const confNorm = (bet.confidenceScore || 75) * 0.25;
    
    const baseScore = 
      bet.modelProb * 0.55 +
      bet.edge * 2.2 +
      bet.evPct * 0.4 +
      confNorm +
      sharpBonus;

    // Multiplicamos el score base por el peso del mercado
    const quantScore = Number(
      Math.min(99.5, Math.max(25.0, baseScore * marketWeight)).toFixed(1)
    );
    
    return { bet, quantScore, marketWeight };
  });

  scored.sort((a, b) => b.quantScore - a.quantScore);
  
  const selectedFive: Array<{ bet: BetRecommendation; quantScore: number; marketWeight: number }> = [];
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
    quantScore: item.quantScore,
    marketWeight: item.marketWeight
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

      const currentMin = Number(minuteStr);
      const targetMin = Number(tMin);

      if (tHour === hourStr && currentMin >= targetMin && currentMin <= (targetMin + 10)) {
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

    if (effectiveSlotKey) dispatchedSlots.add(effectiveSlotKey);

    // 👇 LEEMOS LA MEMORIA DE UPSTASH ANTES DE BUSCAR PARTIDOS
    const historicalBets = await getSettledBetsFromUptash(100); 
    console.log(`🧠 Memoria cargada: ${historicalBets.length} apuestas pasadas analizadas.`);

    const { data: scoreboard } = await espnClient.getScoreboard(undefined, false);
    const injuriesMap = await espnClient.getInjuries();

    const allInjuries: any[] = [];
    for (const [teamAbbrev, injs] of Object.entries(injuriesMap)) {
      for (const inj of injs) allInjuries.push({ ...inj, team: teamAbbrev });
    }

    const events = scoreboard.events || espnClient.generateFallbackScoreboard().events || [];
    
    const bankrollAmount = cfg.bankroll || 12.5;
    const bankroll = { currentBankroll: bankrollAmount, initialBankroll: bankrollAmount };

    const allPreRecs: BetRecommendation[] = [];
    const allActiveRecs: BetRecommendation[] = [];
    let evaluatedGamesCount = 0;

    for (const event of events) {
      const rawState = event.status?.type?.state || 'pre';
      const isCompleted = event.status?.type?.completed || rawState === 'post' || rawState === 'final';
      if (isCompleted) continue;

      const period = event.status?.period || 0;
      if (rawState === 'in' && period >= 3) {
        continue; 
      }

      const comp = event.competitions?.[0];
      const homeComp = comp?.competitors?.find((c: any) => c.homeAway === 'home');
      const awayComp = comp?.competitors?.find((c: any) => c.homeAway === 'away');
      const homeAbbrev = homeComp?.team?.abbreviation || 'NBA';
      const awayAbbrev = awayComp?.team?.abbreviation || 'NBA';

      const matchInjuries = allInjuries.filter((i) => i.team === homeAbbrev || i.team === awayAbbrev);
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

    const activeFilters = cfg.filters;
    const effectiveMinEdge = typeof activeFilters?.minEdge === 'number' ? activeFilters.minEdge : (cfg.minEdge || 1.5);

    const filterFn = (b: BetRecommendation) => {
      const timeInfo = getColombiaGameTimeInfo(b.gameDate, b.status, b.gameId, b.period, b.clock);
      if (timeInfo.dateLabelCol !== 'Hoy') return false;

      if (b.status === 'in' && b.period && b.period >= 3) {
        return false;
      }

      // 👇 FIX: FILTRO EXCLUSIVO PARA TELEGRAM (SOLO MERCADOS 100% EVALUABLES) 👇
      const safeTelegramMarkets = ['MONEYLINE', 'SPREAD', 'TOTAL', 'TEAM_TOTAL'];
      if (!safeTelegramMarkets.includes(b.marketType)) {
        return false;
      }
      // 👆 FIN DEL FILTRO EXCLUSIVO 👆

      if (activeFilters?.mode === 'HIGH_PROB') {
        if (typeof activeFilters?.minProb === 'number' && b.modelProb < activeFilters.minProb) return false;
      } else {
        if (b.edge < effectiveMinEdge) return false;
        if (b.evPct <= 0) return false;
      }
      if (typeof activeFilters?.minOdds === 'number' && b.bookOdds < activeFilters.minOdds) return false;
      if (typeof activeFilters?.maxOdds === 'number' && b.bookOdds > activeFilters.maxOdds) return false;
      if (Array.isArray(activeFilters?.selectedMarkets) && activeFilters.selectedMarkets.length > 0) {
        if (!activeFilters.selectedMarkets.includes(b.marketType)) return false;
      }
      if (typeof activeFilters?.minConfidence === 'number') {
        const normalizedConf = b.confidenceScore <= 10 ? b.confidenceScore * 10 : b.confidenceScore;
        const targetMinConf = activeFilters.minConfidence <= 10 ? activeFilters.minConfidence * 10 : activeFilters.minConfidence;
        if (normalizedConf < targetMinConf) return false;
      }
      if (activeFilters?.onlyInjuryGames) {
        const injs = b.injuries && b.injuries.length > 0 ? b.injuries : b.factors?.keyInjuries || [];
        const hasOutOrGtd = injs.some((i) => i.status === 'Out' || i.status === 'GTD' || i.status === 'Day-To-Day');
        if (!hasOutOrGtd) return false;
      }
      if (activeFilters?.onlySharpMoney && !b.sharpSignal?.isSharpAction) return false;
      if (activeFilters?.preferredBookmaker && activeFilters.preferredBookmaker !== 'ALL') {
        const prefKey = activeFilters.preferredBookmaker.toLowerCase() as keyof NonNullable<BetRecommendation['bookmakers']>;
        const prefOdds = b.bookmakers ? (b.bookmakers[prefKey] as number | undefined) : undefined;
        const isBestOrCompetitive = b.bookmakers?.bestBook === activeFilters.preferredBookmaker || (typeof prefOdds === 'number' && prefOdds >= b.bookOdds);
        if (!isBestOrCompetitive) return false;
      }
      return true;
    };

    const filteredPool = candidatePool.filter(filterFn);

    // Guardado masivo de TODOS los mercados en Upstash (Aquí guarda TODOS para el Top Mercados, sin importar el filtro de Telegram)
    if (candidatePool.length > 0) {
      const betsToSave: BetAuditLog[] = candidatePool.map(bet => ({
        id: `${bet.gameId}-${bet.marketType}-${bet.selection.replace(/[^a-zA-Z0-9]/g, '')}`,
        gameId: bet.gameId,
        gameDate: bet.gameDate,
        match: `${bet.awayTeam?.name || 'Away'} @ ${bet.homeTeam?.name || 'Home'}`,
        marketType: bet.marketType,
        marketLabel: bet.marketLabel,
        selection: bet.selection,
        bookOdds: bet.bookOdds,
        modelProb: bet.modelProb,
        impliedProb: bet.bookImpliedProb || 50, 
        edge: bet.edge,
        suggestedStake: bet.suggestedStake,
        actualStake: bet.suggestedStake, 
        resultStatus: 'PENDING',
        closingOdds: bet.bookOdds,
        clvPct: 0,
        pnl: 0,
        simulated: true,
        timestamp: new Date().toISOString()
      }));

      await savePendingBetsToUptash(betsToSave);
    }

    // 👇 LE PASAMOS LA MEMORIA AL SELECTOR Y LE PEDIMOS LOS 2 MEJORES
    const topPicksToSend = selectTopPicksFromPool(filteredPool, historicalBets, 2);

    if (topPicksToSend.length === 0) {
      await sendTelegramMessage(cfg.telegramBotToken, cfg.telegramChatId, `ℹ️ <b>NBA Quant Analytics (${matchedSlot || currentLocalTime})</b>\n\nNo se detectaron propuestas para los partidos de HOY que superen tus filtros actuales.`);
      return { executed: true, reason: 'No hay propuestas.', scheduledHours: timesList, currentLocalTime, gamesEvaluated: evaluatedGamesCount, picksCount: 0, sentCount: 1, picksSent: [] };
    }

    const picksSent: string[] = [];
    let sentCount = 0;

    const hasOddsApi = Boolean(process.env.ODDS_API_KEY && process.env.ODDS_API_KEY.trim().length > 5);

    for (const item of topPicksToSend) {
      // Le pasamos el marketWeight a la función de formato para que lo muestre en Telegram
      const text = formatPickForTelegram(item.bet, cfg.timezone, item.rank, item.quantScore, hasOddsApi, item.marketWeight);
      
      const result = await sendTelegramMessage(cfg.telegramBotToken, cfg.telegramChatId, text);
      
      if (result.ok) {
        sentCount++;
        picksSent.push(`Top #${item.rank} (${item.bet.marketLabel}): ${item.bet.selection} (+${item.bet.edge}% Edge, Peso: x${item.marketWeight})`);

        // 👇 PASO 2: GUARDAR HISTORIAL DE TELEGRAM EN UPSTASH
        try {
          const redis = getRedisClient();
          if (redis) {
            const newRecord = {
              id: `${item.bet.gameId}-${item.bet.marketType}-${item.bet.selection.replace(/[^a-zA-Z0-9]/g, '')}`,
              matchName: `${item.bet.awayTeam?.name || 'Away'} @ ${item.bet.homeTeam?.name || 'Home'}`,
              selectionName: item.bet.selection,
              odds: item.bet.bookOdds,
              sentAt: new Date().toISOString(),
              status: 'pendiente'
            };
            
            // Leemos el historial actual para no sobreescribir los anteriores
            const existingHistory = (await redis.get<any[]>('telegram_history')) || [];
            
            // Evitamos duplicados
            if (!existingHistory.some((h: any) => h.id === newRecord.id)) {
              existingHistory.push(newRecord);
              await redis.set('telegram_history', existingHistory);
            }
          }
        } catch (historyErr) {
          console.error('❌ Error guardando historial de Telegram:', historyErr);
        }
        // 👆 FIN DEL GUARDADO DE HISTORIAL
      }
      await new Promise((res) => setTimeout(res, 350));
    }

    return { executed: true, scheduledHours: timesList, currentLocalTime, gamesEvaluated: evaluatedGamesCount, picksCount: topPicksToSend.length, sentCount, picksSent };
  } finally {
    isRunningTelegramCheck = false;
  }
}
