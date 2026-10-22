import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Clock,
  Flame,
  Target,
  Calculator,
  PlusCircle,
  Layers,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Info
} from 'lucide-react';
import { BetRecommendation, FilterSettings, GameSummary } from '../types/index.ts';
import { getColombiaGameTimeInfo } from '../utils/colombiaTime.ts';
import { Currency, formatStake } from '../utils/currency.ts';

interface GamesCarouselProps {
  games: GameSummary[];
  recommendations: BetRecommendation[];
  filteredBets?: BetRecommendation[];
  filters?: FilterSettings;
  selectedGameId: string | null;
  onSelectGame: (gameId: string | null) => void;
  onAnalyzeGame: (bet: BetRecommendation) => void;
  onPlaceBet: (bet: BetRecommendation) => void;
  onToggleParlayLeg?: (bet: BetRecommendation) => void;
  isBetInParlay?: (betId: string) => boolean;
  onResetFilters?: () => void;
  currency?: Currency;
  theme?: 'dark' | 'light';
}

export const GamesCarousel: React.FC<GamesCarouselProps> = ({
  games,
  recommendations,
  filteredBets,
  filters,
  selectedGameId,
  onSelectGame,
  onAnalyzeGame,
  onPlaceBet,
  onToggleParlayLeg,
  isBetInParlay,
  onResetFilters,
  currency = 'USD',
  theme = 'dark'
}) => {
  const isDark = theme === 'dark';
  const [, setTick] = useState(0);
  const [expandedGames, setExpandedGames] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  if (games.length === 0) return null;

  const activeBetsList = filteredBets ?? recommendations;
  const isValueMode = !filters || filters.mode === 'VALUE';
  const liveGamesCount = games.filter((g) => g.status === 'in').length;

  const toggleExpandGame = (gameId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedGames((prev) => ({ ...prev, [gameId]: !prev[gameId] }));
  };

  return (
    <div className="space-y-3">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-500 border border-emerald-500/30">
            <Calendar className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className={`text-sm sm:text-base font-extrabold tracking-tight ${
                isDark ? 'text-white' : 'text-slate-900'
              }`}>
                Cartelera de Partidos NBA & Mercados Filtrados ({games.length})
              </h2>
              <span className={`inline-flex items-center space-x-1 rounded-md px-2 py-0.5 text-[10px] font-mono font-bold border ${
                isValueMode
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30'
              }`}>
                {isValueMode ? <Flame className="h-3 w-3 mr-1" /> : <Target className="h-3 w-3 mr-1" />}
                <span>
                  Modo: {isValueMode ? `Puro Valor (Edge ≥ +${filters?.minEdge ?? 1.5}%)` : `Mayor Probabilidad (≥ ${filters?.minProb ?? 58}%)`}
                </span>
              </span>
            </div>
            <p className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
              Mueve los filtros arriba (Puro Valor o Mayor Probabilidad) para actualizar en vivo los mercados dentro de cada partido.
            </p>
          </div>

          {liveGamesCount > 0 && (
            <span className="inline-flex items-center space-x-1 rounded-full bg-rose-500/20 border border-rose-500/40 px-2.5 py-0.5 text-[10px] font-bold text-rose-400">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-ping"></span>
              <span>{liveGamesCount} EN DIRECTO (Tiempo Real)</span>
            </span>
          )}
        </div>

        {selectedGameId && (
          <button
            onClick={() => onSelectGame(null)}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-500 font-semibold hover:bg-emerald-500/20 transition cursor-pointer"
          >
            ✕ Mostrar Todos los Partidos ({games.length})
          </button>
        )}
      </div>

      {/* Game Cards Grid with Filtered Markets Inside Each Card */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {games.map((game) => {
          const isSelected = selectedGameId === game.id;
          const isLive = game.status === 'in';
          const isFinal = game.status === 'final';

          // Markets for this game that match the user's current filters (Puro Valor / Mayor Probabilidad / Cuotas / Mercados)
          const gameFilteredMarkets = activeBetsList.filter((r) => r.gameId === game.id);
          const allGameMarkets = recommendations.filter((r) => r.gameId === game.id);
          const isExpanded = !!expandedGames[game.id];
          const visibleMarkets = isExpanded ? gameFilteredMarkets : gameFilteredMarkets.slice(0, 3);

          const timeInfo = getColombiaGameTimeInfo(
            game.date,
            game.status,
            game.id,
            game.period,
            game.clock
          );

          return (
            <div
              key={game.id}
              className={`rounded-2xl border transition-all duration-150 overflow-hidden flex flex-col justify-between ${
                isSelected
                  ? 'border-emerald-500 bg-emerald-950/15 shadow-lg ring-1 ring-emerald-500/50'
                  : isLive
                  ? isDark
                    ? 'border-rose-500/50 bg-zinc-900/95 shadow-md shadow-rose-500/5'
                    : 'border-rose-500/50 bg-white shadow-md'
                  : isDark
                  ? 'border-zinc-800 bg-zinc-900/90 hover:border-zinc-700'
                  : 'border-slate-200 bg-white hover:border-slate-300 shadow-sm'
              }`}
            >
              {/* Top Match Header Bar: Hora Colombia / Live Status + Filter Match Count */}
              <div>
                <div
                  onClick={() => onSelectGame(isSelected ? null : game.id)}
                  className={`cursor-pointer px-4 py-3 border-b transition-colors ${
                    isDark ? 'border-zinc-800/80 bg-zinc-950/60 hover:bg-zinc-950' : 'border-slate-200 bg-slate-50/80 hover:bg-slate-100/70'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isLive ? (
                        <span className="inline-flex items-center rounded-md bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[10px] text-rose-400 font-extrabold">
                          <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-rose-500 animate-ping"></span>
                          EN VIVO • {game.period ? `Q${game.period}` : ''} {game.clock || game.statusDetail}
                        </span>
                      ) : isFinal ? (
                        <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400 font-semibold">
                          Finalizado ({timeInfo.startTimeCol})
                        </span>
                      ) : (
                        <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold border ${
                          isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-200' : 'bg-white border-slate-200 text-slate-700'
                        }`}>
                          <Clock className="mr-1 h-3 w-3 text-emerald-400" />
                          🇨🇴 {timeInfo.dateLabelCol}, <strong>{timeInfo.startTimeCol}</strong>
                        </span>
                      )}

                      {!isLive && !isFinal && (
                        <span className="inline-flex items-center rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-mono font-bold text-amber-400">
                          ⏳ {timeInfo.countdownText}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center space-x-1.5">
                      <span className={`inline-flex items-center space-x-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold border ${
                        gameFilteredMarkets.length > 0
                          ? isValueMode
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30'
                          : 'bg-zinc-800/80 text-zinc-400 border-zinc-700'
                      }`}>
                        {isValueMode ? <Flame className="h-3 w-3" /> : <Target className="h-3 w-3" />}
                        <span>
                          {gameFilteredMarkets.length}/{allGameMarkets.length} mercados
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* Teams & Scores Row */}
                  <div className="grid grid-cols-2 gap-3 items-center pt-1">
                    {/* Away Team */}
                    <div className="flex items-center justify-between pr-2 border-r border-zinc-800/60">
                      <div className="flex items-center space-x-2 min-w-0">
                        {game.awayTeam.logo ? (
                          <img
                            src={game.awayTeam.logo}
                            alt=""
                            className="h-7 w-7 object-contain shrink-0"
                          />
                        ) : (
                          <div className="h-7 w-7 rounded bg-zinc-800 flex items-center justify-center font-bold text-[10px]">
                            {game.awayTeam.abbrev}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className={`text-xs sm:text-sm font-extrabold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {game.awayTeam.displayName || game.awayTeam.name}
                          </div>
                          <span className="text-[10px] font-mono text-zinc-500 block">
                            Vis • {game.awayTeam.record}
                          </span>
                        </div>
                      </div>
                      <span className={`font-mono text-base sm:text-lg font-black shrink-0 ml-2 ${
                        isLive && game.awayTeam.score > game.homeTeam.score
                          ? 'text-emerald-400'
                          : isDark ? 'text-white' : 'text-slate-900'
                      }`}>
                        {isLive || isFinal || game.awayTeam.score > 0 ? game.awayTeam.score : '-'}
                      </span>
                    </div>

                    {/* Home Team */}
                    <div className="flex items-center justify-between pl-1">
                      <div className="flex items-center space-x-2 min-w-0">
                        {game.homeTeam.logo ? (
                          <img
                            src={game.homeTeam.logo}
                            alt=""
                            className="h-7 w-7 object-contain shrink-0"
                          />
                        ) : (
                          <div className="h-7 w-7 rounded bg-zinc-800 flex items-center justify-center font-bold text-[10px]">
                            {game.homeTeam.abbrev}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className={`text-xs sm:text-sm font-extrabold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {game.homeTeam.displayName || game.homeTeam.name}
                          </div>
                          <span className="text-[10px] font-mono text-zinc-500 block">
                            Local • {game.homeTeam.record}
                          </span>
                        </div>
                      </div>
                      <span className={`font-mono text-base sm:text-lg font-black shrink-0 ml-2 ${
                        isLive && game.homeTeam.score > game.awayTeam.score
                          ? 'text-emerald-400'
                          : isDark ? 'text-white' : 'text-slate-900'
                      }`}>
                        {isLive || isFinal || game.homeTeam.score > 0 ? game.homeTeam.score : '-'}
                      </span>
                    </div>
                  </div>

                  {/* Consensus Line & Venue Subbar */}
                  <div className={`mt-2 pt-2 border-t flex items-center justify-between text-[10px] font-mono ${
                    isDark ? 'border-zinc-800/70 text-zinc-400' : 'border-slate-200 text-slate-600'
                  }`}>
                    <span>Línea Base: <strong className={isDark ? 'text-zinc-200' : 'text-slate-800'}>{game.oddsConsensus?.details || `${game.homeTeam.abbrev} -3.5`}</strong></span>
                    <span>Total O/U: <strong className={isDark ? 'text-zinc-200' : 'text-slate-800'}>{game.oddsConsensus?.overUnder || 224.5}</strong></span>
                  </div>
                </div>

                {/* Filtered Markets Inside This Game Card */}
                <div className="p-3 sm:p-4 space-y-2.5">
                  {gameFilteredMarkets.length === 0 ? (
                    <div className={`rounded-xl border p-4 text-center ${
                      isDark ? 'border-zinc-800/80 bg-zinc-950/40 text-zinc-400' : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}>
                      <Info className="mx-auto h-5 w-5 text-zinc-500 mb-1" />
                      <p className="text-xs font-semibold">
                        Sin mercados en este partido con el filtro actual (
                        {isValueMode
                          ? `Edge ≥ +${filters?.minEdge ?? 1.5}%`
                          : `Probabilidad ≥ ${filters?.minProb ?? 58}%`}
                        )
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Baja el deslizador o cambia entre Puro Valor y Mayor Probabilidad para ver los {allGameMarkets.length} mercados de este partido.
                      </p>
                      {onResetFilters && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onResetFilters();
                          }}
                          className="mt-2 inline-flex items-center space-x-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-1 text-[11px] font-bold text-emerald-400 hover:bg-emerald-500/30 transition cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restablecer Filtros</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2">
                        {visibleMarkets.map((bet) => {
                          const isPositiveEdge = bet.edge >= 1.5 && bet.evPct > 0;
                          const inParlay = isBetInParlay ? isBetInParlay(bet.id) : false;

                          return (
                            <div
                              key={bet.id}
                              className={`rounded-xl border p-2.5 sm:p-3 transition ${
                                isPositiveEdge && isValueMode
                                  ? isDark
                                    ? 'border-emerald-500/30 bg-emerald-950/10 hover:border-emerald-500/50'
                                    : 'border-emerald-500/30 bg-emerald-50/40 hover:border-emerald-500/50'
                                  : isDark
                                  ? 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                                  : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
                              }`}
                            >
                              {/* Top Row of Market Item: Market Type Label + Selection + Sharp Badge */}
                              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className={`rounded px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider border ${
                                    isDark
                                      ? 'bg-zinc-900 border-zinc-700 text-zinc-300'
                                      : 'bg-white border-slate-300 text-slate-700'
                                  }`}>
                                    {bet.marketLabel}
                                  </span>
                                  <span className={`text-xs sm:text-sm font-extrabold ${
                                    isDark ? 'text-white' : 'text-slate-900'
                                  }`}>
                                    {bet.selection}
                                  </span>
                                </div>

                                <div className="flex items-center space-x-1">
                                  {bet.sharpSignal?.isSharpAction && (
                                    <span className="rounded px-1.5 py-0.5 text-[9px] font-black bg-cyan-950 border border-cyan-500/40 text-cyan-300">
                                      🐋 SHARP
                                    </span>
                                  )}
                                  {bet.bookmakers?.bestBook && (
                                    <span className="text-[10px] font-mono text-emerald-400 font-semibold">
                                      ★ {bet.bookmakers.bestBook}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Bottom Row of Market Item: 4 Metrics + Action Buttons */}
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1.5 border-t border-zinc-800/50">
                                <div className="grid grid-cols-4 gap-2 font-mono text-[11px]">
                                  <div>
                                    <span className="text-[9px] uppercase text-zinc-500 block">Cuota</span>
                                    <strong className={isDark ? 'text-zinc-100' : 'text-slate-900'}>
                                      {bet.bookOdds.toFixed(2)}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-[9px] uppercase text-zinc-500 block">Prob. Real</span>
                                    <strong className="text-cyan-400">
                                      {bet.modelProb.toFixed(1)}%
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-[9px] uppercase text-zinc-500 block">Edge (+EV)</span>
                                    <strong className={bet.edge > 0 ? 'text-emerald-400' : 'text-zinc-400'}>
                                      {bet.edge > 0 ? `+${bet.edge.toFixed(1)}%` : `${bet.edge.toFixed(1)}%`}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-[9px] uppercase text-zinc-500 block">Stake Kelly</span>
                                    <strong className={isDark ? 'text-amber-300' : 'text-amber-700'}>
                                      {formatStake(bet.suggestedStake, currency)}
                                    </strong>
                                  </div>
                                </div>

                                <div className="flex items-center space-x-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onAnalyzeGame(bet);
                                    }}
                                    className={`flex items-center space-x-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                                      isDark
                                        ? 'border-cyan-500/40 bg-cyan-950/30 text-cyan-300 hover:bg-cyan-900/50'
                                        : 'border-cyan-500/40 bg-cyan-50 text-cyan-700 hover:bg-cyan-100'
                                    }`}
                                    title="Ver desglose estadístico"
                                  >
                                    <Calculator className="h-3 w-3" />
                                    <span>Desglose</span>
                                  </button>

                                  {onToggleParlayLeg && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onToggleParlayLeg(bet);
                                      }}
                                      className={`flex items-center space-x-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                                        inParlay
                                          ? 'border-purple-500 bg-purple-500/30 text-purple-200'
                                          : isDark
                                          ? 'border-purple-500/40 bg-purple-950/25 text-purple-300 hover:bg-purple-900/40'
                                          : 'border-purple-400 bg-purple-50 text-purple-700 hover:bg-purple-100'
                                      }`}
                                      title="Añadir a combinada SGP"
                                    >
                                      <Layers className="h-3 w-3" />
                                      <span>{inParlay ? '✓' : '+Boleto'}</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onPlaceBet(bet);
                                    }}
                                    className="flex items-center space-x-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-2.5 py-1 text-[11px] font-bold text-zinc-950 shadow-sm transition cursor-pointer"
                                    title="Registrar apuesta en el historial"
                                  >
                                    <PlusCircle className="h-3 w-3" />
                                    <span>Apostar</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {gameFilteredMarkets.length > 3 && (
                        <button
                          type="button"
                          onClick={(e) => toggleExpandGame(game.id, e)}
                          className={`w-full rounded-lg border py-1.5 text-xs font-bold flex items-center justify-center space-x-1 transition cursor-pointer ${
                            isDark
                              ? 'border-zinc-800 bg-zinc-950/80 text-emerald-400 hover:bg-zinc-800'
                              : 'border-slate-200 bg-slate-100 text-emerald-700 hover:bg-slate-200'
                          }`}
                        >
                          <span>
                            {isExpanded
                              ? 'Mostrar menos mercados'
                              : `Ver los ${gameFilteredMarkets.length} mercados filtrados de este partido`}
                          </span>
                          {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
