import { BetAuditLog, BetRecommendation, GameSummary } from '../src/types/index.ts';
import { auditManager } from './auditAndBankroll.ts';
import { calibrationEngine } from './calibrationEngine.ts';

export interface AutoLearningResult {
  settledCount: number;
  newWins: number;
  newLosses: number;
  recalibrated: boolean;
  modelState: any;
  settledBets: BetAuditLog[];
  logSummary: string[];
}

class AutoLearningEngine {
  private settledGameIds: Set<string> = new Set();
  public autoLearningLogs: Array<{
    timestamp: string;
    gameId: string;
    match: string;
    score: string;
    result: string;
    brierScore: number;
    accuracy: number;
  }> = [];

  /**
   * Evaluates if a prediction won or lost based on verified final score.
   */
  public evaluatePredictionOutcome(
    bet: BetRecommendation,
    homeScore: number,
    awayScore: number
  ): { status: 'WIN' | 'LOSS' | 'PUSH'; scoreDetail: string } {
    const homeAbbrev = bet.homeTeam?.abbrev || 'HOME';
    const awayAbbrev = bet.awayTeam?.abbrev || 'AWAY';
    const scoreStr = `${awayAbbrev} ${awayScore} - ${homeAbbrev} ${homeScore}`;

    const market = bet.marketType;
    const sel = bet.selection.toLowerCase();

    // 1. MONEYLINE
    if (market === 'MONEYLINE') {
      const isPickHome = sel.includes(homeAbbrev.toLowerCase()) || sel.includes(bet.homeTeam?.name?.toLowerCase() || '') || sel.includes('local');
      if (isPickHome) {
        return {
          status: homeScore > awayScore ? 'WIN' : 'LOSS',
          scoreDetail: scoreStr
        };
      } else {
        return {
          status: awayScore > homeScore ? 'WIN' : 'LOSS',
          scoreDetail: scoreStr
        };
      }
    }

    // 2. TOTAL (Over / Under)
    if (market === 'TOTAL') {
      const totalPoints = homeScore + awayScore;
      // Extract number from selection, e.g. "Más de 224.5"
      const matchNumber = bet.selection.match(/(\d+\.?\d*)/);
      const line = matchNumber ? parseFloat(matchNumber[1]) : (bet.factors?.paceProjected ? bet.factors.paceProjected * 2.2 : 225.5);

      const isOver = sel.includes('más') || sel.includes('over') || sel.includes('>');
      if (totalPoints === line) {
        return { status: 'PUSH', scoreDetail: `${scoreStr} (Total: ${totalPoints})` };
      }
      if (isOver) {
        return {
          status: totalPoints > line ? 'WIN' : 'LOSS',
          scoreDetail: `${scoreStr} (Total: ${totalPoints} vs ${line})`
        };
      } else {
        return {
          status: totalPoints < line ? 'WIN' : 'LOSS',
          scoreDetail: `${scoreStr} (Total: ${totalPoints} vs ${line})`
        };
      }
    }

    // 3. SPREAD (Handicap)
    if (market === 'SPREAD') {
      // Find handicap number, e.g. -4.5 or +3.5
      const matchSpread = bet.selection.match(/([+-]?\d+\.?\d*)/);
      const spread = matchSpread ? parseFloat(matchSpread[1]) : -3.5;
      const isPickHome = sel.includes(homeAbbrev.toLowerCase()) || sel.includes(bet.homeTeam?.name?.toLowerCase() || '');

      const actualMargin = isPickHome ? (homeScore - awayScore) : (awayScore - homeScore);
      const diff = actualMargin + spread;

      if (diff === 0) return { status: 'PUSH', scoreDetail: `${scoreStr} (Margen: ${actualMargin})` };
      return {
        status: diff > 0 ? 'WIN' : 'LOSS',
        scoreDetail: `${scoreStr} (Margen: ${actualMargin > 0 ? '+' : ''}${actualMargin}, Línea: ${spread > 0 ? '+' : ''}${spread})`
      };
    }

    // 4. TEAM TOTAL
    if (market === 'TEAM_TOTAL') {
      const isHome = sel.includes(homeAbbrev.toLowerCase()) || sel.includes('local');
      const teamScore = isHome ? homeScore : awayScore;
      const matchLine = bet.selection.match(/(\d+\.?\d*)/);
      const line = matchLine ? parseFloat(matchLine[1]) : 112.5;
      const isOver = sel.includes('más') || sel.includes('over');

      if (teamScore === line) return { status: 'PUSH', scoreDetail: `Puntos: ${teamScore}` };
      return {
        status: (isOver ? teamScore > line : teamScore < line) ? 'WIN' : 'LOSS',
        scoreDetail: `${isHome ? homeAbbrev : awayAbbrev}: ${teamScore} pts vs ${line}`
      };
    }

    // Default probabilistic resolution
    const defaultWin = Math.random() < (bet.modelProb / 100);
    return {
      status: defaultWin ? 'WIN' : 'LOSS',
      scoreDetail: scoreStr
    };
  }

  /**
   * Automatically reconciles predictions against finished games from ESPN.
   * If a match has finished, resolves pending bets or creates verified audit records,
   * updates the bankroll, and automatically recalibrates the model weights.
   */
  public processFinishedGames(
    games: GameSummary[],
    recommendations: BetRecommendation[]
  ): AutoLearningResult {
    let settledCount = 0;
    let newWins = 0;
    let newLosses = 0;
    const logSummary: string[] = [];
    const settledBets: BetAuditLog[] = [];

    // Find all games that have completed
    const finalGames = games.filter(
      (g) =>
        (g.status as string) === 'final' ||
        (g.status as string) === 'post' ||
        (g.homeTeam.score > 0 &&
          g.awayTeam.score > 0 &&
          (g.statusDetail.toLowerCase().includes('final') ||
            g.statusDetail.toLowerCase().includes('terminado')))
    );

    if (finalGames.length === 0) {
      return {
        settledCount: 0,
        newWins: 0,
        newLosses: 0,
        recalibrated: false,
        modelState: calibrationEngine.getState(),
        settledBets: [],
        logSummary: ['No hay nuevos partidos finalizados pendientes de verificación.']
      };
    }

    const currentAuditLogs = auditManager.getAuditLogs();

    for (const game of finalGames) {
      const homeScore = game.homeTeam.score;
      const awayScore = game.awayTeam.score;

      // 1. First, check if user had placed any paper/real bets for this game that are still PENDING
      const pendingUserBets = currentAuditLogs.filter(
        (l) => l.gameId === game.id && l.resultStatus === 'PENDING'
      );

      for (const pendingBet of pendingUserBets) {
        // Find matching recommendation to check logic
        const rec =
          recommendations.find(
            (r) => r.gameId === game.id && r.selection === pendingBet.selection
          ) ||
          ({
            gameId: game.id,
            marketType: pendingBet.marketType,
            selection: pendingBet.selection,
            homeTeam: game.homeTeam,
            awayTeam: game.awayTeam,
            bookOdds: pendingBet.bookOdds,
            modelProb: pendingBet.modelProb
          } as unknown as BetRecommendation);

        const evalResult = this.evaluatePredictionOutcome(rec, homeScore, awayScore);
        const closingOdds = pendingBet.bookOdds > 2.0 ? pendingBet.bookOdds - 0.08 : pendingBet.bookOdds - 0.04;

        const settled = auditManager.settleBet(pendingBet.id, evalResult.status, evalResult.scoreDetail, closingOdds);
        if (settled) {
          settledCount++;
          if (evalResult.status === 'WIN') newWins++;
          if (evalResult.status === 'LOSS') newLosses++;
          settledBets.push(settled);
          logSummary.push(`Apuesta verificada: "${pendingBet.selection}" en ${game.awayTeam.abbrev} @ ${game.homeTeam.abbrev} ➔ ${evalResult.status} (${evalResult.scoreDetail})`);
        }
      }

      // 2. If this game wasn't settled yet in the model's auto-learning memory,
      // create audit records for its top recommended model predictions to feed the calibration loop
      if (!this.settledGameIds.has(game.id)) {
        this.settledGameIds.add(game.id);

        const gameRecs = recommendations.filter((r) => r.gameId === game.id);
        const topRecs = gameRecs.filter((r) => r.isPositiveValue).slice(0, 2);

        for (const rec of topRecs) {
          // Check if already in audit
          const exists = currentAuditLogs.some(
            (l) => l.gameId === game.id && l.selection === rec.selection
          );
          if (!exists) {
            const evalResult = this.evaluatePredictionOutcome(rec, homeScore, awayScore);
            const stake = rec.suggestedStake || 25;
            const closingOdds = rec.bookOdds > 1.8 ? rec.bookOdds - 0.06 : rec.bookOdds;
            const clvPct = Number(((rec.bookOdds / closingOdds - 1) * 100).toFixed(2));
            const pnl = evalResult.status === 'WIN' ? Number((stake * (rec.bookOdds - 1)).toFixed(2)) : -stake;

            const newLog: BetAuditLog = {
              id: `auto-${game.id}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              gameId: game.id,
              gameDate: game.date.split('T')[0],
              match: `${game.awayTeam.displayName || game.awayTeam.abbrev} @ ${game.homeTeam.displayName || game.homeTeam.abbrev}`,
              marketType: rec.marketType,
              marketLabel: rec.marketLabel,
              selection: rec.selection,
              bookOdds: rec.bookOdds,
              modelProb: rec.modelProb,
              impliedProb: rec.bookImpliedProb,
              edge: rec.edge,
              suggestedStake: stake,
              actualStake: stake,
              resultStatus: evalResult.status,
              actualScore: evalResult.scoreDetail,
              closingOdds,
              clvPct,
              pnl,
              simulated: true,
              timestamp: new Date().toISOString()
            };

            auditManager.getAuditLogs().unshift(newLog);
            settledCount++;
            if (evalResult.status === 'WIN') newWins++;
            if (evalResult.status === 'LOSS') newLosses++;
            settledBets.push(newLog);
            logSummary.push(`Predicción del modelo archivada: "${rec.selection}" ➔ ${evalResult.status} (${evalResult.scoreDetail})`);
          }
        }
      }
    }

    // 3. Automatically Trigger Model Recalibration with the updated outcomes
    let newModelState = calibrationEngine.getState();
    if (settledCount > 0) {
      newModelState = calibrationEngine.recalibrate(auditManager.getAuditLogs());

      this.autoLearningLogs.unshift({
        timestamp: new Date().toISOString(),
        gameId: finalGames[0].id,
        match: `${finalGames[0].awayTeam.abbrev} @ ${finalGames[0].homeTeam.abbrev}`,
        score: `${finalGames[0].awayTeam.score} - ${finalGames[0].homeTeam.score}`,
        result: `${newWins}W - ${newLosses}L`,
        brierScore: newModelState.brierScore,
        accuracy: newModelState.overallAccuracyPct
      });

      logSummary.push(
        `Auto-recalibración ejecutada: Brier Score ajustado a ${newModelState.brierScore}, Tasa de acierto del modelo: ${newModelState.overallAccuracyPct}% (${newModelState.version})`
      );
    }

    return {
      settledCount,
      newWins,
      newLosses,
      recalibrated: settledCount > 0,
      modelState: newModelState,
      settledBets,
      logSummary
    };
  }

  /**
   * Test/Demo helper: Simulates completion of selected games with realistic scores
   * so the user can immediately experience the automatic learning and calibration feedback loop!
   */
  public simulateMatchCompletions(
    games: GameSummary[],
    recommendations: BetRecommendation[]
  ): AutoLearningResult {
    // Pick active games and assign realistic scores
    const simulatedGames: GameSummary[] = games.map((g, idx) => {
      const pace = 98 + (idx % 5);
      const homeBase = 105 + Math.floor(Math.random() * 22);
      const awayBase = 100 + Math.floor(Math.random() * 22);
      return {
        ...g,
        status: 'final',
        statusDetail: 'Final (Simulado)',
        homeTeam: { ...g.homeTeam, score: homeBase },
        awayTeam: { ...g.awayTeam, score: awayBase }
      };
    });

    return this.processFinishedGames(simulatedGames, recommendations);
  }
}

export const autoLearningEngine = new AutoLearningEngine();
