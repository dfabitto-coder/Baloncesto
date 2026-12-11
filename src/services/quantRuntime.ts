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

    if (unifiedEdgePct > 10.0) {
      const maxProb = ((1 + 9.8 / 100) / r.bookOdds) * 100;
      cleanProb = Number(Math.min(84.0, Math.max(18.0, Math.floor(maxProb * 10) / 10)).toFixed(1));
      p = cleanProb / 100;
      q = 1 - p;
      edgeDecimal = p * b - q;
      unifiedEdgePct = Number((edgeDecimal * 100).toFixed(2));
    }

    const rawKelly = b > 0 && edgeDecimal > 0 ? edgeDecimal / b : 0;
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

export function computeDynamicMetrics(
  logs: BetAuditLog[],
  recommendations: BetRecommendation[],
  initialBankroll: number,
  baseModelState: ModelCalibrationState | null
) {
  const safeInitial = initialBankroll > 0 ? initialBankroll : 1000;

  let settledPnL = 0;
  let totalWagered = 0;
  let winningBets = 0;
  let losingBets = 0;

  for (const log of logs) {
    const stake = Number(log.actualStake) || 0;
    const odds = Number(log.bookOdds) || 1;
    totalWagered += stake;
    
    if (log.resultStatus === 'WIN') {
      settledPnL += (stake * (odds - 1)); // Calcula la ganancia real
      winningBets += 1;
    } else if (log.resultStatus === 'LOSS') {
      settledPnL -= stake; // Resta la pérdida real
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
    isPaperTrading: false,
    paperDurationDays: 0
  };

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
    
    // 👇 AQUÍ ESTABA EL ÚLTIMO ERROR: Ahora calcula el profit real por mercado
    let realProfit = 0;
    let staked = 0;
    mLogs.forEach(l => {
        const stake = Number(l.actualStake) || 0;
        const odds = Number(l.bookOdds) || 1;
        staked += stake;
        if (l.resultStatus === 'WIN') realProfit += stake * (odds - 1);
        if (l.resultStatus === 'LOSS') realProfit -= stake;
    });

    const profit = Number(realProfit.toFixed(2));

    marketPerformance[m] = {
      bets,
      wins,
      winRate: bets > 0 ? Number(((wins / bets) * 100).toFixed(1)) : 0,
      profit,
      roi: staked > 0 ? Number(((profit / staked) * 100).toFixed(1)) : 0
    };
  }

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
    version: baseModelState?.version || 'v3.0-CollectingEvidence',
    lastCalibratedAt: baseModelState?.lastCalibratedAt || new Date().toISOString(),
    sampleSize: baseModelState?.sampleSize ?? settledLogs.length,
    brierScore: baseModelState?.sampleSize ? baseModelState.brierScore : brierScore,
    calibrationErrorPct: baseModelState?.calibrationErrorPct ?? (settledLogs.length > 0 ? Number((brierScore * 16).toFixed(1)) : 0),
    plattIntercept: baseModelState?.plattIntercept ?? 0,
    plattSlope: baseModelState?.plattSlope ?? 1.0,
    overallAccuracyPct: baseModelState?.sampleSize ? baseModelState.overallAccuracyPct : overallAccuracyPct,
    roiSimulatedPct: realizedRoiPct,
    calibrated: baseModelState?.calibrated ?? false,
    historyPoints: baseModelState?.historyPoints ?? []
  };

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
  } catch (e) {}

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

// 👇 NUEVA ESTRUCTURA DE CACHÉ GLOBAL
let overviewCache: {
  data: any;
  timestamp: number;
  bankroll: number;
} | null = null;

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

  // 👇 1. CONFIGURAMOS EL CACHÉ A 15 MINUTOS
  const CACHE_MINUTES = 15;
  const CACHE_MS = CACHE_MINUTES * 60 * 1000; 
  const now = Date.now();

  // 👇 2. REVISAMOS LA MEMORIA (SESIÓN ACTUAL)
  if (
    !forceRefresh &&
    overviewCache &&
    (now - overviewCache.timestamp) < CACHE_MS &&
    overviewCache.bankroll === currentBankrollAmount
  ) {
    return { ...overviewCache.data, cached: true };
  }

  // 👇 3. REVISAMOS EL NAVEGADOR (LOCALSTORAGE) PARA NO GASTAR CRÉDITOS AL RECARGAR
  if (!forceRefresh && typeof window !== 'undefined') {
    try {
      const savedCacheStr = localStorage.getItem('baloncesto_overview_cache');
      if (savedCacheStr) {
        const savedCache = JSON.parse(savedCacheStr);
        if (
          savedCache &&
          (now - savedCache.timestamp) < CACHE_MS &&
          savedCache.bankroll === currentBankrollAmount
        ) {
          overviewCache = savedCache;
          return { ...savedCache.data, cached: true };
        }
      }
    } catch (e) {}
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
        overviewCache = { data, timestamp: now, bankroll: currentBankrollAmount };
        // Guardamos en el navegador
        if (typeof window !== 'undefined') {
          try { localStorage.setItem('baloncesto_overview_cache', JSON.stringify(overviewCache)); } catch (e) {}
        }
        return data;
      }
    }
  } catch (e) {}

  if (storedOddsKey !== undefined) {
    espnClient.setOddsApiKey(storedOddsKey);
  }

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

  const dynamicMetrics = computeDynamicMetrics(
    currentLogs, 
    allRecommendations, 
    currentBankrollAmount, 
    calibrationEngine.getState()
  );

  const finalResult = {
    success: true,
    source: effectiveSource,
    cached,
    lastUpdated: espnClient.lastSuccessfulFetch,
    oddsApiMeta: espnClient.getOddsApiStatus(),
    games: gamesList,
    recommendations: allRecommendations,
    modelState: calibrationEngine.getState(),
    bankroll: dynamicMetrics.bankroll, // 👈 AHORA USA EL CÁLCULO REAL
    marketPerformance: dynamicMetrics.marketPerformance,
    clvSummary: dynamicMetrics.clvSummary,
    learningResult,
    auditLogs: currentLogs,
    logs: currentLogs
  };

  overviewCache = { data: finalResult, timestamp: now, bankroll: currentBankrollAmount };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('baloncesto_overview_cache', JSON.stringify(overviewCache));
    } catch (e) {}
  }

  return finalResult;
}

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
  } catch (e) {}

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
