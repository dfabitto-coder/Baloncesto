import React, { useState } from 'react';
import {
  Calculator,
  X,
  TrendingUp,
  Percent,
  DollarSign,
  Activity,
  AlertTriangle,
  CheckCircle,
  Copy,
  Check,
  ShieldCheck,
  Layers,
  BarChart3
} from 'lucide-react';
import { BetRecommendation } from '../types/index.ts';
import { Currency, formatStake } from '../utils/currency.ts';

interface StatisticalBreakdownModalProps {
  bet: BetRecommendation | null;
  onClose: () => void;
  onPlaceBet: (bet: BetRecommendation) => void;
  theme?: 'dark' | 'light';
  currency?: Currency;
}

export const StatisticalBreakdownModal: React.FC<StatisticalBreakdownModalProps> = ({
  bet,
  onClose,
  onPlaceBet,
  theme = 'dark',
  currency = 'USD'
}) => {
  const isDark = theme === 'dark';
  const [copied, setCopied] = useState(false);

  if (!bet) return null;

  const b = bet.bookOdds - 1;
  const p = bet.modelProb / 100;
  const q = 1 - p;
  const rawKelly = b > 0 ? (b * p - q) / b : 0;
  const fractionalKellyPct = Number((Math.max(0, rawKelly * 0.25) * 100).toFixed(2));
  const pace = bet.factors?.paceProjected || 99.0;
  const homeRest = bet.factors?.homeRestDays ?? 1;
  const awayRest = bet.factors?.awayRestDays ?? 1;
  const homeB2B = bet.factors?.homeB2B;
  const awayB2B = bet.factors?.awayB2B;
  const injuryShift = bet.factors?.injuryShiftPts || 0;

  const handleCopy = () => {
    const text = `baloncesto | Desglose Matemático:\n${bet.selection} (${bet.marketLabel})\nCuota Casa: ${bet.bookOdds} (Imp: ${bet.bookImpliedProb}%)\nMi Probabilidad: ${bet.modelProb}%\nEdge (+EV): +${bet.edge}%\nStake Sugerido: ${formatStake(bet.suggestedStake, currency)} (${fractionalKellyPct}% Kelly)\nRitmo Proyectado: ${pace} posesiones\nAjuste Lesiones: ${injuryShift > 0 ? '+' : ''}${injuryShift} pts`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm animate-in fade-in duration-200">
      <div className={`relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border p-4 sm:p-6 shadow-2xl transition-colors ${
        isDark
          ? 'border-zinc-800 bg-[#0f1422] text-zinc-100'
          : 'border-slate-200 bg-white text-slate-900'
      }`}>
        {/* Header */}
        <div className="flex items-start justify-between border-b pb-4 mb-4 border-zinc-800/80 dark:border-zinc-800/80 border-slate-200">
          <div className="flex items-center space-x-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/30">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-base sm:text-lg font-bold">Desglose Cuantitativo del Modelo</h3>
                <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-500 border border-emerald-500/30">
                  Four Factors + Kelly
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                {bet.awayTeam?.name} @ {bet.homeTeam?.name} — {bet.marketLabel}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar modal"
            className={`rounded-lg p-1.5 transition ${
              isDark ? 'text-zinc-400 hover:bg-zinc-800 hover:text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Target Bet Highlight */}
        <div className={`rounded-xl border p-3.5 sm:p-4 mb-4 ${
          isDark
            ? 'border-emerald-500/30 bg-emerald-950/20'
            : 'border-emerald-500/30 bg-emerald-50/50'
        }`}>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold text-emerald-500 uppercase tracking-wider block">
                Selección Recomendada
              </span>
              <span className="text-base sm:text-lg font-extrabold">{bet.selection}</span>
            </div>

            <div className="flex items-center space-x-3 text-xs font-mono">
              <div className="text-right">
                <span className="text-[10px] text-zinc-400 block uppercase">Cuota</span>
                <span className="font-bold text-sm sm:text-base">{bet.bookOdds.toFixed(2)}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-zinc-400 block uppercase">Mi Prob.</span>
                <span className="font-bold text-sm sm:text-base text-cyan-500">{bet.modelProb.toFixed(1)}%</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-zinc-400 block uppercase">Edge (+EV)</span>
                <span className="font-bold text-sm sm:text-base text-emerald-500">+{bet.edge.toFixed(1)}%</span>
              </div>
            </div>
          </div>
        </div>

        {/* 1. Comparativa de Probabilidad & Valor Esperado */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-4 font-mono text-center">
          <div className={`p-3 rounded-xl border ${
            isDark ? 'border-zinc-800 bg-zinc-900/60' : 'border-slate-200 bg-slate-50'
          }`}>
            <span className="text-[10px] text-zinc-400 block uppercase mb-1">Prob. de la Casa</span>
            <span className="text-lg font-bold">{bet.bookImpliedProb.toFixed(1)}%</span>
            <span className="text-[10px] text-zinc-500 block mt-1">1 / {bet.bookOdds} × 100</span>
          </div>

          <div className={`p-3 rounded-xl border ${
            isDark ? 'border-cyan-500/30 bg-cyan-950/20' : 'border-cyan-500/30 bg-cyan-50'
          }`}>
            <span className="text-[10px] text-cyan-500 block uppercase mb-1 font-semibold">Prob. Modelo Propio</span>
            <span className="text-lg font-bold text-cyan-500">{bet.modelProb.toFixed(1)}%</span>
            <span className="text-[10px] text-cyan-600 dark:text-cyan-400 block mt-1">Calibrado con Platt</span>
          </div>

          <div className={`p-3 rounded-xl border ${
            isDark ? 'border-emerald-500/30 bg-emerald-950/20' : 'border-emerald-500/30 bg-emerald-50'
          }`}>
            <span className="text-[10px] text-emerald-500 block uppercase mb-1 font-semibold">Valor Esperado (+EV)</span>
            <span className="text-lg font-bold text-emerald-500">+{bet.evPct.toFixed(1)}%</span>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block mt-1">Rentabilidad esperada</span>
          </div>
        </div>

        {/* 2. Factores de Cálculo del Modelo & IDEA 1 Racha L5 */}
        <div className={`rounded-xl border p-4 mb-4 ${
          isDark ? 'border-zinc-800 bg-zinc-900/40' : 'border-slate-200 bg-slate-50'
        }`}>
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-3 flex items-center">
            <Activity className="h-3.5 w-3.5 mr-1.5 text-cyan-500" />
            Parámetros Estadísticos & Racha L5 (Idea 1)
          </h4>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
            <div>
              <span className="text-zinc-500 text-[10px] block">Ritmo Proyectado</span>
              <strong className="text-sm">{pace}</strong>
              <span className="text-[10px] text-zinc-400 block">poss / 48 min</span>
            </div>

            <div>
              <span className="text-zinc-500 text-[10px] block">Racha L5 & Momentum</span>
              <span className="text-xs font-bold text-amber-400">
                {bet.factors?.homeFormStreak || '3V-2D'}
              </span>
              <span className="text-[10px] text-zinc-400 block">
                NetRtg L5: {bet.factors?.homeL5NetRating ? `${bet.factors.homeL5NetRating > 0 ? '+' : ''}${bet.factors.homeL5NetRating}` : '0'}
              </span>
            </div>

            <div>
              <span className="text-zinc-500 text-[10px] block">Descanso & Fatiga</span>
              <span className="text-xs">
                Local: <strong>{homeRest}d</strong> | Vis: <strong>{awayRest}d</strong>
              </span>
              <span className="text-[10px] text-zinc-400 block">
                Ventaja neta: {bet.factors?.fatigueAdvantagePts || 0} pts {bet.factors?.altitudeFactor ? '(+Altitud)' : ''}
              </span>
            </div>

            <div>
              <span className="text-zinc-500 text-[10px] block">Ajuste por Lesiones</span>
              <span className={`text-xs font-bold ${injuryShift !== 0 ? 'text-amber-500' : 'text-zinc-400'}`}>
                {injuryShift > 0 ? `+${injuryShift}` : injuryShift} pts neto
              </span>
              <span className="text-[10px] text-zinc-400 block">
                {bet.injuries?.length ? `${bet.injuries.length} jugadores` : 'Sin bajas clave'}
              </span>
            </div>
          </div>
        </div>

        {/* IDEA 2: Comparador Multicasa de Cuotas (Line Shopping) */}
        {bet.bookmakers && (
          <div className={`rounded-xl border p-4 mb-4 ${
            isDark ? 'border-zinc-800 bg-zinc-900/60' : 'border-slate-200 bg-white'
          }`}>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center">
                <BarChart3 className="h-3.5 w-3.5 mr-1.5" />
                Line Shopping Multicasa (Idea 2)
              </h4>
              <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-400 border border-emerald-500/30">
                Mejor Cuota: {bet.bookmakers.bestBook} @{bet.bookmakers.bestOdds.toFixed(2)} (+{bet.bookmakers.extraEvPct}% EV)
              </span>
            </div>

            <p className="text-xs text-zinc-400 mb-3 font-sans">
              Comprar la línea al mejor precio disponible en el mercado incrementa de forma directa la rentabilidad matemática a largo plazo:
            </p>

            <div className="grid grid-cols-4 gap-2 text-center font-mono text-xs">
              <div className={`p-2 rounded-lg border ${bet.bookmakers.bestBook === 'Pinnacle' ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400 font-bold' : 'border-zinc-800 bg-zinc-950 text-zinc-300'}`}>
                <span className="text-[10px] text-zinc-500 block">Pinnacle</span>
                {bet.bookmakers.pinnacle.toFixed(2)}
              </div>
              <div className={`p-2 rounded-lg border ${bet.bookmakers.bestBook === 'Bet365' ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400 font-bold' : 'border-zinc-800 bg-zinc-950 text-zinc-300'}`}>
                <span className="text-[10px] text-zinc-500 block">Bet365</span>
                {bet.bookmakers.bet365.toFixed(2)}
              </div>
              <div className={`p-2 rounded-lg border ${bet.bookmakers.bestBook === 'DraftKings' ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400 font-bold' : 'border-zinc-800 bg-zinc-950 text-zinc-300'}`}>
                <span className="text-[10px] text-zinc-500 block">DraftKings</span>
                {bet.bookmakers.draftkings.toFixed(2)}
              </div>
              <div className={`p-2 rounded-lg border ${bet.bookmakers.bestBook === 'FanDuel' ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400 font-bold' : 'border-zinc-800 bg-zinc-950 text-zinc-300'}`}>
                <span className="text-[10px] text-zinc-500 block">FanDuel</span>
                {bet.bookmakers.fanduel.toFixed(2)}
              </div>
            </div>
          </div>
        )}

        {/* IDEA 3: Dinero Inteligente (Sharp Action) & CLV */}
        {bet.sharpSignal && (
          <div className={`rounded-xl border p-4 mb-4 ${
            bet.sharpSignal.isSharpAction
              ? isDark ? 'border-cyan-500/30 bg-cyan-950/20' : 'border-cyan-500/30 bg-cyan-50'
              : isDark ? 'border-zinc-800 bg-zinc-900/60' : 'border-slate-200 bg-white'
          }`}>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center">
                <ShieldCheck className="h-3.5 w-3.5 mr-1.5" />
                Flujo de Dinero Inteligente & CLV (Idea 3)
              </h4>
              <span className="text-xs font-mono font-bold text-purple-400">
                CLV Esperado: +{bet.sharpSignal.expectedClvPct}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-2 font-mono text-xs">
              <div className="p-2 rounded-lg bg-zinc-950/50 border border-zinc-800">
                <span className="text-[10px] text-zinc-500 block">Boletos del Público (Tickets)</span>
                <strong className="text-sm text-zinc-200">{bet.sharpSignal.publicTicketsPct}%</strong>
              </div>
              <div className="p-2 rounded-lg bg-zinc-950/50 border border-zinc-800">
                <span className="text-[10px] text-zinc-500 block">Volumen Dinero Sharp (Handle)</span>
                <strong className="text-sm text-cyan-400">{bet.sharpSignal.sharpMoneyPct}%</strong>
              </div>
            </div>

            <p className="text-xs text-zinc-300 font-sans leading-relaxed">
              {bet.sharpSignal.divergenceNote}
            </p>
          </div>
        )}

        {/* 3. Gestión de Riesgo (Kelly Fraccional al 25%) */}
        <div className={`rounded-xl border p-4 mb-4 ${
          isDark ? 'border-zinc-800 bg-zinc-900/60' : 'border-slate-200 bg-white'
        }`}>
          <div className="flex items-center justify-between mb-2">
            <h4 className={`text-xs font-bold uppercase tracking-wider flex items-center ${
              isDark ? 'text-zinc-400' : 'text-slate-700'
            }`}>
              <ShieldCheck className="h-3.5 w-3.5 mr-1.5 text-emerald-500" />
              Dimensionamiento Kelly Fraccional (25%)
            </h4>
            <span className="text-xs font-mono font-bold text-emerald-500">
              {formatStake(bet.suggestedStake, currency)} ({fractionalKellyPct}% bankroll)
            </span>
          </div>

          <p className={`text-xs mb-2 leading-relaxed ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
            Se aplica la fórmula de Kelly fraccionada al 25% para maximizar el crecimiento geométrico del bankroll y proteger el capital ante varianzas negativas:
          </p>

          <div className={`p-2.5 rounded-lg font-mono text-xs overflow-x-auto ${
            isDark ? 'bg-zinc-950 text-emerald-400 border border-zinc-800' : 'bg-slate-100 text-emerald-800 border border-slate-200'
          }`}>
            f* = [(b · p - q) / b] × 0.25 = [({b.toFixed(2)} · {p.toFixed(2)} - {q.toFixed(2)}) / {b.toFixed(2)}] × 0.25 = {fractionalKellyPct}%
          </div>
        </div>

        {/* 4. Reporte de Lesiones si aplica */}
        {bet.injuries && bet.injuries.length > 0 && (
          <div className={`rounded-xl border p-3.5 mb-4 ${
            isDark ? 'border-amber-500/20 bg-amber-950/10' : 'border-amber-500/20 bg-amber-50'
          }`}>
            <span className="text-xs font-bold text-amber-500 flex items-center mb-1.5">
              <AlertTriangle className="h-3.5 w-3.5 mr-1.5" />
              Impacto de Jugadores en Reporte de Lesiones:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {bet.injuries.map((inj, i) => (
                <span
                  key={i}
                  className={`rounded px-2 py-0.5 text-xs font-mono ${
                    inj.status === 'Out'
                      ? 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
                      : 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                  }`}
                >
                  {inj.player} ({inj.status}) — {(inj as any).description || inj.impactDescription || inj.team}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Modal Footer Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <button
            onClick={handleCopy}
            className={`flex items-center space-x-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition w-full sm:w-auto justify-center ${
              isDark
                ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copiado al portapapeles' : 'Copiar Desglose'}</span>
          </button>

          <div className="flex items-center space-x-2 w-full sm:w-auto">
            <button
              onClick={onClose}
              className={`rounded-lg border px-4 py-2 text-xs font-semibold transition flex-1 sm:flex-initial text-center ${
                isDark
                  ? 'border-zinc-800 text-zinc-400 hover:bg-zinc-800'
                  : 'border-slate-300 text-slate-600 hover:bg-slate-100'
              }`}
            >
              Cerrar
            </button>
            <button
              onClick={() => {
                onPlaceBet(bet);
                onClose();
              }}
              className="flex-1 sm:flex-initial flex items-center justify-center space-x-1.5 rounded-lg bg-emerald-500 px-5 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400 active:scale-[0.98] transition shadow-md shadow-emerald-500/25"
            >
              <DollarSign className="h-3.5 w-3.5" />
              <span>Apostar ({formatStake(bet.suggestedStake, currency)})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
