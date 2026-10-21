import React, { useState, useEffect } from 'react';
import {
  Layers,
  X,
  Trash2,
  TrendingUp,
  Sparkles,
  AlertTriangle,
  Flame,
  CheckCircle2,
  DollarSign,
  Info,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { BetRecommendation, CorrelatedParlay } from '../types/index.ts';
import { Currency, formatCurrency, formatStake } from '../utils/currency.ts';
import { optimizeCorrelatedParlay } from '../services/quantRuntime.ts';

interface CorrelatedParlaySlipProps {
  selectedBets: BetRecommendation[];
  onRemoveBet: (betId: string) => void;
  onClearAll: () => void;
  onPlaceParlay: (parlay: CorrelatedParlay, stake: number) => void;
  isOpen: boolean;
  onToggleOpen: () => void;
  bankroll: number;
  currency?: Currency;
  theme?: 'dark' | 'light';
}

export const CorrelatedParlaySlip: React.FC<CorrelatedParlaySlipProps> = ({
  selectedBets,
  onRemoveBet,
  onClearAll,
  onPlaceParlay,
  isOpen,
  onToggleOpen,
  bankroll,
  currency = 'USD',
  theme = 'dark'
}) => {
  const isDark = theme === 'dark';
  const [parlayData, setParlayData] = useState<CorrelatedParlay | null>(null);
  const [loading, setLoading] = useState(false);
  const [customStake, setCustomStake] = useState<number>(0);
  const [isPlacing, setIsPlacing] = useState(false);

  // Re-calculate / optimize whenever selected bets change
  useEffect(() => {
    if (selectedBets.length === 0) {
      setParlayData(null);
      setCustomStake(0);
      return;
    }

    const fetchOptimization = async () => {
      setLoading(true);
      try {
        const res = await fetch('/api/parlay/optimize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bets: selectedBets })
        });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = await res.json();
          if (data.success && data.parlay) {
            setParlayData(data.parlay);
            setCustomStake(data.parlay.suggestedStake || 10);
            setLoading(false);
            return;
          }
        }
      } catch (err) {
        // Fallback to client-side parlay optimizer on Vercel
      }
      const localParlay = optimizeCorrelatedParlay(selectedBets, bankroll || 1000);
      setParlayData(localParlay);
      setCustomStake(localParlay.suggestedStake || 10);
      setLoading(false);
    };

    fetchOptimization();
  }, [selectedBets, bankroll]);

  if (selectedBets.length === 0) {
    return null;
  }

  const handlePlaceBet = () => {
    if (!parlayData || customStake <= 0) return;
    setIsPlacing(true);
    onPlaceParlay(parlayData, customStake);
    setTimeout(() => {
      setIsPlacing(false);
    }, 400);
  };

  const potentialReturn = parlayData ? Number((customStake * parlayData.combinedBookOdds).toFixed(2)) : 0;
  const potentialProfit = parlayData ? Number((potentialReturn - customStake).toFixed(2)) : 0;

  return (
    <div className={`fixed bottom-4 right-4 z-50 w-full max-w-md transition-all duration-300 ${
      isOpen ? 'translate-y-0' : 'translate-y-[calc(100%-3.5rem)]'
    }`}>
      <div className={`rounded-2xl border shadow-2xl backdrop-blur-xl overflow-hidden ${
        isDark
          ? 'bg-zinc-950/95 border-purple-500/40 text-zinc-100 shadow-purple-950/30'
          : 'bg-white/95 border-purple-300 text-slate-900 shadow-purple-200/50'
      }`}>
        {/* Slip Header Bar (Always Clickable) */}
        <div
          onClick={onToggleOpen}
          className={`px-4 py-3 cursor-pointer select-none flex items-center justify-between transition ${
            isDark
              ? 'bg-gradient-to-r from-purple-950/80 via-zinc-900 to-zinc-950 hover:bg-zinc-900'
              : 'bg-gradient-to-r from-purple-50 via-white to-slate-50 hover:bg-purple-100/50'
          }`}
        >
          <div className="flex items-center space-x-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-purple-600 text-white shadow-md shadow-purple-600/30">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-xs font-black tracking-wide uppercase">Boleto Inteligente SGP</span>
                <span className="rounded-full bg-purple-500/20 text-purple-400 border border-purple-500/40 px-2 py-0.2 text-[10px] font-mono font-bold">
                  {selectedBets.length} {selectedBets.length === 1 ? 'selección' : 'combinadas'}
                </span>
              </div>
              {parlayData && parlayData.correlationType === 'POSITIVE_SYNERGY' && (
                <span className="text-[10px] text-emerald-400 font-semibold flex items-center space-x-1">
                  <Flame className="h-3 w-3 inline text-emerald-400 animate-pulse" />
                  <span>Sinergia Correlacionada (+{Math.round(parlayData.correlationCoeff * 100)}%)</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {parlayData && (
              <span className="font-mono font-black text-xs text-purple-400">
                @{parlayData.combinedBookOdds.toFixed(2)}
              </span>
            )}
            <button
              type="button"
              className="p-1 text-zinc-400 hover:text-zinc-200 transition"
              title={isOpen ? 'Minimizar' : 'Expandir'}
            >
              {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Slip Body (When Open) */}
        {isOpen && (
          <div className="p-4 max-h-[70vh] overflow-y-auto space-y-3.5">
            {/* Legs List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                <span>Selecciones Activas</span>
                <button
                  onClick={onClearAll}
                  className="flex items-center space-x-1 text-rose-400 hover:text-rose-300 font-normal normal-case"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Limpiar todo</span>
                </button>
              </div>

              {selectedBets.map((bet) => {
                const bookName = bet.bookmakers?.bestBook || 'Consenso';
                const bestOdds = bet.bookmakers?.bestOdds || bet.bookOdds;
                return (
                  <div
                    key={bet.id}
                    className={`p-2.5 rounded-xl border text-xs flex items-center justify-between transition ${
                      isDark ? 'bg-zinc-900/80 border-zinc-800' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="space-y-0.5 pr-2 flex-1">
                      <div className="flex items-center space-x-1.5 font-bold text-[11px]">
                        <span>{bet.awayTeam?.abbrev} @ {bet.homeTeam?.abbrev}</span>
                        <span className="text-[10px] text-zinc-500 font-normal">({bet.marketLabel})</span>
                      </div>
                      <div className={`font-extrabold ${isDark ? 'text-zinc-100' : 'text-slate-900'}`}>
                        {bet.selection}
                      </div>
                      <div className="flex items-center space-x-2 text-[10px] font-mono">
                        <span className="text-zinc-400">Cuota: <strong className="text-emerald-400">{bestOdds.toFixed(2)}</strong> ({bookName})</span>
                        <span className="text-cyan-400 font-semibold">Prob: {bet.modelProb.toFixed(1)}%</span>
                      </div>
                    </div>

                    <button
                      onClick={() => onRemoveBet(bet.id)}
                      className="p-1 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                      title="Quitar del boleto"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Correlation Matrix Card */}
            {parlayData && selectedBets.length >= 2 && (
              <div className={`p-3 rounded-xl border font-mono text-xs space-y-2 ${
                parlayData.correlationType === 'POSITIVE_SYNERGY'
                  ? isDark ? 'bg-emerald-950/20 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200'
                  : parlayData.correlationType === 'NEGATIVE_CORRELATION'
                  ? isDark ? 'bg-rose-950/20 border-rose-500/30' : 'bg-rose-50 border-rose-200'
                  : isDark ? 'bg-zinc-900/60 border-zinc-800' : 'bg-slate-100 border-slate-200'
              }`}>
                <div className="flex items-center justify-between">
                  <span className="font-sans font-bold flex items-center space-x-1">
                    <Sparkles className="h-3.5 w-3.5 text-purple-400" />
                    <span>Matriz de Correlación SGP:</span>
                  </span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                    parlayData.correlationType === 'POSITIVE_SYNERGY'
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      : parlayData.correlationType === 'NEGATIVE_CORRELATION'
                      ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                      : 'bg-zinc-800 text-zinc-300'
                  }`}>
                    {parlayData.correlationType === 'POSITIVE_SYNERGY' ? '🔥 SINERGIA POSITIVA' : parlayData.correlationType === 'NEGATIVE_CORRELATION' ? '⚠️ CANIBALIZACIÓN' : 'INDEPENDIENTE'}
                  </span>
                </div>

                <p className="text-[11px] font-sans leading-relaxed text-zinc-300">
                  {parlayData.correlationInsight}
                </p>

                <div className="grid grid-cols-3 gap-2 pt-1 border-t border-zinc-800/60 text-center">
                  <div>
                    <span className="text-[9px] text-zinc-400 block uppercase">Cuota Casa</span>
                    <strong className="text-zinc-200">{parlayData.combinedBookOdds.toFixed(2)}</strong>
                  </div>
                  <div>
                    <span className="text-[9px] text-zinc-400 block uppercase">Cuota Real Mod.</span>
                    <strong className="text-purple-400">{parlayData.correlatedTrueOdds.toFixed(2)}</strong>
                  </div>
                  <div>
                    <span className="text-[9px] text-zinc-400 block uppercase">EV Combinada</span>
                    <strong className={`font-black ${parlayData.parlayEvPct > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {parlayData.parlayEvPct > 0 ? `+${parlayData.parlayEvPct}%` : `${parlayData.parlayEvPct}%`}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            {/* Stake & Return Inputs */}
            {parlayData && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-zinc-300">Monto de Apuesta (Kelly Sugerido):</label>
                  <span className="font-mono text-zinc-400 text-[11px]">
                    Sugerido: <strong className="text-purple-400">{formatStake(parlayData.suggestedStake, currency)}</strong>
                  </span>
                </div>

                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none font-bold text-zinc-500">
                    $
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={bankroll}
                    value={customStake || ''}
                    onChange={(e) => setCustomStake(Math.max(0, parseFloat(e.target.value) || 0))}
                    className={`w-full rounded-xl border py-2.5 pl-8 pr-3 text-sm font-mono font-bold focus:outline-none focus:border-purple-500 ${
                      isDark ? 'bg-zinc-900 border-zinc-700 text-white' : 'bg-slate-100 border-slate-300 text-slate-900'
                    }`}
                    placeholder="Monto a apostar"
                  />
                </div>

                {/* Return Projection */}
                <div className={`p-2.5 rounded-xl border flex items-center justify-between text-xs font-mono ${
                  isDark ? 'bg-zinc-900/40 border-zinc-800' : 'bg-slate-100 border-slate-200'
                }`}>
                  <span className="text-zinc-400">Ganancia Potencial:</span>
                  <span className="font-black text-emerald-400 text-sm">
                    +{formatCurrency(potentialProfit, currency)} ({formatCurrency(potentialReturn, currency)} total)
                  </span>
                </div>

                {/* Place Parlay Button */}
                <button
                  type="button"
                  disabled={customStake <= 0 || isPlacing}
                  onClick={handlePlaceBet}
                  className="w-full rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 py-3 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-purple-600/30 hover:from-purple-500 hover:to-indigo-500 active:scale-[0.99] disabled:opacity-50 transition"
                >
                  {isPlacing ? 'Registrando Combinada...' : `Colocar Combinada (${selectedBets.length} Picks)`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
