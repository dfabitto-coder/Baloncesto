import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Clock,
  Flame,
  Info,
  RotateCcw
} from 'lucide-react';
import { BetRecommendation } from '../types/index.ts';
import { Currency, formatStake } from '../utils/currency.ts';
import { getColombiaGameTimeInfo } from '../utils/colombiaTime.ts';

interface Top5SemaforoTabProps {
  recommendations: BetRecommendation[];
  onAnalyzeBet: (bet: BetRecommendation) => void;
  onPlaceBet?: (bet: BetRecommendation) => void;
  onResetFilters?: () => void;
  theme?: 'dark' | 'light';
  currency?: Currency;
}

interface RankedPrediction {
  rank: number;
  bet: BetRecommendation;
  quantScore: number;
  rationale: string;
}

export const Top5SemaforoTab: React.FC<Top5SemaforoTabProps> = ({
  recommendations,
  onAnalyzeBet,
  onResetFilters,
  theme = 'dark',
  currency = 'USD'
}) => {
  const isDark = theme === 'dark';
  const [, setTick] = useState(0);

  // Actualizar cuenta regresiva de Hora Colombia cada 30 segundos
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  const rankedTop5: RankedPrediction[] = useMemo(() => {
    if (!recommendations || recommendations.length === 0) return [];

    // Calcular puntuación compuesta (Probabilidad + Edge + EV + Confianza) en escala 0-100
    const scored = recommendations.map((bet) => {
      const sharpBonus = bet.sharpSignal?.isSharpAction ? 4.0 : bet.sharpSignal?.isTrapLine ? -6.0 : 0;
      const confNorm = (bet.confidenceScore || 75) * 0.25;
      const quantScore = Number(
        Math.min(
          99.5,
          Math.max(
            25.0,
            bet.modelProb * 0.55 +
              bet.edge * 2.2 +
              bet.evPct * 0.4 +
              confNorm +
              sharpBonus
          )
        ).toFixed(1)
      );
      return { bet, quantScore };
    });

    // Ordenar de mayor a menor puntuación cuantitativa
    scored.sort((a, b) => b.quantScore - a.quantScore);

    // Seleccionar las 5 mejores propuestas del día diversificando partidos/mercados
    const selectedFive: Array<{ bet: BetRecommendation; quantScore: number }> = [];
    const usedKeys = new Set<string>();

    for (const item of scored) {
      const key = `${item.bet.gameId}-${item.bet.marketType}`;
      if (!usedKeys.has(key)) {
        usedKeys.add(key);
        selectedFive.push(item);
      }
      if (selectedFive.length === 5) break;
    }

    if (selectedFive.length < 5) {
      for (const item of scored) {
        if (!selectedFive.some((s) => s.bet.id === item.bet.id)) {
          selectedFive.push(item);
        }
        if (selectedFive.length === 5) break;
      }
    }

    return selectedFive.map((item, idx) => {
      const rank = idx + 1;
      const rationale = `Convergencia matemática (${item.bet.modelProb.toFixed(1)}% Prob. Real, +${item.bet.edge.toFixed(2)}% Edge, Ritmo ${item.bet.factors.paceProjected} poss). ${
        item.bet.sharpSignal?.isSharpAction
          ? 'Respaldada por flujo de dinero inteligente (Sharp).'
          : 'Eficiencia ofensiva/defensiva y descanso ponderados.'
      }`;

      return {
        rank,
        bet: item.bet,
        quantScore: item.quantScore,
        rationale
      };
    });
  }, [recommendations]);

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
          isDark
            ? 'border-zinc-800 bg-gradient-to-r from-zinc-900 via-zinc-900/95 to-emerald-950/20'
            : 'border-slate-200 bg-white shadow-sm'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-500 border border-emerald-500/30">
                <Flame className="h-4 w-4" />
              </div>
              <span className="text-xs font-mono uppercase tracking-wider text-emerald-400 font-bold">
                Selección Cuantitativa (+EV)
              </span>
            </div>
            <h2 className={`text-lg sm:text-xl font-black tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Top 5
            </h2>
            <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
              Las 5 mejores propuestas del día según Probabilidad del Modelo, Ventaja (+EV), Flujo Sharp y filtros globales activos.
            </p>
          </div>
        </div>
      </div>

      {/* Lista de las 5 Mejores Propuestas */}
      {rankedTop5.length === 0 ? (
        <div
          className={`rounded-2xl border p-8 text-center ${
            isDark ? 'border-zinc-800 bg-zinc-900/90 text-zinc-300' : 'border-slate-200 bg-white text-slate-700'
          }`}
        >
          <Info className="mx-auto h-8 w-8 text-zinc-500 mb-2" />
          <p className="text-sm font-bold">No hay propuestas que cumplan con los filtros globales actuales</p>
          <p className="text-xs text-zinc-500 mt-1 mb-3">
            Ajusta el Edge mínimo o rango de cuotas en la pestaña Principal, o restablece los filtros globales.
          </p>
          {onResetFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center space-x-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400 transition cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restablecer Filtros Globales</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          {rankedTop5.map((item) => {
            const { rank, bet, quantScore, rationale } = item;
            const timeInfo = getColombiaGameTimeInfo(
              bet.gameDate,
              bet.status,
              bet.gameId,
              bet.period,
              bet.clock
            );

            return (
              <div
                key={`top5-${rank}-${bet.id}`}
                className={`rounded-2xl border p-4 transition-all shadow-lg ${
                  isDark
                    ? 'border-zinc-800 bg-zinc-900/90 hover:border-zinc-700'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Columna Izquierda: Puesto + Partido + Selección */}
                  <div className="flex items-start space-x-3.5">
                    {/* Indicador de Puesto Sobrio */}
                    <div
                      className={`flex flex-col items-center justify-center rounded-2xl px-3 py-2.5 border shrink-0 font-mono ${
                        isDark
                          ? 'bg-zinc-950 border-zinc-800 text-zinc-200'
                          : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}
                    >
                      <span className="text-[10px] uppercase text-zinc-500 font-bold">Top</span>
                      <span className="text-base font-black text-emerald-400">#{rank}</span>
                    </div>

                    {/* Información Principal de la Propuesta */}
                    <div className="space-y-1.5 min-w-0 flex-1">
                      {/* Etiqueta de Mercado y Sharp */}
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-md px-2.5 py-0.5 text-[10px] font-mono font-bold uppercase border ${
                            isDark
                              ? 'bg-zinc-950 border-zinc-800 text-zinc-300'
                              : 'bg-slate-100 border-slate-200 text-slate-700'
                          }`}
                        >
                          {bet.marketLabel}
                        </span>

                        {bet.sharpSignal?.isSharpAction && (
                          <span className="rounded-md bg-cyan-950 border border-cyan-500/40 px-2 py-0.5 text-[10px] font-black text-cyan-300">
                            🐋 DINERO SHARP
                          </span>
                        )}

                        {bet.bookmakers?.bestBook && (
                          <span className="text-[10px] font-mono text-emerald-400 font-semibold">
                            ★ Mejor línea: {bet.bookmakers.bestBook} ({bet.bookmakers.bestOdds.toFixed(2)})
                          </span>
                        )}
                      </div>

                      {/* Equipos y Selección */}
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <div className="flex items-center space-x-1.5 text-xs font-bold text-zinc-400">
                          {bet.awayTeam?.logo && (
                            <img src={bet.awayTeam.logo} alt="" className="h-4 w-4 object-contain" />
                          )}
                          <span>{bet.awayTeam?.abbrev}</span>
                          <span>@</span>
                          {bet.homeTeam?.logo && (
                            <img src={bet.homeTeam.logo} alt="" className="h-4 w-4 object-contain" />
                          )}
                          <span>{bet.homeTeam?.abbrev}</span>
                          <span>•</span>
                        </div>

                        <h3 className={`text-base sm:text-lg font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>
                          {bet.selection}
                        </h3>
                      </div>

                      {/* Hora Colombia & Tiempo Restante */}
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span
                          className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                            isDark
                              ? 'border-zinc-800 bg-zinc-950/80 text-zinc-200'
                              : 'border-slate-200 bg-slate-50 text-slate-700'
                          }`}
                        >
                          <Clock className="h-3 w-3 mr-1.5 text-emerald-400" />
                          🇨🇴 Hora Colombia: <strong className="ml-1">{timeInfo.dateLabelCol}, {timeInfo.startTimeCol}</strong>
                        </span>

                        <span
                          className={`inline-flex items-center rounded-lg px-2.5 py-1 text-[11px] font-mono font-bold ${
                            timeInfo.state === 'live'
                              ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40 animate-pulse'
                              : timeInfo.state === 'upcoming'
                              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                              : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          ⏳ {timeInfo.countdownText}
                        </span>
                      </div>

                      {/* Resumen Matemático */}
                      <p className={`text-xs leading-relaxed pt-1 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                        {rationale}
                      </p>
                    </div>
                  </div>

                  {/* Columna Derecha: Métricas Cuantitativas y Desglose */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-3 shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0 border-zinc-800/60">
                    <div className="grid grid-cols-5 gap-2 text-center font-mono">
                      <div className={`rounded-xl px-2.5 py-1.5 border ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-slate-50 border-slate-200'}`}>
                        <span className="text-[9px] uppercase text-zinc-500 block">Prob. Real</span>
                        <span className="text-xs sm:text-sm font-black text-cyan-400">
                          {bet.modelProb.toFixed(1)}%
                        </span>
                      </div>

                      <div className={`rounded-xl px-2.5 py-1.5 border ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-slate-50 border-slate-200'}`}>
                        <span className="text-[9px] uppercase text-zinc-500 block">Edge</span>
                        <span className={`text-xs sm:text-sm font-black ${bet.edge > 0 ? 'text-emerald-400' : 'text-zinc-400'}`}>
                          {bet.edge > 0 ? `+${bet.edge.toFixed(2)}%` : `${bet.edge.toFixed(2)}%`}
                        </span>
                      </div>

                      <div className={`rounded-xl px-2.5 py-1.5 border ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-slate-50 border-slate-200'}`}>
                        <span className="text-[9px] uppercase text-zinc-500 block">Cuota</span>
                        <span className={`text-xs sm:text-sm font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>
                          {(bet.bookmakers?.bestOdds || bet.bookOdds).toFixed(2)}
                        </span>
                      </div>

                      <div className={`rounded-xl px-2.5 py-1.5 border ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-slate-50 border-slate-200'}`}>
                        <span className="text-[9px] uppercase text-zinc-500 block">Stake Kelly</span>
                        <span className={`text-xs sm:text-sm font-black ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                          {formatStake(bet.suggestedStake, currency)}
                        </span>
                      </div>

                      <div className={`rounded-xl px-2.5 py-1.5 border ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-slate-50 border-slate-200'}`}>
                        <span className="text-[9px] uppercase text-zinc-500 block">Score</span>
                        <span className="text-xs sm:text-sm font-black text-emerald-400">
                          {quantScore}
                        </span>
                      </div>
                    </div>

                    {/* Botón de Desglose Estadístico (Cero Casa de Apuestas) */}
                    <div className="flex items-center justify-end">
                      <button
                        onClick={() => onAnalyzeBet(bet)}
                        className={`w-full sm:w-auto flex items-center justify-center space-x-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                          isDark
                            ? 'border-cyan-500/40 bg-cyan-950/30 text-cyan-300 hover:bg-cyan-900/50'
                            : 'border-cyan-500/40 bg-cyan-50 text-cyan-700 hover:bg-cyan-100'
                        }`}
                      >
                        <Calculator className="h-3.5 w-3.5" />
                        <span>Ver Desglose Matemático</span>
                      </button>
                    </div>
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
