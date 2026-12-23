#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  runAutomatedTelegramCheck,
  sendTelegramMessage,
  DEFAULT_TELEGRAM_CONFIG,
  TelegramAlertConfig,
  setActiveTelegramConfig,
  fetchNotificationConfigFromUptash
} from '../server/telegramNotificationService.ts';
import { espnClient } from '../server/espnClient.ts';
import { autoLearningEngine } from '../server/autoLearningEngine.ts';
import { calibrationEngine } from '../server/calibrationEngine.ts';
import {
  getPendingBetsFromUptash,
  overwritePendingBetsToUptash,
  getSettledTelegramHistoryFromUptash,
  getTelegramHistoryFromUptash,
  saveTelegramHistoryToUptash,
  getQualifiedCalibrationBetsFromUptash,
  getModelCalibrationFromUptash,
  saveModelCalibrationToUptash
} from '../server/uptashService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseEspnAmericanOdds(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const num =
    typeof val === 'number'
      ? val
      : typeof val === 'string'
      ? parseFloat(val.trim().toUpperCase() === 'EVEN' ? '100' : val.trim())
      : NaN;
  if (isNaN(num) || num === 0) return null;
  return num > 0 ? Number((num / 100 + 1).toFixed(2)) : Number((100 / Math.abs(num) + 1).toFixed(2));
}

function matchesTeamStrict(
  selection: string,
  team?: { abbreviation?: string; name?: string; displayName?: string }
): boolean {
  if (!selection || !team) return false;
  const sel = selection.toLowerCase();
  const displayName = (team.displayName || '').toLowerCase().trim();
  const name = (team.name || '').toLowerCase().trim();
  const abbrev = (team.abbreviation || '').toLowerCase().trim();

  if (displayName && sel.includes(displayName)) return true;
  if (name && name.length >= 4 && sel.includes(name)) return true;
  if (abbrev && abbrev.length >= 2) {
    const escaped = abbrev.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    if (re.test(selection)) return true;
  }
  return false;
}

function extractClosingOddsFromEspnEvent(gameEvent: any, marketType: string, selection: string): number | null {
  const oddsObj = gameEvent?.competitions?.[0]?.odds?.[0];
  if (!oddsObj) return null;
  const homeComp = gameEvent.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === 'home');
  const awayComp = gameEvent.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === 'away');
  const sel = (selection || '').toLowerCase();
  const matchHome = matchesTeamStrict(selection, homeComp?.team) || sel.includes('(local)');
  const matchAway = matchesTeamStrict(selection, awayComp?.team) || sel.includes('(visitante)');
  const isHome = matchHome && !matchAway ? true : matchAway && !matchHome ? false : null;

  if (marketType === 'MONEYLINE') {
    if (isHome === null) return null;
    return (
      parseEspnAmericanOdds(isHome ? oddsObj?.moneyline?.home?.close?.odds : oddsObj?.moneyline?.away?.close?.odds) ||
      (isHome ? oddsObj?.homeTeamOdds?.decimalOdds : oddsObj?.awayTeamOdds?.decimalOdds) ||
      null
    );
  }
  if (marketType === 'SPREAD') {
    if (isHome === null) return null;
    return parseEspnAmericanOdds(isHome ? oddsObj?.pointSpread?.home?.close?.odds : oddsObj?.pointSpread?.away?.close?.odds);
  }
  if (marketType === 'TOTAL') {
    const isOver = sel.includes('más') || sel.includes('over') || sel.includes('>');
    const isUnder = sel.includes('menos') || sel.includes('under') || sel.includes('<');
    if (isOver === isUnder) return null;
    return parseEspnAmericanOdds(isOver ? oddsObj?.total?.over?.close?.odds : oddsObj?.total?.under?.close?.odds);
  }
  return null;
}

// Sincroniza y liquida el historial exclusivo de Telegram en la nube
async function syncTelegramHistory(evaluatedBets: any[], allEvents: any[] = []): Promise<number> {
  try {
    const telegramHistory = await getTelegramHistoryFromUptash();
    if (!telegramHistory || telegramHistory.length === 0) return 0;

    let newlySettled = 0;
    const updatedHistory = telegramHistory.map((hist) => {
      if (hist.status !== 'pendiente') return hist;

      const matchedBet = evaluatedBets.find((bet) => {
        if (bet.resultStatus !== 'WIN' && bet.resultStatus !== 'LOSS') return false;
        if (bet.id === hist.id) return true;

        const histMatchStr = (hist.matchName || '').toLowerCase();
        const histSelStr = (hist.selectionName || '').toLowerCase();
        const betMatchStr = (bet.match || '').toLowerCase();
        const betSelStr = (bet.selection || '').toLowerCase();
        const matchIncludes = (a: string, b: string) => Boolean(a && b && (a.includes(b) || b.includes(a)));

        return matchIncludes(histMatchStr, betMatchStr) && matchIncludes(histSelStr, betSelStr);
      });

      if (matchedBet) {
        newlySettled++;
        const isWin = matchedBet.resultStatus === 'WIN';
        const stake = Number(hist.suggestedStake || matchedBet.actualStake || matchedBet.suggestedStake) || 10;
        const pnl = isWin ? Number((stake * (hist.odds - 1)).toFixed(2)) : -stake;
        const closingOdds = Number(matchedBet.closingOdds || hist.closingOdds) || undefined;
        const clvPct = closingOdds && closingOdds > 1 ? Number(((hist.odds / closingOdds - 1) * 100).toFixed(2)) : undefined;

        return {
          ...hist,
          status: isWin ? 'ganado' : 'perdido',
          pnl,
          ...(closingOdds ? { closingOdds, clvPct } : {}),
          actualScore: matchedBet.actualScore || hist.actualScore,
          settledAt: new Date().toISOString()
        };
      }

      // Respaldo directo contra ESPN por gameId o nombre completo del partido si ya rotó fuera de nba:pending_bets
      if (allEvents.length > 0) {
        const gameEvent = allEvents.find((e: any) => {
          if (hist.gameId && String(e.id) === String(hist.gameId)) return true;
          const comp = e.competitions?.[0];
          const homeCompTeam = comp?.competitors?.find((c: any) => c.homeAway === 'home')?.team;
          const awayCompTeam = comp?.competitors?.find((c: any) => c.homeAway === 'away')?.team;
          const homeFull = (homeCompTeam?.displayName || homeCompTeam?.name || '').toLowerCase();
          const awayFull = (awayCompTeam?.displayName || awayCompTeam?.name || '').toLowerCase();
          const mName = (hist.matchName || '').toLowerCase();
          return Boolean(homeFull && awayFull && mName.includes(homeFull) && mName.includes(awayFull));
        });

        const isFinal = Boolean(
          gameEvent && (gameEvent.status?.type?.state === 'post' || gameEvent.status?.type?.completed)
        );
        if (gameEvent && isFinal) {
          const homeComp = gameEvent.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === 'home');
          const awayComp = gameEvent.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === 'away');
          const homeScore = Number(homeComp?.score || 0);
          const awayScore = Number(awayComp?.score || 0);

          if (homeScore > 0 || awayScore > 0) {
            const inferredMarket =
              hist.marketType || (typeof hist.id === 'string' ? hist.id.split('-')[1] : undefined) || 'MONEYLINE';
            const evalResult = autoLearningEngine.evaluatePredictionOutcome(
              {
                gameId: String(gameEvent.id),
                marketType: inferredMarket,
                selection: hist.selectionName,
                line: typeof hist.line === 'number' ? hist.line : undefined,
                homeTeam: {
                  abbrev: homeComp?.team?.abbreviation,
                  name: homeComp?.team?.name,
                  displayName: homeComp?.team?.displayName
                },
                awayTeam: {
                  abbrev: awayComp?.team?.abbreviation,
                  name: awayComp?.team?.name,
                  displayName: awayComp?.team?.displayName
                },
                bookOdds: hist.odds
              } as any,
              homeScore,
              awayScore
            );

            if (evalResult.status === 'WIN' || evalResult.status === 'LOSS') {
              newlySettled++;
              const isWin = evalResult.status === 'WIN';
              const stake = Number(hist.suggestedStake) || 10;
              const pnl = isWin ? Number((stake * (hist.odds - 1)).toFixed(2)) : -stake;
              const closingOdds =
                extractClosingOddsFromEspnEvent(gameEvent, inferredMarket, hist.selectionName) ||
                (typeof hist.closingOdds === 'number' && hist.closingOdds > 1 ? hist.closingOdds : undefined);
              const clvPct = closingOdds && closingOdds > 1 ? Number(((hist.odds / closingOdds - 1) * 100).toFixed(2)) : undefined;

              return {
                ...hist,
                status: isWin ? 'ganado' : 'perdido',
                pnl,
                ...(closingOdds ? { closingOdds, clvPct } : {}),
                actualScore: evalResult.scoreDetail,
                settledAt: new Date().toISOString()
              };
            }
          }
        }
      }

      return hist;
    });

    if (newlySettled > 0) {
      await saveTelegramHistoryToUptash(updatedHistory);
      console.log(`💾 Historial de Telegram auto-evaluado (${newlySettled} picks actualizados en Upstash).`);
    } else {
      console.log('⏳ No hay mensajes de Telegram pendientes de evaluar (o aún no han terminado).');
    }
    return newlySettled;
  } catch (err) {
    console.error('❌ Error sincronizando historial de Telegram:', err);
    return 0;
  }
}

// Auto-liquidación de tablero web + telegram_history + recalibración persistida con evidencia real
async function autoSettlePendingBets(forceCalibrationCheck = false) {
  console.log('🔄 Revisando apuestas pendientes en la nube para auto-liquidación...');
  try {
    const [pendingBets, telegramHistory] = await Promise.all([
      getPendingBetsFromUptash(),
      getTelegramHistoryFromUptash()
    ]);

    const hasPendingTelegram = telegramHistory.some((h) => h?.status === 'pendiente');
    if (pendingBets.length === 0 && !hasPendingTelegram) {
      console.log('✅ No hay apuestas pendientes en Upstash ni en Telegram.');
      if (forceCalibrationCheck) {
        const qualifiedBets = await getQualifiedCalibrationBetsFromUptash();
        if (qualifiedBets.length > 0) {
          const calState = calibrationEngine.recalibrate(qualifiedBets);
          await saveModelCalibrationToUptash(calState);
        }
      }
      return;
    }

    console.log(`📦 Encontradas ${pendingBets.length} apuestas en Upstash.`);

    const { data: scoreboard } = await espnClient.getScoreboard(undefined, true, true);
    const recentEvents = await espnClient.getRecentFinishedEvents(7);
    const allEvents = [...(scoreboard.events || []), ...(recentEvents || [])];

    console.log(`🏀 ESPN devolvió ${allEvents.length} partidos (hoy + últimos 7 días) para evaluar.`);

    let settledCount = 0;
    const updatedBets = [];

    for (const bet of pendingBets) {
      if (bet.resultStatus !== 'PENDING') {
        updatedBets.push(bet);
        continue;
      }

      const gameEvent = allEvents.find((e: any) => String(e.id) === String(bet.gameId));
      if (!gameEvent) {
        updatedBets.push(bet);
        continue;
      }

      const isFinal = gameEvent.status?.type?.state === 'post' || gameEvent.status?.type?.completed;
      if (!isFinal) {
        updatedBets.push(bet);
        continue;
      }

      const homeComp = gameEvent.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === 'home');
      const awayComp = gameEvent.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === 'away');
      const homeScore = Number(homeComp?.score || 0);
      const awayScore = Number(awayComp?.score || 0);

      if (homeScore === 0 && awayScore === 0) {
        updatedBets.push(bet);
        continue;
      }

      try {
        const mockRec: any = {
          ...bet,
          line: typeof bet.line === 'number' ? bet.line : undefined,
          homeTeam: {
            abbrev: homeComp?.team?.abbreviation,
            name: homeComp?.team?.name,
            displayName: homeComp?.team?.displayName
          },
          awayTeam: {
            abbrev: awayComp?.team?.abbreviation,
            name: awayComp?.team?.name,
            displayName: awayComp?.team?.displayName
          }
        };

        const evalResult = autoLearningEngine.evaluatePredictionOutcome(mockRec, homeScore, awayScore);

        if (evalResult.status === 'PENDING') {
          updatedBets.push(bet);
          continue;
        }

        bet.resultStatus = evalResult.status;
        bet.actualScore = evalResult.scoreDetail;

        const stake = bet.actualStake || bet.suggestedStake || 0;
        bet.pnl =
          evalResult.status === 'WIN'
            ? Number((stake * (bet.bookOdds - 1)).toFixed(2))
            : evalResult.status === 'LOSS'
            ? -stake
            : 0;

        const realClosing =
          extractClosingOddsFromEspnEvent(gameEvent, bet.marketType, bet.selection) ||
          (typeof bet.closingOdds === 'number' && bet.closingOdds > 1 ? bet.closingOdds : undefined);
        if (realClosing && realClosing > 1) {
          bet.closingOdds = realClosing;
          bet.clvPct = Number(((bet.bookOdds / realClosing - 1) * 100).toFixed(2));
        }

        updatedBets.push(bet);
        settledCount++;
        console.log(`✅ Liquidada: [${bet.marketType}] ${bet.selection} ➔ ${evalResult.status} (${evalResult.scoreDetail})`);
      } catch (err) {
        console.error(`❌ Error evaluando la apuesta ${bet.selection}:`, err);
        updatedBets.push(bet);
      }
    }

    if (settledCount > 0) {
      await overwritePendingBetsToUptash(updatedBets);
      console.log(`💾 ${settledCount} apuestas liquidadas y actualizadas en Upstash.`);
    } else {
      console.log('⏳ Ninguna apuesta pendiente del tablero ha finalizado todavía.');
    }

    const telegramSettled = await syncTelegramHistory(updatedBets, allEvents);

    if (settledCount > 0 || telegramSettled > 0 || forceCalibrationCheck) {
      const qualifiedBets = await getQualifiedCalibrationBetsFromUptash();
      const calState = calibrationEngine.recalibrate(qualifiedBets);
      await saveModelCalibrationToUptash(calState);
      console.log(
        `📐 Calibración guardada (${calState.version}): ${calState.sampleSize} muestras reales calificadas | Modelo BS=${calState.brierScore} vs Mercado BS=${calState.marketBrierScore ?? 'N/A'} | activa=${Boolean(calState.calibrated)}`
      );
    }
  } catch (error) {
    console.error('❌ Error general en auto-liquidación:', error);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const isForce = args.includes('--force');
  const isTest = args.includes('--test');

  console.log('----------------------------------------------------');
  console.log('🤖 NBA Runner Iniciado');
  console.log(`⏰ Ejecución: ${new Date().toISOString()}`);
  console.log('----------------------------------------------------');

  let fileConfig: Partial<TelegramAlertConfig> = {};
  const configPath = path.resolve(__dirname, '../notifications-config.json');
  try {
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf-8');
      fileConfig = JSON.parse(raw);
    }
  } catch (e) {}

  let cloudConfig: Partial<TelegramAlertConfig> | null = null;
  try {
    cloudConfig = await fetchNotificationConfigFromUptash();
    if (cloudConfig && cloudConfig.times) {
      console.log(`☁️ Horarios sincronizados desde Upstash: ${cloudConfig.times.join(', ')} (${cloudConfig.timezone || 'America/Bogota'})`);
    } else {
      console.log('⚠️ ADVERTENCIA: No se pudo leer la configuración de Upstash o está vacía. Usando configuración por defecto.');
    }
  } catch (e) {
    console.log('⚠️ ERROR: Fallo al conectar con Upstash. Usando configuración por defecto.');
  }

  const envTimes = process.env.NOTIFICATION_TIMES
    ? process.env.NOTIFICATION_TIMES.split(',').map((t) => t.trim())
    : undefined;

  const mergedConfig: TelegramAlertConfig = {
    ...DEFAULT_TELEGRAM_CONFIG,
    ...fileConfig,
    ...(cloudConfig || {}),
    telegramBotToken:
      cloudConfig?.telegramBotToken ||
      process.env.TELEGRAM_BOT_TOKEN ||
      fileConfig.telegramBotToken ||
      DEFAULT_TELEGRAM_CONFIG.telegramBotToken,
    telegramChatId:
      cloudConfig?.telegramChatId ||
      process.env.TELEGRAM_CHAT_ID ||
      fileConfig.telegramChatId ||
      DEFAULT_TELEGRAM_CONFIG.telegramChatId,
    times:
      cloudConfig?.times ||
      envTimes ||
      fileConfig.times ||
      DEFAULT_TELEGRAM_CONFIG.times,
    timezone:
      cloudConfig?.timezone ||
      process.env.NOTIFICATION_TIMEZONE ||
      fileConfig.timezone ||
      DEFAULT_TELEGRAM_CONFIG.timezone,
    minEdge:
      cloudConfig?.minEdge ||
      Number(process.env.NOTIFICATION_MIN_EDGE) ||
      fileConfig.minEdge ||
      DEFAULT_TELEGRAM_CONFIG.minEdge,
    filters: cloudConfig?.filters || fileConfig.filters || DEFAULT_TELEGRAM_CONFIG.filters,
    bankroll: cloudConfig?.bankroll || fileConfig.bankroll || DEFAULT_TELEGRAM_CONFIG.bankroll,

    enabled:
      cloudConfig?.enabled !== undefined
        ? cloudConfig.enabled
        : fileConfig.enabled !== undefined
        ? fileConfig.enabled
        : true
  };

  espnClient.setOddsApiKey('');

  setActiveTelegramConfig(mergedConfig);

  if (isTest) {
    console.log('🧪 Modo prueba: Enviando mensaje de prueba a Telegram...');
    const res = await sendTelegramMessage(
      mergedConfig.telegramBotToken,
      mergedConfig.telegramChatId,
      `🧪 <b>Prueba de Conexión NBA Quant Analytics</b>\n\nEl despertador en la nube y la integración con Telegram funcionan a la perfección.\n\n⏰ Horarios activos: ${mergedConfig.times.join(', ')} (${mergedConfig.timezone})`
    );
    if (res.ok) {
      console.log('✅ Mensaje de prueba enviado con éxito a Telegram (Message ID:', res.messageId, ')');
      process.exit(0);
    } else {
      console.error('❌ Error al enviar mensaje de prueba:', res.error);
      process.exit(1);
    }
  }

  if (!mergedConfig.enabled && !isForce) {
    console.log('⏸️ Las notificaciones automáticas están desactivadas en la configuración.');
    process.exit(0);
  }

  // Hidratar estado de calibración persistido antes de liquidar o generar picks
  const savedCalibration = await getModelCalibrationFromUptash();
  if (savedCalibration) {
    calibrationEngine.hydrateState(savedCalibration);
  }

  // 1️⃣ PRIMERO: Auto-liquidamos partidos finalizados, sincronizamos Telegram y actualizamos calibración
  await autoSettlePendingBets(!savedCalibration);

  // Memoria exclusiva de Telegram para ajuste suave por segmento (sin límite)
  const telegramMemory = await getSettledTelegramHistoryFromUptash();
  console.log(`🧠 Memoria Telegram cargada: ${telegramMemory.length} picks liquidados disponibles para pesos por segmento.`);

  // 2️⃣ SEGUNDO: Configurar The Odds API (solo se consumirá si coincide la hora programada o --force)
  if (process.env.ODDS_API_KEY) {
    espnClient.setOddsApiKey(process.env.ODDS_API_KEY);
  }

  const result = await runAutomatedTelegramCheck({
    force: isForce,
    config: mergedConfig
  });

  if (!result.executed) {
    console.log(`⏱️ [Filtro Inteligente de Cuota] ${result.reason}`);
    console.log('🛑 Apagando en < 1 segundo sin consumir peticiones.');
    process.exit(0);
  }

  console.log(`✅ [Despertador] Verificación completada para hora ${result.currentLocalTime}.`);
  console.log(`📊 Partidos analizados: ${result.gamesEvaluated}`);
  console.log(`🟢 Picks en APOSTAR encontrados: ${result.picksCount}`);
  console.log(`📨 Picks enviados individualmente a Telegram: ${result.sentCount}`);

  if (result.picksSent.length > 0) {
    result.picksSent.forEach((p, idx) => {
      console.log(`   ${idx + 1}. ${p}`);
    });
  }

  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Error inesperado en el runner de alertas:', err);
  process.exit(1);
});
