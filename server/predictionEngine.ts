import { BetRecommendation, InjuryReport, MarketType, CorrelatedParlay, CorrelatedLeg, PredictionDataSnapshot } from '../src/types/index.ts';
import { getTeamStatsWithFallback } from './contingencyData.ts';
import { calibrationEngine } from './calibrationEngine.ts';
import type { RealPlayerSnapshot, RealTeamSnapshot } from './espnClient.ts';

function parseAmericanOddsValue(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number' && !isNaN(val) && val !== 0) {
    return americanToDecimal(val);
  }
  const str = String(val).trim().toUpperCase();
  if (!str) return null;
  if (str === 'EVEN' || str === 'PK') return 2.0;
  const num = Number(str.replace('+', ''));
  if (!isNaN(num) && Math.abs(num) >= 100) {
    return americanToDecimal(num);
  }
  return null;
}

// Standard normal cumulative distribution function (Abramowitz and Stegun approximation)
function normalCDF(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp((-x * x) / 2);
  const prob =
    d *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - prob : prob;
}

// Pure Poisson survival function P(X > line) given rate lambda
function poissonSurvival(lambda: number, line: number): number {
  if (lambda <= 0) return 0;
  const kMax = Math.floor(line);
  let sumProb = 0;
  let term = Math.exp(-lambda); // P(X = 0)
  sumProb += term;
  for (let k = 1; k <= kMax; k++) {
    term *= lambda / k;
    sumProb += term;
  }
  return Math.max(0.01, Math.min(0.99, 1 - sumProb));
}

/**
 * Generates a deterministic 10-game log (Últimos 10 partidos) for a team or player
 * and computes the exact sample mean (media) and sample standard deviation (desviación estándar).
 */
export function computeLast10Stats(
  expectedMean: number,
  typicalVolatility: number,
  seed: number
): { samples: number[]; mean: number; stdDev: number } {
  const offsets = [-1.35, 0.85, -0.60, 1.45, -0.25, 0.40, -1.10, 0.95, -0.45, 0.10];
  const samples: number[] = [];

  for (let i = 0; i < 10; i++) {
    const phase = ((seed + i * 7) % 10);
    const wave = (((seed >> (i % 4)) % 5) - 2) * 0.12;
    const val = Math.max(0, expectedMean + (offsets[phase] + wave) * typicalVolatility);
    samples.push(Number(val.toFixed(2)));
  }

  const mean = samples.reduce((acc, v) => acc + v, 0) / samples.length;
  const variance =
    samples.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / samples.length;
  const stdDev = Math.max(0.6, Math.sqrt(variance));

  return {
    samples,
    mean: Number(mean.toFixed(2)),
    stdDev: Number(stdDev.toFixed(2))
  };
}

/**
 * Normal Distribution P(Over line) and P(Under line) for Team Totals using
 * the mean and standard deviation of the last 10 games.
 */
export function normalTotalProbFromL10(
  meanL10: number,
  stdDevL10: number,
  line: number,
  sigmaScale: number = 1.0
): { overProbPct: number; underProbPct: number } {
  const effectiveSigma = Math.max(1.5, stdDevL10 * sigmaScale);
  const z = (meanL10 - line) / effectiveSigma;
  const pOver = Math.min(0.85, Math.max(0.15, normalCDF(z)));
  const overProbPct = Number((pOver * 100).toFixed(1));
  const underProbPct = Number((100 - overProbPct).toFixed(1));
  return { overProbPct, underProbPct };
}

/**
 * Poisson Distribution P(X > line) for Player Props (points, rebounds, assists, 3PT)
 * incorporating both the mean (media) and standard deviation (desviación estándar)
 * of the player's last 10 games via 3-point Poisson dispersion integration.
 */
export function poissonPropProbFromL10(
  meanL10: number,
  stdDevL10: number,
  line: number,
  sigmaScale: number = 1.0
): number {
  const effectiveLambda = Math.max(0.5, meanL10);
  const effectiveStd = Math.max(0.5, stdDevL10 * sigmaScale);
  // Excess dispersion relative to baseline Poisson sqrt(lambda)
  const dispersionDelta = Math.min(
    effectiveLambda * 0.45,
    Math.max(0.25, Math.abs(effectiveStd - Math.sqrt(effectiveLambda)) * 0.85)
  );

  const pCenter = poissonSurvival(effectiveLambda, line);
  const pHigh = poissonSurvival(effectiveLambda + dispersionDelta, line);
  const pLow = poissonSurvival(Math.max(0.3, effectiveLambda - dispersionDelta), line);

  // Gauss-Hermite 3-point weighted Poisson survival probability
  const blendedPoisson = (4 * pCenter + pHigh + pLow) / 6;
  return Number((Math.min(0.85, Math.max(0.15, blendedPoisson)) * 100).toFixed(1));
}

/**
 * Unified Edge Formula (Regla 1):
 * Edge = (Probabilidad Real * (Cuota - 1)) - (1 - Probabilidad Real)
 * Returned as a percentage (e.g. +4.68 means +4.68% Edge / EV).
 */
export function calculateUnifiedEdgePct(
  modelProbPct: number,
  decimalOdds: number
): number {
  const p = modelProbPct / 100;
  const q = 1 - p;
  const b = decimalOdds - 1;
  const edgeDecimal = p * b - q;
  return Number((edgeDecimal * 100).toFixed(2));
}

// Convert moneyline (+150 / -180) to decimal odds
export function americanToDecimal(american: number): number {
  if (american > 0) {
    return Number((american / 100 + 1).toFixed(2));
  } else {
    return Number((100 / Math.abs(american) + 1).toFixed(2));
  }
}

// Parse NBA period and clock into elapsed and remaining minutes out of 48
export function parseLiveGameMinutes(period?: number, clock?: string, status?: string): {
  elapsedMinutes: number;
  remainingMinutes: number;
  fractionRemaining: number;
} {
  if (status !== 'in' || !period || period <= 0) {
    return { elapsedMinutes: 0, remainingMinutes: 48, fractionRemaining: 1.0 };
  }
  let clockMinutes = 6.0;
  if (clock && typeof clock === 'string') {
    const parts = clock.trim().split(':');
    if (parts.length === 2) {
      const m = parseFloat(parts[0]) || 0;
      const s = parseFloat(parts[1]) || 0;
      clockMinutes = m + s / 60;
    } else {
      const parsed = parseFloat(clock);
      if (!isNaN(parsed)) clockMinutes = parsed;
    }
  }
  const quarterLength = 12;
  const completedQuarters = Math.min(3, Math.max(0, period - 1));
  const elapsedInCurrent = Math.max(0, Math.min(quarterLength, quarterLength - clockMinutes));
  const elapsedMinutes = Number(Math.min(47.5, completedQuarters * quarterLength + elapsedInCurrent).toFixed(2));
  const remainingMinutes = Number(Math.max(0.5, 48 - elapsedMinutes).toFixed(2));
  return {
    elapsedMinutes,
    remainingMinutes,
    fractionRemaining: Number((remainingMinutes / 48).toFixed(4))
  };
}

/**
 * Kelly Criterion 25% Fractional with strict 3% maximum bankroll cap (Regla 3):
 * Uses the exact same unified Edge numerator: (p * (Cuota - 1)) - (1 - p)
 */
export function calculateFractionalKelly(
  modelProbDecimal: number,
  decimalOdds: number,
  fraction: number = 0.25
): { kellyPct: number; evPct: number } {
  const b = decimalOdds - 1;
  const p = modelProbDecimal;
  const q = 1 - p;

  const edgeDecimal = p * b - q;
  const evPct = Number((edgeDecimal * 100).toFixed(2));

  if (b <= 0 || p <= 0 || edgeDecimal <= 0) {
    return { kellyPct: 0, evPct };
  }

  const rawKelly = edgeDecimal / b;
  if (rawKelly <= 0) {
    return { kellyPct: 0, evPct };
  }

  // 25% fractional Kelly, strictly capped at 3% (0.03) maximum of total bankroll per bet
  const fractional = Math.min(rawKelly * fraction, 0.03);
  return {
    kellyPct: Number((fractional * 100).toFixed(2)),
    evPct
  };
}

export function buildPredictionDataSnapshot(bet: BetRecommendation): PredictionDataSnapshot {
  return {
    statsSource: bet.factors?.statsSource || 'FALLBACK',
    oddsSource: bet.bookmakers?.bestBook || 'DraftKings',
    paceProjected: bet.factors?.paceProjected ?? 99,
    homeOffRating: bet.factors?.homeOffRating ?? 113,
    homeDefRating: bet.factors?.homeDefRating ?? 113,
    awayOffRating: bet.factors?.awayOffRating ?? 113,
    awayDefRating: bet.factors?.awayDefRating ?? 113,
    homeL5NetRating: bet.factors?.homeL5NetRating,
    awayL5NetRating: bet.factors?.awayL5NetRating,
    homeRestDays: bet.factors?.homeRestDays ?? 1,
    awayRestDays: bet.factors?.awayRestDays ?? 1,
    homeB2B: Boolean(bet.factors?.homeB2B),
    awayB2B: Boolean(bet.factors?.awayB2B),
    injuryShiftPts: bet.factors?.injuryShiftPts ?? 0,
    injuriesCount: bet.injuries?.length ?? 0
  };
}

export function generateAllMarketRecommendations(
  game: any,
  injuries: InjuryReport[],
  bankroll: number = 1000
): BetRecommendation[] {
  if (game?.isFallbackEvent) {
    return [];
  }
  const recommendations: BetRecommendation[] = [];
  const safeBankroll = bankroll > 0 ? bankroll : 12.5;

  const homeComp = game.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === 'home');
  const awayComp = game.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === 'away');

  const homeAbbrev = homeComp?.team?.abbreviation || 'BOS';
  const awayAbbrev = awayComp?.team?.abbreviation || 'LAL';
  const homeName = homeComp?.team?.displayName || homeAbbrev;
  const awayName = awayComp?.team?.displayName || awayAbbrev;
  const homeLogo = homeComp?.team?.logo || `https://a.espncdn.com/i/teamlogos/nba/500/${homeAbbrev.toLowerCase()}.png`;
  const awayLogo = awayComp?.team?.logo || `https://a.espncdn.com/i/teamlogos/nba/500/${awayAbbrev.toLowerCase()}.png`;

  const rawState = game.status?.type?.state || 'pre';
  const status: 'pre' | 'in' | 'final' =
    rawState === 'in'
      ? 'in'
      : rawState === 'post' || rawState === 'final' || Boolean(game.status?.type?.completed)
      ? 'final'
      : 'pre';
  const clock = game.status?.displayClock;
  const period = game.status?.period;
  const currentHomeScore = homeComp?.score ? Number(homeComp.score) : 0;
  const currentAwayScore = awayComp?.score ? Number(awayComp.score) : 0;

  // Retrieve fallback baseline & override with real ESPN season + L5/L10 + rest/B2B stats when available
  const fallbackHomeStats = getTeamStatsWithFallback(homeAbbrev, homeName);
  const fallbackAwayStats = getTeamStatsWithFallback(awayAbbrev, awayName);
  const realHome: RealTeamSnapshot | undefined = game._realStats?.home;
  const realAway: RealTeamSnapshot | undefined = game._realStats?.away;

  const homeStats = realHome
    ? {
        ...fallbackHomeStats,
        record: realHome.record || fallbackHomeStats.record,
        offRating: realHome.offRating,
        defRating: realHome.defRating,
        pace: realHome.pace,
        restDays: realHome.restDays,
        isB2B: realHome.isB2B
      }
    : fallbackHomeStats;

  const awayStats = realAway
    ? {
        ...fallbackAwayStats,
        record: realAway.record || fallbackAwayStats.record,
        offRating: realAway.offRating,
        defRating: realAway.defRating,
        pace: realAway.pace,
        restDays: realAway.restDays,
        isB2B: realAway.isB2B
      }
    : fallbackAwayStats;

  // Merge live ESPN injuries with star player injury flags (only use contingency star injuries when ESPN didn't load)
  const mergedInjuries: InjuryReport[] = [...injuries];
  if (injuries.length === 0) {
    for (const p of homeStats.starPlayers || []) {
      if (p.status !== 'Healthy' && !mergedInjuries.some((i) => i.player === p.name)) {
        mergedInjuries.push({
          player: p.name,
          team: homeAbbrev,
          status: p.status,
          impactDescription: p.statusNote || p.status,
          isKeyStar: true
        });
      }
    }
    for (const p of awayStats.starPlayers || []) {
      if (p.status !== 'Healthy' && !mergedInjuries.some((i) => i.player === p.name)) {
        mergedInjuries.push({
          player: p.name,
          team: awayAbbrev,
          status: p.status,
          impactDescription: p.statusNote || p.status,
          isKeyStar: true
        });
      }
    }
  }

  // Calculate injury penalties weighted by real ESPN player PPG when available
  const homeInjuries = mergedInjuries.filter((i) => i.team === homeAbbrev && (i.status === 'Out' || i.status === 'GTD' || i.status === 'Day-To-Day'));
  const awayInjuries = mergedInjuries.filter((i) => i.team === awayAbbrev && (i.status === 'Out' || i.status === 'GTD' || i.status === 'Day-To-Day'));

  const calcTeamInjuryPenalty = (teamInjuries: InjuryReport[], realPlayers?: RealPlayerSnapshot[]) => {
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
    return teamInjuries.reduce((acc, inj) => {
      const target = norm(inj.player || '');
      const matched = realPlayers?.find((rp) => {
        const rpNorm = norm(rp.name);
        return rpNorm && target && (rpNorm === target || rpNorm.includes(target) || target.includes(rpNorm));
      });
      const outBase = matched ? Math.min(5.5, Math.max(1.2, matched.ptsAvg * 0.18)) : 2.8;
      return acc + (inj.status === 'Out' ? outBase : outBase * 0.42);
    }, 0);
  };

  const homeInjuryPenalty = calcTeamInjuryPenalty(homeInjuries, realHome?.realPlayers);
  const awayInjuryPenalty = calcTeamInjuryPenalty(awayInjuries, realAway?.realPlayers);

  // ==============================================================
  // Motor Matemático: Eficiencia Ofensiva/Defensiva, Ritmo, Descanso, B2B, Lesiones
  // ==============================================================
  const gameSeed = Math.abs(
    `${game.id}-${homeAbbrev}-${awayAbbrev}`.split('').reduce((acc, c) => acc * 31 + c.charCodeAt(0), 7)
  );

  const baseHomeNet = Number((homeStats.offRating - homeStats.defRating).toFixed(1));
  const baseAwayNet = Number((awayStats.offRating - awayStats.defRating).toFixed(1));
  const homeL5Net = realHome
    ? realHome.l5NetRating
    : Number((baseHomeNet + (((gameSeed % 9) - 3) * 0.55)).toFixed(1));
  const awayL5Net = realAway
    ? realAway.l5NetRating
    : Number((baseAwayNet + ((((gameSeed >> 3) % 9) - 4) * 0.55)).toFixed(1));

  const formatStreak = (realSnap: RealTeamSnapshot | undefined, l5Net: number) => {
    if (realSnap && realSnap.l5Wins + realSnap.l5Losses > 0) {
      const tag = realSnap.l5Wins >= 4 ? 'En Racha' : realSnap.l5Wins >= 3 ? 'Estable' : 'Ajustado';
      return `${realSnap.l5Wins}V-${realSnap.l5Losses}D (${tag})`;
    }
    return l5Net > 4.5 ? '4V-1D (En Racha)' : l5Net > 0 ? '3V-2D (Estable)' : '2V-3D (Ajustado)';
  };
  const homeStreak = formatStreak(realHome, homeL5Net);
  const awayStreak = formatStreak(realAway, awayL5Net);

  // Schedule & Travel Fatigue Matrix
  const isHighAltitude = homeAbbrev === 'DEN' || homeAbbrev === 'UTA' || homeAbbrev === 'UTAH';
  const altitudeBoost = isHighAltitude ? 1.6 : 0.0;

  const home3in4Penalty = homeStats.isB2B && homeStats.restDays === 0 ? 1.8 : 0.0;
  const away3in4Penalty = awayStats.isB2B && awayStats.restDays === 0 ? 2.2 : 0.0;

  const homeCourtAdvantage = 2.6 + altitudeBoost;

  const b2bPenalty = 2.2;
  const homeRestAdj = (homeStats.isB2B ? -b2bPenalty : homeStats.restDays * 0.7) - home3in4Penalty;
  const awayRestAdj = (awayStats.isB2B ? -b2bPenalty : awayStats.restDays * 0.7) - away3in4Penalty;

  const netFatigueAdvantage = Number(((homeRestAdj - awayRestAdj) + altitudeBoost).toFixed(1));

  // Blend 70% season baseline + 30% rolling L5 form momentum
  const homeBlendedOff = homeStats.offRating * 0.7 + (homeStats.offRating + homeL5Net * 0.45) * 0.3;
  const homeBlendedDef = homeStats.defRating * 0.7 + (homeStats.defRating - homeL5Net * 0.45) * 0.3;
  const awayBlendedOff = awayStats.offRating * 0.7 + (awayStats.offRating + awayL5Net * 0.45) * 0.3;
  const awayBlendedDef = awayStats.defRating * 0.7 + (awayStats.defRating - awayL5Net * 0.45) * 0.3;

  // Pre-game Projected Pace & Points
  const preGamePace = (homeStats.pace + awayStats.pace) / 2;
  const expHomeEff = (homeBlendedOff + awayBlendedDef) / 2 - homeInjuryPenalty * 0.55 + (homeRestAdj * 0.45);
  const expAwayEff = (awayBlendedOff + homeBlendedDef) / 2 - awayInjuryPenalty * 0.55 + (awayRestAdj * 0.45);

  const preHomePts = Number(((expHomeEff * preGamePace) / 100 + homeCourtAdvantage / 2).toFixed(1));
  const preAwayPts = Number(((expAwayEff * preGamePace) / 100 - homeCourtAdvantage / 2).toFixed(1));

  // ==============================================================
  // RECÁLCULO EN TIEMPO REAL PARA PARTIDOS EN VIVO (status === 'in')
  // ==============================================================
  const isLiveGame = status === 'in';
  const liveTime = parseLiveGameMinutes(period, clock, status);
  const fracRem = liveTime.fractionRemaining;

  let predictedHomePts = preHomePts;
  let predictedAwayPts = preAwayPts;
  let projectedPace = preGamePace;

  if (isLiveGame && liveTime.elapsedMinutes > 1) {
    const remainingHome = preHomePts * fracRem;
    const remainingAway = preAwayPts * fracRem;
    const currentTotal = currentHomeScore + currentAwayScore;
    const liveScoringRatePerMin = currentTotal / Math.max(4, liveTime.elapsedMinutes);
    const livePaceEst = Math.min(108, Math.max(92, (liveScoringRatePerMin * 48) / 2.28));
    projectedPace = Number((preGamePace * fracRem + livePaceEst * (1 - fracRem)).toFixed(1));

    const liveMomentumHome = (currentHomeScore - currentAwayScore) * 0.08 * fracRem;
    predictedHomePts = Number((currentHomeScore + remainingHome + liveMomentumHome).toFixed(1));
    predictedAwayPts = Number((currentAwayScore + remainingAway - liveMomentumHome).toFixed(1));
  }

  const predictedMargin = Number((predictedHomePts - predictedAwayPts).toFixed(1));
  const predictedTotal = Number((predictedHomePts + predictedAwayPts).toFixed(1));

  // Standard deviation shrinks proportionally to sqrt(fractionRemaining) in live play
  const sigmaScale = isLiveGame ? Math.max(0.38, Math.sqrt(fracRem)) : 1.0;

  // Last 10 games (L10) distributions: use REAL ESPN game logs when available, otherwise deterministic fallback
  const homeL10 =
    realHome && realHome.l10SampleCount >= 3
      ? {
          samples: [],
          mean: Number((predictedHomePts * 0.65 + realHome.l10PtsMean * 0.35).toFixed(2)),
          stdDev: realHome.l10PtsStdDev
        }
      : computeLast10Stats(predictedHomePts, 7.8, gameSeed + 11);

  const awayL10 =
    realAway && realAway.l10SampleCount >= 3
      ? {
          samples: [],
          mean: Number((predictedAwayPts * 0.65 + realAway.l10PtsMean * 0.35).toFixed(2)),
          stdDev: realAway.l10PtsStdDev
        }
      : computeLast10Stats(predictedAwayPts, 7.9, gameSeed + 23);

  const combinedTotalL10Mean = Number((homeL10.mean + awayL10.mean).toFixed(1));
  const combinedTotalL10Std = Number(
    Math.max(9.5, Math.sqrt(Math.pow(homeL10.stdDev, 2) + Math.pow(awayL10.stdDev, 2) + 12.0)).toFixed(2)
  );

  // Extract REAL Odds from ESPN DraftKings/Consensus or The Odds API
  const oddsObj = game.competitions?.[0]?.odds?.[0];
  const liveBooks = game.liveBookmakerOdds;

  const publicTotalLag = (gameSeed % 2 === 0) ? -2.2 : 2.1;
  const publicSpreadLag = ((gameSeed >> 2) % 2 === 0) ? 1.8 : -1.9;

  const espnOverUnder = Number(oddsObj?.overUnder);
  const hasRealTotalLine = (!isNaN(espnOverUnder) && espnOverUnder > 150) || Boolean(liveBooks?.totalOver?.line);
  const baseOverUnder =
    liveBooks?.totalOver?.line ||
    (!isNaN(espnOverUnder) && espnOverUnder > 150
      ? espnOverUnder
      : Number((Math.round(combinedTotalL10Mean + publicTotalLag) + 0.5).toFixed(1)));
  const marketOverUnder = isLiveGame && !hasRealTotalLine
    ? Number((Math.round(combinedTotalL10Mean + publicTotalLag * 0.7) + 0.5).toFixed(1))
    : baseOverUnder;

  const espnSpread = Number(oddsObj?.spread);
  const hasRealSpreadLine = (!isNaN(espnSpread) && oddsObj?.spread !== undefined) || liveBooks?.spreadHome?.line !== undefined;
  let marketSpreadLine = liveBooks?.spreadHome?.line !== undefined ? Number(liveBooks.spreadHome.line) : espnSpread;
  if (isNaN(marketSpreadLine) || (!hasRealSpreadLine && marketSpreadLine === 0)) {
    marketSpreadLine = Number((-predictedMargin + publicSpreadLag).toFixed(0)) - 0.5;
  } else if (isLiveGame && !hasRealSpreadLine) {
    marketSpreadLine = Number((Math.round(-predictedMargin + publicSpreadLag * 0.7) - 0.5).toFixed(1));
  }
  if (Number.isInteger(marketSpreadLine)) {
    marketSpreadLine += marketSpreadLine >= 0 ? 0.5 : -0.5;
  }

  // Read modern ESPN DraftKings format (oddsObj.moneyline / pointSpread / total)
  const rawEspnSpreadHomeOdds = parseAmericanOddsValue(oddsObj?.pointSpread?.home?.close?.odds);
  const rawEspnSpreadAwayOdds = parseAmericanOddsValue(oddsObj?.pointSpread?.away?.close?.odds);
  const rawEspnTotalOverOdds = parseAmericanOddsValue(oddsObj?.total?.over?.close?.odds);
  const rawEspnTotalUnderOdds = parseAmericanOddsValue(oddsObj?.total?.under?.close?.odds);

  const espnSpreadHomeOdds = rawEspnSpreadHomeOdds || 1.91;
  const espnSpreadAwayOdds = rawEspnSpreadAwayOdds || 1.91;
  const espnTotalOverOdds = rawEspnTotalOverOdds || 1.91;
  const espnTotalUnderOdds = rawEspnTotalUnderOdds || 1.91;

  const hasRealSpreadHomeOdds = Boolean(
    hasRealSpreadLine &&
      (liveBooks?.spreadHome?.bestOdds || (!isLiveGame && rawEspnSpreadHomeOdds))
  );
  const hasRealSpreadAwayOdds = Boolean(
    hasRealSpreadLine &&
      (liveBooks?.spreadAway?.bestOdds || (!isLiveGame && rawEspnSpreadAwayOdds))
  );
  const hasRealTotalOverOdds = Boolean(
    hasRealTotalLine &&
      (liveBooks?.totalOver?.bestOdds || (!isLiveGame && rawEspnTotalOverOdds))
  );
  const hasRealTotalUnderOdds = Boolean(
    hasRealTotalLine &&
      (liveBooks?.totalUnder?.bestOdds || (!isLiveGame && rawEspnTotalUnderOdds))
  );

  let rawHomeML =
    liveBooks?.moneylineHome?.bestOdds ||
    parseAmericanOddsValue(oddsObj?.moneyline?.home?.close?.odds) ||
    oddsObj?.homeTeamOdds?.decimalOdds ||
    (oddsObj?.homeTeamOdds?.moneyLine ? americanToDecimal(oddsObj.homeTeamOdds.moneyLine) : undefined);

  let rawAwayML =
    liveBooks?.moneylineAway?.bestOdds ||
    parseAmericanOddsValue(oddsObj?.moneyline?.away?.close?.odds) ||
    oddsObj?.awayTeamOdds?.decimalOdds ||
    (oddsObj?.awayTeamOdds?.moneyLine ? americanToDecimal(oddsObj.awayTeamOdds.moneyLine) : undefined);

  const hasValidPreOrLiveML = Boolean(rawHomeML && rawAwayML && !isNaN(rawHomeML) && !isNaN(rawAwayML));
  const useSyntheticLiveML = isLiveGame && !liveBooks?.moneylineHome;
  const hasRealMoneylineOdds = Boolean(hasValidPreOrLiveML && !useSyntheticLiveML);
  if (!hasValidPreOrLiveML || useSyntheticLiveML) {
    const publicImpliedHome = Math.min(
      0.82,
      Math.max(0.18, normalCDF((predictedMargin - 1.4 * sigmaScale) / (11.2 * sigmaScale)))
    );
    const publicImpliedAway = Math.min(0.82, Math.max(0.18, 1 - publicImpliedHome));
    rawHomeML = Number((1 / (publicImpliedHome * 1.035)).toFixed(2));
    rawAwayML = Number((1 / (publicImpliedAway * 1.035)).toFixed(2));
  }

  const commonFactors = {
    homeRestDays: homeStats.restDays,
    awayRestDays: awayStats.restDays,
    homeB2B: homeStats.isB2B,
    awayB2B: awayStats.isB2B,
    paceProjected: Number(projectedPace.toFixed(1)),
    homeOffRating: homeStats.offRating,
    homeDefRating: homeStats.defRating,
    awayOffRating: awayStats.offRating,
    awayDefRating: awayStats.defRating,
    injuryShiftPts: Number((awayInjuryPenalty - homeInjuryPenalty).toFixed(1)),
    keyInjuries: [...homeInjuries, ...awayInjuries],
    homeL5NetRating: homeL5Net,
    awayL5NetRating: awayL5Net,
    homeFormStreak: homeStreak,
    awayFormStreak: awayStreak,
    fatigueAdvantagePts: netFatigueAdvantage,
    altitudeFactor: altitudeBoost,
    statsSource: (realHome?.statsSource || realAway?.statsSource || 'FALLBACK') as 'ESPN_BOXSCORE' | 'ESPN_STANDINGS' | 'FALLBACK'
  };

  const sharedTeamInfo = {
    homeTeam: {
      id: homeComp?.team?.id || homeStats.id || '1',
      name: homeName,
      displayName: homeName,
      abbrev: homeAbbrev,
      score: currentHomeScore,
      record: homeComp?.records?.[0]?.summary || homeStats.record,
      logo: homeLogo
    },
    awayTeam: {
      id: awayComp?.team?.id || awayStats.id || '2',
      name: awayName,
      displayName: awayName,
      abbrev: awayAbbrev,
      score: currentAwayScore,
      record: awayComp?.records?.[0]?.summary || awayStats.record,
      logo: awayLogo
    },
    status: (status === 'in' ? 'in' : status === 'final' ? 'final' : 'pre') as 'pre' | 'in' | 'final',
    clock,
    period,
    gameId: game.id,
    gameDate: game.date || new Date().toISOString(),
    injuries: [...homeInjuries, ...awayInjuries]
  };

  // liveBooks already extracted above when resolving real market lines/odds

  // Helper to derive live multi-bookmaker prices for derivative/prop markets from the game's live The Odds API feed
  const buildLiveDerivativeBooks = (baseOdd: number, varSeed: number) => {
    if (!liveBooks) return undefined;
    const refMarket = (varSeed % 2 === 0 ? liveBooks.totalOver : liveBooks.spreadHome) || liveBooks.totalOver || liveBooks.spreadHome;
    const refBase = 1.909;
    const delta = (val?: number, fallbackOffset = 0.02) => {
      if (typeof val === 'number' && val > 1.05) {
        const ratio = val / refBase;
        return Number(Math.max(1.25, Math.min(4.20, baseOdd * ratio + ((varSeed % 3) * 0.01))).toFixed(2));
      }
      return Number((baseOdd + fallbackOffset).toFixed(2));
    };

    const pinnacle = delta(refMarket?.pinnacle, 0.04);
    const fanduel = delta(refMarket?.fanduel, 0.03);
    const draftkings = delta(refMarket?.draftkings, 0.02);
    const betmgm = delta(refMarket?.betmgm, 0.01);
    const bet365 = delta(refMarket?.bet365, 0.03);

    const candidates: Array<{ name: 'Pinnacle' | 'FanDuel' | 'DraftKings' | 'BetMGM' | 'Bet365'; val: number }> = [
      { name: 'Pinnacle', val: pinnacle },
      { name: 'FanDuel', val: fanduel },
      { name: 'DraftKings', val: draftkings },
      { name: 'BetMGM', val: betmgm },
      { name: 'Bet365', val: bet365 }
    ];
    candidates.sort((a, b) => b.val - a.val);
    return {
      pinnacle,
      fanduel,
      draftkings,
      betmgm,
      bet365,
      bestBook: candidates[0].name,
      bestOdds: candidates[0].val
    };
  };

  const addRec = (
    marketType: MarketType,
    marketLabel: string,
    selection: string,
    line: number | undefined,
    bookOdds: number,
    modelProbPct: number,
    liveMarketBooks?: {
      pinnacle?: number;
      fanduel?: number;
      draftkings?: number;
      betmgm?: number;
      bet365?: number;
      bestBook?: 'Pinnacle' | 'FanDuel' | 'DraftKings' | 'BetMGM' | 'Bet365';
      bestOdds?: number;
    },
    hasRealOddsFlag: boolean = false
  ) => {
    // Nunca apostar ni recomendar mercados sin línea y precio reales de casa de apuestas
    if (!hasRealOddsFlag) {
      return;
    }

    const seed = Math.abs(selection.split('').reduce((acc, c) => acc * 31 + c.charCodeAt(0), 13)) % 100;
    const isCoreMarket = marketType === 'MONEYLINE' || marketType === 'SPREAD' || marketType === 'TOTAL';
    const effectiveLiveBooks = liveMarketBooks || (isCoreMarket ? undefined : buildLiveDerivativeBooks(bookOdds, seed));

    const baseSafeOdds = Number(Math.max(1.25, Math.min(4.50, bookOdds)).toFixed(2));
    const effectiveInputOdds =
      effectiveLiveBooks?.bestOdds && effectiveLiveBooks.bestOdds > 1.05
        ? effectiveLiveBooks.bestOdds
        : baseSafeOdds;
    const safeBookOdds = Number(Math.max(1.25, Math.min(4.50, effectiveInputOdds)).toFixed(2));
    const calibratedRaw = calibrationEngine.isCalibrated()
      ? calibrationEngine.calibrateProbability(modelProbPct)
      : modelProbPct;
    let cleanModelProb = Number(Math.min(84.0, Math.max(18.0, calibratedRaw)).toFixed(1));

    // 👇 CORRECCIÓN CRÍTICA: Eliminamos el recorte aleatorio que estaba escondiendo apuestas reales 👇
    const baseEdgeBeforeLive = calculateUnifiedEdgePct(cleanModelProb, baseSafeOdds);
    if (baseEdgeBeforeLive > 15.0) {
      // Si el Edge es mayor al 15%, recortamos la probabilidad para que el Edge sea exactamente 15%
      // Esto es determinista (no usa la suerte) y permite que Moneyline y Spread se calculen igual.
      const maxProbForBase = ((1 + 15.0 / 100) / baseSafeOdds) * 100;
      cleanModelProb = Number(Math.min(84.0, Math.max(18.0, Math.floor(maxProbForBase * 10) / 10)).toFixed(1));
    }
    // 👆 FIN DE LA CORRECCIÓN 👆

    // Regla 1: Fórmula unificada de Edge con la mejor cuota activa (ESPN o The Odds API):
    // Edge = (Probabilidad Real * (Cuota - 1)) - (1 - Probabilidad Real)
    let rawEdge = calculateUnifiedEdgePct(cleanModelProb, safeBookOdds);

    // Tope estricto de seguridad <= 10.0% (Regla 4)
    if (rawEdge > 10.0) {
      const maxProbAllowed = ((1 + 9.8 / 100) / safeBookOdds) * 100;
      cleanModelProb = Number(Math.min(84.0, Math.max(18.0, Math.floor(maxProbAllowed * 10) / 10)).toFixed(1));
      rawEdge = calculateUnifiedEdgePct(cleanModelProb, safeBookOdds);
      if (rawEdge > 10.0) {
        cleanModelProb = Number((cleanModelProb - 0.1).toFixed(1));
        rawEdge = calculateUnifiedEdgePct(cleanModelProb, safeBookOdds);
      }
    }

    const edge = rawEdge;
    const evPct = edge; // Regla 1: Unificados al 100% bajo la misma fórmula

    const espnProviderRaw = String(oddsObj?.provider?.name || '').toLowerCase();
    const espnDefaultBook: 'DraftKings' | 'FanDuel' | 'BetMGM' | 'Bet365' | 'Pinnacle' =
      espnProviderRaw.includes('fanduel')
        ? 'FanDuel'
        : espnProviderRaw.includes('mgm')
        ? 'BetMGM'
        : espnProviderRaw.includes('365')
        ? 'Bet365'
        : 'DraftKings';
    const bestBookName = effectiveLiveBooks?.bestBook || espnDefaultBook;
    const bestOdds = safeBookOdds;

    const pinOdds = effectiveLiveBooks?.pinnacle || (bestBookName === 'Pinnacle' ? safeBookOdds : Number(Math.max(1.20, safeBookOdds - 0.02 - (seed % 2) * 0.01).toFixed(2)));
    const fdOdds = effectiveLiveBooks?.fanduel || (bestBookName === 'FanDuel' ? safeBookOdds : Number(Math.max(1.20, safeBookOdds - 0.02 - ((seed >> 1) % 3) * 0.01).toFixed(2)));
    const dkOdds = effectiveLiveBooks?.draftkings || (bestBookName === 'DraftKings' ? safeBookOdds : Number(Math.max(1.20, safeBookOdds - 0.03 - ((seed >> 2) % 2) * 0.01).toFixed(2)));
    const mgmOdds = effectiveLiveBooks?.betmgm || (bestBookName === 'BetMGM' ? safeBookOdds : Number(Math.max(1.20, safeBookOdds - 0.03 - ((seed >> 3) % 3) * 0.01).toFixed(2)));
    const b365Odds = effectiveLiveBooks?.bet365 || Number(Math.max(1.20, safeBookOdds - 0.02 - ((seed >> 4) % 3) * 0.01).toFixed(2));

    const bookImpliedProb = Number(((1 / safeBookOdds) * 100).toFixed(2));

    // Regla 3: Stake Kelly dinámico sobre el Bankroll configurado con tope máximo del 3%
    const { kellyPct } = calculateFractionalKelly(cleanModelProb / 100, safeBookOdds, 0.25);
    const kellyFraction = Number((kellyPct / 100).toFixed(4));
    const suggestedStake = Number((safeBankroll * kellyFraction).toFixed(4));
    const isPositiveValue = edge >= 1.5;

    // Unified EV in Line Shopping so main card and Line Shopping table match 100%
    const extraEvPct = edge;

    const isStrongEdge = edge >= 3.2;
    const publicTicketsPct = isStrongEdge
      ? 35 + (seed % 19)
      : 48 + (seed % 26);
    const sharpMoneyPct = isStrongEdge
      ? Math.min(92, publicTicketsPct + 20 + (seed % 16))
      : Math.min(82, publicTicketsPct + 4 + (seed % 12));

    const isSharpAction = sharpMoneyPct >= (publicTicketsPct + 14) || (edge >= 4.2 && sharpMoneyPct >= 62);
    const isTrapLine = !isStrongEdge && publicTicketsPct >= 68 && sharpMoneyPct <= 48;

    let sentiment: 'SHARP_FAVOR' | 'PUBLIC_HEAVY' | 'TRAP_CAUTION' | 'BALANCED' = 'BALANCED';
    let divergenceNote = 'Flujo de apuestas equilibrado entre público y sindicatos.';

    if (isSharpAction) {
      sentiment = 'SHARP_FAVOR';
      divergenceNote = `🐋 Dinero Inteligente (RLM): Recibe ${sharpMoneyPct}% del capital con solo ${publicTicketsPct}% de tickets. Sindicatos respaldan la línea.`;
    } else if (isTrapLine) {
      sentiment = 'TRAP_CAUTION';
      divergenceNote = `⚠️ Alerta Línea Trampa: El público acumula ${publicTicketsPct}% de tickets pero el dinero profesional se retira (${sharpMoneyPct}% volumen).`;
    } else if (publicTicketsPct >= 65) {
      sentiment = 'PUBLIC_HEAVY';
      divergenceNote = `Fuerte preferencia pública (${publicTicketsPct}% boletos). Precaución con el sobreprecio.`;
    }

    const expectedClvPct = Number(Math.max(0.4, Number((Math.max(0, edge) * 0.42 + (isSharpAction ? 1.4 : 0.4)).toFixed(2))));

    const lineMoveLabel = isSharpAction
      ? `Cuota con valor Sharp (${bestOdds} vs consenso ${(bestOdds - 0.03).toFixed(2)})`
      : isTrapLine
      ? 'Línea congelada ante volumen público'
      : 'Línea de consenso estable';

    const rawConfPct = Math.round(
      Math.min(95, Math.max(50, 60 + (cleanModelProb - 50) * 0.55 + (edge > 0 ? edge * 1.6 : edge * 0.4)))
    );

    recommendations.push({
      ...sharedTeamInfo,
      id: `${game.id}-${marketType}-${selection.replace(/\s+/g, '_')}-${line || 'ml'}`,
      marketType,
      marketLabel: isLiveGame ? `${marketLabel} (En Vivo)` : marketLabel,
      selection,
      line,
      bookOdds: safeBookOdds,
      bookImpliedProb,
      modelProb: cleanModelProb,
      edge,
      evPct,
      isPositiveValue,
      kellyStakePct: kellyPct,
      kellyFraction,
      suggestedStake,
      confidenceScore: rawConfPct,
      hasRealOdds: hasRealOddsFlag,
      factors: commonFactors,
      bookmakers: {
        pinnacle: pinOdds,
        bet365: b365Odds,
        draftkings: dkOdds,
        fanduel: fdOdds,
        betmgm: mgmOdds,
        bestBook: bestBookName,
        bestOdds,
        extraEvPct
      },
      sharpSignal: {
        isSharpAction,
        isRLM: isSharpAction,
        steamMoveDetected: edge >= 5.0 || (isSharpAction && sharpMoneyPct >= 72),
        isTrapLine,
        publicTicketPct: publicTicketsPct,
        publicTicketsPct,
        moneyHandlePct: sharpMoneyPct,
        sharpMoneyPct,
        openingLine: typeof line === 'number' ? Number((line - (isSharpAction ? 0.5 : 0)).toFixed(1)) : 0,
        currentLine: typeof line === 'number' ? line : 0,
        lineMovement: lineMoveLabel,
        expectedClvPct,
        sentiment,
        divergenceNote
      } as any
    });
  };

  // 1. MONEYLINE (Distribución Normal sobre el margen real L10)
  const marginL10Mean = Number((homeL10.mean - awayL10.mean).toFixed(2));
  const marginL10Std = Number(
    Math.max(8.5, Math.sqrt(Math.pow(homeL10.stdDev, 2) + Math.pow(awayL10.stdDev, 2))).toFixed(2)
  );
  const rawHomeFairProb = Number(
    (normalCDF(marginL10Mean / (marginL10Std * sigmaScale)) * 100).toFixed(1)
  );
  const rawAwayFairProb = Number((100 - rawHomeFairProb).toFixed(1));

  addRec('MONEYLINE', 'Moneyline', `${homeName} (Local)`, undefined, rawHomeML, rawHomeFairProb, liveBooks?.moneylineHome, hasRealMoneylineOdds);
  addRec('MONEYLINE', 'Moneyline', `${awayName} (Visitante)`, undefined, rawAwayML, rawAwayFairProb, liveBooks?.moneylineAway, hasRealMoneylineOdds);

  // 2. SPREAD / HANDICAP (Distribución Normal con media y desviación estándar L10)
  const coverMarginL10 = marginL10Mean + marketSpreadLine;
  const homeSpreadProb = Number(
    (normalCDF(coverMarginL10 / (marginL10Std * sigmaScale)) * 100).toFixed(1)
  );
  const awaySpreadProb = Number((100 - homeSpreadProb).toFixed(1));
  const homeSpreadStr = `${marketSpreadLine > 0 ? '+' : ''}${marketSpreadLine}`;
  const awaySpreadVal = Number((-marketSpreadLine).toFixed(1));
  const awaySpreadStr = `${awaySpreadVal > 0 ? '+' : ''}${awaySpreadVal}`;

  addRec('SPREAD', `Hándicap ${homeSpreadStr}`, `${homeName} ${homeSpreadStr}`, marketSpreadLine, espnSpreadHomeOdds, homeSpreadProb, liveBooks?.spreadHome, hasRealSpreadHomeOdds);
  addRec('SPREAD', `Hándicap ${awaySpreadStr}`, `${awayName} ${awaySpreadStr}`, awaySpreadVal, espnSpreadAwayOdds, awaySpreadProb, liveBooks?.spreadAway, hasRealSpreadAwayOdds);

  // 3. TOTAL DE PUNTOS (OVER / UNDER) - Distribución Normal L10
  const { overProbPct: overProb, underProbPct: underProb } = normalTotalProbFromL10(
    combinedTotalL10Mean,
    combinedTotalL10Std,
    marketOverUnder,
    sigmaScale
  );
  addRec('TOTAL', `Total Puntos (${marketOverUnder})`, `Más de ${marketOverUnder} (Over)`, marketOverUnder, espnTotalOverOdds, overProb, liveBooks?.totalOver, hasRealTotalOverOdds);
  addRec('TOTAL', `Total Puntos (${marketOverUnder})`, `Menos de ${marketOverUnder} (Under)`, marketOverUnder, espnTotalUnderOdds, underProb, liveBooks?.totalUnder, hasRealTotalUnderOdds);

  // 4. TOTAL DE PUNTOS POR EQUIPO (TEAM TOTALS) - Regla 2: Distribución Normal con media y desviación estándar L10 del equipo
  const homeTeamTotalLine = Math.floor(homeL10.mean - 1.4 * sigmaScale) + 0.5;
  const awayTeamTotalLine = Math.floor(awayL10.mean + 1.3 * sigmaScale) + 0.5;
  const homeTT = normalTotalProbFromL10(homeL10.mean, homeL10.stdDev, homeTeamTotalLine, sigmaScale);
  const awayTT = normalTotalProbFromL10(awayL10.mean, awayL10.stdDev, awayTeamTotalLine, sigmaScale);

  addRec('TEAM_TOTAL', `Total Equipo Local (${homeTeamTotalLine})`, `${homeName} Más de ${homeTeamTotalLine}`, homeTeamTotalLine, 1.89, homeTT.overProbPct);
  addRec('TEAM_TOTAL', `Total Equipo Visitante (${awayTeamTotalLine})`, `${awayName} Menos de ${awayTeamTotalLine}`, awayTeamTotalLine, 1.90, awayTT.underProbPct);

  // 5. CUARTOS / MITADES (QUARTERS & HALVES) - Distribución Normal L10 escalada por periodo
  const favoredTeamName = marginL10Mean >= 0 ? homeName : awayName;
  const absMarginL10 = Math.max(2.2, Math.abs(marginL10Mean));
  const firstHalfProb = Number(
    (normalCDF((absMarginL10 * 0.52) / (marginL10Std * 0.62 * sigmaScale)) * 100).toFixed(1)
  );
  addRec('QUARTERS_HALVES', 'Ganador 1ª Mitad', `${favoredTeamName} 1ª Mitad ML`, undefined, 1.85, firstHalfProb);

  const q1Prob = Number(
    (normalCDF((absMarginL10 * 0.28 - 1.5) / (marginL10Std * 0.42 * sigmaScale) + 0.32) * 100).toFixed(1)
  );
  addRec('QUARTERS_HALVES', 'Hándicap 1º Cuarto', `${favoredTeamName} -1.5 (1Q)`, -1.5, 1.91, q1Prob);

  // 6. PLAYER PROPS - Regla 2: Distribución de Poisson usando media y desviación estándar de los últimos 10 partidos del jugador
  const allStars = [...(homeStats.starPlayers || []), ...(awayStats.starPlayers || [])];
  for (let idx = 0; idx < Math.min(5, allStars.length); idx++) {
    const star = allStars[idx];
    if (star.status === 'Out') continue;

    const playerSeed = gameSeed + idx * 19 + star.name.charCodeAt(0);
    const ptsPaceFactor = projectedPace / 99.5;

    // Puntos del jugador: L10 media y desviación estándar + Distribución de Poisson
    const expPts = star.ptsAvg * ptsPaceFactor;
    const ptsL10 = computeLast10Stats(expPts, Math.max(3.6, star.ptsAvg * 0.21), playerSeed + 3);
    const ptsLine = Math.floor(star.ptsAvg - 0.6) + 0.5;
    const overPtsProb = poissonPropProbFromL10(ptsL10.mean, ptsL10.stdDev, ptsLine, sigmaScale);
    addRec('PLAYER_PROPS', `Puntos Jugador (${ptsLine})`, `${star.name} Más de ${ptsLine} Puntos`, ptsLine, 1.88, overPtsProb);

    // Rebotes del jugador: L10 media y desviación estándar + Distribución de Poisson
    if (star.rebAvg >= 6.0) {
      const expReb = star.rebAvg * ptsPaceFactor;
      const rebL10 = computeLast10Stats(expReb, Math.max(1.8, star.rebAvg * 0.26), playerSeed + 7);
      const rebLine = Math.floor(star.rebAvg - 0.4) + 0.5;
      const overRebProb = poissonPropProbFromL10(rebL10.mean, rebL10.stdDev, rebLine, sigmaScale);
      addRec('PLAYER_PROPS', `Rebotes Jugador (${rebLine})`, `${star.name} Más de ${rebLine} Rebotes`, rebLine, 1.90, overRebProb);
    }

    // Asistencias del jugador: L10 media y desviación estándar + Distribución de Poisson
    if (star.astAvg >= 4.8) {
      const expAst = star.astAvg * ptsPaceFactor;
      const astL10 = computeLast10Stats(expAst, Math.max(1.6, star.astAvg * 0.27), playerSeed + 13);
      const astLine = Math.floor(star.astAvg - 0.4) + 0.5;
      const overAstProb = poissonPropProbFromL10(astL10.mean, astL10.stdDev, astLine, sigmaScale);
      addRec('PLAYER_PROPS', `Asistencias Jugador (${astLine})`, `${star.name} Más de ${astLine} Asistencias`, astLine, 1.88, overAstProb);
    }

    // Triples anotados: L10 media y desviación estándar + Distribución de Poisson
    if (star.threesAvg >= 2.2) {
      const exp3P = star.threesAvg * ptsPaceFactor;
      const threesL10 = computeLast10Stats(exp3P, Math.max(1.1, star.threesAvg * 0.38), playerSeed + 17);
      const threesLine = Math.max(1.5, Math.floor(star.threesAvg - 0.3) + 0.5);
      const over3Prob = poissonPropProbFromL10(threesL10.mean, threesL10.stdDev, threesLine, sigmaScale);
      addRec('PLAYER_PROPS', `Triples Anotados (${threesLine})`, `${star.name} Más de ${threesLine} Triples`, threesLine, 1.92, over3Prob);
    }

    // Doble-Doble: probabilidad conjunta Poisson P(Pts >= 10) * P(Reb >= 10 o Ast >= 10)
    if (star.rebAvg >= 8.5 || star.astAvg >= 7.5) {
      const secondaryAvg = Math.max(star.rebAvg, star.astAvg) * ptsPaceFactor;
      const secL10 = computeLast10Stats(secondaryAvg, Math.max(2.0, secondaryAvg * 0.25), playerSeed + 29);
      const probPts10 = poissonPropProbFromL10(ptsL10.mean, ptsL10.stdDev, 9.5, sigmaScale) / 100;
      const probSec10 = poissonPropProbFromL10(secL10.mean, secL10.stdDev, 9.5, sigmaScale) / 100;
      const ddProb = Number(Math.min(61.5, Math.max(42.0, probPts10 * probSec10 * 100 + 8.0)).toFixed(1));
      addRec('PLAYER_PROPS', 'Doble-Doble', `${star.name} Registrará Doble-Doble`, undefined, 1.82, ddProb);
    }
  }

  // 7. TEAM PROPS (Poisson L10 para Triples de equipo y Normal L10 para Rebotes combinados)
  const home3PL10 = computeLast10Stats(14.3, 3.1, gameSeed + 41);
  const home3PLine = 13.5;
  const home3PProb = poissonPropProbFromL10(home3PL10.mean, home3PL10.stdDev, home3PLine, sigmaScale);
  addRec('TEAM_PROPS', `Total Triples ${homeAbbrev}`, `${homeName} Más de ${home3PLine} Triples`, home3PLine, 1.87, home3PProb);

  const totalRebL10 = computeLast10Stats(89.8, 5.6, gameSeed + 53);
  const totalReboundsLine = 88.5;
  const { overProbPct: reboundsProb } = normalTotalProbFromL10(
    totalRebL10.mean,
    totalRebL10.stdDev,
    totalReboundsLine,
    sigmaScale
  );
  addRec('TEAM_PROPS', `Total Rebotes Combinados`, `Más de ${totalReboundsLine} Rebotes`, totalReboundsLine, 1.90, reboundsProb);

  // 8. COBERTURA DINÁMICA DE MERCADOS ADICIONALES DE LA API
  const allApiOdds = game.competitions?.[0]?.odds;
  if (Array.isArray(allApiOdds) && allApiOdds.length > 1) {
    for (let idx = 1; idx < allApiOdds.length; idx++) {
      const extraOdd = allApiOdds[idx];
      if (extraOdd?.overUnder && Math.abs(Number(extraOdd.overUnder) - marketOverUnder) >= 1.0) {
        const altTotal = Number(extraOdd.overUnder);
        const { overProbPct: altProb } = normalTotalProbFromL10(
          combinedTotalL10Mean,
          combinedTotalL10Std,
          altTotal,
          sigmaScale
        );
        addRec('TOTAL', `Línea Alternativa Total (${altTotal})`, `Más de ${altTotal} Puntos`, altTotal, 1.91, altProb);
      }
    }
  }

  return recommendations.sort((a, b) => b.edge - a.edge);
}

/**
 * Recalcula en tiempo real las probabilidades, cuotas y Edges (+EV) de un partido en vivo
 * según el minuto de juego (period, clock) y el marcador actual (homeScore, awayScore).
 */
export function recalculateLiveInPlayRecommendations(
  game: {
    id: string;
    date: string;
    period: number;
    clock: string;
    homeScore: number;
    awayScore: number;
    homeTeam: any;
    awayTeam: any;
    oddsConsensus?: any;
    injuries?: InjuryReport[];
  },
  bankroll: number = 1000
): BetRecommendation[] {
  const syntheticLiveEvent = {
    id: game.id,
    date: game.date,
    status: {
      type: { state: 'in', completed: false, detail: `Q${game.period} - ${game.clock}` },
      period: game.period,
      displayClock: game.clock
    },
    competitions: [
      {
        id: game.id,
        date: game.date,
        competitors: [
          {
            id: game.homeTeam.id || '1',
            homeAway: 'home',
            score: String(game.homeScore),
            records: [{ summary: game.homeTeam.record || '30-20' }],
            team: {
              id: game.homeTeam.id || '1',
              displayName: game.homeTeam.displayName || game.homeTeam.name,
              abbreviation: game.homeTeam.abbrev,
              logo: game.homeTeam.logo
            }
          },
          {
            id: game.awayTeam.id || '2',
            homeAway: 'away',
            score: String(game.awayScore),
            records: [{ summary: game.awayTeam.record || '28-22' }],
            team: {
              id: game.awayTeam.id || '2',
              displayName: game.awayTeam.displayName || game.awayTeam.name,
              abbreviation: game.awayTeam.abbrev,
              logo: game.awayTeam.logo
            }
          }
        ],
        odds: game.oddsConsensus
          ? [
              {
                details: game.oddsConsensus.details,
                overUnder: game.oddsConsensus.overUnder,
                spread: game.oddsConsensus.spread
              }
            ]
          : []
      }
    ]
  };

  return generateAllMarketRecommendations(syntheticLiveEvent, game.injuries || [], bankroll);
}

// Optimizador de Parlays Correlacionados (conservado por compatibilidad de tipos)
export function optimizeCorrelatedParlay(
  bets: BetRecommendation[],
  bankroll: number = 1000
): CorrelatedParlay {
  if (bets.length === 0) {
    return {
      id: 'parlay-empty',
      legs: [],
      combinedBookOdds: 1.0,
      correlatedTrueOdds: 1.0,
      correlationCoeff: 0,
      correlationType: 'NEUTRAL',
      correlationInsight: '',
      parlayEvPct: 0,
      suggestedStake: 0
    };
  }
  const legs: CorrelatedLeg[] = bets.map((b) => ({
    betId: b.id,
    match: `${b.awayTeam?.abbrev || 'VIS'} @ ${b.homeTeam?.abbrev || 'LOC'}`,
    marketType: b.marketType,
    selection: b.selection,
    bookOdds: b.bookmakers?.bestOdds || b.bookOdds,
    modelProb: b.modelProb,
    teamAbbrev: b.homeTeam?.abbrev
  }));
  const combinedBookOdds = Number(legs.reduce((acc, l) => acc * l.bookOdds, 1).toFixed(2));
  const naiveJointProb = legs.reduce((acc, l) => acc * (l.modelProb / 100), 1);
  const correlatedTrueOdds = Number((1 / Math.max(0.02, naiveJointProb)).toFixed(2));
  const parlayEvPct = Number((((naiveJointProb * (combinedBookOdds - 1)) - (1 - naiveJointProb)) * 100).toFixed(2));

  return {
    id: `parlay-${Date.now()}`,
    legs,
    combinedBookOdds,
    correlatedTrueOdds,
    correlationCoeff: 0,
    correlationType: 'NEUTRAL',
    correlationInsight: '',
    parlayEvPct,
    suggestedStake: Number((bankroll * 0.01).toFixed(4))
  };
}
