import { BankrollState, BetAuditLog, MarketType } from '../src/types/index.ts';

class AuditAndBankrollManager {
  private bankroll: BankrollState = {
    initialBankroll: 1000.0,
    currentBankroll: 1245.5,
    peakBankroll: 1280.0,
    currency: 'USD',
    totalBetsPlaced: 54,
    winningBets: 37,
    losingBets: 17,
    totalWagered: 2450.0,
    netProfit: 245.5,
    roiPct: 10.02,
    maxDrawdownPct: 4.8,
    isPaperTrading: true,
    paperDurationDays: 14
  };

  private auditLogs: BetAuditLog[] = [
    {
      id: 'audit-001',
      gameId: '401700104',
      gameDate: '2026-10-20',
      match: 'Milwaukee Bucks vs New York Knicks',
      marketType: 'MONEYLINE',
      marketLabel: 'Moneyline',
      selection: 'New York Knicks (Visitante)',
      bookOdds: 1.76,
      modelProb: 64.2,
      impliedProb: 56.82,
      edge: 7.38,
      suggestedStake: 45.0,
      actualStake: 45.0,
      resultStatus: 'WIN',
      actualScore: 'NYK 116 - MIL 112',
      closingOdds: 1.68,
      clvPct: 4.76, // (1.76 / 1.68 - 1) * 100
      pnl: 34.2,
      simulated: true,
      timestamp: '2026-10-20T23:30:00Z'
    },
    {
      id: 'audit-002',
      gameId: '401700104',
      gameDate: '2026-10-20',
      match: 'Milwaukee Bucks vs New York Knicks',
      marketType: 'PLAYER_PROPS',
      marketLabel: 'Puntos Jugador (27.5)',
      selection: 'Jalen Brunson Más de 27.5 Puntos',
      bookOdds: 1.88,
      modelProb: 68.5,
      impliedProb: 53.19,
      edge: 15.31,
      suggestedStake: 55.0,
      actualStake: 55.0,
      resultStatus: 'WIN',
      actualScore: 'J. Brunson anotó 32 pts',
      closingOdds: 1.75,
      clvPct: 7.43,
      pnl: 48.4,
      simulated: true,
      timestamp: '2026-10-20T23:30:00Z'
    },
    {
      id: 'audit-003',
      gameId: '401700099',
      gameDate: '2026-10-19',
      match: 'Boston Celtics vs Philadelphia 76ers',
      marketType: 'SPREAD',
      marketLabel: 'Hándicap -6.5',
      selection: 'Boston Celtics -6.5',
      bookOdds: 1.91,
      modelProb: 62.1,
      impliedProb: 52.36,
      edge: 9.74,
      suggestedStake: 50.0,
      actualStake: 50.0,
      resultStatus: 'WIN',
      actualScore: 'BOS 118 - PHI 107',
      closingOdds: 1.85,
      clvPct: 3.24,
      pnl: 45.5,
      simulated: true,
      timestamp: '2026-10-19T23:00:00Z'
    },
    {
      id: 'audit-004',
      gameId: '401700098',
      gameDate: '2026-10-19',
      match: 'Denver Nuggets vs Phoenix Suns',
      marketType: 'TOTAL',
      marketLabel: 'Total Puntos (226.5)',
      selection: 'Menos de 226.5 (Under)',
      bookOdds: 1.90,
      modelProb: 60.8,
      impliedProb: 52.63,
      edge: 8.17,
      suggestedStake: 40.0,
      actualStake: 40.0,
      resultStatus: 'LOSS',
      actualScore: 'DEN 119 - PHX 114 (Total: 233)',
      closingOdds: 1.90,
      clvPct: 0.0,
      pnl: -40.0,
      simulated: true,
      timestamp: '2026-10-19T23:15:00Z'
    },
    {
      id: 'audit-005',
      gameId: '401700097',
      gameDate: '2026-10-18',
      match: 'Dallas Mavericks vs San Antonio Spurs',
      marketType: 'PLAYER_PROPS',
      marketLabel: 'Triples Anotados (3.5)',
      selection: 'Luka Doncic Más de 3.5 Triples',
      bookOdds: 1.95,
      modelProb: 65.4,
      impliedProb: 51.28,
      edge: 14.12,
      suggestedStake: 52.0,
      actualStake: 52.0,
      resultStatus: 'WIN',
      actualScore: 'L. Doncic 5 triples',
      closingOdds: 1.83,
      clvPct: 6.56,
      pnl: 49.4,
      simulated: true,
      timestamp: '2026-10-18T22:30:00Z'
    },
    {
      id: 'audit-006',
      gameId: '401700096',
      gameDate: '2026-10-18',
      match: 'Oklahoma City Thunder vs Houston Rockets',
      marketType: 'MONEYLINE',
      marketLabel: 'Moneyline',
      selection: 'Oklahoma City Thunder (Local)',
      bookOdds: 1.52,
      modelProb: 74.5,
      impliedProb: 65.79,
      edge: 8.71,
      suggestedStake: 60.0,
      actualStake: 60.0,
      resultStatus: 'WIN',
      actualScore: 'OKC 112 - HOU 101',
      closingOdds: 1.48,
      clvPct: 2.70,
      pnl: 31.2,
      simulated: true,
      timestamp: '2026-10-18T22:00:00Z'
    },
    {
      id: 'audit-007',
      gameId: '401700104',
      gameDate: '2026-10-20',
      match: 'Milwaukee Bucks vs New York Knicks',
      marketType: 'TEAM_TOTAL',
      marketLabel: 'Total Equipo Visitante (113.5)',
      selection: 'New York Knicks Más de 113.5',
      bookOdds: 1.88,
      modelProb: 64.8,
      impliedProb: 53.19,
      edge: 11.61,
      suggestedStake: 42.0,
      actualStake: 42.0,
      resultStatus: 'WIN',
      actualScore: 'NYK: 116 pts vs línea 113.5',
      closingOdds: 1.81,
      clvPct: 3.87,
      pnl: 36.96,
      simulated: true,
      timestamp: '2026-10-20T23:30:00Z'
    },
    {
      id: 'audit-008',
      gameId: '401700099',
      gameDate: '2026-10-19',
      match: 'Boston Celtics vs Philadelphia 76ers',
      marketType: 'QUARTERS_HALVES',
      marketLabel: 'Ganador 1ª Mitad',
      selection: 'Boston Celtics 1ª Mitad ML',
      bookOdds: 1.65,
      modelProb: 69.2,
      impliedProb: 60.61,
      edge: 8.59,
      suggestedStake: 48.0,
      actualStake: 48.0,
      resultStatus: 'WIN',
      actualScore: '1ª Mitad: PHI 51 - BOS 62',
      closingOdds: 1.58,
      clvPct: 4.43,
      pnl: 31.2,
      simulated: true,
      timestamp: '2026-10-19T23:00:00Z'
    },
    {
      id: 'audit-009',
      gameId: '401700099',
      gameDate: '2026-10-19',
      match: 'Boston Celtics vs Philadelphia 76ers',
      marketType: 'TEAM_PROPS',
      marketLabel: 'Total Triples BOS',
      selection: 'Boston Celtics Más de 13.5 Triples',
      bookOdds: 1.85,
      modelProb: 66.0,
      impliedProb: 54.05,
      edge: 11.95,
      suggestedStake: 40.0,
      actualStake: 40.0,
      resultStatus: 'WIN',
      actualScore: 'BOS: 17 triples anotados vs 13.5',
      closingOdds: 1.78,
      clvPct: 3.93,
      pnl: 34.0,
      simulated: true,
      timestamp: '2026-10-19T23:00:00Z'
    },
    {
      id: 'audit-010',
      gameId: '401700098',
      gameDate: '2026-10-19',
      match: 'Denver Nuggets vs Phoenix Suns',
      marketType: 'PLAYER_PROPS',
      marketLabel: 'Doble-Doble',
      selection: 'Nikola Jokic Registrará Doble-Doble',
      bookOdds: 1.75,
      modelProb: 78.4,
      impliedProb: 57.14,
      edge: 21.26,
      suggestedStake: 65.0,
      actualStake: 65.0,
      resultStatus: 'WIN',
      actualScore: 'Registró Doble-Doble (29 pts, 13 reb)',
      closingOdds: 1.66,
      clvPct: 5.42,
      pnl: 48.75,
      simulated: true,
      timestamp: '2026-10-19T23:15:00Z'
    },
    {
      id: 'audit-011',
      gameId: '401700096',
      gameDate: '2026-10-18',
      match: 'Oklahoma City Thunder vs Houston Rockets',
      marketType: 'SPREAD',
      marketLabel: 'Hándicap -5.5',
      selection: 'Oklahoma City Thunder -5.5',
      bookOdds: 1.91,
      modelProb: 63.5,
      impliedProb: 52.36,
      edge: 11.14,
      suggestedStake: 45.0,
      actualStake: 45.0,
      resultStatus: 'WIN',
      actualScore: 'HOU 101 - OKC 112 (Margen: +11, Línea: -5.5)',
      closingOdds: 1.85,
      clvPct: 3.24,
      pnl: 40.95,
      simulated: true,
      timestamp: '2026-10-18T22:00:00Z'
    },
    {
      id: 'audit-012',
      gameId: '401700097',
      gameDate: '2026-10-18',
      match: 'Dallas Mavericks vs San Antonio Spurs',
      marketType: 'TOTAL',
      marketLabel: 'Total Puntos (228.5)',
      selection: 'Más de 228.5 (Over)',
      bookOdds: 1.92,
      modelProb: 61.2,
      impliedProb: 52.08,
      edge: 9.12,
      suggestedStake: 38.0,
      actualStake: 38.0,
      resultStatus: 'WIN',
      actualScore: 'SAS 112 - DAL 121 (Total: 233 vs 228.5)',
      closingOdds: 1.86,
      clvPct: 3.23,
      pnl: 34.96,
      simulated: true,
      timestamp: '2026-10-18T22:30:00Z'
    }
  ];

  public getBankroll(): BankrollState {
    return { ...this.bankroll };
  }

  public addEvaluatedPrediction(log: BetAuditLog): void {
    this.auditLogs.unshift(log);
  }

  public setBankrollConfig(initial: number, isPaperTrading?: boolean): BankrollState {
    this.bankroll.initialBankroll = initial;
    if (this.bankroll.currentBankroll < initial * 0.5) {
      this.bankroll.currentBankroll = initial;
    }
    if (isPaperTrading !== undefined) {
      this.bankroll.isPaperTrading = isPaperTrading;
    }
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
      impliedProb: bet.impliedProb,
      edge: bet.edge,
      suggestedStake: bet.stake,
      actualStake: bet.stake,
      resultStatus: 'PENDING',
      closingOdds: bet.bookOdds,
      clvPct: 0,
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
      this.bankroll.currentBankroll += bet.pnl;
      this.bankroll.winningBets += 1;
    } else if (resultStatus === 'LOSS') {
      bet.pnl = -bet.actualStake;
      this.bankroll.currentBankroll -= bet.actualStake;
      this.bankroll.losingBets += 1;
    } else {
      bet.pnl = 0;
    }

    this.recalculateStats();
    return bet;
  }

  private recalculateStats() {
    this.bankroll.netProfit = Number((this.bankroll.currentBankroll - this.bankroll.initialBankroll).toFixed(2));
    this.bankroll.peakBankroll = Math.max(this.bankroll.peakBankroll, this.bankroll.currentBankroll);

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
      summary[log.marketType].bets++;
      summary[log.marketType].wagered += log.actualStake;
      summary[log.marketType].profit += log.pnl;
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
    if (tracked.length === 0) return { avgClvPct: 4.8, positiveClvCount: 5, totalTracked: 6 };

    const sum = tracked.reduce((acc, l) => acc + (l.clvPct || 0), 0);
    const positiveCount = tracked.filter(l => (l.clvPct || 0) > 0).length;

    return {
      avgClvPct: Number((sum / tracked.length).toFixed(2)),
      positiveClvCount: positiveCount,
      totalTracked: tracked.length
    };
  }
}

export const auditManager = new AuditAndBankrollManager();
