import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Clock,
  Flame,
  PlusCircle,
  ShieldAlert,
  Sparkles,
  TrendingUp
} from 'lucide-react';
import { BetRecommendation } from '../types/index.ts';
import { Currency, formatStake } from '../utils/currency.ts';
import { getColombiaGameTimeInfo } from '../utils/colombiaTime.ts';

interface Top5SemaforoTabProps {
  recommendations: BetRecommendation[];
  onAnalyzeBet: (bet: BetRecommendation) => void;
  onPlaceBet: (bet: BetRecommendation) => void;
  theme?: 'dark' | 'light';
  currency?: Currency;
}

type SemaforoLevel = 'GREEN' | 'YELLOW' | 'RED';

interface RankedPrediction {
  rank: number;
  bet: BetRecommendation;
  quantScore: number;
  level: SemaforoLevel;
  levelTitle: string;
  levelAction: string;
  rationale: string;
}

export const Top5SemaforoTab: React.FC<Top5SemaforoTabProps> = ({
  recommendations,
  onAnalyzeBet,
  onPlaceBet,
  theme = 'dark',
  currency = 'USD'
}) => {
  const isDark = theme === 'dark';
  const [rankingMode, setRankingMode] = useState<'TOP5_GRADIENT' | 'BOARD_EXTREMES'>('TOP5_GRADIENT');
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

    // Ordenar de mejor a peor
    scored.sort((a, b) => b.quantScore - a.quantScore);

    let selectedFive: Array<{ bet: BetRecommendation; quantScore: number }> = [];

    if (rankingMode === 'TOP5_GRADIENT') {
      // Seleccionar 5 predicciones diversificando partidos/mercados de mejor (#1) a menor (#5)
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
    } else {
      // Modo Contraste Extremo: 2 Mejores (Verde), 2 Intermedias (Amarillo), 1 Peor del tablero (Rojo)
      const n = scored.length;
      if (n <= 5) {
        selectedFive = scored.slice(0, 5);
      } else {
        const top1 = scored[0];
        const top2 = scored.find((s) => s.bet.gameId !== top1.bet.gameId) || scored[1];
        const mid1 = scored[Math.floor(n * 0.42)];
        const mid2 = scored[Math.floor(n * 0.62)];
        const worst = scored[n - 1];
        selectedFive = [top1, top2, mid1, mid2, worst];
      }
    }

    return selectedFive.map((item, idx) => {
      const rank = idx + 1;
      let level: SemaforoLevel = 'GREEN';
      let levelTitle = 'LUZ VERDE • ÓPTIMA (+EV & ALTA CERTEZA)';
      let levelAction = 'Luz Verde: Ejecución Prioritaria';
      let rationale = `Convergencia matemática sobresaliente: ${item.bet.modelProb.toFixed(1)}% de probabilidad real con +${item.bet.edge.toFixed(1)}% de ventaja sobre la casa.`;

      if (rank === 1 || rank === 2) {
        level = 'GREEN';
        levelTitle = rank === 1 ? 'LUZ VERDE • #1 MEJOR PREDICCIÓN DEL DÍA' : 'LUZ VERDE • #2 ALTA CONFIANZA CUANTITATIVA';
        levelAction = 'Semáforo Verde: Máxima Ventaja';
        rationale = `Máxima solidez estadística (${item.bet.modelProb.toFixed(1)}% Prob. Modelo y +${item.bet.edge.toFixed(1)}% Edge). ${
          item.bet.sharpSignal?.isSharpAction ? 'Respaldada por flujo de dinero inteligente (Sharp).' : 'Fuerte eficiencia ofensiva proyectada.'
        }`;
      } else if (rank === 3 || rank === 4) {
        level = 'YELLOW';
        levelTitle = `LUZ AMARILLA • #${rank} VALOR MODERADO / PRECAUCIÓN`;
        levelAction = 'Semáforo Amarillo: Stake Moderado';
        rationale = `Ventaja positiva (+${item.bet.edge.toFixed(1)}% Edge, cuota ${item.bet.bookOdds.toFixed(2)}), pero con mayor varianza en el ritmo (${item.bet.factors.paceProjected} poss). Se recomienda gestión conservadora.`;
      } else {
        level = 'RED';
        levelTitle = 'LUZ ROJA • #5 MENOR MARGEN / RIESGO ELEVADO';
        levelAction = 'Semáforo Rojo: Precaución / Menor Valor';
        rationale =
          item.bet.edge <= 0
            ? `Línea sobrevalorada por el mercado (${item.bet.edge.toFixed(1)}% Edge, ${item.bet.modelProb.toFixed(1)}% Prob.). Evitar exposición alta.`
            : `La predicción más ajustada dentro del Top 5 (${item.bet.modelProb.toFixed(1)}% Prob., +${item.bet.edge.toFixed(1)}% Edge). Mayor volatilidad relativa frente a las opciones en verde.`;
      }

      return {
        rank,
        bet: item.bet,
        quantScore: item.quantScore,
        level,
        levelTitle,
        levelAction,
        rationale
      };
    });
  }, [recommendations, rankingMode]);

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
              {/* Mini Traffic Light Icon */}
              <div className="flex items-center space-x-1 rounded-full bg-zinc-950 border border-zinc-700 px-2.5 py-1">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_#fbbf24]" />
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500 shadow-[0_0_8px_#f43f5e]" />
              </div>
              <span className="text-xs font-mono uppercase tracking-wider text-emerald-400 font-bold">
                Ranking Cuantitativo de Mejor a Peor
              </span>
            </div>
            <h2 className={`text-lg sm:text-xl font-black tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Semáforo Top 5 de Predicciones NBA
            </h2>
            <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
              Clasificación jerárquica de la #1 (Mejor) a la #5 según Probabilidad del Modelo, Ventaja (+EV), Flujo Sharp y Hora Colombia.
            </p>
          </div>

          {/* Selector de Modo de Semáforo */}
          <div className="flex flex-wrap items-center gap-2">
            <div className={`inline-flex rounded-xl p-1 border ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-slate-100 border-slate-200'}`}>
              <button
                onClick={() => setRankingMode('TOP5_GRADIENT')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  rankingMode === 'TOP5_GRADIENT'
                    ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                    : isDark
                    ? 'text-zinc-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                🏆 Top 5 Selección (#1 a #5)
              </button>
              <button
                onClick={() => setRankingMode('BOARD_EXTREMES')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  rankingMode === 'BOARD_EXTREMES'
                    ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                    : isDark
                    ? 'text-zinc-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                🚦 Contraste Extremo (Mejor vs Peor)
              </button>
            </div>
          </div>
        </div>

        {/* Leyenda del Semáforo */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 border-t border-zinc-800/60">
          <div className="flex items-center space-x-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
            <span className="h-3.5 w-3.5 rounded-full bg-emerald-500 shadow-[0_0_10px_#10b981] shrink-0" />
            <div className="text-[11px]">
              <strong className="text-emerald-400 block">🟢 VERDE (#1 y #2 • Mejor Valor)</strong>
              <span className={isDark ? 'text-zinc-300' : 'text-slate-600'}>Alta probabilidad + Máximo Edge (+EV)</span>
            </div>
          </div>

          <div className="flex items-center space-x-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2">
            <span className="h-3.5 w-3.5 rounded-full bg-amber-400 shadow-[0_0_10px_#fbbf24] shrink-0" />
            <div className="text-[11px]">
              <strong className="text-amber-400 block">🟡 AMARILLO (#3 y #4 • Moderado)</strong>
              <span className={isDark ? 'text-zinc-300' : 'text-slate-600'}>Valor positivo con varianza media</span>
            </div>
          </div>

          <div className="flex items-center space-x-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2">
            <span className="h-3.5 w-3.5 rounded-full bg-rose-500 shadow-[0_0_10px_#f43f5e] shrink-0" />
            <div className="text-[11px]">
              <strong className="text-rose-400 block">🔴 ROJO (#5 • Menor Margen / Riesgo)</strong>
              <span className={isDark ? 'text-zinc-300' : 'text-slate-600'}>Predicción más ajustada o volátil</span>
            </div>
          </div>
        </div>
      </div>

      {/* Lista de las 5 Predicciones en Semáforo */}
      <div className="space-y-3.5">
        {rankedTop5.map((item) => {
          const { rank, bet, quantScore, level, levelTitle, rationale } = item;
          const timeInfo = getColombiaGameTimeInfo(
            bet.gameDate,
            bet.status,
            bet.gameId,
            bet.period,
            bet.clock
          );

          const isGreen = level === 'GREEN';
          const isYellow = level === 'YELLOW';
          const isRed = level === 'RED';

          const cardBorder = isGreen
            ? 'border-emerald-500/50 bg-emerald-950/10'
            : isYellow
            ? 'border-amber-500/50 bg-amber-950/10'
            : 'border-rose-500/50 bg-rose-950/10';

          const badgeColor = isGreen
            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
            : isYellow
            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
            : 'bg-rose-500/20 text-rose-300 border-rose-500/40';

          return (
            <div
              key={`top5-${rank}-${bet.id}`}
              className={`rounded-2xl border-2 p-4 transition-all shadow-lg ${cardBorder} ${
                isDark ? 'bg-zinc-900/90' : 'bg-white'
              }`}
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                {/* Columna Izquierda: Semáforo Visual + Puesto + Partido + Selección */}
                <div className="flex items-start space-x-3.5">
                  {/* Semáforo de 3 Luces Vertical */}
                  <div className="flex flex-col items-center justify-center space-y-1.5 rounded-2xl bg-zinc-950 p-2 border border-zinc-800 shadow-inner shrink-0">
                    {/* Luz Roja */}
                    <div
                      className={`h-4 w-4 rounded-full transition-all ${
                        isRed
                          ? 'bg-rose-500 shadow-[0_0_12px_#f43f5e] ring-2 ring-rose-400/50 scale-110'
                          : 'bg-rose-950/40 opacity-30'
                      }`}
                      title="Luz Roja: Riesgo Elevado"
                    />
                    {/* Luz Amarilla */}
                    <div
                      className={`h-4 w-4 rounded-full transition-all ${
                        isYellow
                          ? 'bg-amber-400 shadow-[0_0_12px_#fbbf24] ring-2 ring-amber-300/50 scale-110'
                          : 'bg-amber-950/40 opacity-30'
                      }`}
                      title="Luz Amarilla: Precaución / Valor Moderado"
                    />
                    {/* Luz Verde */}
                    <div
                      className={`h-4 w-4 rounded-full transition-all ${
                        isGreen
                          ? 'bg-emerald-500 shadow-[0_0_12px_#10b981] ring-2 ring-emerald-300/50 scale-110'
                          : 'bg-emerald-950/40 opacity-30'
                      }`}
                      title="Luz Verde: Óptima / Alta Confianza"
                    />
                    <span className="text-[10px] font-mono font-black text-zinc-400 pt-0.5">
                      #{rank}
                    </span>
                  </div>

                  {/* Información Principal de la Predicción */}
                  <div className="space-y-1.5 min-w-0 flex-1">
                    {/* Etiqueta del Semáforo y Mercado */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center space-x-1 rounded-lg border px-2.5 py-0.5 text-[10px] font-black tracking-wide uppercase ${badgeColor}`}>
                        {isGreen ? (
                          <CheckCircle2 className="h-3 w-3 mr-1" />
                        ) : isYellow ? (
                          <AlertTriangle className="h-3 w-3 mr-1" />
                        ) : (
                          <ShieldAlert className="h-3 w-3 mr-1" />
                        )}
                        <span>{levelTitle}</span>
                      </span>

                      <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                        isDark ? 'bg-zinc-800 text-zinc-300' : 'bg-slate-100 text-slate-700'
                      }`}>
                        {bet.marketLabel}
                      </span>

                      {bet.sharpSignal?.isSharpAction && (
                        <span className="rounded-md bg-cyan-950 border border-cyan-500/40 px-2 py-0.5 text-[10px] font-black text-cyan-300">
                          🐋 DINERO SHARP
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

                      <h3 className={`text-base sm:text-lg font-black ${
                        isGreen
                          ? 'text-emerald-400'
                          : isYellow
                          ? 'text-amber-400'
                          : 'text-rose-400'
                      }`}>
                        {bet.selection}
                      </h3>
                    </div>

                    {/* Hora Colombia & Tiempo Restante */}
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <span className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                        isDark ? 'border-zinc-800 bg-zinc-950/80 text-zinc-200' : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}>
                        <Clock className="h-3 w-3 mr-1.5 text-emerald-400" />
                        🇨🇴 Hora Colombia: <strong className="ml-1">{timeInfo.dateLabelCol}, {timeInfo.startTimeCol}</strong>
                      </span>

                      <span className={`inline-flex items-center rounded-lg px-2.5 py-1 text-[11px] font-mono font-bold ${
                        timeInfo.state === 'live'
                          ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40 animate-pulse'
                          : timeInfo.state === 'upcoming'
                          ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}>
                        ⏳ {timeInfo.countdownText}
                      </span>
                    </div>

                    {/* Explicación del Semáforo */}
                    <p className={`text-xs leading-relaxed pt-1 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                      {rationale}
                    </p>
                  </div>
                </div>

                {/* Columna Derecha: Métricas Cuantitativas y Acciones */}
                <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-3 shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0 border-zinc-800/60">
                  <div className="grid grid-cols-4 gap-2 text-center font-mono">
                    <div className={`rounded-xl px-2.5 py-1.5 border ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-slate-50 border-slate-200'}`}>
                      <span className="text-[9px] uppercase text-zinc-500 block">Prob. Real</span>
                      <span className="text-xs sm:text-sm font-black text-cyan-400">
                        {bet.modelProb.toFixed(1)}%
                      </span>
                    </div>

                    <div className={`rounded-xl px-2.5 py-1.5 border ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-slate-50 border-slate-200'}`}>
                      <span className="text-[9px] uppercase text-zinc-500 block">Edge</span>
                      <span className={`text-xs sm:text-sm font-black ${
                        bet.edge > 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}>
                        {bet.edge > 0 ? `+${bet.edge.toFixed(1)}%` : `${bet.edge.toFixed(1)}%`}
                      </span>
                    </div>

                    <div className={`rounded-xl px-2.5 py-1.5 border ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-slate-50 border-slate-200'}`}>
                      <span className="text-[9px] uppercase text-zinc-500 block">Cuota</span>
                      <span className={`text-xs sm:text-sm font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {(bet.bookmakers?.bestOdds || bet.bookOdds).toFixed(2)}
                      </span>
                    </div>

                    <div className={`rounded-xl px-2.5 py-1.5 border ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-slate-50 border-slate-200'}`}>
                      <span className="text-[9px] uppercase text-zinc-500 block">Score</span>
                      <span className={`text-xs sm:text-sm font-black ${
                        isGreen ? 'text-emerald-400' : isYellow ? 'text-amber-400' : 'text-rose-400'
                      }`}>
                        {quantScore}
                      </span>
                    </div>
                  </div>

                  {/* Botones de Acción */}
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => onAnalyzeBet(bet)}
                      className={`flex-1 sm:flex-initial flex items-center justify-center space-x-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                        isDark
                          ? 'border-cyan-500/40 bg-cyan-950/30 text-cyan-300 hover:bg-cyan-900/50'
                          : 'border-cyan-500/40 bg-cyan-50 text-cyan-700 hover:bg-cyan-100'
                      }`}
                    >
                      <Calculator className="h-3.5 w-3.5" />
                      <span>Ver Desglose</span>
                    </button>

                    <button
                      onClick={() => onPlaceBet(bet)}
                      className={`flex-1 sm:flex-initial flex items-center justify-center space-x-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer shadow-md ${
                        isGreen
                          ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                          : isYellow
                          ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                          : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700 border border-rose-500/40'
                      }`}
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      <span>
                        Apostar ({formatStake(bet.suggestedStake > 0 ? bet.suggestedStake : 10, currency)})
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
