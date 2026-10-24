import React, { useState, useMemo } from 'react';
import {
  Trophy,
  CheckCircle2,
  XCircle,
  TrendingUp,
  Target,
  Award,
  Layers,
  PlayCircle,
  Filter,
  Sparkles,
  PlusCircle,
  Check,
  ChevronDown,
  ChevronUp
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
  PLAYER_PROPS: {
    title: 'Props de Jugadores (Player Props)',
    subtitle: 'Puntos, Rebotes, Asistencias, Triples y PRA individual',
    badgeColor: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
  },
  MONEYLINE: {
    title: 'Ganador del Partido (Moneyline)',
    subtitle: 'Victoria directa Local o Visitante',
    badgeColor: 'text-cyan-400 border-cyan-500/30 bg-cyan-500/10'
  },
  SPREAD: {
    title: 'Hándicap / Spread',
    subtitle: 'Diferencial de puntos ajustado por ritmo y Net Rating L5',
    badgeColor: 'text-blue-400 border-blue-500/30 bg-blue-500/10'
  },
  TEAM_TOTAL: {
    title: 'Total por Equipo (Team Total)',
    subtitle: 'Over/Under de puntos individuales de cada franquicia',
    badgeColor: 'text-indigo-400 border-indigo-500/30 bg-indigo-500/10'
  },
  QUARTERS_HALVES: {
    title: '1ª Mitad y 1er Cuarto (1H / 1Q)',
    subtitle: 'Totales, ganadores y líneas de primera mitad y primer cuarto',
    badgeColor: 'text-amber-400 border-amber-500/30 bg-amber-500/10'
  },
  TOTAL: {
    title: 'Total del Partido (Over / Under)',
    subtitle: 'Puntos combinados proyectados a 48 minutos',
    badgeColor: 'text-purple-400 border-purple-500/30 bg-purple-500/10'
  },
  TEAM_PROPS: {
    title: 'Especiales y Margen de Equipo (Team Props)',
    subtitle: 'Carrera a 20 pts, margen de victoria y especiales',
    badgeColor: 'text-rose-400 border-rose-500/30 bg-rose-500/10'
  }
};

const ALL_MARKETS: MarketType[] = [
  'PLAYER_PROPS',
  'MONEYLINE',
  'SPREAD',
  'TEAM_TOTAL',
  'QUARTERS_HALVES',
  'TOTAL',
  'TEAM_PROPS'
];

export const TopMarketsTab: React.FC<TopMarketsTabProps> = ({
  logs,
  marketPerformance,
  games,
  recommendations,
  onEvaluateAllBoard,
  isEvaluating,
  onPlaceBet,
  onAnalyzeBet,
  theme = 'dark',
  currency = 'USD'
}) => {
  const isDark = theme === 'dark';
  const [selectedMarketFilter, setSelectedMarketFilter] = useState<MarketType | 'ALL'>('ALL');
  const [selectedMatchFilter, setSelectedMatchFilter] = useState<string>('ALL');
  const [activeSubView, setActiveSubView] = useState<'EVALUATED' | 'ACTIVE_BOARD'>('EVALUATED');
  const [expandedCard, setExpandedCard] = useState<MarketType | null>(null);

  // Compute ranked markets sorted by winRate descending, then ROI descending
  const rankedMarkets = useMemo(() => {
    return ALL_MARKETS.map((mType) => {
      const perf = marketPerformance?.[mType] || { bets: 0, wins: 0, winRate: 0, profit: 0, roi: 0 };
      
      // Logs evaluados de este mercado específico
      const marketLogs = logs.filter((l) => l.marketType === mType && (l.resultStatus === 'WIN' || l.resultStatus === 'LOSS'));
      
      // Recomendaciones activas de este mercado específico
      const activeMarketRecs = recommendations.filter((r) => r.marketType === mType && (r.modelProb >= 50 || r.edge > 0));

      const avgEdge =
        marketLogs.length > 0
          ? Number((marketLogs.reduce((acc, l) => acc + l.edge, 0) / marketLogs.length).toFixed(1))
          : 0;
      const avgProb =
        marketLogs.length > 0
          ? Number((marketLogs.reduce((acc, l) => acc + l.modelProb, 0) / marketLogs.length).toFixed(1))
          : 0;

      return {
        marketType: mType,
        meta: MARKET_META[mType],
        bets: perf.bets,
        wins: perf.wins,
        losses: Math.max(0, perf.bets - perf.wins),
        winRate: perf.winRate,
        profit: perf.profit,
        roi: perf.roi,
        avgEdge,
        avgProb,
        activeCount: activeMarketRecs.length,
        marketLogs, // Agregado para el detalle
        activeMarketRecs // Agregado para el detalle
      };
    }).sort((a, b) => {
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      return b.roi - a.roi;
    });
  }, [marketPerformance, logs, recommendations]);

  const top3MarketTypes = useMemo(() => {
    return rankedMarkets.slice(0, 3).map((m) => m.marketType);
  }, [rankedMarkets]);

  // Global evaluation totals across all markets
  const globalStats = useMemo(() => {
    const settled = logs.filter((l) => l.resultStatus === 'WIN' || l.resultStatus === 'LOSS');
    const wins = settled.filter((l) => l.resultStatus === 'WIN').length;
    const winRate = settled.length > 0 ? Number(((wins / settled.length) * 100).toFixed(1)) : 0;
    const uniqueMatches = new Set(settled.map((l) => l.match)).size;
    return {
      totalEvaluated: settled.length,
      totalWins: wins,
      totalLosses: settled.length - wins,
      winRate,
      uniqueMatches
    };
  }, [logs]);

  // Unique matches in logs for filter
  const evaluatedMatches = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((l) => {
      if (l.resultStatus === 'WIN' || l.resultStatus === 'LOSS') {
        set.add(l.match);
      }
    });
    return Array.from(set);
  }, [logs]);

  // Filtered evaluated logs
  const filteredEvaluatedLogs = useMemo(() => {
    return logs.filter((l) => {
      if (l.resultStatus !== 'WIN' && l.resultStatus !== 'LOSS') return false;
      if (selectedMarketFilter !== 'ALL' && l.marketType !== selectedMarketFilter) return false;
      if (selectedMatchFilter !== 'ALL' && l.match !== selectedMatchFilter) return false;
      return true;
    });
  }, [logs, selectedMarketFilter, selectedMatchFilter]);

  // Group active recommendations by game so user can inspect all markets predicted per game
  const activePredictionsByGame = useMemo(() => {
    return games.map((game) => {
      const gameRecs = recommendations
        .filter((r) => r.gameId === game.id && (r.modelProb >= 50 || r.edge > 0))
        .filter((r) => selectedMarketFilter === 'ALL' || r.marketType === selectedMarketFilter)
        .sort((a, b) => b.modelProb - a.modelProb);

      return {
        game,
        predictions: gameRecs
      };
    });
  }, [games, recommendations, selectedMarketFilter]);

  const toggleCard = (marketType: MarketType) => {
    setExpandedCard((prev) => (prev === marketType ? null : marketType));
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div
        className={`rounded-2xl border p-4 sm:p-6 transition-colors ${
          isDark
            ? 'border-zinc-800 bg-gradient-to-br from-zinc-900/95 via-zinc-900 to-emerald-950/20'
            : 'border-slate-200 bg-gradient-to-br from-white via-slate-50 to-emerald-50/40 shadow-sm'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center space-x-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-500 border border-emerald-500/30">
                <Trophy className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <h2 className={`text-base sm:text-lg font-extrabold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    Top Mercados con Mayor Acierto (Evaluación Multi-Mercado)
                  </h2>
                  <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-400 border border-emerald-500/30">
                    7 MERCADOS / PARTIDO
                  </span>
                </div>
                <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                  El motor evalúa automáticamente todas las predicciones de cada partido (Moneyline, Spread, Totales, Mitades/Cuartos y Props) para identificar dónde tiene mayor precisión real.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              className={`rounded-xl border px-3.5 py-2 font-mono text-xs ${
                isDark ? 'border-zinc-800 bg-zinc-950/70' : 'border-slate-200 bg-white'
              }`}
            >
              <span className="text-[10px] uppercase text-zinc-400 block">Predicciones Evaluadas</span>
              <div className="flex items-baseline space-x-2">
                <span className="text-base font-extrabold text-emerald-500">{globalStats.winRate}% Acierto</span>
                <span className="text-[11px] text-zinc-400">
                  ({globalStats.totalWins}/{globalStats.totalEvaluated} en {globalStats.uniqueMatches} partidos)
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Top Ranking Grid (#1 to #7 Markets) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className={`text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center space-x-2 ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
            <Award className="h-4 w-4 text-amber-400" />
            <span>Ranking de Precisión por Mercado (Toca una tarjeta para ver el detalle)</span>
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {rankedMarkets.map((item, index) => {
            const rank = index + 1;
            const isTop3 = rank <= 3;
            const isExpanded = expandedCard === item.marketType;

            return (
              <div
                key={item.marketType}
                className={`group relative rounded-xl border p-4 transition-all flex flex-col justify-between ${
                  isTop3
                    ? isDark
                      ? 'border-zinc-700/90 bg-zinc-900/90 hover:border-emerald-500/50'
                      : 'border-slate-300 bg-white hover:border-emerald-500/50 shadow-sm'
                    : isDark
                    ? 'border-zinc-800/80 bg-zinc-900/50 hover:border-zinc-700'
                    : 'border-slate-200 bg-white/80 hover:border-slate-300'
                }`}
              >
                <div>
                  {/* Top Row: Rank Badge + Win Rate */}
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <div className="flex items-center space-x-2">
                      <span
                        className={`inline-flex items-center justify-center rounded-lg px-2.5 py-1 font-mono text-xs font-extrabold border ${
                          rank === 1
                            ? 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                            : rank === 2
                            ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                            : rank === 3
                            ? 'bg-cyan-500/20 text-cyan-400 border-cyan-500/40'
                            : isDark
                            ? 'bg-zinc-800 text-zinc-400 border-zinc-700'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        #{rank} {rank === 1 ? 'TOP ACIERTO' : rank <= 3 ? 'DESTACADO' : ''}
                      </span>

                      <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${item.meta.badgeColor}`}>
                        {item.marketType}
                      </span>
                    </div>

                    <div className="text-right font-mono">
                      <div
                        className={`text-2xl font-extrabold leading-none ${
                          item.winRate >= 65
                            ? 'text-emerald-400'
                            : item.winRate >= 55
                            ? 'text-cyan-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {item.winRate}%
                      </div>
                      <span className="text-[10px] text-zinc-400">
                        {item.wins}A - {item.losses}F ({item.bets} eval.)
                      </span>
                    </div>
                  </div>

                  {/* Title & Subtitle */}
                  <div className="mb-3">
                    <h4 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      {item.meta.title}
                    </h4>
                    <p className={`text-[11px] line-clamp-1 ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                      {item.meta.subtitle}
                    </p>
                  </div>

                  {/* Progress Bar */}
                  <div className={`w-full h-2 rounded-full overflow-hidden mb-3 ${isDark ? 'bg-zinc-800' : 'bg-slate-200'}`}>
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        rank === 1
                          ? 'bg-gradient-to-r from-amber-400 to-emerald-400'
                          : item.winRate >= 60
                          ? 'bg-emerald-500'
                          : 'bg-cyan-500'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(8, item.winRate))}%` }}
                    />
                  </div>

                  {/* Metrics Footer */}
                  <div className={`grid grid-cols-3 gap-2 pt-2 border-t font-mono text-[11px] ${isDark ? 'border-zinc-800/80' : 'border-slate-100'}`}>
                    <div>
                      <span className="text-[10px] text-zinc-500 block">ROI Real</span>
                      <span className={`font-bold ${item.roi >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {item.roi >= 0 ? '+' : ''}{item.roi}%
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-500 block">Beneficio</span>
                      <span className={`font-bold ${item.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {item.profit >= 0 ? '+' : ''}{formatCurrency(item.profit, currency, { showCode: false, compact: true })}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-zinc-500 block">Activas Hoy</span>
                      <span className={`font-bold ${isDark ? 'text-zinc-200' : 'text-slate-800'}`}>
                        {item.activeCount} picks
                      </span>
                    </div>
                  </div>
                </div>

                {/* Botón Desplegable para Detalle */}
                <button
                  onClick={() => toggleCard(item.marketType)}
                  className={`mt-3 w-full py-1.5 flex items-center justify-center space-x-1 rounded-lg border text-xs font-semibold transition ${
                    isDark
                      ? 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                      : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <span>{isExpanded ? 'Ocultar Apuestas' : 'Ver Apuestas Detalladas'}</span>
                  {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>

                {/* CONTENIDO EXPANDIBLE: Lista detallada de apuestas */}
                {isExpanded && (
                  <div className={`mt-3 pt-3 border-t space-y-3 ${isDark ? 'border-zinc-700/80' : 'border-slate-200'}`}>
                    
                    {/* Evaluadas */}
                    <div>
                      <p className={`text-[11px] font-bold mb-1.5 ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                        Evaluadas ({item.marketLogs.length}):
                      </p>
                      {item.marketLogs.length === 0 ? (
                        <p className="text-[10px] text-zinc-500 italic">Sin apuestas evaluadas.</p>
                      ) : (
                        <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1 custom-scrollbar">
                          {item.marketLogs.map((log) => (
                            <div key={log.id} className={`flex items-center justify-between p-1.5 rounded text-[11px] ${
                              isDark ? 'bg-zinc-800/50' : 'bg-slate-100'
                            }`}>
                              <span className="truncate pr-2 font-medium">{log.selection}</span>
                              {log.resultStatus === 'WIN' ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                              ) : (
                                <XCircle className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Activas Hoy */}
                    <div>
                      <p className={`text-[11px] font-bold mb-1.5 ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                        Picks Activos Hoy ({item.activeMarketRecs.length}):
                      </p>
                      {item.activeMarketRecs.length === 0 ? (
                        <p className="text-[10px] text-zinc-500 italic">No hay picks activos hoy.</p>
                      ) : (
                        <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1 custom-scrollbar">
                          {item.activeMarketRecs.map((pred) => (
                            <div key={pred.id} className={`flex items-center justify-between p-1.5 rounded text-[11px] ${
                              isDark ? 'bg-zinc-800/50' : 'bg-slate-100'
                            }`}>
                              <span className="truncate pr-2 font-medium">{pred.selection}</span>
                              <span className="font-mono text-cyan-400 shrink-0">@{pred.bookOdds.toFixed(2)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Sub-navigation: Evaluated Predictions vs Active Board All-Markets */}
      <div className={`rounded-2xl border overflow-hidden ${isDark ? 'border-zinc-800 bg-zinc-900/60' : 'border-slate-200 bg-white shadow-sm'}`}>
        <div className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b px-4 py-3 ${isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50'}`}>
          <div className="flex items-center space-x-2">
            <button
              onClick={() => setActiveSubView('EVALUATED')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                activeSubView === 'EVALUATED'
                  ? 'bg-emerald-600 text-white'
                  : isDark
                  ? 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                  : 'bg-slate-200 text-slate-700 hover:text-slate-900'
              }`}
            >
              Predicciones Evaluadas ({filteredEvaluatedLogs.length})
            </button>
            <button
              onClick={() => setActiveSubView('ACTIVE_BOARD')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                activeSubView === 'ACTIVE_BOARD'
                  ? 'bg-emerald-600 text-white'
                  : isDark
                  ? 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                  : 'bg-slate-200 text-slate-700 hover:text-slate-900'
              }`}
            >
              Todos los Mercados por Partido Hoy ({games.length} partidos)
            </button>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center space-x-1">
              <Filter className="h-3.5 w-3.5 text-zinc-400" />
              <select
                value={selectedMarketFilter}
                onChange={(e) => setSelectedMarketFilter(e.target.value as MarketType | 'ALL')}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold outline-none ${
                  isDark
                    ? 'border-zinc-700 bg-zinc-900 text-zinc-200'
                    : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                <option value="ALL">Todos los Mercados (7)</option>
                {rankedMarkets.map((m, idx) => (
                  <option key={m.marketType} value={m.marketType}>
                    #{idx + 1} {m.meta.title} ({m.winRate}%)
                  </option>
                ))}
              </select>
            </div>

            {activeSubView === 'EVALUATED' && evaluatedMatches.length > 0 && (
              <select
                value={selectedMatchFilter}
                onChange={(e) => setSelectedMatchFilter(e.target.value)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold outline-none ${
                  isDark
                    ? 'border-zinc-700 bg-zinc-900 text-zinc-200'
                    : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                <option value="ALL">Todos los Partidos ({evaluatedMatches.length})</option>
                {evaluatedMatches.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Sub-view 1: All Evaluated Predictions Table */}
        {activeSubView === 'EVALUATED' && (
          <div className="p-4">
            {filteredEvaluatedLogs.length === 0 ? (
              <div className="py-10 text-center">
                <Target className="mx-auto h-8 w-8 text-zinc-500 mb-2 opacity-60" />
                <p className="text-sm font-bold">No hay predicciones evaluadas con este filtro</p>
                <p className="text-xs text-zinc-500 mt-1">
                  El modelo cuantitativo evalúa y clasifica automáticamente cada mercado una vez finalizan los partidos.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead
                    className={`uppercase tracking-wider text-[10px] font-semibold border-b ${
                      isDark ? 'border-zinc-800 bg-zinc-950/60 text-zinc-400' : 'border-slate-200 bg-slate-100 text-slate-600'
                    }`}
                  >
                    <tr>
                      <th className="py-2.5 px-3">Partido / Marcador</th>
                      <th className="py-2.5 px-3">Categoría de Mercado</th>
                      <th className="py-2.5 px-3">Predicción Evaluada</th>
                      <th className="py-2.5 px-3 text-right">Prob. Modelo</th>
                      <th className="py-2.5 px-3 text-right">Cuota / Edge</th>
                      <th className="py-2.5 px-3 text-center">Veredicto</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y font-medium ${isDark ? 'divide-zinc-800/70 text-zinc-300' : 'divide-slate-200 text-slate-700'}`}>
                    {filteredEvaluatedLogs.map((log) => {
                      const rankIdx = rankedMarkets.findIndex((m) => m.marketType === log.marketType);
                      const rank = rankIdx >= 0 ? rankIdx + 1 : null;
                      return (
                        <tr key={log.id} className={isDark ? 'hover:bg-zinc-800/40' : 'hover:bg-slate-50'}>
                          <td className="py-2.5 px-3">
                            <div className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>{log.match}</div>
                            <span className="text-[10px] font-mono text-zinc-500">
                              {log.actualScore || 'Marcador oficial'} • {log.gameDate}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center space-x-1.5">
                              {rank && rank <= 3 && (
                                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-400 border border-amber-500/30">
                                  TOP #{rank}
                                </span>
                              )}
                              <span className="font-semibold text-[11px]">
                                {MARKET_META[log.marketType]?.title || log.marketType}
                              </span>
                            </div>
                            <span className="text-[10px] text-zinc-500">{log.marketLabel}</span>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className={`font-bold ${isDark ? 'text-zinc-100' : 'text-slate-900'}`}>
                              {log.selection}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            <span className="font-bold text-cyan-400">{log.modelProb.toFixed(1)}%</span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            <span className="font-bold">{log.bookOdds.toFixed(2)}</span>
                            <span className="block text-[10px] text-emerald-500">+{log.edge}% Edge</span>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {log.resultStatus === 'WIN' ? (
                              <span className="inline-flex items-center space-x-1 rounded-md bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-400 border border-emerald-500/30">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>ACIERTO</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center space-x-1 rounded-md bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-400 border border-rose-500/30">
                                <XCircle className="h-3.5 w-3.5" />
                                <span>FALLO</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Sub-view 2: All Markets Predicted per Active Game */}
        {activeSubView === 'ACTIVE_BOARD' && (
          <div className="p-4 space-y-5">
            {activePredictionsByGame.map(({ game, predictions }) => (
              <div
                key={game.id}
                className={`rounded-xl border overflow-hidden ${
                  isDark ? 'border-zinc-800 bg-zinc-950/40' : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b ${
                    isDark ? 'border-zinc-800 bg-zinc-900' : 'border-slate-200 bg-slate-100'
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    <span className={`font-extrabold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      {game.awayTeam.displayName} @ {game.homeTeam.displayName}
                    </span>
                    <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-400">
                      {predictions.length} mercados evaluados
                    </span>
                  </div>
                  <span className="text-xs font-mono text-zinc-400">
                    {game.statusDetail} • Consenso: {game.oddsConsensus?.details} (O/U {game.oddsConsensus?.overUnder})
                  </span>
                </div>

                <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {predictions.map((pred) => {
                    const isTopMarket = top3MarketTypes.includes(pred.marketType);
                    const marketRank = rankedMarkets.findIndex((m) => m.marketType === pred.marketType) + 1;
                    const marketWinRate = rankedMarkets.find((m) => m.marketType === pred.marketType)?.winRate || 0;

                    return (
                      <div
                        key={pred.id}
                        className={`rounded-lg border p-3 flex flex-col justify-between transition ${
                          isTopMarket
                            ? isDark
                              ? 'border-emerald-500/40 bg-emerald-950/15'
                              : 'border-emerald-500/40 bg-emerald-50/40'
                            : isDark
                            ? 'border-zinc-800 bg-zinc-900/70'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="text-[10px] font-mono uppercase text-zinc-400">
                              {pred.marketLabel}
                            </span>
                            {isTopMarket && (
                              <span className="inline-flex items-center space-x-1 rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-400 border border-emerald-500/30">
                                <Sparkles className="h-2.5 w-2.5" />
                                <span>TOP #{marketRank} ({marketWinRate}%)</span>
                              </span>
                            )}
                          </div>

                          <div className={`font-bold text-xs mb-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {pred.selection}
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-2 mt-2 border-t border-zinc-800/50 font-mono text-[11px]">
                          <div className="space-x-2">
                            <span className="text-cyan-400 font-bold">{pred.modelProb}% Prob</span>
                            <span className="text-zinc-400">@{pred.bookOdds.toFixed(2)}</span>
                            <span className={pred.edge > 0 ? 'text-emerald-400 font-bold' : 'text-zinc-500'}>
                              {pred.edge > 0 ? `+${pred.edge}%` : `${pred.edge}%`}
                            </span>
                          </div>

                          <div className="flex items-center space-x-1">
                            <button
                              onClick={() => onAnalyzeBet(pred)}
                              className={`rounded px-2.5 py-0.5 text-[10px] font-sans font-semibold cursor-pointer ${
                                isDark ? 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700' : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                              }`}
                            >
                              Desglose
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
