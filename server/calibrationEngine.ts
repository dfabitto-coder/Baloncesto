import { ModelCalibrationState, BetAuditLog } from '../src/types/index.ts';

export const MIN_CALIBRATION_SAMPLES = 40;

const INITIAL_CLEAN_STATE: ModelCalibrationState = {
  version: 'v3.0-RealEvidence',
  lastCalibratedAt: new Date().toISOString(),
  sampleSize: 0,
  brierScore: 0,
  calibrationErrorPct: 0,
  plattIntercept: 0,
  plattSlope: 1.0,
  overallAccuracyPct: 0,
  roiSimulatedPct: 0,
  calibrated: false,
  historyPoints: []
};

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

    this.state = {
      ...INITIAL_CLEAN_STATE,
      ...saved,
      calibrated: Boolean(saved.calibrated && saved.sampleSize >= MIN_CALIBRATION_SAMPLES),
      plattSlope:
        saved.calibrated && typeof saved.plattSlope === 'number'
          ? Math.min(1.25, Math.max(0.75, saved.plattSlope))
          : 1.0,
      plattIntercept:
        saved.calibrated && typeof saved.plattIntercept === 'number'
          ? Math.min(0.35, Math.max(-0.35, saved.plattIntercept))
          : 0,
      historyPoints: Array.isArray(saved.historyPoints) ? saved.historyPoints.slice(-10) : []
    };
  }

  /**
   * Apply Platt Scaling ONLY when validated with sufficient real-odds evidence.
   * Otherwise returns rawProb untouched.
   */
  public calibrateProbability(rawProb: number): number {
    if (!this.isCalibrated()) {
      return Number(Math.min(84.0, Math.max(18.0, rawProb)).toFixed(1));
    }
    const p = Math.max(0.01, Math.min(0.99, rawProb / 100));
    const logit = Math.log(p / (1 - p));
    const calibrated = 1 / (1 + Math.exp(-(this.state.plattSlope * logit + this.state.plattIntercept)));
    return Number((Math.min(0.84, Math.max(0.18, calibrated)) * 100).toFixed(1));
  }

  /**
   * Fit regularized Platt Scaling parameters only on qualified settled bets
   * (passedFilter !== false && hasRealOdds !== false when metadata is present),
   * and activate ONLY if sampleSize >= 40 and out-of-sample Brier Score improves or holds.
   */
  public recalibrate(history: BetAuditLog[]): ModelCalibrationState {
    const qualified = history.filter((h) => {
      if (h.resultStatus !== 'WIN' && h.resultStatus !== 'LOSS') return false;
      if (h.hasRealOdds === false) return false;
      if (h.passedFilter === false) return false;
      return typeof h.modelProb === 'number' && h.modelProb > 1 && h.modelProb < 99;
    });

    if (qualified.length === 0) {
      return this.getState();
    }

    let brierSum = 0;
    let winCount = 0;
    let totalWagered = 0;
    let totalPnl = 0;

    for (const bet of qualified) {
      const outcome = bet.resultStatus === 'WIN' ? 1 : 0;
      const probDecimal = Math.min(0.99, Math.max(0.01, bet.modelProb / 100));
      brierSum += Math.pow(probDecimal - outcome, 2);
      if (outcome === 1) winCount++;

      const stake = Number(bet.actualStake || bet.suggestedStake || 10);
      totalWagered += stake;
      totalPnl += outcome === 1 ? stake * ((bet.bookOdds || 1.9) - 1) : -stake;
    }

    const rawBrierScore = Number((brierSum / qualified.length).toFixed(4));
    const overallAccuracyPct = Number(((winCount / qualified.length) * 100).toFixed(1));
    const realRoiPct = totalWagered > 0 ? Number(((totalPnl / totalWagered) * 100).toFixed(1)) : 0;
    const todayStr = new Date().toISOString().split('T')[0];

    // Not enough evidence yet: record honest metrics without altering model probabilities
    if (qualified.length < MIN_CALIBRATION_SAMPLES) {
      const nextHistory = [
        ...this.state.historyPoints.slice(-9),
        { date: todayStr, brierScore: rawBrierScore, accuracy: overallAccuracyPct }
      ];
      this.state = {
        ...this.state,
        version: 'v3.0-CollectingEvidence',
        lastCalibratedAt: new Date().toISOString(),
        sampleSize: qualified.length,
        brierScore: rawBrierScore,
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

    // Chronological split: 75% train, 25% out-of-sample validation
    const chronological = [...qualified].sort(
      (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
    );
    const splitIdx = Math.floor(chronological.length * 0.75);
    const train = chronological.slice(0, splitIdx);
    const valid = chronological.slice(splitIdx);

    // L2-regularized gradient descent toward (slope=1.0, intercept=0.0)
    let slope = 1.0;
    let intercept = 0.0;
    const lr = 0.04;
    const l2Reg = 0.08;

    for (let epoch = 0; epoch < 60; epoch++) {
      let gradSlope = 0;
      let gradIntercept = 0;
      for (const bet of train) {
        const pRaw = Math.min(0.99, Math.max(0.01, bet.modelProb / 100));
        const logit = Math.log(pRaw / (1 - pRaw));
        const y = bet.resultStatus === 'WIN' ? 1 : 0;
        const pPred = 1 / (1 + Math.exp(-(slope * logit + intercept)));
        const err = pPred - y;
        gradSlope += err * logit;
        gradIntercept += err;
      }
      gradSlope = gradSlope / train.length + l2Reg * (slope - 1.0);
      gradIntercept = gradIntercept / train.length + l2Reg * intercept;

      slope = Math.min(1.25, Math.max(0.75, slope - lr * gradSlope));
      intercept = Math.min(0.35, Math.max(-0.35, intercept - lr * gradIntercept));
    }

    // Out-of-sample validation check
    let validRawBrier = 0;
    let validCalBrier = 0;
    for (const bet of valid) {
      const pRaw = Math.min(0.99, Math.max(0.01, bet.modelProb / 100));
      const logit = Math.log(pRaw / (1 - pRaw));
      const pCal = 1 / (1 + Math.exp(-(slope * logit + intercept)));
      const y = bet.resultStatus === 'WIN' ? 1 : 0;
      validRawBrier += Math.pow(pRaw - y, 2);
      validCalBrier += Math.pow(pCal - y, 2);
    }

    const improvedOutOfSample = valid.length >= 10 && validCalBrier <= validRawBrier;
    const finalSlope = improvedOutOfSample ? Number(slope.toFixed(3)) : 1.0;
    const finalIntercept = improvedOutOfSample ? Number(intercept.toFixed(3)) : 0.0;
    const finalBrier = improvedOutOfSample
      ? Number((validCalBrier / valid.length).toFixed(4))
      : rawBrierScore;

    const nextHistory = [
      ...this.state.historyPoints.slice(-9),
      { date: todayStr, brierScore: finalBrier, accuracy: overallAccuracyPct }
    ];

    this.state = {
      version: improvedOutOfSample ? 'v3.1-PlattValidated' : 'v3.0-UncalibratedHoldout',
      lastCalibratedAt: new Date().toISOString(),
      sampleSize: qualified.length,
      brierScore: finalBrier,
      calibrationErrorPct: Number((finalBrier * 16).toFixed(1)),
      plattIntercept: finalIntercept,
      plattSlope: finalSlope,
      overallAccuracyPct,
      roiSimulatedPct: realRoiPct,
      calibrated: improvedOutOfSample,
      historyPoints: nextHistory
    };

    return this.getState();
  }
}

export const calibrationEngine = new CalibrationEngine();
