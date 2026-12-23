import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { espnClient } from './server/espnClient.ts';
import { generateAllMarketRecommendations, optimizeCorrelatedParlay } from './server/predictionEngine.ts';
import { calibrationEngine } from './server/calibrationEngine.ts';
import { auditManager } from './server/auditAndBankroll.ts';
import { runBacktestSimulation } from './server/backtestEngine.ts';
import { autoLearningEngine } from './server/autoLearningEngine.ts';
import {
  getActiveTelegramConfig,
  setActiveTelegramConfig,
  sendTelegramMessage,
  runAutomatedTelegramCheck,
  fetchNotificationConfigFromUptash,
  TelegramAlertConfig
} from './server/telegramNotificationService.ts';
import {
  getActiveUptashConfig,
  saveUptashConfig,
  pingUptash,
  getUserDataFromUptash,
  saveUserDataToUptash,
  getAllUsersFromUptash,
  saveNotificationConfigToUptash,
  migrateAccountsToUptash,
  getModelCalibrationFromUptash,
  saveModelCalibrationToUptash,
  getQualifiedCalibrationBetsFromUptash
} from './server/uptashService.ts';
import fs from 'fs';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load persisted notification config on startup if available
try {
  const configPath = path.resolve(__dirname, 'notifications-config.json');
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw);
    setActiveTelegramConfig(parsed);
  }
} catch (e) {}

// Also sync from Uptash Redis on boot
fetchNotificationConfigFromUptash()
  .then((cloudCfg) => {
    if (cloudCfg && cloudCfg.times) {
      setActiveTelegramConfig(cloudCfg);
    }
  })
  .catch(() => {});

getModelCalibrationFromUptash()
  .then((savedCal) => {
    if (savedCal) {
      calibrationEngine.hydrateState(savedCal);
    }
  })
  .catch(() => {});

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());

// In-memory store for alert configuration
let alertSettings = {
  minEdgeTrigger: 5.0,
  minProbTrigger: 65.0,
  notifyOnFinal: true,
  browserNotifications: true,
  webhookUrl: '',
  emailAlert: ''
};

function mapEventToGameSummary(event: any, matchInjuries: any[]) {
  const comp = event.competitions?.[0];
  const homeComp = comp?.competitors?.find((c: any) => c.homeAway === 'home');
  const awayComp = comp?.competitors?.find((c: any) => c.homeAway === 'away');
  const homeAbbrev = homeComp?.team?.abbreviation || 'NBA';
  const awayAbbrev = awayComp?.team?.abbreviation || 'NBA';

  const rawState = event.status?.type?.state || 'pre';
  const normalizedStatus =
    rawState === 'in'
      ? 'in'
      : rawState === 'post' || rawState === 'final' || event.status?.type?.completed
      ? 'final'
      : 'pre';

  return {
    id: event.id,
    date: event.date,
    time: event.status?.type?.detail || event.status?.type?.description || 'Hoy',
    venue: comp?.venue?.fullName || 'NBA Arena',
    status: normalizedStatus,
    statusDetail: event.status?.type?.detail || event.status?.type?.shortDetail || 'Programado',
    period: event.status?.period,
    clock: event.status?.displayClock,
    homeTeam: {
      id: homeComp?.team?.id || '1',
      name: homeComp?.team?.name || homeAbbrev,
      displayName: homeComp?.team?.displayName || homeAbbrev,
      abbrev: homeAbbrev,
      score: homeComp?.score ? Number(homeComp.score) : 0,
      record: homeComp?.records?.[0]?.summary || '0-0',
      logo: homeComp?.team?.logo || `https://a.espncdn.com/i/teamlogos/nba/500/${homeAbbrev.toLowerCase()}.png`
    },
    awayTeam: {
      id: awayComp?.team?.id || '2',
      name: awayComp?.team?.name || awayAbbrev,
      displayName: awayComp?.team?.displayName || awayAbbrev,
      abbrev: awayAbbrev,
      score: awayComp?.score ? Number(awayComp.score) : 0,
      record: awayComp?.records?.[0]?.summary || '0-0',
      logo: awayComp?.team?.logo || `https://a.espncdn.com/i/teamlogos/nba/500/${awayAbbrev.toLowerCase()}.png`
    },
    oddsConsensus: comp?.odds?.[0]
      ? {
          details: comp.odds[0].details || undefined,
          overUnder: typeof comp.odds[0].overUnder === 'number' ? comp.odds[0].overUnder : undefined,
          spread: typeof comp.odds[0].spread === 'number' ? comp.odds[0].spread : undefined,
          provider: comp.odds[0].provider?.name || 'ESPN Consensus'
        }
      : undefined,
    injuries: matchInjuries
  };
}

// API Route: Main NBA Overview (Scoreboard + Odds + All Market Recommendations)
app.get('/api/nba/overview', async (req, res) => {
  try {
    const dateParam = req.query.date as string | undefined;
    const forceRefresh = req.query.refresh === 'true';
    const queryOddsKey = req.query.oddsApiKey as string | undefined;
    if (queryOddsKey !== undefined) {
      espnClient.setOddsApiKey(queryOddsKey);
    }
    const [scoreboardResult, injuriesMap, recentFinishedEvents] = await Promise.all([
      espnClient.getScoreboard(dateParam, forceRefresh),
      espnClient.getInjuries(),
      espnClient.getRecentFinishedEvents()
    ]);
    const { data: scoreboard, source, cached } = scoreboardResult;

    // Flatten injuries into list
    const allInjuries: any[] = [];
    for (const [teamAbbrev, injs] of Object.entries(injuriesMap)) {
      for (const inj of injs) {
        allInjuries.push({
          ...inj,
          team: teamAbbrev
        });
      }
    }

    const events = scoreboard.events || [];
    const effectiveSource = source;
    const bankroll = auditManager.getBankroll();
    const queryBankroll = Number(req.query.bankroll);
    const activeBankroll = !isNaN(queryBankroll) && queryBankroll > 0 ? queryBankroll : bankroll.currentBankroll;
    const allRecommendations: any[] = [];
    const gamesList: any[] = [];
    const seenEventIds = new Set<string>();

    for (const event of events) {
      if (event?.id) seenEventIds.add(event.id);
      const comp = event.competitions?.[0];
      const homeComp = comp?.competitors?.find((c: any) => c.homeAway === 'home');
      const awayComp = comp?.competitors?.find((c: any) => c.homeAway === 'away');

      const homeAbbrev = homeComp?.team?.abbreviation || 'NBA';
      const awayAbbrev = awayComp?.team?.abbreviation || 'NBA';

      const matchInjuries = allInjuries.filter(
        (i) => i.team === homeAbbrev || i.team === awayAbbrev
      );

      // Generate all market bets (Moneyline, Spreads, Totals, Team Totals, Halves, Player Props, Team Props)
      const recs = generateAllMarketRecommendations(event, matchInjuries, activeBankroll);
      allRecommendations.push(...recs);
      gamesList.push(mapEventToGameSummary(event, matchInjuries));
    }

    // Sort gamesList so LIVE ('in') games are always shown first
    gamesList.sort((a, b) => {
      const order = (s: string) => (s === 'in' ? 0 : s === 'pre' ? 1 : 2);
      return order(a.status) - order(b.status);
    });

    // Include any recently finished games (e.g. from last night / after midnight ET rollover) ONLY for settling existing PENDING user bets
    const extraFinishedGames: any[] = [];
    const settlementRecs = [...allRecommendations];
    for (const finEv of recentFinishedEvents || []) {
      if (!finEv?.id || seenEventIds.has(finEv.id)) continue;
      seenEventIds.add(finEv.id);
      const comp = finEv.competitions?.[0];
      const homeComp = comp?.competitors?.find((c: any) => c.homeAway === 'home');
      const awayComp = comp?.competitors?.find((c: any) => c.homeAway === 'away');
      const homeAbbrev = homeComp?.team?.abbreviation || 'NBA';
      const awayAbbrev = awayComp?.team?.abbreviation || 'NBA';
      const matchInjuries = allInjuries.filter(
        (i) => i.team === homeAbbrev || i.team === awayAbbrev
      );
      const recs = generateAllMarketRecommendations(finEv, matchInjuries, activeBankroll);
      settlementRecs.push(...recs);
      extraFinishedGames.push(mapEventToGameSummary(finEv, matchInjuries));
    }

    // 1. Automatic Learning & Settlement: Check if any matches on the active board have completed
    // Evaluates outcomes (WIN / LOSS), settles bets, and recalibrates Platt scaling weights
    const learningResult = autoLearningEngine.processFinishedGames(gamesList, settlementRecs, extraFinishedGames);
    if (learningResult.recalibrated) {
      saveModelCalibrationToUptash(calibrationEngine.getState()).catch(() => {});
    }

    const modelState = calibrationEngine.getState();
    const marketPerformance = auditManager.getMarketPerformance();
    const clvSummary = auditManager.getClvSummary();
    const currentBankroll = auditManager.getBankroll();

    res.json({
      success: true,
      source: effectiveSource,
      cached,
      lastUpdated: espnClient.lastSuccessfulFetch,
      games: gamesList,
      recommendations: allRecommendations,
      modelState,
      bankroll: currentBankroll,
      marketPerformance,
      clvSummary,
      auditLogs: auditManager.getAuditLogs(),
      learningResult
    });
  } catch (error: any) {
    console.error('Error in /api/nba/overview:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Background Worker (Every 2 Minutes): Polls API, detects finished games, evaluates predictions with boolean/math logic, computes CLV, and updates Historial, Bankroll & Top Mercados
async function runBackgroundVerificationWorker() {
  try {
    const [scoreboardResult, injuriesMap, recentFinishedEvents] = await Promise.all([
      espnClient.getScoreboard(undefined, true),
      espnClient.getInjuries(),
      espnClient.getRecentFinishedEvents()
    ]);
    const { data: scoreboard } = scoreboardResult;
    const allInjuries: any[] = [];
    for (const [teamAbbrev, injs] of Object.entries(injuriesMap)) {
      for (const inj of injs) {
        allInjuries.push({ ...inj, team: teamAbbrev });
      }
    }

    const boardEvents = scoreboard.events || [];
    if (boardEvents.length === 0 && (!recentFinishedEvents || recentFinishedEvents.length === 0)) return;

    const bankroll = auditManager.getBankroll();
    const allRecommendations: any[] = [];
    const gamesList: any[] = [];
    const extraFinishedGames: any[] = [];
    const seenIds = new Set<string>();

    for (const event of boardEvents) {
      if (!event?.id || seenIds.has(event.id)) continue;
      seenIds.add(event.id);
      const comp = event.competitions?.[0];
      const homeComp = comp?.competitors?.find((c: any) => c.homeAway === 'home');
      const awayComp = comp?.competitors?.find((c: any) => c.homeAway === 'away');
      const homeAbbrev = homeComp?.team?.abbreviation || 'NBA';
      const awayAbbrev = awayComp?.team?.abbreviation || 'NBA';

      const matchInjuries = allInjuries.filter(
        (i) => i.team === homeAbbrev || i.team === awayAbbrev
      );

      const recs = generateAllMarketRecommendations(event, matchInjuries, bankroll.currentBankroll);
      allRecommendations.push(...recs);
      gamesList.push(mapEventToGameSummary(event, matchInjuries));
    }

    for (const finEv of recentFinishedEvents || []) {
      if (!finEv?.id || seenIds.has(finEv.id)) continue;
      seenIds.add(finEv.id);
      const comp = finEv.competitions?.[0];
      const homeComp = comp?.competitors?.find((c: any) => c.homeAway === 'home');
      const awayComp = comp?.competitors?.find((c: any) => c.homeAway === 'away');
      const homeAbbrev = homeComp?.team?.abbreviation || 'NBA';
      const awayAbbrev = awayComp?.team?.abbreviation || 'NBA';
      const matchInjuries = allInjuries.filter(
        (i) => i.team === homeAbbrev || i.team === awayAbbrev
      );
      const recs = generateAllMarketRecommendations(finEv, matchInjuries, bankroll.currentBankroll);
      allRecommendations.push(...recs);
      extraFinishedGames.push(mapEventToGameSummary(finEv, matchInjuries));
    }

    const bgLearning = autoLearningEngine.processFinishedGames(gamesList, allRecommendations, extraFinishedGames);
    if (bgLearning.recalibrated) {
      saveModelCalibrationToUptash(calibrationEngine.getState()).catch(() => {});
    }
  } catch (err) {
    console.warn('[Background Worker] Error checking finished games:', err);
  }
}

const TWO_MINUTES_MS = 2 * 60 * 1000;
setInterval(runBackgroundVerificationWorker, TWO_MINUTES_MS);

// API Route: Pure Quantitative Factor Breakdown (Enhanced with Idea 1, 2, 3)
app.post('/api/model/factors', (req, res) => {
  try {
    const { bet } = req.body;
    if (!bet) {
      return res.status(400).json({ success: false, error: 'Missing bet data' });
    }

    const pace = bet.factors?.paceProjected || 99.0;
    const homeRest = bet.factors?.homeRestDays ?? 1;
    const awayRest = bet.factors?.awayRestDays ?? 1;
    const homeB2B = bet.factors?.homeB2B;
    const awayB2B = bet.factors?.awayB2B;
    const injuryShift = bet.factors?.injuryShiftPts || 0;
    const l5NetHome = bet.factors?.homeL5NetRating ? `${bet.factors.homeL5NetRating > 0 ? '+' : ''}${bet.factors.homeL5NetRating}` : '0';
    const l5NetAway = bet.factors?.awayL5NetRating ? `${bet.factors.awayL5NetRating > 0 ? '+' : ''}${bet.factors.awayL5NetRating}` : '0';
    const fatigueAdv = bet.factors?.fatigueAdvantagePts || 0;
    const bestBook = bet.bookmakers?.bestBook || 'Consenso';
    const bestOdds = bet.bookmakers?.bestOdds || bet.bookOdds;
    const extraEv = bet.bookmakers?.extraEvPct || 0;
    const b = bet.bookOdds - 1;
    const p = bet.modelProb / 100;
    const q = 1 - p;
    const edgeDecimal = p * b - q;
    const rawKelly = b > 0 && edgeDecimal > 0 ? edgeDecimal / b : 0;
    const fractionalKelly = Number((Math.min(0.03, Math.max(0, rawKelly * 0.25)) * 100).toFixed(2));

    const mathematicalBreakdown = {
      summary: `Edge (+EV) cuantificado en +${bet.edge}%: Fórmula unificada Edge = (Probabilidad Real × (Cuota - 1)) - (1 - Probabilidad Real) con Probabilidad Real de ${bet.modelProb}% y Cuota ${bet.bookOdds} (${bestBook}).`,
      edgeRationale: `Ajuste dinámico L5/L10: Local NetRtg (${l5NetHome}) vs Visitante (${l5NetAway}). Ritmo proyectado a ${pace} posesiones/48m con impacto de descanso/fatiga de ${fatigueAdv > 0 ? `+${fatigueAdv}` : fatigueAdv} pts y ajuste de bajas de ${injuryShift > 0 ? `+${injuryShift}` : injuryShift} pts.`,
      riskRating: bet.edge >= 6.0 ? 'Bajo' : bet.edge >= 3.0 ? 'Medio' : 'Alto',
      matchupKey: `Mejor cuota disponible en misma línea: ${bestBook} @ ${bestOdds}${extraEv ? ` (EV ${extraEv > 0 ? '+' : ''}${extraEv}%)` : ''}.`,
      tacticalInsight: `Criterio de Kelly (25% fraccional, tope máx 3%): $f^* = \\min(3\\%, \\frac{b \\cdot p - q}{b} \\times 0.25) = ${fractionalKelly}\\%$ del bankroll actual ($${bet.suggestedStake}).`
    };

    res.json({ success: true, analysis: mathematicalBreakdown });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// API Route: IDEA 4 - Correlated Parlay Optimizer
app.post('/api/parlay/optimize', (req, res) => {
  try {
    const { bets } = req.body;
    if (!bets || !Array.isArray(bets)) {
      return res.status(400).json({ success: false, error: 'bets array is required' });
    }
    const bankroll = auditManager.getBankroll();
    const parlay = optimizeCorrelatedParlay(bets, bankroll.currentBankroll);
    res.json({ success: true, parlay });
  } catch (error: any) {
    console.error('Error optimizing parlay:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// API Route: Bankroll Management
app.get('/api/bankroll', (req, res) => {
  res.json({ success: true, bankroll: auditManager.getBankroll() });
});

app.post('/api/bankroll/config', (req, res) => {
  const { initial, isPaperTrading } = req.body;
  const updated = auditManager.setBankrollConfig(Number(initial) || 1000, isPaperTrading);
  res.json({ success: true, bankroll: updated });
});

app.post('/api/bankroll/reset', (req, res) => {
  const updated = auditManager.resetBankroll();
  res.json({ success: true, bankroll: updated });
});

app.post('/api/bankroll/bet', (req, res) => {
  const { bet } = req.body;
  if (!bet) return res.status(400).json({ error: 'Missing bet' });
  const placed = auditManager.placePaperBet(bet);
  res.json({ success: true, placed, bankroll: auditManager.getBankroll() });
});

// API Route: Post-Game Verification & Audit
app.get('/api/audit', (req, res) => {
  res.json({
    success: true,
    logs: auditManager.getAuditLogs(),
    marketPerformance: auditManager.getMarketPerformance(),
    clvSummary: auditManager.getClvSummary()
  });
});

app.post('/api/audit/settle', (req, res) => {
  const { betId, resultStatus, actualScore, closingOdds } = req.body;
  const settled = auditManager.settleBet(betId, resultStatus, actualScore, closingOdds);
  res.json({
    success: true,
    settled,
    bankroll: auditManager.getBankroll(),
    marketPerformance: auditManager.getMarketPerformance()
  });
});

app.post('/api/audit/reset', async (req, res) => {
  const gameIds: string[] = Array.isArray(req.body?.gameIds) ? req.body.gameIds : [];
  try {
    const { data: sb } = await espnClient.getScoreboard();
    for (const ev of sb?.events || []) {
      const state = ev?.status?.type?.state;
      const isFinal = state === 'post' || state === 'final' || Boolean(ev?.status?.type?.completed);
      if (isFinal && ev?.id && !gameIds.includes(ev.id)) {
        gameIds.push(ev.id);
      }
    }
  } catch (e) {}
  autoLearningEngine.markAllCurrentGamesSettled(gameIds);
  const result = auditManager.resetAuditHistory();
  res.json({
    success: true,
    logs: result.logs,
    bankroll: result.bankroll,
    marketPerformance: auditManager.getMarketPerformance(),
    clvSummary: auditManager.getClvSummary()
  });
});

// API Route: Self-Calibration Engine Recalibration Trigger
app.post('/api/calibration/recalibrate', async (req, res) => {
  const cloudQualified = await getQualifiedCalibrationBetsFromUptash();
  const localLogs = auditManager.getAuditLogs();
  const seenIds = new Set(cloudQualified.map((b) => b.id));
  const combined = [...cloudQualified, ...localLogs.filter((l) => !seenIds.has(l.id))];
  const newState = calibrationEngine.recalibrate(combined);
  await saveModelCalibrationToUptash(newState);
  res.json({ success: true, modelState: newState });
});

// API Route: Simulate Match Conclusions to demonstrate real-time auto-learning & model adaptation
app.post('/api/learning/simulate', async (req, res) => {
  try {
    const { data: scoreboard } = await espnClient.getScoreboard();
    const events = scoreboard.events || [];
    const bankroll = auditManager.getBankroll();
    const allRecs: any[] = [];
    const gamesList: any[] = [];

    for (const event of events) {
      const recs = generateAllMarketRecommendations(event, [], bankroll.currentBankroll);
      allRecs.push(...recs);
      gamesList.push(mapEventToGameSummary(event, []));
    }

    const learningResult = autoLearningEngine.processFinishedGames(gamesList, allRecs);
    res.json({
      success: true,
      learningResult,
      modelState: calibrationEngine.getState(),
      bankroll: auditManager.getBankroll(),
      auditLogs: auditManager.getAuditLogs(),
      marketPerformance: auditManager.getMarketPerformance()
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// API Route: Get Auto-Learning Logs
app.get('/api/learning/logs', (req, res) => {
  res.json({
    success: true,
    logs: autoLearningEngine.autoLearningLogs,
    modelState: calibrationEngine.getState()
  });
});

// API Route: Historical Backtesting Engine (strictly real settled history)
app.post('/api/backtest', async (req, res) => {
  try {
    const cloudQualified = await getQualifiedCalibrationBetsFromUptash();
    const localLogs = auditManager.getAuditLogs();
    const seenIds = new Set(cloudQualified.map((b) => b.id));
    const realHistory = [...cloudQualified, ...localLogs.filter((l) => !seenIds.has(l.id))];
    const result = runBacktestSimulation({ ...(req.body || {}), realHistory });
    res.json({ success: true, result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// API Route: Alert configuration
app.get('/api/alerts', (req, res) => {
  res.json({ success: true, alerts: alertSettings });
});

app.post('/api/alerts', (req, res) => {
  alertSettings = { ...alertSettings, ...req.body };
  res.json({ success: true, alerts: alertSettings });
});

app.post('/api/alerts/test', (req, res) => {
  res.json({
    success: true,
    message: `Notificación enviada: Se simuló disparo de alerta para apuesta con Edge > ${alertSettings.minEdgeTrigger}%`
  });
});

// API Routes: Automated Telegram & Cloud Notification Schedule
app.get('/api/notifications/config', (req, res) => {
  res.json({ success: true, config: getActiveTelegramConfig() });
});

app.post('/api/notifications/config', async (req, res) => {
  try {
    const updated = setActiveTelegramConfig(req.body || {});
    // 1. Persist to notifications-config.json for runner script access
    try {
      const configPath = path.resolve(__dirname, 'notifications-config.json');
      fs.writeFileSync(configPath, JSON.stringify(updated, null, 2), 'utf-8');
    } catch (e) {}

    // 2. Also save to Uptash Redis in background
    try {
      await saveNotificationConfigToUptash(updated);
    } catch (e) {}

    res.json({ success: true, config: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// API Routes: Uptash Serverless Redis Integration & Migration
// -------------------------------------------------------------
app.get('/api/uptash/status', async (req, res) => {
  try {
    const config = getActiveUptashConfig();
    const hasConfig = Boolean(config.url && config.token);
    if (!hasConfig) {
      return res.json({
        configured: false,
        connected: false,
        usersCount: 0,
        message: 'Uptash Redis no está configurado aún.'
      });
    }

    const ping = await pingUptash();
    const users = await getAllUsersFromUptash();

    res.json({
      configured: true,
      connected: ping.ok,
      latencyMs: ping.latencyMs,
      url: config.url.replace(/^https?:\/\//, '').split('.')[0] + '...',
      usersCount: users.length,
      users,
      error: ping.error
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/uptash/config', async (req, res) => {
  try {
    const { url, token } = req.body || {};
    if (!url || !token) {
      return res.status(400).json({ ok: false, error: 'Se requiere UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN' });
    }

    saveUptashConfig(url, token);
    const ping = await pingUptash();

    if (!ping.ok) {
      return res.status(400).json({ ok: false, error: `Conexión fallida: ${ping.error}` });
    }

    res.json({
      ok: true,
      latencyMs: ping.latencyMs,
      message: '¡Conexión exitosa con Uptash Redis!'
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/uptash/users', async (req, res) => {
  try {
    const users = await getAllUsersFromUptash();
    res.json({ success: true, users });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/uptash/user/:email', async (req, res) => {
  try {
    const email = req.params.email;
    const data = await getUserDataFromUptash(email);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/uptash/user/:email', async (req, res) => {
  try {
    const email = req.params.email;
    const ok = await saveUserDataToUptash(email, req.body || {});
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/uptash/migrate', async (req, res) => {
  try {
    const accounts = Array.isArray(req.body?.accounts) ? req.body.accounts : [];
    const result = await migrateAccountsToUptash(accounts);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/notifications/test-telegram', async (req, res) => {
  const { botToken, chatId, times, timezone } = req.body || {};
  const cfg = getActiveTelegramConfig();
  const token = (botToken || cfg.telegramBotToken || '').trim();
  const chat = (chatId || cfg.telegramChatId || '').trim();
  const tz = timezone || cfg.timezone || 'America/Bogota';
  const hours = Array.isArray(times) ? times.join(', ') : (cfg.times || []).join(', ');

  const text = `🧪 <b>Prueba de Conexión — NBA Quant Analytics</b>\n\n` +
    `✅ ¡El Bot de Telegram está conectado y activo!\n\n` +
    `⏰ <b>Horarios programados:</b> ${hours} (${tz})\n` +
    `🤖 <b>Despertador en la nube (GitHub Actions):</b> Activo cada hora con filtro inteligente de cuota.\n` +
    `🟢 Los picks con valor (+EV) se enviarán individualmente con cuotas, probabilidades del modelo y stake Kelly en cada horario programado.`;

  const result = await sendTelegramMessage(token, chat, text);
  if (result.ok) {
    res.json({ success: true, messageId: result.messageId, message: 'Mensaje de prueba enviado exitosamente a tu Telegram' });
  } else {
    res.status(400).json({ success: false, error: result.error });
  }
});

app.post('/api/notifications/run-check', async (req, res) => {
  try {
    const force = req.query.force === 'true' || req.body?.force === true;
    const slotKey = typeof req.body?.slotKey === 'string' ? req.body.slotKey : undefined;
    const result = await runAutomatedTelegramCheck({ force, slotKey, config: req.body?.config });
    res.json({ success: true, result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// API Route: The Odds API Configuration & Live Test
app.get('/api/odds-api/status', (req, res) => {
  res.json({ success: true, status: espnClient.getOddsApiStatus() });
});

app.post('/api/odds-api/config', async (req, res) => {
  const { apiKey } = req.body || {};
  const cleanKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  espnClient.setOddsApiKey(cleanKey);
  if (cleanKey) {
    const testResult = await espnClient.testAndFetchOddsApi(cleanKey, true);
    return res.json({
      success: true,
      status: espnClient.getOddsApiStatus(),
      testResult
    });
  }
  res.json({
    success: true,
    status: espnClient.getOddsApiStatus()
  });
});

app.post('/api/odds-api/test', async (req, res) => {
  const { apiKey } = req.body || {};
  const cleanKey = typeof apiKey === 'string' ? apiKey.trim() : espnClient.getOddsApiKey();
  const result = await espnClient.testAndFetchOddsApi(cleanKey, true);
  res.json({
    success: true,
    ok: result.ok,
    gamesCount: result.gamesCount,
    remainingRequests: result.remainingRequests,
    usedRequests: result.usedRequests,
    error: result.error
  });
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    activeSource: espnClient.activeSource,
    model: calibrationEngine.getState().version,
    timestamp: new Date().toISOString()
  });
});

// Development vs Production serving
async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[CourtEdge Server] Running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[CourtEdge] Startup failure:', err);
});
