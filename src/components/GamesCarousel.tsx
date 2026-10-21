import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Clock,
  Flame
} from 'lucide-react';
import { BetRecommendation, GameSummary } from '../types/index.ts';
import { getColombiaGameTimeInfo } from '../utils/colombiaTime.ts';

interface GamesCarouselProps {
  games: GameSummary[];
  recommendations: BetRecommendation[];
  selectedGameId: string | null;
  onSelectGame: (gameId: string | null) => void;
  onAnalyzeGame: (bet: BetRecommendation) => void;
  onPlaceBet: (bet: BetRecommendation) => void;
  theme?: 'dark' | 'light';
}

export const GamesCarousel: React.FC<GamesCarouselProps> = ({
  games,
  recommendations,
  selectedGameId,
  onSelectGame,
  theme = 'dark'
}) => {
  const isDark = theme === 'dark';
  const [, setTick] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  if (games.length === 0) return null;

  const liveGamesCount = games.filter((g) => g.status === 'in').length;

  return (
    <div className="space-y-2.5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center space-x-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-emerald-500/20 text-emerald-500 border border-emerald-500/30">
            <Calendar className="h-3.5 w-3.5" />
          </div>
          <h2 className={`text-xs sm:text-sm font-bold tracking-wide ${
            isDark ? 'text-white' : 'text-slate-900'
          }`}>
            Partidos NBA ({games.length})
          </h2>
          {liveGamesCount > 0 ? (
            <span className="inline-flex items-center space-x-1 rounded-full bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[10px] font-bold text-rose-400">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-ping"></span>
              <span>{liveGamesCount} EN DIRECTO (Tiempo Real)</span>
            </span>
          ) : (
            <span className={`text-[10px] sm:text-[11px] ${
              isDark ? 'text-zinc-400' : 'text-slate-500 font-medium'
            }`}>
              • 🇨🇴 Hora Colombia • Actualización en vivo (20s)
            </span>
          )}
        </div>

        {selectedGameId && (
          <button
            onClick={() => onSelectGame(null)}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-500 font-semibold hover:bg-emerald-500/20 transition cursor-pointer"
          >
            ✕ Ver Todos ({games.length})
          </button>
        )}
      </div>

      {/* Responsive Horizontal Scroll / Touch Carousel on Mobile */}
      <div className="flex gap-2.5 overflow-x-auto pb-2 pt-0.5 scrollbar-thin scrollbar-thumb-zinc-700 sm:grid sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 sm:overflow-visible">
        {games.map((game) => {
          const isSelected = selectedGameId === game.id;
          const isLive = game.status === 'in';
          const isFinal = game.status === 'final';
          const gameRecs = recommendations.filter((r) => r.gameId === game.id);
          const valueBetsCount = gameRecs.filter((r) => r.isPositiveValue).length;
          const topValueBet = [...gameRecs].sort((a, b) => b.edge - a.edge)[0];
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
              onClick={() => onSelectGame(isSelected ? null : game.id)}
              className={`cursor-pointer shrink-0 w-[250px] sm:w-auto relative rounded-xl border p-3 transition duration-150 select-none ${
                isSelected
                  ? 'border-emerald-500 bg-emerald-950/20 shadow-md ring-1 ring-emerald-500'
                  : isLive
                  ? isDark
                    ? 'border-rose-500/50 bg-zinc-900/95 hover:border-rose-500 shadow-sm shadow-rose-500/10'
                    : 'border-rose-500/50 bg-white hover:border-rose-500 shadow-sm'
                  : isDark
                    ? 'border-zinc-800 bg-zinc-900/80 hover:border-zinc-700 hover:bg-zinc-850'
                    : 'border-slate-200 bg-white hover:border-slate-300 shadow-sm'
              }`}
            >
              {/* Match Header: Time & Status */}
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <div className="flex items-center space-x-1.5 font-medium">
                  {isLive ? (
                    <span className="inline-flex items-center rounded bg-rose-500/20 border border-rose-500/40 px-1.5 py-0.5 text-[10px] text-rose-400 font-extrabold">
                      <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-rose-500 animate-ping"></span>
                      EN VIVO • {game.period ? `Q${game.period}` : ''} {game.clock || game.statusDetail}
                    </span>
                  ) : isFinal ? (
                    <span className="rounded bg-zinc-800/80 px-1.5 py-0.5 text-[10px] text-zinc-400 font-semibold">
                      Finalizado ({timeInfo.startTimeCol})
                    </span>
                  ) : (
                    <span className="text-zinc-300 flex items-center text-[10px] font-semibold">
                      <Clock className="mr-1 h-3 w-3 text-emerald-400" />
                      🇨🇴 {timeInfo.startTimeCol}
                    </span>
                  )}
                </div>

                {valueBetsCount > 0 ? (
                  <span className="flex items-center space-x-1 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-500 border border-emerald-500/30">
                    <Flame className="h-3 w-3 fill-current" />
                    <span>{valueBetsCount} +EV</span>
                  </span>
                ) : (
                  <span className="text-[10px] text-zinc-500 font-mono">
                    {gameRecs.length} líneas
                  </span>
                )}
              </div>

              {/* Countdown Pill for Upcoming Games */}
              {!isLive && !isFinal && (
                <div className="mb-2 flex items-center justify-between rounded bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 text-[9px] font-mono text-amber-400">
                  <span>{timeInfo.dateLabelCol}</span>
                  <span className="font-bold">⏳ {timeInfo.countdownText}</span>
                </div>
              )}

              {/* Competitors & Scores */}
              <div className="space-y-1.5">
                {/* Away Team */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2 truncate pr-1">
                    {game.awayTeam.logo ? (
                      <img
                        src={game.awayTeam.logo}
                        alt=""
                        className="h-5 w-5 object-contain shrink-0"
                      />
                    ) : (
                      <div className="h-5 w-5 rounded bg-zinc-800 flex items-center justify-center font-bold text-[9px]">
                        {game.awayTeam.abbrev}
                      </div>
                    )}
                    <span className="text-xs font-bold truncate">
                      {game.awayTeam.displayName || game.awayTeam.name}
                    </span>
                  </div>
                  <span className={`font-mono text-sm font-extrabold shrink-0 ${
                    isLive && game.awayTeam.score > game.homeTeam.score
                      ? 'text-emerald-400'
                      : isDark ? 'text-white' : 'text-slate-900'
                  }`}>
                    {isLive || isFinal || game.awayTeam.score > 0 ? game.awayTeam.score : '-'}
                  </span>
                </div>

                {/* Home Team */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2 truncate pr-1">
                    {game.homeTeam.logo ? (
                      <img
                        src={game.homeTeam.logo}
                        alt=""
                        className="h-5 w-5 object-contain shrink-0"
                      />
                    ) : (
                      <div className="h-5 w-5 rounded bg-zinc-800 flex items-center justify-center font-bold text-[9px]">
                        {game.homeTeam.abbrev}
                      </div>
                    )}
                    <span className="text-xs font-bold truncate">
                      {game.homeTeam.displayName || game.homeTeam.name}
                    </span>
                  </div>
                  <span className={`font-mono text-sm font-extrabold shrink-0 ${
                    isLive && game.homeTeam.score > game.awayTeam.score
                      ? 'text-emerald-400'
                      : isDark ? 'text-white' : 'text-slate-900'
                  }`}>
                    {isLive || isFinal || game.homeTeam.score > 0 ? game.homeTeam.score : '-'}
                  </span>
                </div>
              </div>

              {/* Consensus Line info */}
              <div className={`mt-2 pt-1.5 border-t flex items-center justify-between text-[10px] font-mono ${
                isDark ? 'border-zinc-800 text-zinc-400' : 'border-slate-200 text-slate-600'
              }`}>
                <span>{game.oddsConsensus?.details || `${game.homeTeam.abbrev} -3.5`}</span>
                <span>O/U {game.oddsConsensus?.overUnder || 224.5}</span>
              </div>

              {/* Top Value Bet highlight */}
              {topValueBet && topValueBet.edge > 0 && (
                <div className={`mt-1.5 rounded border px-1.5 py-0.5 flex items-center justify-between text-[10px] ${
                  isDark
                    ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-500/30 text-emerald-800'
                }`}>
                  <span className={`truncate max-w-[130px] font-semibold ${
                    isDark ? 'text-zinc-200' : 'text-slate-800'
                  }`}>
                    {topValueBet.selection}
                  </span>
                  <span className="font-mono font-bold text-emerald-500 ml-1 shrink-0">
                    +{topValueBet.edge}%
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
