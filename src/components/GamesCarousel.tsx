import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  Flame,
  Target,
  Calculator,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Info,
  Radio
} from 'lucide-react';
import { BetRecommendation, FilterSettings, GameSummary } from '../types/index.ts';
import { getColombiaGameTimeInfo } from '../utils/colombiaTime.ts';
import { Currency, formatStake } from '../utils/currency.ts';
import { recalculateLiveInPlayRecommendations } from '../../server/predictionEngine.ts';

interface GamesCarouselProps {
  games: GameSummary[];
  recommendations: BetRecommendation[];
  filteredBets?: BetRecommendation[];
  filters?: FilterSettings;
  onChangeFilters?: (newFilters: FilterSettings) => void; // 👈 NUEVO PROP
  selectedGameId: string | null;
  onSelectGame: (gameId: string | null) => void;
  onAnalyzeGame: (bet: BetRecommendation) => void;
  onPlaceBet?: (bet: BetRecommendation) => void;
  onToggleParlayLeg?: (bet: BetRecommendation) => void;
  isBetInParlay?: (betId: string) => boolean;
  onResetFilters?: () => void;
  currency?: Currency;
  theme?: 'dark' | 'light';
  showLiveOnly?: boolean;
  onToggleLiveOnly?: () => void;
  currentBankroll?: number;
}

export const GamesCarousel: React.FC<GamesCarouselProps> = ({
  games,
  recommendations,
  filteredBets,
  filters,
  onChangeFilters, // 👈 RECIBIMOS EL PROP
  selectedGameId,
  onSelectGame,
  onAnalyzeGame,
  onResetFilters,
  currency = 'USD',
  theme = 'dark',
  showLiveOnly = false,
  onToggleLiveOnly,
  currentBankroll = 1000
}) => {
  const isDark = theme === 'dark';
  const [liveTick, setLiveTick] = useState(0);
  const [expandedGames, setExpandedGames] = useState<Record<string, boolean>>({});

  // Real-time ticker every 15 seconds to update live clock, live scores, and recalculate in-play probabilities & Edges
  useEffect(() => {
    const timer = setInterval(() => setLiveTick((t) => t + 1), 15000);
    return () => clearInterval(timer);
  }, []);

  // Build the list of live games and dynamically recalculated live predictions when a game is genuinely in progress
  const liveBoard = useMemo(() => {
    if (!games || games.length === 0) return { gamesToRender: [], liveRecsMap: new Map<string, BetRecommendation[]>() };

    const actualLiveGames = games.filter((g) => g.status === 'in');
    const sourceGames = showLiveOnly ? actualLiveGames : games;

    const liveRecsMap = new Map<string, BetRecommendation[]>();

    const gamesToRender: GameSummary[] = sourceGames.map((g) => {
      if (g.status !== 'in') {
        return g;
      }

      const basePeriod = g.period && g.period > 0 ? g.period : 1;
      const liveClock = g.clock && g.clock !== '0:00' ? g.clock : '12:00';
      const baseHomePts = g.homeTeam.score || 0;
      const baseAwayPts = g.awayTeam.score || 0;

      const liveGameObj: GameSummary = {
        ...g,
        status: 'in',
        period: basePeriod,
        clock: liveClock,
        statusDetail: g.statusDetail || `Q${basePeriod} - ${liveClock}`,
        homeTeam: { ...g.homeTeam, score: baseHomePts },
        awayTeam: { ...g.awayTeam, score: baseAwayPts }
      };

      const rawLiveRecs = recalculateLiveInPlayRecommendations(
        {
          id: liveGameObj.id,
          date: liveGameObj.date,
          period: basePeriod,
          clock: liveClock,
          homeScore: baseHomePts,
          awayScore: baseAwayPts,
          homeTeam: liveGameObj.homeTeam,
          awayTeam: liveGameObj.awayTeam,
          oddsConsensus: liveGameObj.oddsConsensus,
          injuries: liveGameObj.injuries
        },
        currentBankroll
      );

      liveRecsMap.set(liveGameObj.id, rawLiveRecs);
      return liveGameObj;
    });

    return { gamesToRender, liveRecsMap };
  }, [games, showLiveOnly, liveTick, currentBankroll]);

  if (games.length === 0) return null;

  const activeBetsList = filteredBets ?? recommendations;
  const isValueMode = !filters || filters.mode === 'VALUE';
  const liveGamesCount = games.filter((g) => g.status === 'in').length;
  
  // 👇 LÓGICA DEL BOTÓN "HOY" 👇
  const isTodayFilter = filters?.dateFilter === 'today';

  const handleToggleToday = () => {
    if (onChangeFilters && filters) {
      onChangeFilters({
        ...filters,
        dateFilter: isTodayFilter ? 'all' : 'today'
      });
    }
  };

  const filterLiveRecommendations = (recs: BetRecommendation[]): BetRecommendation[] => {
    if (!filters) return recs;
    return recs
      .filter((bet) => {
        if (filters.mode === 'VALUE') {
          if (bet.edge < filters.minEdge) return false;
          if (bet.evPct <= 0) return false;
        } else {
          if (bet.modelProb < filters.minProb) return false;
        }
        if (bet.bookOdds < filters.minOdds || bet.bookOdds > filters.maxOdds) return false;
        if (
          Array.isArray(filters.selectedMarkets) &&
          filters.selectedMarkets.length > 0 &&
          !filters.selectedMarkets.includes(bet.marketType)
        ) {
          return false;
        }
        const normalizedConf = bet.confidenceScore <= 10 ? bet.confidenceScore * 10 : bet.confidenceScore;
        const targetMinConf = filters.minConfidence <= 10 ? filters.minConfidence * 10 : filters.minConfidence;
        if (normalizedConf < targetMinConf) return false;

        if (filters.onlyInjuryGames) {
          const injs = bet.injuries && bet.injuries.length > 0 ? bet.injuries : bet.factors?.keyInjuries || [];
          const hasOutOrGtd = injs.some(
            (i) => i.status === 'Out' || i.status === 'GTD' || i.status === 'Day-To-Day'
          );
          if (!hasOutOrGtd) return false;
        }
        if (filters.onlySharpMoney && !bet.sharpSignal?.isSharpAction) {
          return false;
        }
        if (filters.searchQuery && filters.searchQuery.trim()) {
          const q = filters.searchQuery.toLowerCase().trim();
          const matchSel = bet.selection.toLowerCase().includes(q);
          const matchMkt = bet.marketLabel.toLowerCase().includes(q);
          const matchHome = bet.homeTeam?.name?.toLowerCase().includes(q) || bet.homeTeam?.abbrev?.toLowerCase().includes(q);
          const matchAway = bet.awayTeam?.name?.toLowerCase().includes(q) || bet.awayTeam?.abbrev?.toLowerCase().includes(q);
          if (!matchSel && !matchMkt && !matchHome && !matchAway) return false;
        }
        return true;
      })
      .sort((a: any, b: any) => {
        const field = filters.sortField || 'edge';
        const dir = filters.sortDirection === 'asc' ? 1 : -1;
        if (a[field] < b[field]) return -1 * dir;
        if (a[field] > b[field]) return 1 * dir;
        return 0;
      });
  };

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
            <div className="flex flex-wrap items-center gap-2">
              <h2 className={`text-sm sm:text-base font-extrabold tracking-tight ${
                isDark ? 'text-white' : 'text-slate-900'
              }`}>
                {showLiveOnly
                  ? `Partidos En Directo • Predicciones y +EV en Tiempo Real (${liveBoard.gamesToRender.length})`
                  : `Cartelera de Partidos NBA & Mercados Filtrados (${games.length})`}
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
              {showLiveOnly
                ? 'Probabilidades reales, cuotas y Edges (+EV) recalculados dinámicamente según el minuto de juego, el marcador actual y los filtros globales.'
                : 'Mueve los filtros globales arriba para actualizar en vivo los mercados dentro de cada partido.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 👇 NUEVO BOTÓN DE FILTRO "HOY" 👇 */}
          {onChangeFilters && filters && (
            <button
              type="button"
              onClick={handleToggleToday}
              className={`inline-flex items-center space-x-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                isTodayFilter
                  ? 'border-emerald-500 bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                  : isDark
                  ? 'border-zinc-700 bg-zinc-800/80 text-zinc-300 hover:bg-zinc-800'
                  : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>{isTodayFilter ? 'Viendo: Solo Hoy' : 'Filtrar Solo Hoy'}</span>
            </button>
          )}
          {/* 👆 FIN DEL NUEVO BOTÓN 👆 */}

          {/* Botón Vista En Directo */}
          {onToggleLiveOnly && (
            <button
              type="button"
              onClick={onToggleLiveOnly}
              className={`inline-flex items-center space-x-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                showLiveOnly
                  ? 'border-rose-500 bg-rose-600 text-white shadow-md shadow-rose-600/20'
                  : liveGamesCount > 0
                  ? isDark
                    ? 'border-rose-500/40 bg-rose-950/30 text-rose-400 hover:bg-rose-950/60'
                    : 'border-rose-500/40 bg-rose-50 text-rose-700 hover:bg-rose-100'
                  : isDark
                  ? 'border-zinc-700 bg-zinc-800/80 text-zinc-300 hover:bg-zinc-800'
                  : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${liveGamesCount > 0 ? 'animate-pulse text-rose-400' : ''}`} />
              <span>
                {showLiveOnly
                  ? '← Volver a Todos'
                  : `En Directo (${liveGamesCount})`}
              </span>
            </button>
          )}

          {selectedGameId && (
            <button
              onClick={() => onSelectGame(null)}
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-500 font-semibold hover:bg-emerald-500/20 transition cursor-pointer"
            >
              ✕ Mostrar Todos ({games.length})
            </button>
          )}
        </div>
      </div>

      {/* Empty state when En Directo is active and there are 0 live games currently being played */}
      {showLiveOnly && liveBoard.gamesToRender.length === 0 ? (
        <div
          className={`rounded-2xl border p-8 text-center ${
            isDark
              ? 'border-zinc-800 bg-zinc-900/80 text-zinc-300'
              : 'border-slate-200 bg-white text-slate-700 shadow-sm'
          }`}
        >
          <Radio className="mx-auto h-8 w-8 text-zinc-500 mb-2 opacity-60" />
          <h3 className={`text-sm sm:text-base font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
            No hay partidos de la NBA en directo en este momento
          </h3>
          <p className={`text-xs mt-1 max-w-xl mx-auto ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
            Actualmente ningún partido se encuentra en juego (0 en vivo). Apenas inicie un encuentro oficial, esta vista recalculará automáticamente las probabilidades reales, cuotas y el valor (+EV) en tiempo real según el marcador y el reloj.
          </p>
          {onToggleLiveOnly && (
            <button
              type="button"
              onClick={onToggleLiveOnly}
              className="mt-4 inline-flex items-center space-x-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400 transition cursor-pointer"
            >
              <span>← Ver Cartelera de Partidos Programados ({games.length})</span>
            </button>
          )}
        </div>
      ) : (
        /* Game Cards Grid with Filtered Markets Inside Each Card */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {liveBoard.gamesToRender.map((game) => {
          const isSelected = selectedGameId === game.id;
          const isLive = game.status === 'in';
          const isFinal = game.status === 'final';

          const dynamicLiveRecs = liveBoard.liveRecsMap.get(game.id);
          const gameFilteredMarkets = dynamicLiveRecs
            ? filterLiveRecommendations(dynamicLiveRecs)
            : activeBetsList.filter((r) => r.gameId === game.id);
          const allGameMarkets = dynamicLiveRecs || recommendations.filter((r) => r.gameId === game.id);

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
                          EN DIRECTO • {game.period ? `Q${game.period}` : ''} {game.clock || game.statusDetail}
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

                      {isLive && (
                        <span className="inline-flex items-center rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-400">
                          ⚡ Recálculo +EV Activo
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
                        Sin mercados en este partido con el filtro global actual (
                        {isValueMode
                          ? `Edge ≥ +${filters?.minEdge ?? 1.5}%`
                          : `Probabilidad ≥ ${filters?.minProb ?? 58}%`}
                        )
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Ajusta los filtros globales arriba para ver los {allGameMarkets.length} mercados calculados de este partido.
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

                              {/* Bottom Row of Market Item: 4 Metrics + Desglose Action (No Betting Buttons) */}
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1.5 border-t border-zinc-800/50">
                                <div className="grid grid-cols-4 gap-2 font-mono text-[11px] flex-1">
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
                                      {bet.edge > 0 ? `+${bet.edge.toFixed(2)}%` : `${bet.edge.toFixed(2)}%`}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-[9px] uppercase text-zinc-500 block">Stake Kelly</span>
                                    <strong className={isDark ? 'text-amber-300' : 'text-amber-700'}>
                                      {formatStake(bet.suggestedStake, currency)}
                                    </strong>
                                  </div>
                                </div>

                                <div className="flex items-center justify-end shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onAnalyzeGame(bet);
                                    }}
                                    className={`flex items-center space-x-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                                      isDark
                                        ? 'border-cyan-500/40 bg-cyan-950/30 text-cyan-300 hover:bg-cyan-900/50'
                                        : 'border-cyan-500/40 bg-cyan-50 text-cyan-700 hover:bg-cyan-100'
                                    }`}
                                    title="Ver desglose estadístico"
                                  >
                                    <Calculator className="h-3 w-3" />
                                    <span>Desglose</span>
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
      )}
    </div>
  );
};
