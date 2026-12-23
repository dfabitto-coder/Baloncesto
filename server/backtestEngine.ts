import { BacktestResult, BetAuditLog, MarketType } from '../src/types/index.ts';

interface BacktestParams {
  season?: string;
  minEdge?: number;
  minOdds?: number;
  maxOdds?: number;
  kellyFraction?: number;
  markets?: MarketType[];
  initialBankroll?: number;
  realHistory?: BetAuditLog[];
}

export function runBacktestSimulation(params: BacktestParams): BacktestResult {
  const minEdge = params.minEdge ?? 0;
  const minOdds = params.minOdds ?? 1.01;
  const maxOdds = params.maxOdds ?? 10.0;
  const initialBank = params.initialBankroll ?? 1000;
  const allowedMarkets = params.markets && params.markets.length > 0 ? params.markets : null;

  // Sin datos inventados: solo se evalúan resultados reales guardados si se proporcionan
  const settledReal = (params.realHistory || [])
    .filter((b) => b && (b.resultStatus === 'WIN' || b.resultStatus === 'LOSS' || b.resultStatus === 'PUSH'))
    .sort((a, b) => new Date(a.timestamp || a.gameDate || 0).getTime() - new Date(b.timestamp || b.gameDate || 0).getTime());

  let balance = initialBank;
  let peak = balance;
  let maxDrawdown = 0;
  let totalWagered = 0;
  let wins = 0;
  let losses = 0;
  let pushes = 0;
  let totalBets = 0;
  let sumEdge = 0;
  let sumCLV = 0;
  let clvCount = 0;
  let grossWins = 0;
  let grossLosses = 0;

  const equityCurve: { matchNumber: number; date: string; balance: number; profit: number }[] = [];

  for (const item of settledReal) {
    if (allowedMarkets && !allowedMarkets.includes(item.marketType)) continue;
    if (item.edge < minEdge) continue;
    if (item.bookOdds < minOdds || item.bookOdds > maxOdds) continue;

    totalBets++;
    sumEdge += item.edge;
    if (typeof item.clvPct === 'number') {
      sumCLV += item.clvPct;
      clvCount++;
    }

    const stake = Number(item.actualStake || item.suggestedStake) || 0;
    totalWagered += stake;

    if (item.resultStatus === 'WIN') {
      wins++;
      const pnl = Number((stake * (item.bookOdds - 1)).toFixed(2));
      grossWins += pnl;
      balance += pnl;
    } else if (item.resultStatus === 'LOSS') {
      losses++;
      grossLosses += stake;
      balance -= stake;
    } else {
      pushes++;
    }

    peak = Math.max(peak, balance);
    const currentDd = peak > 0 ? ((peak - balance) / peak) * 100 : 0;
    maxDrawdown = Math.max(maxDrawdown, currentDd);

    equityCurve.push({
      matchNumber: totalBets,
      date: (item.gameDate || item.timestamp || '').split('T')[0],
      balance: Number(balance.toFixed(2)),
      profit: Number((balance - initialBank).toFixed(2))
    });
  }

  const netProfit = Number((balance - initialBank).toFixed(2));
  const roiPct = totalWagered > 0 ? Number(((netProfit / totalWagered) * 100).toFixed(2)) : 0;
  const winRatePct = wins + losses > 0 ? Number(((wins / (wins + losses)) * 100).toFixed(1)) : 0;
  const profitFactor = grossLosses > 0 ? Number((grossWins / grossLosses).toFixed(2)) : 0;

  return {
    totalMatches: settledReal.length,
    totalBetsTriggered: totalBets,
    wins,
    losses,
    pushes,
    winRatePct,
    totalWagered: Number(totalWagered.toFixed(2)),
    netProfit,
    roiPct,
    maxDrawdownPct: Number(maxDrawdown.toFixed(2)),
    profitFactor,
    avgEdgePct: totalBets > 0 ? Number((sumEdge / totalBets).toFixed(2)) : 0,
    avgCLVPct: clvCount > 0 ? Number((sumCLV / clvCount).toFixed(2)) : 0,
    equityCurve
  };
}
