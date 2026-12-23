import { BankrollState, BetAuditLog, MarketType } from '../src/types/index.ts';

class AuditAndBankrollManager {
  private bankroll: BankrollState = {
    initialBankroll: 1000.0,
    currentBankroll: 1000.0,
    peakBankroll: 1000.0,
    currency: 'USD',
    totalBetsPlaced: 0,
    winningBets: 0,
    losingBets: 0,
    totalWagered: 0,
    netProfit: 0,
    roiPct: 0,
    maxDrawdownPct: 0,
    isPaperTrading: true,
    paperDurationDays: 14
  };

  private auditLogs: BetAuditLog[] = [];

  public getBankroll(): BankrollState {
    return { ...this.bankroll };
  }

  public addEvaluatedPrediction(log: BetAuditLog): void {
    this.auditLogs.unshift(log);
  }

  public setBankrollConfig(initial: number, isPaperTrading?: boolean): BankrollState {
    this.bankroll.initialBankroll = initial;
    if (isPaperTrading !== undefined) {
      this.bankroll.isPaperTrading = isPaperTrading;
    }
    // Al llamar a recalculateStats, forzamos a que el bankroll se calcule desde cero con el nuevo valor inicial
    this.recalculateStats();
    return this.getBankroll();
  }

  public resetBankroll(): BankrollState {
    this.bankroll.currentBankroll = this.bankroll.initialBankroll;
    this.bankroll.peakBankroll = this.bankroll.initialBankroll;
    this.bankroll.totalWagered = 0;
    this.bankroll.netProfit = 0;
    this.bankroll.roiPct = 0;
    this.bankroll.winningBets = 0;
    this.bankroll.losingBets = 0;
    this.bankroll.totalBetsPlaced = 0;
    this.bankroll.maxDrawdownPct = 0;
    return this.getBankroll();
  }

  public resetAuditHistory(): { bankroll: BankrollState; logs: BetAuditLog[] } {
    this.auditLogs = [];
    this.resetBankroll();
    return {
      bankroll: this.getBankroll(),
      logs: []
    };
  }

  public getAuditLogs(): BetAuditLog[] {
    return [...this.auditLogs];
  }

  public placePaperBet(bet: {
    gameId: string;
    gameDate: string;
    match: string;
    marketType: MarketType;
    marketLabel: string;
    selection: string;
    bookOdds: number;
    modelProb: number;
    rawModelProb?: number;
    impliedProb: number;
    edge: number;
    stake: number;
  }): BetAuditLog {
    const newLog: BetAuditLog = {
      id: `bet-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      gameId: bet.gameId,
      gameDate: bet.gameDate,
      match: bet.match,
      marketType: bet.marketType,
      marketLabel: bet.marketLabel,
      selection: bet.selection,
      bookOdds: bet.bookOdds,
      modelProb: bet.modelProb,
      rawModelProb: typeof bet.rawModelProb === 'number' ? bet.rawModelProb : bet.modelProb,
      impliedProb: bet.impliedProb,
      edge: bet.edge,
      suggestedStake: bet.stake,
      actualStake: bet.stake,
      resultStatus: 'PENDING',
      pnl: 0,
      simulated: this.bankroll.isPaperTrading,
      timestamp: new Date().toISOString()
    };

    this.auditLogs.unshift(newLog);
    this.bankroll.totalBetsPlaced += 1;
    this.bankroll.totalWagered += bet.stake;

    return newLog;
  }

  public settleBet(betId: string, resultStatus: 'WIN' | 'LOSS' | 'PUSH', actualScore?: string, closingOdds?: number): BetAuditLog | null {
    const bet = this.auditLogs.find(b => b.id === betId);
    if (!bet || bet.resultStatus !== 'PENDING') return null;

    bet.resultStatus = resultStatus;
    bet.actualScore = actualScore || bet.actualScore;
    if (closingOdds) {
      bet.closingOdds = closingOdds;
      bet.clvPct = Number(((bet.bookOdds / closingOdds - 1) * 100).toFixed(2));
    }

    if (resultStatus === 'WIN') {
      bet.pnl = Number((bet.actualStake * (bet.bookOdds - 1)).toFixed(2));
      this.bankroll.winningBets += 1;
    } else if (resultStatus === 'LOSS') {
      bet.pnl = -bet.actualStake;
      this.bankroll.losingBets += 1;
    } else {
      bet.pnl = 0;
    }

    this.recalculateStats();
    return bet;
  }

  private recalculateStats() {
    // 1. Empezamos desde el bankroll inicial (ej. los 50.000 que pusiste en ajustes)
    let current = this.bankroll.initialBankroll;
    let wagered = 0;
    let wins = 0;
    let losses = 0;

    // 2. Recorremos TODOS los logs y recalculamos desde cero (ignorando el pnl corrupto viejo)
    for (const log of this.auditLogs) {
      if (log.resultStatus === 'WIN' || log.resultStatus === 'LOSS') {
        const stake = Number(log.actualStake) || 0;
        const odds = Number(log.bookOdds) || 1;
        wagered += stake;

        if (log.resultStatus === 'WIN') {
          log.pnl = Number((stake * (odds - 1)).toFixed(2)); // Corregimos la ganancia
          current += log.pnl;
          wins++;
        } else if (log.resultStatus === 'LOSS') {
          log.pnl = -stake; // Corregimos la pérdida
          current -= stake;
          losses++;
        }
      }
    }

    // 3. Actualizamos los valores reales
    this.bankroll.currentBankroll = Number(current.toFixed(2));
    this.bankroll.totalWagered = Number(wagered.toFixed(2));
    this.bankroll.winningBets = wins;
    this.bankroll.losingBets = losses;
    this.bankroll.totalBetsPlaced = this.auditLogs.length;

    this.bankroll.netProfit = Number((this.bankroll.currentBankroll - this.bankroll.initialBankroll).toFixed(2));
    this.bankroll.peakBankroll = Math.max(this.bankroll.initialBankroll, this.bankroll.currentBankroll);

    const drawdown = this.bankroll.peakBankroll > 0
      ? ((this.bankroll.peakBankroll - this.bankroll.currentBankroll) / this.bankroll.peakBankroll) * 100
      : 0;
    this.bankroll.maxDrawdownPct = Number(Math.max(this.bankroll.maxDrawdownPct, drawdown).toFixed(2));

    this.bankroll.roiPct = this.bankroll.totalWagered > 0
      ? Number(((this.bankroll.netProfit / this.bankroll.totalWagered) * 100).toFixed(2))
      : 0;
  }

  public getMarketPerformance(): Record<MarketType, { bets: number; wins: number; winRate: number; profit: number; roi: number }> {
    const summary: any = {};
    for (const log of this.auditLogs) {
      if (log.resultStatus === 'PENDING') continue;
      if (!summary[log.marketType]) {
        summary[log.marketType] = { bets: 0, wins: 0, winRate: 0, profit: 0, roi: 0, wagered: 0 };
      }
      
      const stake = Number(log.actualStake) || 0;
      const odds = Number(log.bookOdds) || 1;
      let realPnl = 0;
      if (log.resultStatus === 'WIN') realPnl = stake * (odds - 1);
      if (log.resultStatus === 'LOSS') realPnl = -stake;

      summary[log.marketType].bets++;
      summary[log.marketType].wagered += stake;
      summary[log.marketType].profit += realPnl;
      if (log.resultStatus === 'WIN') summary[log.marketType].wins++;
    }

    for (const key of Object.keys(summary)) {
      const s = summary[key];
      s.winRate = s.bets > 0 ? Number(((s.wins / s.bets) * 100).toFixed(1)) : 0;
      s.roi = s.wagered > 0 ? Number(((s.profit / s.wagered) * 100).toFixed(1)) : 0;
    }

    return summary;
  }

  public getClvSummary(): { avgClvPct: number; positiveClvCount: number; totalTracked: number } {
    const tracked = this.auditLogs.filter(l => l.clvPct !== undefined && l.clvPct !== 0);
    if (tracked.length === 0) return { avgClvPct: 0, positiveClvCount: 0, totalTracked: 0 };

    const sum = tracked.reduce((acc, l) => acc + (l.clvPct || 0), 0);
    const positiveCount = tracked.filter(l => (l.clvPct || 0) > 0).length;

    return {
      avgClvPct: Number((sum / tracked.length).toFixed(2)),
      positiveClvCount: positiveCount,
      totalTracked: tracked.length
    };
  }

  public removeSettledLogsForPendingGames(pendingGameIds: Set<string>, pendingMatches: Set<string>): void {
    const beforeLen = this.auditLogs.length;
    this.auditLogs = this.auditLogs.filter((l) => {
      if (l.resultStatus === 'PENDING') return true;
      if (pendingGameIds.has(l.gameId)) return false;
      const normMatch = (l.match || '').toLowerCase().trim();
      if (normMatch && pendingMatches.has(normMatch)) return false;
      return true;
    });
    if (this.auditLogs.length !== beforeLen) {
      this.recalculateStats();
    }
  }
}

export const auditManager = new AuditAndBankrollManager();
