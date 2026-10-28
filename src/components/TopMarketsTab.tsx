import React, { useState, useMemo } from 'react';
import {
  Trophy,
  CheckCircle2,
  XCircle,
  TrendingUp,
  Award,
  Filter,
  ArrowUpDown,
  Target,
  ChevronRight,
  Calendar
} from 'lucide-react';
import { BetAuditLog, BetRecommendation, GameSummary, MarketType } from '../types/index.ts';
import { Currency, formatCurrency } from '../utils/currency.ts';

interface TopMarketsTabProps {
  logs: BetAuditLog[];
  marketPerformance: Record<MarketType, { bets: number; wins: number; winRate: number; profit: number; roi: number }>;
  games: GameSummary[];
  recommendations: BetRecommendation[];
  onEvaluateAllBoard: () => Promise<void>;
  isEvaluating: boolean;
  onPlaceBet: (bet: BetRecommendation) => void;
  onAnalyzeBet: (bet: BetRecommendation) => void;
  theme?: 'dark' | 'light';
  currency?: Currency;
}

const MARKET_META: Record<MarketType, { title: string; subtitle: string; badgeColor: string }> = {
  PLAYER_PROPS: { title: 'Props de Jugadores', subtitle: 'Puntos, Rebotes, Asistencias, Triples', badgeColor: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10' },
  MONEYLINE: { title: 'Ganador del Partido', subtitle: 'Victoria directa Local o Visitante', badgeColor: 'text-cyan-400 border-cyan-500/30 bg-cyan-500/10' },
  SPREAD: { title: 'Hándicap / Spread', subtitle: 'Diferencial de puntos ajustado', badgeColor: 'text-blue-400 border-blue-500/30 bg-blue-500/10' },
  TEAM_TOTAL: { title: 'Total por Equipo', subtitle: 'Over/Under de puntos individuales', badgeColor: 'text-indigo-400 border-indigo-500/30 bg-indigo-500/10' },
  QUARTERS_HALVES: { title: 'Mitades / Cuartos', subtitle: 'Totales y ganadores 1H / 1Q', badgeColor: 'text-amber-400 border-amber-500/30 bg-amber-500/10' },
  TOTAL: { title: 'Total del Partido', subtitle: 'Puntos combinados Over / Under', badgeColor: 'text-purple-400 border-purple-500/30 bg-purple-500/10' },
  TEAM_PROPS: { title: 'Team Props', subtitle: 'Especiales y margen de equipo', badgeColor: 'text-rose-400 border-rose-500/30 bg-rose-500/10' }
};

const ALL_MARKETS: MarketType[] = ['PLAYER_PROPS', 'MONEYLINE', 'SPREAD', 'TEAM_TOTAL', 'QUARTERS_HALVES', 'TOTAL', 'TEAM_PROPS'];

export const TopMarketsTab: React.FC<TopMarketsTabProps> = ({
  logs,
  marketPerformance,
  games,
  recommendations,
  onAnalyzeBet,
  theme = 'dark',
  currency = 'USD'
}) => {
  const isDark = theme === 'dark';
  
  const [sortBy, setSortBy] = useState<'WIN_RATE' | 'PROFIT'>('WIN_RATE');
  const [selectedMarket, setSelectedMarket] = useState<MarketType | null>(null);

  const evaluatedLogs = useMemo(() => {
    return logs.filter((l) => l.resultStatus === 'WIN' || l.resultStatus === 'LOSS');
  }, [logs]);

  const marketStats = useMemo(() => {
    const stats = ALL_MARKETS.map((mType) => {
      const mLogs = evaluatedLogs.filter((l) => l.marketType === mType);
      const total = mLogs.length;
      const wins = mLogs.filter((l) => l.resultStatus === 'WIN').length;
      const losses = total - wins;
      const winRate = total > 0 ? Number(((wins / total) * 100).toFixed(1)) : 0;
      
      // 👇 NUEVO CÁLCULO MATEMÁTICO A PRUEBA DE FALLOS (Ignora el PnL corrupto de la BD)
      let profit = 0;
      let totalStaked = 0;
      
      mLogs.forEach(l => {
        const stake = l.actualStake || 0;
        totalStaked += stake;
        
        if (l.resultStatus === 'WIN') {
          profit += stake * (l.bookOdds - 1);
        } else if (l.resultStatus === 'LOSS') {
          profit -= stake;
        }
      });

      profit = Number(profit.toFixed(2));
      const roi = totalStaked > 0 ? Number(((profit / totalStaked) * 100).toFixed(1)) : 0;

      return {
        marketType: mType,
        meta: MARKET_META[mType],
        total,
        wins,
        losses,
        winRate,
        profit,
        roi,
        logs: mLogs
      };
    });

    const activeMarkets = stats.filter((s) => s.total > 0);

    return activeMarkets.sort((a, b) => {
      if (sortBy === 'WIN_RATE') {
        return b.winRate - a.winRate;
      } else {
        return b.profit - a.profit;
      }
    });
  }, [evaluatedLogs, sortBy]);

  const activeMarketData = useMemo(() => {
    if (selectedMarket) {
      return marketStats.find((m) => m.marketType === selectedMarket);
    }
    return marketStats.length > 0 ? marketStats[0] : null;
  }, [selectedMarket, marketStats]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className={`rounded-2xl border p-4 sm:p-6 ${isDark ? 'border-zinc-800 bg-zinc-900/95' : 'border-slate-200 bg-white'}`}>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-500 border border-emerald-500/30">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <h2 className={`text-lg font-extrabold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Ranking de Mercados
              </h2>
              <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                Basado exclusivamente en el historial real de partidos finalizados.
              </p>
            </div>
          </div>

          <div className={`flex items-center space-x-1 p-1 rounded-xl border ${isDark ? 'border-zinc-800 bg-zinc-950' : 'border-slate-200 bg-slate-100'}`}>
            <button
              onClick={() => setSortBy('WIN_RATE')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                sortBy === 'WIN_RATE' 
                  ? 'bg-emerald-500 text-zinc-950 shadow-md' 
                  : isDark ? 'text-zinc-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Target className="h-3.5 w-3.5" />
              <span>Mayor Acierto</span>
            </button>
            <button
              onClick={() => setSortBy('PROFIT')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                sortBy === 'PROFIT' 
                  ? 'bg-emerald-500 text-zinc-950 shadow-md' 
                  : isDark ? 'text-zinc-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
              <span>Mayor Ganancia</span>
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Tabla de Ranking (Izquierda) */}
        <div className="lg:col-span-5 space-y-3">
          <div className={`rounded-xl border overflow-hidden ${isDark ? 'border-zinc-800 bg-zinc-900/60' : 'border-slate-200 bg-white'}`}>
            <table className="w-full text-left text-xs">
              <thead className={`uppercase text-[10px] font-bold border-b ${isDark ? 'border-zinc-800 bg-zinc-950/50 text-zinc-400' : 'border-slate-200 bg-slate-100 text-slate-500'}`}>
                <tr>
                  <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-2">Mercado</th>
                  <th className="py-2.5 px-2 text-center">Acierto</th>
                  <th className="py-2.5 px-3 text-right">Ganancia</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-zinc-800/60' : 'divide-slate-100'}`}>
                {marketStats.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-zinc-500 italic">No hay partidos finalizados aún.</td>
                  </tr>
                ) : (
                  marketStats.map((m, idx) => {
                    const isSelected = activeMarketData?.marketType === m.marketType;
                    return (
                      <tr 
                        key={m.marketType}
                        onClick={() => setSelectedMarket(m.marketType)}
                        className={`cursor-pointer transition-colors ${
                          isSelected 
                            ? isDark ? 'bg-emerald-500/10' : 'bg-emerald-50'
                            : isDark ? 'hover:bg-zinc-800/50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-3">
                          <span className={`inline-flex items-center justify-center w-5 h-5 rounded text-[10px] font-bold ${
                            idx === 0 ? 'bg-amber-500/20 text-amber-500' : 
                            idx === 1 ? 'bg-slate-300/20 text-slate-300' :
                            idx === 2 ? 'bg-orange-500/20 text-orange-400' :
                            isDark ? 'bg-zinc-800 text-zinc-500' : 'bg-slate-200 text-slate-500'
                          }`}>
                            {idx + 1}
                          </span>
                        </td>
                        <td className="py-3 px-2">
                          <div className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {m.meta.title}
                          </div>
                          <div className={`text-[10px] font-medium ${isSelected ? 'text-emerald-500' : 'text-zinc-500'}`}>
                            {m.wins}A - {m.losses}F
                          </div>
                        </td>
                        <td className="py-3 px-2 text-center font-mono">
                          <span className={`font-bold ${
                            m.winRate >= 60 ? 'text-emerald-400' : m.winRate >= 50 ? 'text-cyan-400' : 'text-amber-400'
                          }`}>{m.winRate}%</span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono">
                          <span className={`font-bold ${m.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {m.profit >= 0 ? '+' : ''}{formatCurrency(m.profit, currency, { showCode: false, compact: true })}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Detalle de Apuestas (Derecha) */}
        <div className="lg:col-span-7">
          <div className={`rounded-xl border h-full flex flex-col ${isDark ? 'border-zinc-800 bg-zinc-900/60' : 'border-slate-200 bg-white'}`}>
            {/* Header del Detalle */}
            <div className={`px-4 py-3 border-b flex items-center justify-between ${isDark ? 'border-zinc-800' : 'border-slate-200'}`}>
              <div>
                <h3 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {activeMarketData ? `Apuestas de ${activeMarketData.meta.title}` : 'Selecciona un mercado'}
                </h3>
                <p className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                  {activeMarketData ? 'Desglose exacto de todas las apuestas finalizadas en este mercado.' : 'Haz clic en la tabla de la izquierda.'}
                </p>
              </div>
              {activeMarketData && (
                <div className={`px-3 py-1.5 rounded-lg border font-mono text-xs font-bold ${activeMarketData.meta.badgeColor}`}>
                  ROI: {activeMarketData.roi}%
                </div>
              )}
            </div>

            {/* Lista de Apuestas */}
            <div className="p-4 flex-1 overflow-y-auto max-h-[500px] custom-scrollbar">
              {!activeMarketData || activeMarketData.logs.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-zinc-500 opacity-60">
                  <Award className="h-8 w-8 mb-2" />
                  <p className="text-xs">No hay apuestas evaluadas en este mercado.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {activeMarketData.logs.map((log) => {
                    // 👇 AQUÍ LIMPIAMOS EL TEXTO DEL RESULTADO 👇
                    // Cortamos el string en " vs línea" para que solo muestre el marcador real.
                    const cleanScore = log.actualScore ? log.actualScore.split(' vs línea')[0] : 'Finalizado';

                    // 👇 RECALCULAMOS EL PNL INDIVIDUAL PARA QUE SE MUESTRE BIEN EN PANTALLA
                    const computedPnl = log.resultStatus === 'WIN' 
                      ? (log.actualStake * (log.bookOdds - 1)) 
                      : log.resultStatus === 'LOSS' 
                        ? -log.actualStake 
                        : 0;

                    return (
                      <div 
                        key={log.id} 
                        className={`p-3 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          isDark ? 'border-zinc-800/80 bg-zinc-950/50 hover:border-zinc-700' : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                        }`}
                      >
                        {/* Left Side (Info) */}
                        <div className="min-w-0 flex-1 flex flex-col gap-1">
                          {/* Match & Date */}
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                            <span className="truncate max-w-[180px] sm:max-w-[250px]">{log.match}</span>
                            <span className="text-zinc-500 font-mono flex items-center gap-1">
                              <Calendar className="h-3 w-3" /> {log.gameDate}
                            </span>
                          </div>

                          {/* Result Tag */}
                          <div>
                            <span className="inline-block text-[10px] font-bold text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                              Resultado: {cleanScore}
                            </span>
                          </div>

                          {/* Selection */}
                          <p className={`text-sm font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {log.selection}
                          </p>

                          {/* Odds & Market Label */}
                          <div className="flex items-center space-x-2 mt-0.5">
                            <span className="text-[11px] font-mono font-bold text-cyan-500 shrink-0">
                              @{log.bookOdds.toFixed(2)}
                            </span>
                            <span className="text-[11px] font-mono text-zinc-400 truncate">
                              {log.marketLabel}
                            </span>
                          </div>
                        </div>

                        {/* Right Side (Status & PnL) */}
                        <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center shrink-0 border-t sm:border-t-0 sm:border-l border-zinc-800/50 pt-2 sm:pt-0 sm:pl-3">
                          {log.resultStatus === 'WIN' ? (
                            <span className="flex items-center space-x-1 text-emerald-500 font-bold text-xs bg-emerald-500/10 px-2 py-1 rounded-md border border-emerald-500/20">
                              <CheckCircle2 className="h-3.5 w-3.5" /> <span>GANADA</span>
                            </span>
                          ) : (
                            <span className="flex items-center space-x-1 text-rose-500 font-bold text-xs bg-rose-500/10 px-2 py-1 rounded-md border border-rose-500/20">
                              <XCircle className="h-3.5 w-3.5" /> <span>PERDIDA</span>
                            </span>
                          )}
                          <span className={`text-[11px] font-mono font-bold mt-1 ${computedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {computedPnl >= 0 ? '+' : ''}{formatCurrency(computedPnl, currency)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
