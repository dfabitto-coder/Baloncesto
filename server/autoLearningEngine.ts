import { BetAuditLog, BetRecommendation, GameSummary } from '../src/types/index.ts';
import { auditManager } from './auditAndBankroll.ts';
import { calibrationEngine } from './calibrationEngine.ts';
import { buildPredictionDataSnapshot } from './predictionEngine.ts';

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
  private ignoredGameIds: Set<string> = new Set();
  private historyClearedAt: number = 0;
  public autoLearningLogs: Array<{
    timestamp: string;
    gameId: string;
    match: string;
    score: string;
    result: string;
    brierScore: number;
    accuracy: number;
  }> = [];

  public markAllCurrentGamesSettled(gameIds: string[] = []) {
    this.historyClearedAt = Date.now();
    for (const id of gameIds) {
      if (id) {
        this.ignoredGameIds.add(id);
        this.settledGameIds.add(id);
      }
    }
    this.autoLearningLogs = [];
  }

  /**
   * Evaluates if a prediction won or lost based on verified final score.
   * ONLY evaluates markets where the final score is enough (Moneyline, Spread, Total, Team Total).
   * For other markets (Quarters, Player Props, Team Props), it returns 'PENDING' to avoid guessing.
   */
  private matchesTeamInSelection(
    selection: string,
    team?: { abbrev?: string; name?: string; displayName?: string }
  ): boolean {
    if (!selection || !team) return false;
    const sel = selection.toLowerCase();
    const fullName = (team.displayName || '').toLowerCase().trim();
    const shortName = (team.name || '').toLowerCase().trim();
    const abbrev = (team.abbrev || '').toLowerCase().trim();

    if (fullName && sel.includes(fullName)) return true;
    if (shortName && shortName.length >= 4 && sel.includes(shortName)) return true;

    // Exact whole-word boundary match for abbreviations so "SA" never matches "Sacramento"
    if (abbrev && abbrev.length >= 2) {
      const escaped = abbrev.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
      if (re.test(selection)) return true;
    }
    return false;
  }

  private extractSavedLine(bet: BetRecommendation): number | null {
    if (typeof bet.line === 'number' && !isNaN(bet.line)) {
      return bet.line;
    }
    return null;
  }

  public evaluatePredictionOutcome(
    bet: BetRecommendation,
    homeScore: number,
    awayScore: number
  ): { status: 'WIN' | 'LOSS' | 'PUSH' | 'PENDING'; scoreDetail: string } {
    const homeAbbrev = bet.homeTeam?.abbrev || 'HOME';
    const awayAbbrev = bet.awayTeam?.abbrev || 'AWAY';
    const scoreStr = `${awayAbbrev} ${awayScore} - ${homeAbbrev} ${homeScore}`;

    const market = bet.marketType;
    const sel = (bet.selection || '').toLowerCase();

    // 1. MONEYLINE
    if (market === 'MONEYLINE') {
      const matchHome = this.matchesTeamInSelection(bet.selection, bet.homeTeam) || sel.includes('(local)');
      const matchAway = this.matchesTeamInSelection(bet.selection, bet.awayTeam) || sel.includes('(visitante)');
      if (matchHome === matchAway) {
        return { status: 'PENDING', scoreDetail: `No se pudo identificar el equipo de la selección "${bet.selection}".` };
      }
      if (matchHome) {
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
      let line = this.extractSavedLine(bet);
      if (line === null) {
        const matchNumber = bet.selection.match(/(?:más de|menos de|over|under|>|<)\s*(\d+(?:\.\d+)?)/i);
        line = matchNumber ? parseFloat(matchNumber[1]) : null;
      }
      if (line === null || isNaN(line)) {
        return { status: 'PENDING', scoreDetail: `Falta línea guardada para liquidar "${bet.selection}".` };
      }

      const isOver = sel.includes('más') || sel.includes('over') || sel.includes('>');
      const isUnder = sel.includes('menos') || sel.includes('under') || sel.includes('<');
      if (isOver === isUnder) {
        return { status: 'PENDING', scoreDetail: `No se pudo determinar Over/Under en "${bet.selection}".` };
      }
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
      let spread = this.extractSavedLine(bet);
      if (spread === null) {
        const matchSpread = bet.selection.match(/([+-]\d+(?:\.\d+)?)\s*$/);
        spread = matchSpread ? parseFloat(matchSpread[1]) : null;
      }
      if (spread === null || isNaN(spread)) {
        return { status: 'PENDING', scoreDetail: `Falta línea de hándicap guardada para "${bet.selection}".` };
      }

      const matchHome = this.matchesTeamInSelection(bet.selection, bet.homeTeam);
      const matchAway = this.matchesTeamInSelection(bet.selection, bet.awayTeam);
      if (matchHome === matchAway) {
        return { status: 'PENDING', scoreDetail: `No se pudo identificar el equipo del hándicap "${bet.selection}".` };
      }

      const actualMargin = matchHome ? (homeScore - awayScore) : (awayScore - homeScore);
      const diff = actualMargin + spread;

      if (diff === 0) return { status: 'PUSH', scoreDetail: `${scoreStr} (Margen: ${actualMargin})` };
      return {
        status: diff > 0 ? 'WIN' : 'LOSS',
        scoreDetail: `${scoreStr} (Margen: ${actualMargin > 0 ? '+' : ''}${actualMargin}, Línea: ${spread > 0 ? '+' : ''}${spread})`
      };
    }

    // 4. TEAM TOTAL
    if (market === 'TEAM_TOTAL') {
      const matchHome = this.matchesTeamInSelection(bet.selection, bet.homeTeam) || sel.includes('(local)');
      const matchAway = this.matchesTeamInSelection(bet.selection, bet.awayTeam) || sel.includes('(visitante)');
      if (matchHome === matchAway) {
        return { status: 'PENDING', scoreDetail: `No se pudo identificar el equipo en "${bet.selection}".` };
      }
      let line = this.extractSavedLine(bet);
      if (line === null) {
        const matchLine = bet.selection.match(/(?:más de|menos de|over|under|>|<)\s*(\d+(?:\.\d+)?)/i);
        line = matchLine ? parseFloat(matchLine[1]) : null;
      }
      if (line === null || isNaN(line)) {
        return { status: 'PENDING', scoreDetail: `Falta línea guardada para "${bet.selection}".` };
      }
      const teamScore = matchHome ? homeScore : awayScore;
      const isOver = sel.includes('más') || sel.includes('over') || sel.includes('>');
      const isUnder = sel.includes('menos') || sel.includes('under') || sel.includes('<');
      if (isOver === isUnder) {
        return { status: 'PENDING', scoreDetail: `No se pudo determinar Over/Under en "${bet.selection}".` };
      }

      if (teamScore === line) return { status: 'PUSH', scoreDetail: `Puntos: ${teamScore}` };
      return {
        status: (isOver ? teamScore > line : teamScore < line) ? 'WIN' : 'LOSS',
        scoreDetail: `${matchHome ? homeAbbrev : awayAbbrev}: ${teamScore} pts vs línea ${line}`
      };
    }

    // 5. QUARTERS & HALVES (Cuartos y Mitades)
    // 👇 FIX: No se puede calcular con el marcador final. Se deja PENDIENTE hasta que ESPN provea el dato exacto.
    if (market === 'QUARTERS_HALVES') {
      return { 
        status: 'PENDING', 
        scoreDetail: 'Faltan datos exactos de cuartos/mitades en ESPN.' 
      };
    }

    // 6. PLAYER PROPS
    // 👇 FIX: Erradicada la simulación. Requiere base de datos de jugadores real.
    if (market === 'PLAYER_PROPS') {
      return { 
        status: 'PENDING', 
        scoreDetail: 'Faltan estadísticas oficiales del jugador.' 
      };
    }

    // 7. TEAM PROPS
    // 👇 FIX: Erradicada la simulación. Requiere base de datos real.
    if (market === 'TEAM_PROPS') {
      return { 
        status: 'PENDING', 
        scoreDetail: 'Faltan estadísticas oficiales del equipo.' 
      };
    }

    // Default: Si no cae en ninguno de los 4 mercados seguros, queda PENDIENTE.
    return {
      status: 'PENDING',
      scoreDetail: 'Mercado no evaluable automáticamente con el marcador final.'
    };
  }

  /**
   * Automatically reconciles predictions against finished games from ESPN.
   */
  public processFinishedGames(
    games: GameSummary[],
    recommendations: BetRecommendation[],
    extraFinishedForPendingBetsOnly: GameSummary[] = []
  ): AutoLearningResult {
    let settledCount = 0;
    let newWins = 0;
    let newLosses = 0;
    const logSummary: string[] = [];
    const settledBets: BetAuditLog[] = [];

    const pendingGameIds = new Set<string>();
    const pendingMatches = new Set<string>();
    for (const g of games) {
      const st = String(g?.status || 'pre');
      if (st !== 'final' && st !== 'post') {
        if (g.id) pendingGameIds.add(g.id);
        const awayDisp = (g.awayTeam?.displayName || g.awayTeam?.name || g.awayTeam?.abbrev || '').toLowerCase().trim();
        const homeDisp = (g.homeTeam?.displayName || g.homeTeam?.name || g.homeTeam?.abbrev || '').toLowerCase().trim();
        if (awayDisp && homeDisp) {
          pendingMatches.add(`${awayDisp} @ ${homeDisp}`);
          pendingMatches.add(`${homeDisp} vs ${awayDisp}`);
          pendingMatches.add(`${awayDisp} vs ${homeDisp}`);
        }
      }
    }
    if (pendingGameIds.size > 0 || pendingMatches.size > 0) {
      auditManager.removeSettledLogsForPendingGames(pendingGameIds, pendingMatches);
    }

    const isGenuinelyFinal = (g: GameSummary) =>
      Boolean(
        g &&
          g.id &&
          !pendingGameIds.has(g.id) &&
          ((g.status as string) === 'final' || (g.status as string) === 'post') &&
          g.homeTeam?.score > 0 &&
          g.awayTeam?.score > 0 &&
          !String(g.statusDetail || '').toLowerCase().includes('simulado')
      );

    const finalBoardGames = games.filter(isGenuinelyFinal);
    const extraFinalGames = extraFinishedForPendingBetsOnly.filter(isGenuinelyFinal);
    const allFinalForPendingBets = [...finalBoardGames, ...extraFinalGames];

    if (allFinalForPendingBets.length === 0) {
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

    // 1. Settle any PENDING user bets for games that have genuinely finished
    for (const game of allFinalForPendingBets) {
      const homeScore = game.homeTeam.score;
      const awayScore = game.awayTeam.score;

      const pendingUserBets = currentAuditLogs.filter(
        (l) => l.gameId === game.id && l.resultStatus === 'PENDING'
      );

      for (const pendingBet of pendingUserBets) {
        const rec =
          recommendations.find(
            (r) => r.gameId === game.id && r.selection === pendingBet.selection
          ) ||
          ({
            gameId: game.id,
            marketType: pendingBet.marketType,
            marketLabel: pendingBet.marketLabel,
            selection: pendingBet.selection,
            line: typeof pendingBet.line === 'number' ? pendingBet.line : undefined,
            homeTeam: game.homeTeam,
            awayTeam: game.awayTeam,
            bookOdds: pendingBet.bookOdds,
            modelProb: pendingBet.modelProb
          } as unknown as BetRecommendation);

        const evalResult = this.evaluatePredictionOutcome(rec, homeScore, awayScore);

        if (evalResult.status === 'PENDING') {
          continue;
        }

        const closingOdds = typeof pendingBet.closingOdds === 'number' && pendingBet.closingOdds > 1 ? pendingBet.closingOdds : undefined;

        const settled = auditManager.settleBet(pendingBet.id, evalResult.status, evalResult.scoreDetail, closingOdds);
        if (settled) {
          settledCount++;
          if (evalResult.status === 'WIN') newWins++;
          if (evalResult.status === 'LOSS') newLosses++;
          settledBets.push(settled);
          logSummary.push(`Apuesta verificada: "${pendingBet.selection}" en ${game.awayTeam.abbrev} @ ${game.homeTeam.abbrev} ➔ ${evalResult.status} (${evalResult.scoreDetail})`);
        }
      }
    }

    // 2. Automatically evaluate all markets ONLY for finished games on the active board
    for (const game of finalBoardGames) {
      const homeScore = game.homeTeam.score;
      const awayScore = game.awayTeam.score;

      if (!this.ignoredGameIds.has(game.id)) {
        this.settledGameIds.add(game.id);
        const gameRecs = recommendations.filter((r) => r.gameId === game.id);

        for (const rec of gameRecs) {
          const deterministicId = `auto-${game.id}-${rec.marketType}`;
          const existingLog = auditManager.getAuditLogs().find(
            (l) =>
              l.id === deterministicId ||
              (l.gameId === game.id && l.marketType === rec.marketType && l.selection === rec.selection)
          );

          if (!existingLog) {
            const evalResult = this.evaluatePredictionOutcome(rec, homeScore, awayScore);
            
            // 👇 FIX: Si el resultado es PENDING, NO se crea el log inventado.
            if (evalResult.status === 'PENDING') {
              continue;
            }

            const stake = rec.suggestedStake > 0 ? rec.suggestedStake : 25;
            const closingOdds = typeof rec.closingOdds === 'number' && rec.closingOdds > 1 ? rec.closingOdds : undefined;
            const clvPct = closingOdds ? Number(((rec.bookOdds / closingOdds - 1) * 100).toFixed(2)) : undefined;
            const pnl =
              evalResult.status === 'WIN'
                ? Number((stake * (rec.bookOdds - 1)).toFixed(2))
                : evalResult.status === 'LOSS'
                ? -stake
                : 0;

            const newLog: BetAuditLog = {
              id: deterministicId,
              gameId: game.id,
              gameDate: game.date ? game.date.split('T')[0] : new Date().toISOString().split('T')[0],
              match: `${game.awayTeam.displayName || game.awayTeam.abbrev} @ ${game.homeTeam.displayName || game.homeTeam.abbrev}`,
              marketType: rec.marketType,
              marketLabel: rec.marketLabel,
              selection: rec.selection,
              line: typeof rec.line === 'number' ? rec.line : null,
              bookmaker: rec.bookmakers?.bestBook || 'ESPN Consensus',
              bookOdds: rec.bookOdds,
              modelProb: rec.modelProb,
              rawModelProb: typeof rec.rawModelProb === 'number' ? rec.rawModelProb : rec.modelProb,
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
              hasRealOdds: Boolean(rec.hasRealOdds),
              passedFilter: Boolean(rec.isPositiveValue),
              dataSnapshot: buildPredictionDataSnapshot(rec),
              timestamp: new Date().toISOString()
            };

            auditManager.addEvaluatedPrediction(newLog);
            settledCount++;
            if (evalResult.status === 'WIN') newWins++;
            if (evalResult.status === 'LOSS') newLosses++;
            settledBets.push(newLog);
            logSummary.push(`[${rec.marketType}] "${rec.selection}" ➔ ${evalResult.status} (${evalResult.scoreDetail})`);
          } else {
            settledBets.push(existingLog);
          }
        }
      }
    }

    // 3. Automatically Trigger Model Recalibration
    let newModelState = calibrationEngine.getState();
    if (settledCount > 0 && finalBoardGames.length > 0) {
      newModelState = calibrationEngine.recalibrate(auditManager.getAuditLogs());

      this.autoLearningLogs.unshift({
        timestamp: new Date().toISOString(),
        gameId: finalBoardGames[0].id,
        match: `${finalBoardGames[0].awayTeam.abbrev} @ ${finalBoardGames[0].homeTeam.abbrev}`,
        score: `${finalBoardGames[0].awayTeam.score} - ${finalBoardGames[0].homeTeam.score}`,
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
   * Evaluates only genuinely finished games (never simulates scores for pending or live games).
   */
  public simulateMatchCompletions(
    games: GameSummary[],
    recommendations: BetRecommendation[]
  ): AutoLearningResult {
    return this.processFinishedGames(games, recommendations);
  }
}

export const autoLearningEngine = new AutoLearningEngine();
