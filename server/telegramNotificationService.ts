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

export function getActiveTelegramConfig(): TelegramAlertConfig {
  return activeTelegramConfig;
}

export function setActiveTelegramConfig(config: Partial<TelegramAlertConfig>): TelegramAlertConfig {
  activeTelegramConfig = {
    ...activeTelegramConfig,
    ...config,
    updatedAt: new Date().toISOString()
  };
  return activeTelegramConfig;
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
 * Formats a 🟢 APOSTAR recommendation into a rich Telegram HTML card with all details
 */
export function formatPickForTelegram(bet: BetRecommendation, timezone = 'America/Bogota'): string {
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

  return `🟢 <b>APUESTA RECOMENDADA NBA (+EV)</b>

🏀 <b>Partido:</b> ${awayName} @ ${homeName}
⏰ <b>Horario local:</b> ${timeInfo.dateLabelCol}, ${timeInfo.startTimeCol} (🇨🇴 En ${timeInfo.countdownText})
🎯 <b>Mercado:</b> ${bet.marketLabel}
📌 <b>Selección:</b> <code>${bet.selection}</code>

📊 <b>Cuota de Valor:</b> ${bestOdds.toFixed(2)} (${bestBook})
📈 <b>Probabilidad Real Modelo:</b> ${bet.modelProb.toFixed(1)}% (Implícita Casa: ${bet.bookImpliedProb.toFixed(1)}%)
💎 <b>Edge (+EV):</b> +${bet.edge.toFixed(2)}%

💰 <b>Dimensionamiento Kelly (25% Fraccional, tope 3%):</b>
• Stake sugerido: <b>${stakeCOP}</b> / <b>${stakeUSD}</b> (${kellyPct}% del Bankroll)

🔍 <b>Factores Cuantitativos Clave:</b>
• Ritmo proyectado: ${paceProjected} posesiones/48m
${restNote}• Confianza matemática: ${bet.confidenceScore || 75}/100
${sharpNote}`;
}

/**
 * Checks if the current local time matches the scheduled notification hours
 * (Smart quota filter: exits in 1 second if not scheduled time)
 */
export function isCurrentHourScheduled(
  scheduledTimes: string[],
  timeZone = 'America/Bogota'
): { isMatch: boolean; currentLocalTime: string; currentHour: string } {
  try {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    const parts = formatter.formatToParts(now);
    const hourStr = parts.find((p) => p.type === 'hour')?.value || '00';
    const minuteStr = parts.find((p) => p.type === 'minute')?.value || '00';
    const currentLocalTime = `${hourStr}:${minuteStr}`;
    const currentHourOnly = `${hourStr}:00`;

    // A match occurs if:
    // 1. Any scheduled time has the same hour (e.g., scheduled "10:00" matches "10:00" to "10:59")
    // or exact minute within +/- 15 mins
    const isMatch = scheduledTimes.some((t) => {
      const clean = t.trim();
      const [tHour] = clean.split(':');
      if (tHour && tHour.padStart(2, '0') === hourStr) {
        return true;
      }
      return clean === currentLocalTime;
    });

    return {
      isMatch,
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

/**
 * Core Automated Notification Pipeline:
 * 1. Checks smart quota filter
 * 2. Fetches scoreboard and upcoming pre-match games
 * 3. Identifies picks in 🟢 APOSTAR (+EV >= 1.5%)
 * 4. Sends each pick individually to Telegram
 */
export async function runAutomatedTelegramCheck(options?: {
  force?: boolean;
  config?: Partial<TelegramAlertConfig>;
}): Promise<{
  executed: boolean;
  reason?: string;
  scheduledHours: string[];
  currentLocalTime: string;
  gamesEvaluated: number;
  picksCount: number;
  sentCount: number;
  picksSent: string[];
}> {
  const cfg = {
    ...activeTelegramConfig,
    ...(options?.config || {})
  };

  const timesList = (Array.isArray(cfg.times) ? cfg.times : String(cfg.times).split(','))
    .map((t) => t.trim())
    .filter(Boolean);

  const { isMatch, currentLocalTime, currentHour } = isCurrentHourScheduled(
    timesList,
    cfg.timezone || 'America/Bogota'
  );

  // 3. FILTRO INTELIGENTE DE CUOTA:
  // Si no es la hora programada y no se forzó manualmente, se apaga en 1 segundo sin gastar peticiones a la API
  if (!options?.force && !isMatch) {
    return {
      executed: false,
      reason: `Filtro inteligente de cuota: La hora actual (${currentLocalTime} en ${cfg.timezone}) no coincide con los horarios programados (${timesList.join(', ')}). Se apaga inmediatamente sin gastar peticiones.`,
      scheduledHours: timesList,
      currentLocalTime,
      gamesEvaluated: 0,
      picksCount: 0,
      sentCount: 0,
      picksSent: []
    };
  }

  // 4. ANÁLISIS DE PARTIDOS QUE AÚN NO HAN COMENZADO (status === 'pre')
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
  let evaluatedGamesCount = 0;

  for (const event of events) {
    const rawState = event.status?.type?.state || 'pre';
    const isCompleted = event.status?.type?.completed;
    // Solo partidos que AÚN NO HAN COMENZADO
    if (rawState !== 'pre' || isCompleted) {
      continue;
    }

    evaluatedGamesCount++;
    const comp = event.competitions?.[0];
    const homeComp = comp?.competitors?.find((c: any) => c.homeAway === 'home');
    const awayComp = comp?.competitors?.find((c: any) => c.homeAway === 'away');
    const homeAbbrev = homeComp?.team?.abbreviation || 'NBA';
    const awayAbbrev = awayComp?.team?.abbreviation || 'NBA';

    const matchInjuries = allInjuries.filter(
      (i) => i.team === homeAbbrev || i.team === awayAbbrev
    );

    const recs = generateAllMarketRecommendations(event, matchInjuries, bankroll.currentBankroll);
    allPreRecs.push(...recs);
  }

  // Filtrar exclusivamente picks en 🟢 APOSTAR (+EV con Edge >= minEdge) respetando los ajustes globales de la app
  const activeFilters = cfg.filters;
  const effectiveMinEdge = typeof activeFilters?.minEdge === 'number'
    ? activeFilters.minEdge
    : (cfg.minEdge || 1.5);

  const apostarPicks = allPreRecs.filter((b) => {
    // 1. Debe ser apuesta con valor matemático positivo
    if (!b.isPositiveValue || b.evPct <= 0) return false;

    // 2. Filtro de Edge mínimo (prioriza el filtro global de la app si está configurado)
    if (b.edge < effectiveMinEdge) return false;

    // 3. Filtro de Probabilidad mínima
    if (typeof activeFilters?.minProb === 'number' && b.modelProb < activeFilters.minProb) {
      return false;
    }

    // 4. Rango de cuotas (minOdds / maxOdds)
    if (typeof activeFilters?.minOdds === 'number' && b.bookOdds < activeFilters.minOdds) {
      return false;
    }
    if (typeof activeFilters?.maxOdds === 'number' && b.bookOdds > activeFilters.maxOdds) {
      return false;
    }

    // 5. Mercados seleccionados
    if (Array.isArray(activeFilters?.selectedMarkets) && activeFilters.selectedMarkets.length > 0) {
      if (!activeFilters.selectedMarkets.includes(b.marketType)) {
        return false;
      }
    }

    // 6. Equipos incluidos
    if (Array.isArray(activeFilters?.includedTeams) && activeFilters.includedTeams.length > 0) {
      const home = b.homeTeam?.abbrev;
      const away = b.awayTeam?.abbrev;
      if (!activeFilters.includedTeams.includes(home) && !activeFilters.includedTeams.includes(away)) {
        return false;
      }
    }

    // 7. Equipos excluidos
    if (Array.isArray(activeFilters?.excludedTeams) && activeFilters.excludedTeams.length > 0) {
      const home = b.homeTeam?.abbrev;
      const away = b.awayTeam?.abbrev;
      if (activeFilters.excludedTeams.includes(home) || activeFilters.excludedTeams.includes(away)) {
        return false;
      }
    }

    // 8. Confianza mínima
    if (typeof activeFilters?.minConfidence === 'number' && (b.confidenceScore || 0) < activeFilters.minConfidence) {
      return false;
    }

    // 9. Solo partidos con bajas/lesiones
    if (activeFilters?.onlyInjuryGames && (!b.injuries || b.injuries.length === 0)) {
      return false;
    }

    // 10. Solo flujo de dinero Sharp
    if (activeFilters?.onlySharpMoney && !b.sharpSignal?.isSharpAction) {
      return false;
    }

    // 11. Casa de apuestas preferida
    if (activeFilters?.preferredBookmaker && activeFilters.preferredBookmaker !== 'ALL') {
      if (b.bookmakers?.bestBook !== activeFilters.preferredBookmaker) {
        return false;
      }
    }

    return true;
  });

  // Ordenar por mayor Edge (+EV)
  apostarPicks.sort((a, b) => b.edge - a.edge);

  // Si no hay picks en 🟢 APOSTAR
  if (apostarPicks.length === 0) {
    if (options?.force) {
      await sendTelegramMessage(
        cfg.telegramBotToken,
        cfg.telegramChatId,
        `ℹ️ <b>NBA Quant Analytics — Verificación de Horario (${currentLocalTime})</b>\n\nNo se detectaron apuestas en 🟢 APOSTAR con Edge ≥ +${effectiveMinEdge}% en los partidos programados que aún no comienzan.`
      );
    }
    return {
      executed: true,
      reason: 'No hay partidos pre-juego con señal 🟢 APOSTAR en este momento.',
      scheduledHours: timesList,
      currentLocalTime,
      gamesEvaluated: evaluatedGamesCount,
      picksCount: 0,
      sentCount: 0,
      picksSent: []
    };
  }

  // 4. ENVÍO DIRECTO A TELEGRAM: Enviar todos los picks individualmente con todos los detalles
  const picksSent: string[] = [];
  let sentCount = 0;

  // Header brief if multiple picks
  if (apostarPicks.length > 1) {
    await sendTelegramMessage(
      cfg.telegramBotToken,
      cfg.telegramChatId,
      `🚨 <b>ALERTA QUANTITATIVA NBA — ${apostarPicks.length} PICKS EN 🟢 APOSTAR</b>\n\n⏰ Horario programado: <b>${currentLocalTime}</b> (${cfg.timezone})\n🎯 Se encontraron <b>${apostarPicks.length}</b> propuestas de alto valor matemático (+EV). A continuación se envían individualmente:`
    );
  }

  for (const pick of apostarPicks) {
    const text = formatPickForTelegram(pick, cfg.timezone);
    const result = await sendTelegramMessage(cfg.telegramBotToken, cfg.telegramChatId, text);
    if (result.ok) {
      sentCount++;
      picksSent.push(`${pick.marketLabel}: ${pick.selection} (+${pick.edge}% Edge)`);
    }
    // Breve pausa entre mensajes para respetar los límites de Telegram API (30 msg/sec)
    await new Promise((res) => setTimeout(res, 350));
  }

  return {
    executed: true,
    scheduledHours: timesList,
    currentLocalTime,
    gamesEvaluated: evaluatedGamesCount,
    picksCount: apostarPicks.length,
    sentCount,
    picksSent
  };
}
