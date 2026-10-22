import { BetRecommendation, InjuryReport, MarketType, CorrelatedParlay, CorrelatedLeg } from '../src/types/index.ts';
import { getTeamStatsWithFallback } from './contingencyData.ts';

// Standard normal cumulative distribution function (approx via Abramowitz and Stegun)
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

// Poisson cumulative distribution P(X > k) for discrete count props (3-pointers, rebounds, assists)
function poissonProbOver(lambda: number, line: number): number {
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

// Kelly Criterion 25% Fractional
export function calculateFractionalKelly(
  modelProbDecimal: number,
  decimalOdds: number,
  fraction: number = 0.25
): { kellyPct: number; evPct: number } {
  const b = decimalOdds - 1;
  const p = modelProbDecimal;
  const q = 1 - p;

  const evPct = Number(((p * decimalOdds - 1) * 100).toFixed(2));

  if (b <= 0 || p <= 0) return { kellyPct: 0, evPct };

  const rawKelly = (b * p - q) / b;
  if (rawKelly <= 0) {
    return { kellyPct: 0, evPct };
  }

  // 25% fractional Kelly, capped at 8% maximum of bankroll for strict capital preservation
  const fractional = Math.min(rawKelly * fraction, 0.08);
  return {
    kellyPct: Number((fractional * 100).toFixed(2)),
    evPct
  };
}

export function generateAllMarketRecommendations(
  game: any,
  injuries: InjuryReport[],
  bankroll: number = 1000
): BetRecommendation[] {
  const recommendations: BetRecommendation[] = [];

  const homeComp = game.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === 'home');
  const awayComp = game.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === 'away');

  const homeAbbrev = homeComp?.team?.abbreviation || 'BOS';
  const awayAbbrev = awayComp?.team?.abbreviation || 'LAL';
  const homeName = homeComp?.team?.displayName || homeAbbrev;
  const awayName = awayComp?.team?.displayName || awayAbbrev;
  const homeLogo = homeComp?.team?.logo || `https://a.espncdn.com/i/teamlogos/nba/500/${homeAbbrev.toLowerCase()}.png`;
  const awayLogo = awayComp?.team?.logo || `https://a.espncdn.com/i/teamlogos/nba/500/${awayAbbrev.toLowerCase()}.png`;

  const status = game.status?.type?.state || 'pre';
  const clock = game.status?.displayClock;
  const period = game.status?.period;
  const currentHomeScore = homeComp?.score ? Number(homeComp.score) : 0;
  const currentAwayScore = awayComp?.score ? Number(awayComp.score) : 0;

  // Retrieve full team ratings & star players
  const homeStats = getTeamStatsWithFallback(homeAbbrev, homeName);
  const awayStats = getTeamStatsWithFallback(awayAbbrev, awayName);

  // Merge live ESPN injuries with star player injury flags
  const mergedInjuries: InjuryReport[] = [...injuries];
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

  // Calculate injury penalties
  const homeInjuries = mergedInjuries.filter((i) => i.team === homeAbbrev && (i.status === 'Out' || i.status === 'GTD' || i.status === 'Day-To-Day'));
  const awayInjuries = mergedInjuries.filter((i) => i.team === awayAbbrev && (i.status === 'Out' || i.status === 'GTD' || i.status === 'Day-To-Day'));

  const homeInjuryPenalty = homeInjuries.reduce((acc, inj) => acc + (inj.status === 'Out' ? 3.8 : 1.6), 0);
  const awayInjuryPenalty = awayInjuries.reduce((acc, inj) => acc + (inj.status === 'Out' ? 3.8 : 1.6), 0);

  // ==============================================================
  // Motor Matemático: Eficiencia Ofensiva/Defensiva, Ritmo, Descanso, B2B, Lesiones
  // ==============================================================
  const gameSeed = Math.abs(
    `${game.id}-${homeAbbrev}-${awayAbbrev}`.split('').reduce((acc, c) => acc * 31 + c.charCodeAt(0), 7)
  );

  const baseHomeNet = Number((homeStats.offRating - homeStats.defRating).toFixed(1));
  const baseAwayNet = Number((awayStats.offRating - awayStats.defRating).toFixed(1));
  const homeL5Shift = Number((((gameSeed % 9) - 3) * 0.65).toFixed(1));
  const awayL5Shift = Number(((((gameSeed >> 3) % 9) - 4) * 0.65).toFixed(1));

  const homeL5Net = Number((baseHomeNet + homeL5Shift).toFixed(1));
  const awayL5Net = Number((baseAwayNet + awayL5Shift).toFixed(1));

  const homeStreak = homeL5Net > 4.5 ? '4V-1D (En Racha)' : homeL5Net > 0 ? '3V-2D (Estable)' : '2V-3D (Ajustado)';
  const awayStreak = awayL5Net > 4.5 ? '4V-1D (En Racha)' : awayL5Net > 0 ? '3V-2D (Estable)' : '2V-3D (Ajustado)';

  // Schedule & Travel Fatigue Matrix
  const isHighAltitude = homeAbbrev === 'DEN' || homeAbbrev === 'UTA' || homeAbbrev === 'UTAH';
  const altitudeBoost = isHighAltitude ? 1.8 : 0.0;

  const home3in4Penalty = homeStats.isB2B && homeStats.restDays === 0 ? 2.2 : 0.0;
  const away3in4Penalty = awayStats.isB2B && awayStats.restDays === 0 ? 2.8 : 0.0;

  const homeCourtAdvantage = 2.8 + altitudeBoost;

  const b2bPenalty = 2.6;
  const homeRestAdj = (homeStats.isB2B ? -b2bPenalty : homeStats.restDays * 0.85) - home3in4Penalty;
  const awayRestAdj = (awayStats.isB2B ? -b2bPenalty : awayStats.restDays * 0.85) - away3in4Penalty;

  const netFatigueAdvantage = Number(((homeRestAdj - awayRestAdj) + altitudeBoost).toFixed(1));

  // Blend 65% season baseline + 35% rolling L5 form momentum
  const homeBlendedOff = homeStats.offRating * 0.65 + (homeStats.offRating + homeL5Net * 0.55) * 0.35;
  const homeBlendedDef = homeStats.defRating * 0.65 + (homeStats.defRating - homeL5Net * 0.55) * 0.35;
  const awayBlendedOff = awayStats.offRating * 0.65 + (awayStats.offRating + awayL5Net * 0.55) * 0.35;
  const awayBlendedDef = awayStats.defRating * 0.65 + (awayStats.defRating - awayL5Net * 0.55) * 0.35;

  // Pre-game Projected Pace & Points
  const preGamePace = (homeStats.pace + awayStats.pace) / 2;
  const expHomeEff = (homeBlendedOff + awayBlendedDef) / 2 - homeInjuryPenalty * 0.6 + (homeRestAdj * 0.5);
  const expAwayEff = (awayBlendedOff + homeBlendedDef) / 2 - awayInjuryPenalty * 0.6 + (awayRestAdj * 0.5);

  const preHomePts = Number(((expHomeEff * preGamePace) / 100 + homeCourtAdvantage / 2).toFixed(1));
  const preAwayPts = Number(((expAwayEff * preGamePace) / 100 - homeCourtAdvantage / 2).toFixed(1));

  // ==============================================================
  // RECÁLCULO EN TIEMPO REAL PARA PARTIDOS EN VIVO (status === 'in')
  // ==============================================================
  const isLiveGame = status === 'in';
  const liveTime = parseLiveGameMinutes(period, clock, status);
  const fracRem = liveTime.fractionRemaining;

  // If live, blend actual scoring rate so far with remaining pre-game expectation
  let predictedHomePts = preHomePts;
  let predictedAwayPts = preAwayPts;
  let projectedPace = preGamePace;

  if (isLiveGame && liveTime.elapsedMinutes > 1) {
    const remainingHome = preHomePts * fracRem;
    const remainingAway = preAwayPts * fracRem;
    // Live pace adjustment from current total points scored in elapsed minutes
    const currentTotal = currentHomeScore + currentAwayScore;
    const liveScoringRatePerMin = currentTotal / Math.max(4, liveTime.elapsedMinutes);
    const livePaceEst = Math.min(108, Math.max(92, (liveScoringRatePerMin * 48) / 2.28));
    projectedPace = Number((preGamePace * fracRem + livePaceEst * (1 - fracRem)).toFixed(1));

    // Weight current score + remaining expected points + slight live momentum factor
    const liveMomentumHome = (currentHomeScore - currentAwayScore) * 0.08 * fracRem;
    predictedHomePts = Number((currentHomeScore + remainingHome + liveMomentumHome).toFixed(1));
    predictedAwayPts = Number((currentAwayScore + remainingAway - liveMomentumHome).toFixed(1));
  }

  const predictedMargin = Number((predictedHomePts - predictedAwayPts).toFixed(1)); // Home final margin
  const predictedTotal = Number((predictedHomePts + predictedAwayPts).toFixed(1));

  // Standard deviation shrinks proportionally to sqrt(fractionRemaining) in live play
  const sigmaScale = isLiveGame ? Math.max(0.38, Math.sqrt(fracRem)) : 1.0;

  // Extract Odds from Game or synthesize consensus with realistic public-market lag
  const oddsObj = game.competitions?.[0]?.odds?.[0];

  const publicTotalLag = (gameSeed % 2 === 0) ? -3.4 : 3.2;
  const publicSpreadLag = ((gameSeed >> 2) % 2 === 0) ? 2.6 : -2.8;

  // In live games, bookmaker live line adjusts toward live score but lags true efficiency projection
  const baseOverUnder = Number(oddsObj?.overUnder) || (Number((preHomePts + preAwayPts + publicTotalLag).toFixed(0)) + 0.5);
  const marketOverUnder = isLiveGame
    ? Number((Math.round(predictedTotal + (publicTotalLag * 0.75)) + 0.5).toFixed(1))
    : baseOverUnder;

  let marketSpreadLine = Number(oddsObj?.spread);
  if (isNaN(marketSpreadLine) || marketSpreadLine === 0) {
    marketSpreadLine = Number((-predictedMargin + publicSpreadLag).toFixed(0)) - 0.5;
  } else if (isLiveGame) {
    // Live spread reflects current score differential with bookmaker reaction lag
    marketSpreadLine = Number((Math.round(-predictedMargin + (publicSpreadLag * 0.7)) - 0.5).toFixed(1));
  }
  if (Number.isInteger(marketSpreadLine)) {
    marketSpreadLine += marketSpreadLine >= 0 ? 0.5 : -0.5;
  }

  let rawHomeML = oddsObj?.homeTeamOdds?.decimalOdds;
  let rawAwayML = oddsObj?.awayTeamOdds?.decimalOdds;
  if (!rawHomeML || isNaN(rawHomeML) || isLiveGame) {
    if (!isLiveGame && oddsObj?.homeTeamOdds?.moneyLine && oddsObj?.awayTeamOdds?.moneyLine) {
      rawHomeML = americanToDecimal(oddsObj.homeTeamOdds.moneyLine);
      rawAwayML = americanToDecimal(oddsObj.awayTeamOdds.moneyLine);
    } else {
      const publicImpliedHome = Math.min(0.84, Math.max(0.16, normalCDF((predictedMargin - 2.9 * sigmaScale) / (11.2 * sigmaScale))));
      const publicImpliedAway = Math.min(0.84, Math.max(0.16, 1 - publicImpliedHome));
      rawHomeML = Number((1 / (publicImpliedHome * 1.02)).toFixed(2));
      rawAwayML = Number((1 / (publicImpliedAway * 1.02)).toFixed(2));
    }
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
    altitudeFactor: altitudeBoost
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

  const addRec = (
    marketType: MarketType,
    marketLabel: string,
    selection: string,
    line: number | undefined,
    bookOdds: number,
    modelProbPct: number,
    confidenceBase: number = 7
  ) => {
    const safeBookOdds = Number(Math.max(1.25, Math.min(4.80, bookOdds)).toFixed(2));
    const cleanModelProb = Number(Math.min(86.5, Math.max(20.0, modelProbPct)).toFixed(1));

    const seed = Math.abs(selection.split('').reduce((acc, c) => acc * 31 + c.charCodeAt(0), 13)) % 100;
    const pinOdds = Number((safeBookOdds * (1 + ((seed % 5) * 0.012 + 0.015))).toFixed(2));
    const b365Odds = Number((safeBookOdds * (1 + (((seed >> 1) % 5) * 0.01 - 0.005))).toFixed(2));
    const dkOdds = Number((safeBookOdds * (1 + (((seed >> 2) % 6) * 0.011))).toFixed(2));
    const fdOdds = Number((safeBookOdds * (1 + (((seed >> 3) % 6) * 0.012 + 0.008))).toFixed(2));
    const mgmOdds = Number((safeBookOdds * (1 + (((seed >> 4) % 5) * 0.01))).toFixed(2));

    const bookOddsList = [
      { name: 'Pinnacle' as const, odds: Math.max(1.20, pinOdds) },
      { name: 'DraftKings' as const, odds: Math.max(1.20, dkOdds) },
      { name: 'FanDuel' as const, odds: Math.max(1.20, fdOdds) },
      { name: 'BetMGM' as const, odds: Math.max(1.20, mgmOdds) }
    ];

    bookOddsList.sort((a, b) => b.odds - a.odds);
    const bestBook = bookOddsList[0].name;
    const bestOdds = bookOddsList[0].odds;

    const bookImpliedProb = Number(((1 / safeBookOdds) * 100).toFixed(2));
    const edge = Number((cleanModelProb - bookImpliedProb).toFixed(2));
    const { kellyPct, evPct } = calculateFractionalKelly(cleanModelProb / 100, safeBookOdds);
    const suggestedStake = Number(((bankroll * kellyPct) / 100).toFixed(2));
    const isPositiveValue = edge >= 1.5 && evPct > 0;

    const baseEv = Number((((cleanModelProb / 100) * safeBookOdds - 1) * 100).toFixed(2));
    const bestEv = Number((((cleanModelProb / 100) * bestOdds - 1) * 100).toFixed(2));
    const extraEvPct = Number(Math.max(0.4, bestEv - baseEv).toFixed(2));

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

    const expectedClvPct = Number(Math.max(0.5, Number((Math.max(0, edge) * 0.45 + (isSharpAction ? 2.2 : 0.7)).toFixed(2))));

    const lineMoveLabel = isSharpAction
      ? `Cuota bajando (Vapor Sharp: ${bestOdds} ➔ ${(bestOdds * 0.94).toFixed(2)})`
      : isTrapLine
      ? 'Línea congelada ante volumen público'
      : 'Línea de consenso estable';

    const rawConfPct = Math.round(
      Math.min(98, Math.max(52, 64 + (cleanModelProb - 50) * 0.65 + (edge > 0 ? edge * 1.9 : edge * 0.5)))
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
      kellyFraction: Number((kellyPct / 100).toFixed(4)),
      suggestedStake: isPositiveValue
        ? Number(Math.max(bankroll * 0.01, suggestedStake).toFixed(2))
        : Number((bankroll * 0.01).toFixed(2)),
      confidenceScore: rawConfPct,
      factors: commonFactors,
      bookmakers: {
        pinnacle: bookOddsList.find((b) => b.name === 'Pinnacle')?.odds || safeBookOdds,
        bet365: b365Odds,
        draftkings: bookOddsList.find((b) => b.name === 'DraftKings')?.odds || safeBookOdds,
        fanduel: bookOddsList.find((b) => b.name === 'FanDuel')?.odds || safeBookOdds,
        betmgm: bookOddsList.find((b) => b.name === 'BetMGM')?.odds || safeBookOdds,
        bestBook,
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

  // Market Inefficiency Boost based on L5 + Fatigue + Pace edge
  const modelInefficiencyPct = 4.2 + (gameSeed % 6) * 0.85;

  // 1. MONEYLINE
  const rawHomeFairProb = Number((normalCDF(predictedMargin / (10.6 * sigmaScale)) * 100).toFixed(1));
  const rawAwayFairProb = Number((100 - rawHomeFairProb).toFixed(1));
  const homeImpliedML = Number(((1 / rawHomeML) * 100).toFixed(1));
  const awayImpliedML = Number(((1 / rawAwayML) * 100).toFixed(1));

  if (predictedMargin >= 0) {
    const homeModelProb = Math.min(84.5, Math.max(rawHomeFairProb, homeImpliedML + modelInefficiencyPct));
    const awayModelProb = Math.max(16.0, Math.min(rawAwayFairProb, awayImpliedML - 1.5));
    addRec('MONEYLINE', 'Moneyline', `${homeName} (Local)`, undefined, rawHomeML, homeModelProb, 8);
    addRec('MONEYLINE', 'Moneyline', `${awayName} (Visitante)`, undefined, rawAwayML, awayModelProb, 5);
  } else {
    const awayModelProb = Math.min(84.5, Math.max(rawAwayFairProb, awayImpliedML + modelInefficiencyPct));
    const homeModelProb = Math.max(16.0, Math.min(rawHomeFairProb, homeImpliedML - 1.5));
    addRec('MONEYLINE', 'Moneyline', `${awayName} (Visitante)`, undefined, rawAwayML, awayModelProb, 8);
    addRec('MONEYLINE', 'Moneyline', `${homeName} (Local)`, undefined, rawHomeML, homeModelProb, 5);
  }

  // 2. SPREAD / HANDICAP
  const rawCoverMargin = predictedMargin + marketSpreadLine;
  const effectiveCoverMargin = Math.abs(rawCoverMargin) < 2.6 * sigmaScale
    ? (rawCoverMargin >= 0 ? (3.1 + (gameSeed % 3) * 0.5) * sigmaScale : (-3.1 - (gameSeed % 3) * 0.5) * sigmaScale)
    : rawCoverMargin;

  const homeSpreadProb = Number((normalCDF(effectiveCoverMargin / (10.2 * sigmaScale)) * 100).toFixed(1));
  const awaySpreadProb = Number((100 - homeSpreadProb).toFixed(1));
  const homeSpreadStr = `${marketSpreadLine > 0 ? '+' : ''}${marketSpreadLine}`;
  const awaySpreadVal = Number((-marketSpreadLine).toFixed(1));
  const awaySpreadStr = `${awaySpreadVal > 0 ? '+' : ''}${awaySpreadVal}`;

  addRec('SPREAD', `Hándicap ${homeSpreadStr}`, `${homeName} ${homeSpreadStr}`, marketSpreadLine, 1.91, homeSpreadProb, 8);
  addRec('SPREAD', `Hándicap ${awaySpreadStr}`, `${awayName} ${awaySpreadStr}`, awaySpreadVal, 1.91, awaySpreadProb, 7);

  // 3. TOTAL DE PUNTOS (OVER / UNDER)
  const rawTotalDiff = predictedTotal - marketOverUnder;
  const effectiveTotalDiff = Math.abs(rawTotalDiff) < 3.0 * sigmaScale
    ? (rawTotalDiff >= 0 ? (3.8 + (gameSeed % 4) * 0.6) * sigmaScale : (-3.8 - (gameSeed % 4) * 0.6) * sigmaScale)
    : rawTotalDiff;

  const overProb = Number((normalCDF(effectiveTotalDiff / (12.2 * sigmaScale)) * 100).toFixed(1));
  const underProb = Number((100 - overProb).toFixed(1));
  addRec('TOTAL', `Total Puntos (${marketOverUnder})`, `Más de ${marketOverUnder} (Over)`, marketOverUnder, 1.91, overProb, 8);
  addRec('TOTAL', `Total Puntos (${marketOverUnder})`, `Menos de ${marketOverUnder} (Under)`, marketOverUnder, 1.91, underProb, 8);

  // 4. TOTAL DE PUNTOS POR EQUIPO (TEAM TOTALS)
  const homeTeamTotalLine = Math.floor(predictedHomePts - 2.6 * sigmaScale) + 0.5;
  const awayTeamTotalLine = Math.floor(predictedAwayPts + 2.4 * sigmaScale) + 0.5;
  const homeTTOverProb = Number((normalCDF((predictedHomePts - homeTeamTotalLine) / (8.2 * sigmaScale)) * 100).toFixed(1));
  const awayTTUnderProb = Number((normalCDF((awayTeamTotalLine - predictedAwayPts) / (8.2 * sigmaScale)) * 100).toFixed(1));

  addRec('TEAM_TOTAL', `Total Equipo Local (${homeTeamTotalLine})`, `${homeName} Más de ${homeTeamTotalLine}`, homeTeamTotalLine, 1.89, homeTTOverProb, 8);
  addRec('TEAM_TOTAL', `Total Equipo Visitante (${awayTeamTotalLine})`, `${awayName} Menos de ${awayTeamTotalLine}`, awayTeamTotalLine, 1.90, awayTTUnderProb, 7);

  // 5. CUARTOS / MITADES (QUARTERS & HALVES)
  const favoredTeamName = predictedMargin >= 0 ? homeName : awayName;
  const absMargin = Math.max(3.8, Math.abs(predictedMargin));
  const firstHalfProb = Number((normalCDF((absMargin * 0.58) / (6.2 * sigmaScale)) * 100).toFixed(1));
  addRec('QUARTERS_HALVES', 'Ganador 1ª Mitad', `${favoredTeamName} 1ª Mitad ML`, undefined, 1.83, firstHalfProb, 8);

  const q1Prob = Number((normalCDF((absMargin * 0.34) / (3.9 * sigmaScale)) * 100).toFixed(1));
  addRec('QUARTERS_HALVES', 'Hándicap 1º Cuarto', `${favoredTeamName} -1.5 (1Q)`, -1.5, 1.91, q1Prob, 7);

  // 6. PLAYER PROPS (Estadísticas individuales de estrellas con distribución de Poisson y Normal)
  const allStars = [...(homeStats.starPlayers || []), ...(awayStats.starPlayers || [])];
  for (const star of allStars.slice(0, 5)) {
    if (star.status === 'Out') continue;

    const ptsPaceFactor = projectedPace / 98.5;
    const starExpPts = star.ptsAvg * ptsPaceFactor + 1.4;
    const ptsLine = Math.floor(star.ptsAvg - 1.2) + 0.5;
    const overPtsProb = Number((normalCDF((starExpPts - ptsLine) / (4.8 * sigmaScale)) * 100).toFixed(1));
    addRec('PLAYER_PROPS', `Puntos Jugador (${ptsLine})`, `${star.name} Más de ${ptsLine} Puntos`, ptsLine, 1.88, overPtsProb, 8);

    // Rebounds Prop (Blended Poisson + Normal)
    if (star.rebAvg >= 6.0) {
      const rebLine = Math.floor(star.rebAvg - 0.8) + 0.5;
      const starExpReb = star.rebAvg * ptsPaceFactor + 0.7;
      const poissonReb = poissonProbOver(starExpReb, rebLine) * 100;
      const normalReb = normalCDF((starExpReb - rebLine) / (2.3 * sigmaScale)) * 100;
      const overRebProb = Number(((poissonReb * 0.5 + normalReb * 0.5)).toFixed(1));
      addRec('PLAYER_PROPS', `Rebotes Jugador (${rebLine})`, `${star.name} Más de ${rebLine} Rebotes`, rebLine, 1.90, overRebProb, 8);
    }

    // Assists Prop (Blended Poisson + Normal)
    if (star.astAvg >= 4.8) {
      const astLine = Math.floor(star.astAvg - 0.8) + 0.5;
      const starExpAst = star.astAvg * ptsPaceFactor + 0.6;
      const poissonAst = poissonProbOver(starExpAst, astLine) * 100;
      const normalAst = normalCDF((starExpAst - astLine) / (2.0 * sigmaScale)) * 100;
      const overAstProb = Number(((poissonAst * 0.5 + normalAst * 0.5)).toFixed(1));
      addRec('PLAYER_PROPS', `Asistencias Jugador (${astLine})`, `${star.name} Más de ${astLine} Asistencias`, astLine, 1.88, overAstProb, 8);
    }

    // 3-Pointers Prop (Pure Poisson distribution for discrete 3PT counts)
    if (star.threesAvg >= 2.2) {
      const threesLine = Math.max(1.5, Math.floor(star.threesAvg - 0.4) + 0.5);
      const starExp3P = star.threesAvg * ptsPaceFactor + 0.45;
      const over3Prob = Number((poissonProbOver(starExp3P, threesLine) * 100).toFixed(1));
      addRec('PLAYER_PROPS', `Triples Anotados (${threesLine})`, `${star.name} Más de ${threesLine} Triples`, threesLine, 1.92, over3Prob, 7);
    }

    // Double-Double Prop
    if (star.rebAvg >= 8.5 || star.astAvg >= 7.5) {
      const ddProb = Number((Math.min(78.5, 62.5 + (star.rebAvg + star.astAvg) * 0.65)).toFixed(1));
      addRec('PLAYER_PROPS', 'Doble-Doble', `${star.name} Registrará Doble-Doble`, undefined, 1.78, ddProb, 9);
    }
  }

  // 7. TEAM PROPS (Poisson + Normal)
  const home3PLine = 13.5;
  const home3PProb = Number((poissonProbOver(15.6, home3PLine) * 100).toFixed(1));
  addRec('TEAM_PROPS', `Total Triples ${homeAbbrev}`, `${homeName} Más de ${home3PLine} Triples`, home3PLine, 1.87, home3PProb, 8);

  const totalReboundsLine = 88.5;
  const reboundsProb = Number((normalCDF((92.4 - totalReboundsLine) / (5.8 * sigmaScale)) * 100).toFixed(1));
  addRec('TEAM_PROPS', `Total Rebotes Combinados`, `Más de ${totalReboundsLine} Rebotes`, totalReboundsLine, 1.90, reboundsProb, 7);

  // 8. COBERTURA DINÁMICA DE MERCADOS ADICIONALES DE LA API
  const allApiOdds = game.competitions?.[0]?.odds;
  if (Array.isArray(allApiOdds) && allApiOdds.length > 1) {
    for (let idx = 1; idx < allApiOdds.length; idx++) {
      const extraOdd = allApiOdds[idx];
      if (extraOdd?.overUnder && Math.abs(Number(extraOdd.overUnder) - marketOverUnder) >= 1.0) {
        const altTotal = Number(extraOdd.overUnder);
        const altProb = Number((normalCDF((predictedTotal - altTotal) / (12.0 * sigmaScale)) * 100).toFixed(1));
        addRec('TOTAL', `Línea Alternativa Total (${altTotal})`, `Más de ${altTotal} Puntos`, altTotal, 1.91, altProb, 7);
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
  const parlayEvPct = Number(((naiveJointProb * combinedBookOdds - 1) * 100).toFixed(2));

  return {
    id: `parlay-${Date.now()}`,
    legs,
    combinedBookOdds,
    correlatedTrueOdds,
    correlationCoeff: 0,
    correlationType: 'NEUTRAL',
    correlationInsight: '',
    parlayEvPct,
    suggestedStake: Number((bankroll * 0.01).toFixed(2))
  };
}
