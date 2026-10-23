import { espnClient } from '../../server/espnClient.ts';
import {
  generateAllMarketRecommendations,
  optimizeCorrelatedParlay
} from '../../server/predictionEngine.ts';
import { calibrationEngine } from '../../server/calibrationEngine.ts';
import { auditManager } from '../../server/auditAndBankroll.ts';
import { autoLearningEngine } from '../../server/autoLearningEngine.ts';
import { runBacktestSimulation } from '../../server/backtestEngine.ts';
import {
  BankrollState,
  BetAuditLog,
  BetRecommendation,
  MarketType,
  ModelCalibrationState
} from '../types/index.ts';

const ALL_MARKET_TYPES: MarketType[] = [
  'MONEYLINE',
  'SPREAD',
  'TOTAL',
  'TEAM_TOTAL',
  'QUARTERS_HALVES',
  'PLAYER_PROPS',
  'TEAM_PROPS'
];

/**
 * Recalculates suggested Kelly stakes and unified Edge for all recommendations whenever the active bankroll changes
 * (e.g., when set to $50.000 COP / $12.50 USD or $100.000 COP / $25 USD), ensuring every view and modal displays coherent stakes
 * with a strict 3% maximum bankroll safety cap and unified Edge = (Probabilidad Real * (Cuota - 1)) - (1 - Probabilidad Real).
 */
export function recalculateRecommendationsForBankroll(
  recommendations: BetRecommendation[],
  currentBankroll: number
): BetRecommendation[] {
  const safeBankroll = currentBankroll > 0 ? currentBankroll : 12.5;
  return recommendations.map((r) => {
    const b = r.bookOdds - 1;
    let cleanProb = r.modelProb;
    let p = cleanProb / 100;
    let q = 1 - p;
    let edgeDecimal = p * b - q;
    let unifiedEdgePct = Number((edgeDecimal * 100).toFixed(2));

    // Límite de Cordura (Sanity Check): tope estricto <= 10.0%
    if (unifiedEdgePct > 10.0) {
      const maxProb = ((1 + 9.8 / 100) / r.bookOdds) * 100;
      cleanProb = Number(Math.min(84.0, Math.max(18.0, Math.floor(maxProb * 10) / 10)).toFixed(1));
      p = cleanProb / 100;
      q = 1 - p;
      edgeDecimal = p * b - q;
      unifiedEdgePct = Number((edgeDecimal * 100).toFixed(2));
    }

    const rawKelly = b > 0 && edgeDecimal > 0 ? edgeDecimal / b : 0;
    // 25% fractional Kelly with strict 3% (0.03) maximum bankroll safety cap
    const quarterKelly = Math.min(0.03, Math.max(0, Number((rawKelly * 0.25).toFixed(4))));
    const kellyStakePct = Number((quarterKelly * 100).toFixed(2));
    const suggestedStake = Number((safeBankroll * quarterKelly).toFixed(4));

    return {
      ...r,
      modelProb: cleanProb,
      edge: unifiedEdgePct,
      evPct: unifiedEdgePct,
      isPositiveValue: unifiedEdgePct >= 1.5,
      kellyStakePct,
      kellyFraction: quarterKelly,
      suggestedStake,
      bookmakers: r.bookmakers
        ? {
            ...r.bookmakers,
            bestOdds: r.bookOdds,
            extraEvPct: unifiedEdgePct
          }
        : r.bookmakers
    };
  });
}

/**
 * Dynamically computes all dashboard metrics (Bankroll, ROI, Historical Accuracy,
 * Market Performance across all 7 markets, and CLV Summary) from the current
 * auditLogs and active recommendations so that every single action updates the UI immediately.
 */
export function computeDynamicMetrics(
  logs: BetAuditLog[],
  recommendations: BetRecommendation[],
  initialBankroll: number,
  isPaperTrading: boolean,
  baseModelState: ModelCalibrationState | null
) {
  const safeInitial = initialBankroll > 0 ? initialBankroll : 1000;

  // 1. Bankroll & Realized PnL from settled bets
  let settledPnL = 0;
  let totalWagered = 0;
  let winningBets = 0;
  let losingBets = 0;

  for (const log of logs) {
    totalWagered += log.actualStake || 0;
    if (log.resultStatus === 'WIN') {
      settledPnL += log.pnl || 0;
      winningBets += 1;
    } else if (log.resultStatus === 'LOSS') {
      settledPnL += log.pnl || 0;
      losingBets += 1;
    }
  }

  const currentBankroll = Number((safeInitial + settledPnL).toFixed(2));
  const peakBankroll = Math.max(safeInitial, currentBankroll);
  const realizedRoiPct =
    totalWagered > 0
      ? Number(((settledPnL / totalWagered) * 100).toFixed(2))
      : 0;

  const dynamicBankroll: BankrollState = {
    initialBankroll: safeInitial,
    currentBankroll,
    peakBankroll,
    currency: 'USD',
    totalBetsPlaced: logs.length,
    winningBets,
    losingBets,
    totalWagered: Number(totalWagered.toFixed(2)),
    netProfit: Number(settledPnL.toFixed(2)),
    roiPct: realizedRoiPct,
    maxDrawdownPct:
      currentBankroll < safeInitial
        ? Number((((safeInitial - currentBankroll) / safeInitial) * 100).toFixed(2))
        : 0,
    isPaperTrading,
    paperDurationDays: 14
  };

  // 2. Market Performance across all 7 markets
  const marketPerformance: Record<
    MarketType,
    { bets: number; wins: number; winRate: number; profit: number; roi: number }
  > = {} as any;

  for (const m of ALL_MARKET_TYPES) {
    const mLogs = logs.filter(
      (l) => l.marketType === m && (l.resultStatus === 'WIN' || l.resultStatus === 'LOSS')
    );
    const bets = mLogs.length;
    const wins = mLogs.filter((l) => l.resultStatus === 'WIN').length;
    const profit = Number(mLogs.reduce((acc, l) => acc + (l.pnl || 0), 0).toFixed(2));
    const staked = mLogs.reduce((acc, l) => acc + (l.actualStake || 0), 0);

    marketPerformance[m] = {
      bets,
      wins,
      winRate: bets > 0 ? Number(((wins / bets) * 100).toFixed(1)) : 0,
      profit,
      roi: staked > 0 ? Number(((profit / staked) * 100).toFixed(1)) : 0
    };
  }

  // 3. Historical Accuracy & Brier Score (0% when history is empty/cleared)
  const settledLogs = logs.filter((l) => l.resultStatus === 'WIN' || l.resultStatus === 'LOSS');
  const totalWins = settledLogs.filter((l) => l.resultStatus === 'WIN').length;
  const overallAccuracyPct =
    settledLogs.length > 0
      ? Number(((totalWins / settledLogs.length) * 100).toFixed(1))
      : 0;

  let brierSum = 0;
  for (const l of settledLogs) {
    const p = Math.min(0.99, Math.max(0.01, (l.modelProb || 55) / 100));
    const o = l.resultStatus === 'WIN' ? 1 : 0;
    brierSum += Math.pow(p - o, 2);
  }
  const brierScore =
    settledLogs.length > 0
      ? Number((brierSum / settledLogs.length).toFixed(4))
      : 0;

  const dynamicModelState: ModelCalibrationState = {
    version: baseModelState?.version || 'v2.5-Quant',
    lastCalibratedAt: baseModelState?.lastCalibratedAt || new Date().toISOString(),
    sampleSize: settledLogs.length,
    brierScore,
    calibrationErrorPct: settledLogs.length > 0 ? (baseModelState?.calibrationErrorPct ?? 1.9) : 0,
    plattIntercept: baseModelState?.plattIntercept || -0.02,
    plattSlope: baseModelState?.plattSlope || 1.04,
    overallAccuracyPct,
    roiSimulatedPct: realizedRoiPct,
    historyPoints: settledLogs.length > 0 ? (baseModelState?.historyPoints || []) : []
  };

  // 4. CLV Summary (0% and 0/0 when history is empty/cleared)
  const clvLogs = logs.filter((l) => l.clvPct !== undefined && l.closingOdds !== undefined);
  const avgClvPct =
    clvLogs.length > 0
      ? Number((clvLogs.reduce((acc, l) => acc + (l.clvPct || 0), 0) / clvLogs.length).toFixed(2))
      : 0;
  const positiveClvCount = clvLogs.filter((l) => (l.clvPct || 0) > 0).length;

  const clvSummary = {
    avgClvPct,
    positiveClvCount: clvLogs.length > 0 ? positiveClvCount : 0,
    totalTracked: clvLogs.length > 0 ? clvLogs.length : 0
  };

  // 5. Value Bets & Projected ROI
  const valueBets = recommendations.filter((r) => r.isPositiveValue || (r.edge >= 1.5 && r.evPct > 0));
  const projectedRoi =
    valueBets.length > 0
      ? Number(
          (
            (valueBets.reduce((acc, r) => acc + r.evPct, 0) / valueBets.length) *
            0.85
          ).toFixed(1)
        )
      : 0;

  return {
    bankroll: dynamicBankroll,
    marketPerformance,
    modelState: dynamicModelState,
    clvSummary,
    totalValueBets: valueBets.length,
    projectedRoi
  };
}

/**
 * Tests and verifies a The Odds API key both on the backend and client-side.
 */
export async function testOddsApiKeyHybrid(apiKey: string): Promise<{
  ok: boolean;
  gamesCount: number;
  remainingRequests: string | null;
  usedRequests: string | null;
  error?: string;
}> {
  const cleanKey = (apiKey || '').trim();
  try {
    const res = await fetch('/api/odds-api/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: cleanKey })
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      if (data && typeof data.ok === 'boolean') {
        return data;
      }
    }
  } catch (e) {
    // Fallback to direct client test
  }

  espnClient.setOddsApiKey(cleanKey);
  const res = await espnClient.testAndFetchOddsApi(cleanKey, true);
  return {
    ok: res.ok,
    gamesCount: res.gamesCount,
    remainingRequests: res.remainingRequests,
    usedRequests: res.usedRequests,
    error: res.error
  };
}

// 👇 1. AGREGAMOS LA VARIABLE DE CACHÉ GLOBAL AQUÍ (Fuera de la función)
let overviewCache: {
  data: any;
  timestamp: number;
  bankroll: number;
} | null = null;

/**
 * Fetches NBA overview data from backend `/api/nba/overview`, or automatically
 * runs the full ESPN + quantitative engine client-side when deployed on Vercel static hosting.
 */
export async function fetchOverviewHybrid(
  currentBankrollAmount: number = 1000,
  forceRefresh = false,
  customOddsApiKey?: string
) {
  let storedOddsKey = customOddsApiKey;
  if (storedOddsKey === undefined && typeof window !== 'undefined') {
    try {
      storedOddsKey = localStorage.getItem('baloncesto_odds_api_key') || '';
    } catch (e) {
      storedOddsKey = '';
    }
  }

  // 👇 2. REVISAMOS EL CACHÉ ANTES DE HACER CUALQUIER PETICIÓN
  const CACHE_MS = 5 * 60 * 1000; // 5 minutos
  const now = Date.now();

  if (
    !forceRefresh &&
    overviewCache &&
    (now - overviewCache.timestamp) < CACHE_MS &&
    overviewCache.bankroll === currentBankrollAmount
  ) {
    return { ...overviewCache.data, cached: true };
  }

  try {
    const params = new URLSearchParams();
    if (forceRefresh) params.set('refresh', 'true');
    if (currentBankrollAmount > 0) params.set('bankroll', String(currentBankrollAmount));
    if (storedOddsKey !== undefined) params.set('oddsApiKey', storedOddsKey);
    const res = await fetch(`/api/nba/overview?${params.toString()}`);
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      if (data && data.success && Array.isArray(data.games) && data.games.length > 0) {
        // 👇 3. GUARDAMOS EN EL CACHÉ SI EL BACKEND RESPONDE BIEN
        overviewCache = { data, timestamp: now, bankroll: currentBankrollAmount };
        return data;
      }
    }
  } catch (e) {
    // Fallback to client-side direct ESPN + quant engine (e.g., on Vercel static deployment)
  }

  if (storedOddsKey !== undefined) {
    espnClient.setOddsApiKey(storedOddsKey);
  }

  // Client-side execution for Vercel static hosting / offline PWA
  const [scoreboardResult, injuriesMap, recentFinishedEvents] = await Promise.all([
    espnClient.getScoreboard(undefined, forceRefresh),
    espnClient.getInjuries(),
    espnClient.getRecentFinishedEvents()
  ]);
  const { data: scoreboard, source, cached } = scoreboardResult;

  const allInjuries: any[] = [];
  for (const [teamAbbrev, injs] of Object.entries(injuriesMap)) {
    for (const inj of injs) {
      allInjuries.push({
        ...inj,
        team: teamAbbrev
      });
    }
  }

  let events = scoreboard.events || [];
  let effectiveSource = source;
  if (!events || events.length === 0) {
    const fallbackPayload = espnClient.generateFallbackScoreboard();
    events = fallbackPayload.events || [];
    effectiveSource = 'FALLBACK';
  }

  const allRecommendations: BetRecommendation[] = [];
  const gamesList: any[] = [];
  const seenEventIds = new Set<string>();

  const buildGameSummary = (event: any, matchInjuries: any[]) => {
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
        logo:
          homeComp?.team?.logo ||
          `https://a.espncdn.com/i/teamlogos/nba/500/${homeAbbrev.toLowerCase()}.png`
      },
      awayTeam: {
        id: awayComp?.team?.id || '2',
        name: awayComp?.team?.name || awayAbbrev,
        displayName: awayComp?.team?.displayName || awayAbbrev,
        abbrev: awayAbbrev,
        score: awayComp?.score ? Number(awayComp.score) : 0,
        record: awayComp?.records?.[0]?.summary || '0-0',
        logo:
          awayComp?.team?.logo ||
          `https://a.espncdn.com/i/teamlogos/nba/500/${awayAbbrev.toLowerCase()}.png`
      },
      oddsConsensus: {
        details: comp?.odds?.[0]?.details || `${homeAbbrev} -3.5`,
        overUnder: comp?.odds?.[0]?.overUnder || 226.5,
        spread: comp?.odds?.[0]?.spread || -3.5,
        provider: comp?.odds?.[0]?.provider?.name || 'ESPN Consensus'
      },
      injuries: matchInjuries
    };
  };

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

    const recs = generateAllMarketRecommendations(event, matchInjuries, currentBankrollAmount);
    allRecommendations.push(...recs);
    gamesList.push(buildGameSummary(event, matchInjuries));
  }

  gamesList.sort((a, b) => {
    const order = (s: string) => (s === 'in' ? 0 : s === 'pre' ? 1 : 2);
    return order(a.status) - order(b.status);
  });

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
    const recs = generateAllMarketRecommendations(finEv, matchInjuries, currentBankrollAmount);
    settlementRecs.push(...recs);
    extraFinishedGames.push(buildGameSummary(finEv, matchInjuries));
  }

  // Respect cleared history for previously finished games while allowing newly finished games to be evaluated
  try {
    if (typeof window !== 'undefined') {
      const ignoredRaw = localStorage.getItem('baloncesto_ignored_game_ids');
      if (ignoredRaw) {
        const ignoredIds = JSON.parse(ignoredRaw);
        if (Array.isArray(ignoredIds) && ignoredIds.length > 0) {
          autoLearningEngine.markAllCurrentGamesSettled(ignoredIds);
        }
      }
    }
  } catch (e) {}

  const learningResult = autoLearningEngine.processFinishedGames(gamesList, settlementRecs, extraFinishedGames);
  const currentLogs = auditManager.getAuditLogs();

  const finalResult = {
    success: true,
    source: effectiveSource,
    cached,
    lastUpdated: espnClient.lastSuccessfulFetch,
    games: gamesList,
    recommendations: allRecommendations,
    modelState: calibrationEngine.getState(),
    bankroll: auditManager.getBankroll(),
    marketPerformance: auditManager.getMarketPerformance(),
    clvSummary: auditManager.getClvSummary(),
    learningResult,
    auditLogs: currentLogs,
    logs: currentLogs
  };

  // 👇 4. GUARDAMOS EN EL CACHÉ EL RESULTADO DEL PLAN B (Frontend)
  overviewCache = { data: finalResult, timestamp: now, bankroll: currentBankrollAmount };

  return finalResult;
}

/**
 * Evaluates all predictions across all 7 markets ONLY for games on the current board that have genuinely finished.
 * Works both via `/api/learning/simulate` and directly in the browser on Vercel.
 */
export async function evaluateAllBoardHybrid(
  games: any[],
  recommendations: BetRecommendation[],
  existingLogs: BetAuditLog[]
): Promise<{ newLogs: BetAuditLog[]; settledCount: number; modelState: ModelCalibrationState }> {
  try {
    const res = await fetch('/api/learning/simulate', { method: 'POST' });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      if (data && data.success && Array.isArray(data.auditLogs)) {
        return {
          newLogs: data.auditLogs,
          settledCount: data.learningResult?.settledCount || 0,
          modelState: data.modelState
        };
      }
    }
  } catch (e) {
    // Fallback to client-side evaluation on Vercel
  }

  const learningResult = autoLearningEngine.processFinishedGames(games, recommendations);
  const updatedLogs = auditManager.getAuditLogs();
  const existingIds = new Set(existingLogs.map((l) => l.id));
  const mergedLogs = [
    ...updatedLogs.filter((l) => !existingIds.has(l.id)),
    ...existingLogs
  ];

  return {
    newLogs: mergedLogs,
    settledCount: learningResult.settledCount || 0,
    modelState: calibrationEngine.getState()
  };
}

export { optimizeCorrelatedParlay, runBacktestSimulation, auditManager, autoLearningEngine };
