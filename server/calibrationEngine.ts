import { ModelCalibrationState, BetAuditLog } from '../src/types/index.ts';

export const MIN_CALIBRATION_SAMPLES = 200;

const INITIAL_CLEAN_STATE: ModelCalibrationState = {
  version: 'v4.0-Collecting200',
  lastCalibratedAt: new Date().toISOString(),
  sampleSize: 0,
  brierScore: 0,
  marketBrierScore: 0,
  brierDiffVsMarket: 0,
  marketBlendWeight: 1.0,
  calibrationErrorPct: 0,
  plattIntercept: 0,
  plattSlope: 1.0,
  overallAccuracyPct: 0,
  roiSimulatedPct: 0,
  calibrated: false,
  historyPoints: []
};

function clampLogitProb(p: number): number {
  return Math.min(0.995, Math.max(0.005, p));
}

function probToLogit(p: number): number {
  const safe = clampLogitProb(p);
  return Math.log(safe / (1 - safe));
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

class CalibrationEngine {
  private state: ModelCalibrationState = { ...INITIAL_CLEAN_STATE };

  public getState(): ModelCalibrationState {
    return { ...this.state };
  }

  public isCalibrated(): boolean {
    return Boolean(this.state.calibrated && this.state.sampleSize >= MIN_CALIBRATION_SAMPLES);
  }

  public hydrateState(saved: Partial<ModelCalibrationState> | null | undefined): void {
    if (!saved || typeof saved !== 'object') return;
    if (typeof saved.sampleSize !== 'number' || saved.sampleSize < 0) return;

    const isActive = Boolean(saved.calibrated && saved.sampleSize >= MIN_CALIBRATION_SAMPLES);
    this.state = {
      ...INITIAL_CLEAN_STATE,
      ...saved,
      calibrated: isActive,
      marketBlendWeight:
        isActive && typeof saved.marketBlendWeight === 'number'
          ? Math.min(1.0, Math.max(0.0, saved.marketBlendWeight))
          : 1.0,
      plattSlope:
        isActive && typeof saved.plattSlope === 'number'
          ? Math.min(1.25, Math.max(0.75, saved.plattSlope))
          : 1.0,
      plattIntercept:
        isActive && typeof saved.plattIntercept === 'number'
          ? Math.min(0.35, Math.max(-0.35, saved.plattIntercept))
          : 0,
      historyPoints: Array.isArray(saved.historyPoints) ? saved.historyPoints.slice(-10) : []
    };
  }

  /**
   * Apply market-vs-model calibration ONLY once validated with >= 200 qualified real-odds samples.
   * Otherwise returns rawProb completely unclipped.
   */
  public calibrateProbability(rawProb: number, marketImpliedProb?: number): number {
    if (!this.isCalibrated()) {
      return Number(Math.min(99.5, Math.max(0.5, rawProb)).toFixed(1));
    }

    const modelLogit = probToLogit(rawProb / 100);
    const weight = this.state.marketBlendWeight ?? 1.0;

    let combinedLogit = this.state.plattSlope * modelLogit + this.state.plattIntercept;
    if (typeof marketImpliedProb === 'number' && marketImpliedProb > 0.5 && marketImpliedProb < 99.5) {
      const marketLogit = probToLogit(marketImpliedProb / 100);
      combinedLogit = weight * modelLogit + (1 - weight) * marketLogit + this.state.plattIntercept;
    }

    const calibrated = sigmoid(combinedLogit);
    return Number((clampLogitProb(calibrated) * 100).toFixed(1));
  }

  /**
   * Compares raw model probabilities against real market implied probabilities
   * on all settled real-odds bets (deduplicated to one side per game & market).
   * Displayed ROI and accuracy remain strictly based on filtered picks (passedFilter !== false).
   * Activates calibrated blending ONLY when sampleSize >= 200 and out-of-sample Brier Score improves.
   */
  public recalibrate(history: BetAuditLog[]): ModelCalibrationState {
    const getRawModelProb = (bet: BetAuditLog): number =>
      typeof bet.rawModelProb === 'number' ? bet.rawModelProb : bet.modelProb;

    const allRealOdds = history.filter((h) => {
      if (h.resultStatus !== 'WIN' && h.resultStatus !== 'LOSS') return false;
      if (h.hasRealOdds === false) return false;
      const prob = getRawModelProb(h);
      return typeof prob === 'number' && prob > 0.5 && prob < 99.5;
    });

    if (allRealOdds.length === 0) {
      return this.getState();
    }

    // One side per game & market (avoid double counting opposing sides like Home/Away or Over/Under)
    const getGameMarketKey = (bet: BetAuditLog): string => {
      const gameKey = bet.gameId || bet.match || bet.id;
      if (bet.marketType === 'TEAM_TOTAL' && bet.selection) {
        const teamNorm = bet.selection
          .toLowerCase()
          .replace(/(?:más de|mas de|menos de|over|under|total|[><+\-\d.,])/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (teamNorm) return `${gameKey}__${bet.marketType}__${teamNorm}`;
      }
      return `${gameKey}__${bet.marketType}`;
    };

    // Deterministic tie-breaking independent of outcome (prefer filtered side, then id ascending)
    const sortedForDedup = [...allRealOdds].sort((a, b) => {
      const aPref = a.passedFilter === true ? 0 : 1;
      const bPref = b.passedFilter === true ? 0 : 1;
      if (aPref !== bPref) return aPref - bPref;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });

    const seenGameMarkets = new Set<string>();
    const qualified: BetAuditLog[] = [];
    for (const bet of sortedForDedup) {
      const key = getGameMarketKey(bet);
      if (seenGameMarkets.has(key)) continue;
      seenGameMarkets.add(key);
      qualified.push(bet);
    }

    const filteredForDisplay = allRealOdds.filter((h) => h.passedFilter !== false);

    const getMarketProbDecimal = (bet: BetAuditLog): number => {
      if (typeof bet.closingOdds === 'number' && bet.closingOdds > 1.01) {
        return clampLogitProb(1 / bet.closingOdds);
      }
      if (typeof bet.impliedProb === 'number' && bet.impliedProb > 0.5 && bet.impliedProb < 99.5) {
        return clampLogitProb(bet.impliedProb / 100);
      }
      if (typeof bet.bookOdds === 'number' && bet.bookOdds > 1.01) {
        return clampLogitProb(1 / bet.bookOdds);
      }
      return 0.5;
    };

    let modelBrierSum = 0;
    let marketBrierSum = 0;

    for (const bet of qualified) {
      const outcome = bet.resultStatus === 'WIN' ? 1 : 0;
      const pModel = clampLogitProb(getRawModelProb(bet) / 100);
      const pMarket = getMarketProbDecimal(bet);
      modelBrierSum += Math.pow(pModel - outcome, 2);
      marketBrierSum += Math.pow(pMarket - outcome, 2);
    }

    let winCount = 0;
    let totalWagered = 0;
    let totalPnl = 0;
    for (const bet of filteredForDisplay) {
      const outcome = bet.resultStatus === 'WIN' ? 1 : 0;
      if (outcome === 1) winCount++;
      const stake = Number(bet.actualStake || bet.suggestedStake || 10);
      totalWagered += stake;
      totalPnl += outcome === 1 ? stake * ((bet.bookOdds || 1.9) - 1) : -stake;
    }

    const rawBrierScore = Number((modelBrierSum / qualified.length).toFixed(4));
    const marketBrierScore = Number((marketBrierSum / qualified.length).toFixed(4));
    const brierDiffVsMarket = Number((rawBrierScore - marketBrierScore).toFixed(4));
    const overallAccuracyPct =
      filteredForDisplay.length > 0 ? Number(((winCount / filteredForDisplay.length) * 100).toFixed(1)) : 0;
    const realRoiPct = totalWagered > 0 ? Number(((totalPnl / totalWagered) * 100).toFixed(1)) : 0;
    const todayStr = new Date().toISOString().split('T')[0];

    // Before 200 real settled samples: report honest model vs market metrics without altering probabilities
    if (qualified.length < MIN_CALIBRATION_SAMPLES) {
      const nextHistory = [
        ...this.state.historyPoints.slice(-9),
        { date: todayStr, brierScore: rawBrierScore, marketBrierScore, accuracy: overallAccuracyPct }
      ];
      this.state = {
        ...this.state,
        version: `v4.0-Collecting (${qualified.length}/${MIN_CALIBRATION_SAMPLES})`,
        lastCalibratedAt: new Date().toISOString(),
        sampleSize: qualified.length,
        brierScore: rawBrierScore,
        marketBrierScore,
        brierDiffVsMarket,
        marketBlendWeight: 1.0,
        calibrationErrorPct: Number((rawBrierScore * 16).toFixed(1)),
        plattIntercept: 0,
        plattSlope: 1.0,
        overallAccuracyPct,
        roiSimulatedPct: realRoiPct,
        calibrated: false,
        historyPoints: nextHistory
      };
      return this.getState();
    }

    // Chronological split: 75% train, 25% out-of-sample holdout
    const chronological = [...qualified].sort(
      (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
    );
    const splitIdx = Math.floor(chronological.length * 0.75);
    const train = chronological.slice(0, splitIdx);
    const valid = chronological.slice(splitIdx);

    // Search optimal blend weight w in [0, 1] and intercept in [-0.25, 0.25] minimizing Brier Score on train
    // p_cal = sigmoid(w * logit(p_model) + (1 - w) * logit(p_market) + intercept)
    let bestW = 1.0;
    let bestIntercept = 0.0;
    let bestTrainBrier = Infinity;

    for (let wStep = 0; wStep <= 20; wStep++) {
      const w = wStep / 20;
      for (let iStep = -5; iStep <= 5; iStep++) {
        const intercept = iStep * 0.05;
        let sumErr = 0;
        for (const bet of train) {
          const y = bet.resultStatus === 'WIN' ? 1 : 0;
          const pPred = sigmoid(w * probToLogit(getRawModelProb(bet) / 100) + (1 - w) * probToLogit(getMarketProbDecimal(bet)) + intercept);
          sumErr += Math.pow(pPred - y, 2);
        }
        const avgErr = sumErr / train.length;
        if (avgErr < bestTrainBrier) {
          bestTrainBrier = avgErr;
          bestW = w;
          bestIntercept = intercept;
        }
      }
    }

    // Out-of-sample validation check against raw model and market
    let validRawBrier = 0;
    let validMarketBrier = 0;
    let validCalBrier = 0;
    for (const bet of valid) {
      const y = bet.resultStatus === 'WIN' ? 1 : 0;
      const pRaw = clampLogitProb(getRawModelProb(bet) / 100);
      const pMkt = getMarketProbDecimal(bet);
      const pCal = sigmoid(bestW * probToLogit(pRaw) + (1 - bestW) * probToLogit(pMkt) + bestIntercept);
      validRawBrier += Math.pow(pRaw - y, 2);
      validMarketBrier += Math.pow(pMkt - y, 2);
      validCalBrier += Math.pow(pCal - y, 2);
    }

    const validRawAvg = valid.length > 0 ? validRawBrier / valid.length : rawBrierScore;
    const validMarketAvg = valid.length > 0 ? validMarketBrier / valid.length : marketBrierScore;
    const validCalAvg = valid.length > 0 ? validCalBrier / valid.length : rawBrierScore;

    const improvedOutOfSample = valid.length >= 25 && validCalAvg < validRawAvg;
    const finalWeight = improvedOutOfSample ? Number(bestW.toFixed(2)) : 1.0;
    const finalIntercept = improvedOutOfSample ? Number(bestIntercept.toFixed(3)) : 0.0;
    const finalBrier = Number((improvedOutOfSample ? validCalAvg : validRawAvg).toFixed(4));
    const finalMarketBrier = Number(validMarketAvg.toFixed(4));
    const finalDiff = Number((finalBrier - finalMarketBrier).toFixed(4));

    const nextHistory = [
      ...this.state.historyPoints.slice(-9),
      { date: todayStr, brierScore: finalBrier, marketBrierScore: finalMarketBrier, accuracy: overallAccuracyPct }
    ];

    this.state = {
      version: improvedOutOfSample ? 'v4.1-MarketBlendValidated' : 'v4.0-HoldoutNotImproved',
      lastCalibratedAt: new Date().toISOString(),
      sampleSize: qualified.length,
      brierScore: finalBrier,
      marketBrierScore: finalMarketBrier,
      brierDiffVsMarket: finalDiff,
      marketBlendWeight: finalWeight,
      calibrationErrorPct: Number((finalBrier * 16).toFixed(1)),
      plattIntercept: finalIntercept,
      plattSlope: 1.0,
      overallAccuracyPct,
      roiSimulatedPct: realRoiPct,
      calibrated: improvedOutOfSample,
      historyPoints: nextHistory
    };

    return this.getState();
  }
}

export const calibrationEngine = new CalibrationEngine();
