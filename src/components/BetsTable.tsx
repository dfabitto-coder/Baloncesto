import React, { useEffect, useState } from 'react';
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Calculator,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  PlusCircle,
  TrendingUp,
  Flame,
  ShieldCheck,
  Layers,
  Sparkles,
  Scale
} from 'lucide-react';
import { BetRecommendation, FilterSettings } from '../types/index.ts';
import { Currency, formatCurrency, formatStake } from '../utils/currency.ts';
import { getColombiaGameTimeInfo } from '../utils/colombiaTime.ts';

interface BetsTableProps {
  bets: BetRecommendation[];
  filters: FilterSettings;
  onSortChange: (field: any) => void;
  onAnalyzeBet: (bet: BetRecommendation) => void;
  onPlaceBet: (bet: BetRecommendation) => void;
  isPaperTrading?: boolean;
  onToggleParlayLeg?: (bet: BetRecommendation) => void;
  isBetInParlay?: (betId: string) => boolean;
  onResetFilters?: () => void;
  theme?: 'dark' | 'light';
  currency?: Currency;
}

export const BetsTable: React.FC<BetsTableProps> = ({
  bets,
  filters,
  onSortChange,
  onAnalyzeBet,
  onPlaceBet,
  isPaperTrading = false,
  onToggleParlayLeg,
  isBetInParlay,
  onResetFilters,
  theme = 'dark',
  currency = 'USD'
}) => {
  const isDark = theme === 'dark';
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [, setTick] = useState(0);

  // Refresh countdowns every 30 seconds
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  const toggleRow = (id: string) => {
    setExpandedRowId(expandedRowId === id ? null : id);
  };

  const renderSortIndicator = (field: string) => {
    if (filters.sortField !== field) {
      return <ArrowUpDown className="ml-1 h-3 w-3 opacity-40" />;
    }
    return filters.sortDirection === 'asc' ? (
      <ArrowUp className="ml-1 h-3.5 w-3.5 text-emerald-500 font-bold" />
    ) : (
      <ArrowDown className="ml-1 h-3.5 w-3.5 text-emerald-500 font-bold" />
    );
  };

  return (
    <div className={`overflow-hidden rounded-xl border shadow-xl transition-colors ${
      isDark
        ? 'border-zinc-800 bg-zinc-900/90 text-zinc-100'
        : 'border-slate-200 bg-white text-slate-900'
    }`}>
      {/* ======================================================== */}
      {/* MOBILE VIEW (< md): Responsive Touch-Friendly Bet Cards  */}
      {/* ======================================================== */}
      <div className="md:hidden divide-y divide-zinc-800/60 dark:divide-zinc-800/60 divide-slate-200">
        {bets.length === 0 ? (
          <div className="p-8 text-center">
            <Info className="mx-auto h-8 w-8 text-zinc-500 mb-2" />
            <p className="text-sm font-semibold">No hay apuestas con los filtros actuales</p>
            <p className="text-xs text-zinc-500 mt-1 mb-3">
              Prueba reduciendo el Edge (%) o ampliando las cuotas.
            </p>
            {onResetFilters && (
              <button
                onClick={onResetFilters}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 shadow-md"
              >
                Restablecer Filtros
              </button>
            )}
          </div>
        ) : (
          bets.map((bet) => {
            const isPositiveEdge = bet.edge >= 1.5;
            const isExpanded = expandedRowId === bet.id;
            const timeInfo = getColombiaGameTimeInfo(
              bet.gameDate,
              bet.status,
              bet.gameId,
              bet.period,
              bet.clock
            );

            return (
              <div
                key={`mobile-${bet.id}`}
                className={`p-3.5 transition-colors ${
                  isDark ? 'hover:bg-zinc-800/30' : 'hover:bg-slate-50'
                }`}
              >
                {/* Header: Matchup, Live/Date, L5 Streak & Market */}
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center space-x-1.5 font-bold text-xs">
                    {bet.awayTeam?.logo && (
                      <img src={bet.awayTeam.logo} alt="" className="h-4 w-4 object-contain" />
                    )}
                    <span>{bet.awayTeam?.abbrev}</span>
                    <span className="text-zinc-500 font-normal">@</span>
                    {bet.homeTeam?.logo && (
                      <img src={bet.homeTeam.logo} alt="" className="h-4 w-4 object-contain" />
                    )}
                    <span>{bet.homeTeam?.abbrev}</span>

                    {/* IDEA 1: L5 Streak and Altitude Badges */}
                    {bet.factors.homeFormStreak && (
                      <span className="ml-1 text-[9px] font-mono px-1 py-0.2 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30">
                        {bet.factors.homeFormStreak.split(' ')[0]}
                      </span>
                    )}
                    {bet.factors.altitudeFactor && bet.factors.altitudeFactor > 0 ? (
                      <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-sky-500/15 text-sky-400 border border-sky-500/30">
                        🏔️ Altitud
                      </span>
                    ) : null}
                  </div>

                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    isDark ? 'bg-zinc-800 text-zinc-300' : 'bg-slate-100 text-slate-700'
                  }`}>
                    {bet.marketLabel}
                  </span>
                </div>

                {/* Hora Colombia (America/Bogota) & Cuenta Regresiva */}
                <div className={`mb-2 flex flex-wrap items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1 text-[10px] ${
                  timeInfo.state === 'live'
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                    : isDark
                    ? 'border-zinc-800 bg-zinc-950/60 text-zinc-300'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}>
                  <span className="flex items-center font-medium">
                    <Clock className="h-3 w-3 mr-1 text-emerald-400 shrink-0" />
                    <span>🇨🇴 Inicio: <strong>{timeInfo.dateLabelCol}, {timeInfo.startTimeCol}</strong></span>
                  </span>
                  <span className={`font-mono font-bold px-1.5 py-0.5 rounded ${
                    timeInfo.state === 'live'
                      ? 'bg-rose-500/20 text-rose-400 animate-pulse'
                      : timeInfo.state === 'upcoming'
                      ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                      : 'bg-zinc-800 text-zinc-400'
                  }`}>
                    ⏳ {timeInfo.countdownText}
                  </span>
                </div>

                {/* Selection Pick & IDEA 3 Sharp Signals */}
                <div className="flex items-start justify-between gap-1 mb-2">
                  <div className="text-sm font-extrabold">
                    {bet.selection}
                  </div>
                  {/* IDEA 3: Sharp Action Badge */}
                  {bet.sharpSignal?.isSharpAction && (
                    <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded font-black bg-cyan-950 border border-cyan-500/50 text-cyan-300 animate-pulse">
                      🐋 SHARP
                    </span>
                  )}
                  {bet.sharpSignal?.isTrapLine && (
                    <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded font-black bg-rose-950 border border-rose-500/50 text-rose-300">
                      ⚠️ TRAMPA
                    </span>
                  )}
                </div>

                {/* IDEA 2: Line Shopping Mini-Bar */}
                {bet.bookmakers && (
                  <div className={`mb-2 px-2 py-1 rounded-lg text-[10px] font-mono flex items-center justify-between border ${
                    isDark ? 'bg-zinc-950/70 border-zinc-800 text-zinc-300' : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}>
                    <span className="text-zinc-400">Line Shopping:</span>
                    <span className="font-bold text-emerald-400">
                      ★ {bet.bookmakers.bestBook}: <strong className="text-white text-xs">{bet.bookmakers.bestOdds.toFixed(2)}</strong> (+{bet.bookmakers.extraEvPct}% EV)
                    </span>
                  </div>
                )}

                {/* 3 Metric Badges: Cuota, Prob Modelo, Edge */}
                <div className={`grid grid-cols-3 gap-2 p-2 rounded-lg mb-2.5 font-mono text-center ${
                  isDark ? 'bg-zinc-950/80 border border-zinc-800' : 'bg-slate-100 border border-slate-200'
                }`}>
                  <div>
                    <span className="text-[10px] text-zinc-500 block uppercase">Cuota Base</span>
                    <span className="text-xs font-bold">{bet.bookOdds.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-zinc-500 block uppercase">Prob. Modelo</span>
                    <span className="text-xs font-bold text-cyan-500">{bet.modelProb.toFixed(1)}%</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-zinc-500 block uppercase">Edge (+EV)</span>
                    <span className={`text-xs font-extrabold ${
                      isPositiveEdge ? 'text-emerald-500' : 'text-zinc-400'
                    }`}>
                      +{bet.edge.toFixed(1)}%
                    </span>
                  </div>
                </div>

                {/* Kelly Stake & IDEA 3 CLV */}
                <div className="flex items-center justify-between text-xs mb-3 font-mono">
                  <span className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                    Stake Kelly: <strong className={isDark ? 'text-white' : 'text-slate-900 font-bold'}>{formatStake(bet.suggestedStake, currency)}</strong> ({(bet.kellyFraction * 100).toFixed(1)}%)
                  </span>

                  {bet.sharpSignal?.expectedClvPct ? (
                    <span className="rounded bg-purple-500/10 px-1.5 py-0.5 text-[10px] text-purple-400 font-semibold border border-purple-500/20">
                      CLV: +{bet.sharpSignal.expectedClvPct}%
                    </span>
                  ) : null}
                </div>

                {/* Touch Actions: Statistical Breakdown, Place Bet, and IDEA 4 (+ Boleto) */}
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    onClick={() => onAnalyzeBet(bet)}
                    className={`flex items-center justify-center space-x-1 rounded-lg border py-2 text-xs font-bold active:scale-[0.98] transition min-h-[38px] ${
                      isDark
                        ? 'border-cyan-500/40 bg-cyan-950/20 text-cyan-400 hover:bg-cyan-900/40'
                        : 'border-cyan-500/40 bg-cyan-50 text-cyan-700 hover:bg-cyan-100'
                    }`}
                  >
                    <Calculator className="h-3 w-3" />
                    <span>Desglose</span>
                  </button>

                  {/* IDEA 4: Parlay Slip Button */}
                  <button
                    onClick={() => onToggleParlayLeg && onToggleParlayLeg(bet)}
                    className={`flex items-center justify-center space-x-1 rounded-lg border py-2 text-xs font-bold active:scale-[0.98] transition min-h-[38px] ${
                      isBetInParlay && isBetInParlay(bet.id)
                        ? 'border-purple-500 bg-purple-500/30 text-purple-200 shadow-sm shadow-purple-500/40'
                        : isDark
                        ? 'border-purple-500/40 bg-purple-950/20 text-purple-400 hover:bg-purple-900/40'
                        : 'border-purple-400 bg-purple-50 text-purple-700 hover:bg-purple-100'
                    }`}
                    title="Añadir a la combinada inteligente"
                  >
                    <Layers className="h-3 w-3" />
                    <span>{isBetInParlay && isBetInParlay(bet.id) ? '✓ Boleto' : '+ Boleto'}</span>
                  </button>

                  <button
                    onClick={() => onPlaceBet(bet)}
                    className="flex items-center justify-center space-x-1 rounded-lg bg-emerald-500 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400 active:scale-[0.98] transition shadow-md shadow-emerald-500/20 min-h-[38px]"
                  >
                    <PlusCircle className="h-3 w-3 fill-current" />
                    <span>Apostar</span>
                  </button>
                </div>

                {/* Expand Model Factors Button */}
                <button
                  onClick={() => toggleRow(bet.id)}
                  className="w-full mt-2 pt-1 flex items-center justify-center space-x-1 text-[11px] text-zinc-500 hover:text-zinc-300"
                >
                  <span>{isExpanded ? 'Ocultar análisis y cuotas multicasa' : 'Ver análisis multicasa y factores'}</span>
                  {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>

                {/* Expanded Factors & Multicasa Grid */}
                {isExpanded && (
                  <div className={`mt-2 p-2.5 rounded-lg text-[11px] font-mono space-y-2 border ${
                    isDark ? 'bg-zinc-950 border-zinc-800 text-zinc-400' : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}>
                    {/* IDEA 2: Line Shopping All Books */}
                    {bet.bookmakers && (
                      <div className="space-y-1">
                        <span className="text-[10px] text-zinc-500 uppercase block font-bold">Comparativa Multicasa de Cuotas:</span>
                        <div className="grid grid-cols-4 gap-1 text-center">
                          <div className={`p-1 rounded border ${bet.bookmakers.bestBook === 'Pinnacle' ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400 font-bold' : 'border-zinc-800 bg-zinc-900'}`}>
                            <span className="text-[9px] block text-zinc-500">Pinnacle</span>
                            {bet.bookmakers.pinnacle.toFixed(2)}
                          </div>
                          <div className={`p-1 rounded border ${bet.bookmakers.bestBook === 'Bet365' ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400 font-bold' : 'border-zinc-800 bg-zinc-900'}`}>
                            <span className="text-[9px] block text-zinc-500">Bet365</span>
                            {bet.bookmakers.bet365.toFixed(2)}
                          </div>
                          <div className={`p-1 rounded border ${bet.bookmakers.bestBook === 'DraftKings' ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400 font-bold' : 'border-zinc-800 bg-zinc-900'}`}>
                            <span className="text-[9px] block text-zinc-500">DraftKings</span>
                            {bet.bookmakers.draftkings.toFixed(2)}
                          </div>
                          <div className={`p-1 rounded border ${bet.bookmakers.bestBook === 'FanDuel' ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400 font-bold' : 'border-zinc-800 bg-zinc-900'}`}>
                            <span className="text-[9px] block text-zinc-500">FanDuel</span>
                            {bet.bookmakers.fanduel.toFixed(2)}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* IDEA 3: Sharp vs Public Volume Breakdown */}
                    {bet.sharpSignal && (
                      <div className="space-y-1 pt-1 border-t border-zinc-800">
                        <div className="flex justify-between text-[10px]">
                          <span>Boletos del Público: <strong className="text-zinc-200">{bet.sharpSignal.publicTicketsPct}%</strong></span>
                          <span>Volumen Sharp: <strong className="text-cyan-400">{bet.sharpSignal.sharpMoneyPct}%</strong></span>
                        </div>
                        <p className="text-[10px] text-zinc-400 font-sans leading-tight">
                          {bet.sharpSignal.divergenceNote}
                        </p>
                      </div>
                    )}

                    {/* IDEA 1: Factors */}
                    <div className="pt-1 border-t border-zinc-800 space-y-1">
                      <div className="flex justify-between">
                        <span>Racha L5:</span>
                        <span>{bet.factors.homeFormStreak} vs {bet.factors.awayFormStreak}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Fatiga / Descanso:</span>
                        <span>Local: {bet.factors.homeRestDays}d | Vis: {bet.factors.awayRestDays}d (Neto: {bet.factors.fatigueAdvantagePts} pts)</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Ritmo Proyectado:</span>
                        <strong className={isDark ? 'text-zinc-200' : 'text-slate-800'}>{bet.factors.paceProjected} poss/48m</strong>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* ======================================================== */}
      {/* DESKTOP VIEW (>= md): Full Quantitative Grid Table       */}
      {/* ======================================================== */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className={`border-b text-[11px] font-semibold uppercase tracking-wider ${
            isDark ? 'border-zinc-800 bg-zinc-950/80 text-zinc-400' : 'border-slate-200 bg-slate-100 text-slate-600'
          }`}>
            <tr>
              <th scope="col" className="py-3.5 pl-4 pr-3">
                <button onClick={() => onSortChange('gameDate')} className="flex items-center hover:opacity-80">
                  <span>Partido / Estado</span>
                  {renderSortIndicator('gameDate')}
                </button>
              </th>
              <th scope="col" className="px-3 py-3.5">
                <button onClick={() => onSortChange('marketType')} className="flex items-center hover:opacity-80">
                  <span>Mercado / Selección</span>
                  {renderSortIndicator('marketType')}
                </button>
              </th>
              <th scope="col" className="px-3 py-3.5 text-right">
                <button onClick={() => onSortChange('bookOdds')} className="flex items-center justify-end w-full hover:opacity-80">
                  <span>Cuota Casa</span>
                  {renderSortIndicator('bookOdds')}
                </button>
              </th>
              <th scope="col" className="px-3 py-3.5 text-right">
                <button onClick={() => onSortChange('modelProb')} className="flex items-center justify-end w-full hover:opacity-80">
                  <span className={filters.mode === 'HIGH_PROB' ? 'text-cyan-500 font-bold' : ''}>
                    Mi Probabilidad
                  </span>
                  {renderSortIndicator('modelProb')}
                </button>
              </th>
              <th scope="col" className="px-3 py-3.5 text-right">
                <button onClick={() => onSortChange('edge')} className="flex items-center justify-end w-full hover:opacity-80">
                  <span className={filters.mode === 'VALUE' ? 'text-emerald-500 font-bold' : ''}>
                    Edge (+EV)
                  </span>
                  {renderSortIndicator('edge')}
                </button>
              </th>
              <th scope="col" className="px-3 py-3.5 text-right">
                <button onClick={() => onSortChange('suggestedStake')} className="flex items-center justify-end w-full hover:opacity-80">
                  <span>Stake Kelly</span>
                  {renderSortIndicator('suggestedStake')}
                </button>
              </th>
              <th scope="col" className="px-3 py-3.5">
                <span>Jugadores Clave</span>
              </th>
              <th scope="col" className="py-3.5 pl-3 pr-4 text-center">
                <span>Acciones</span>
              </th>
            </tr>
          </thead>

          <tbody className={`divide-y font-medium ${
            isDark ? 'divide-zinc-800/60 text-zinc-300' : 'divide-slate-200 text-slate-700'
          }`}>
            {bets.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center">
                  <div className="mx-auto flex max-w-sm flex-col items-center">
                    <Info className="h-8 w-8 text-zinc-500 mb-2" />
                    <p className="text-sm font-semibold">No se encontraron apuestas con los filtros seleccionados</p>
                    <p className="mt-1 text-xs text-zinc-500 mb-3">
                      Prueba reduciendo el umbral de Edge (%) o ampliando los mercados.
                    </p>
                    {onResetFilters && (
                      <button
                        onClick={onResetFilters}
                        className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400 transition"
                      >
                        Restablecer Filtros
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              bets.map((bet) => {
                const isPositiveEdge = bet.edge >= 1.5;
                const isExpanded = expandedRowId === bet.id;
                const timeInfo = getColombiaGameTimeInfo(
                  bet.gameDate,
                  bet.status,
                  bet.gameId,
                  bet.period,
                  bet.clock
                );

                return (
                  <React.Fragment key={bet.id}>
                    <tr className={`transition-colors ${
                      isDark
                        ? isExpanded ? 'bg-zinc-800/40' : 'hover:bg-zinc-800/30'
                        : isExpanded ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}>
                      {/* Game & Hora Colombia + Countdown */}
                      <td className="py-3 pl-4 pr-3">
                        <div className="flex items-center space-x-1.5 font-bold">
                          {bet.awayTeam?.logo && (
                            <img src={bet.awayTeam.logo} alt="" className="h-4 w-4 object-contain" />
                          )}
                          <span>{bet.awayTeam?.abbrev}</span>
                          <span className="text-zinc-500 font-normal">@</span>
                          {bet.homeTeam?.logo && (
                            <img src={bet.homeTeam.logo} alt="" className="h-4 w-4 object-contain" />
                          )}
                          <span>{bet.homeTeam?.abbrev}</span>
                        </div>
                        {/* Hora Colombia y Horas que faltan */}
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          <span className={`text-[10px] font-medium flex items-center ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                            <Clock className="h-2.5 w-2.5 mr-1 text-emerald-400 shrink-0" />
                            🇨🇴 {timeInfo.dateLabelCol}, <strong>{timeInfo.startTimeCol}</strong>
                          </span>
                          <span className={`text-[9px] font-mono font-bold px-1.5 py-0.2 rounded ${
                            timeInfo.state === 'live'
                              ? 'bg-rose-500/20 text-rose-400 animate-pulse'
                              : timeInfo.state === 'upcoming'
                              ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                              : 'bg-zinc-800 text-zinc-400'
                          }`}>
                            ⏳ {timeInfo.countdownText}
                          </span>
                        </div>
                        {/* IDEA 1: L5 Momentum & Schedule Strain */}
                        <div className="flex items-center space-x-1 mt-1">
                          {bet.factors.homeFormStreak && (
                            <span className="text-[9px] font-mono text-amber-400 bg-amber-400/10 px-1 py-0.2 rounded">
                              {bet.factors.homeFormStreak.split(' ')[0]}
                            </span>
                          )}
                          {bet.factors.altitudeFactor && bet.factors.altitudeFactor > 0 ? (
                            <span className="text-[9px] font-mono text-sky-400 bg-sky-400/10 px-1 py-0.2 rounded">
                              🏔️ Altitud
                            </span>
                          ) : null}
                          {bet.factors.homeB2B && (
                            <span className="text-[9px] text-rose-400 font-mono">B2B</span>
                          )}
                        </div>
                      </td>

                      {/* Selection */}
                      <td className="px-3 py-3">
                        <div className="flex items-center space-x-1.5">
                          <span className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {bet.selection}
                          </span>
                          {/* IDEA 3: Sharp Action Badge */}
                          {bet.sharpSignal?.isSharpAction && (
                            <span
                              className="rounded px-1.5 py-0.2 text-[9px] font-black bg-cyan-950 border border-cyan-500/50 text-cyan-300 animate-pulse"
                              title={bet.sharpSignal.divergenceNote}
                            >
                              🐋 SHARP
                            </span>
                          )}
                          {bet.sharpSignal?.isTrapLine && (
                            <span
                              className="rounded px-1.5 py-0.2 text-[9px] font-black bg-rose-950 border border-rose-500/50 text-rose-300"
                              title={bet.sharpSignal.divergenceNote}
                            >
                              ⚠️ TRAMPA
                            </span>
                          )}
                        </div>
                        <div className="flex items-center space-x-2 text-[10px] text-zinc-500">
                          <span>{bet.marketLabel}</span>
                          {bet.sharpSignal?.expectedClvPct ? (
                            <span className="text-purple-400 font-mono">
                              CLV: +{bet.sharpSignal.expectedClvPct}%
                            </span>
                          ) : null}
                        </div>
                      </td>

                      {/* Odds & IDEA 2 Line Shopping */}
                      <td className="px-3 py-3 text-right font-mono">
                        <div className="font-bold text-xs">
                          {bet.bookOdds.toFixed(2)}
                        </div>
                        {bet.bookmakers && (
                          <div className="text-[10px] text-emerald-400 font-semibold" title="Mejor cuota en mercado">
                            ★ {bet.bookmakers.bestBook} <strong className="text-white">{bet.bookmakers.bestOdds.toFixed(2)}</strong>
                          </div>
                        )}
                      </td>

                      {/* Model Prob */}
                      <td className="px-3 py-3 text-right">
                        <span className="font-mono font-extrabold text-cyan-500">
                          {bet.modelProb.toFixed(1)}%
                        </span>
                        <span className="text-[10px] text-zinc-500 block font-mono">
                          Imp. {bet.bookImpliedProb.toFixed(1)}%
                        </span>
                      </td>

                      {/* Edge */}
                      <td className="px-3 py-3 text-right">
                        <span className={`inline-flex items-center rounded px-2 py-0.5 font-mono text-xs font-extrabold ${
                          isPositiveEdge
                            ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/40 glow-emerald'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}>
                          +{bet.edge.toFixed(1)}%
                        </span>
                        {bet.bookmakers && bet.bookmakers.extraEvPct > 0 && (
                          <span className="text-[9px] text-emerald-400 font-mono block">
                            +{bet.bookmakers.extraEvPct}% con multicasa
                          </span>
                        )}
                      </td>

                      {/* Kelly Stake */}
                      <td className="px-3 py-3 text-right font-mono">
                        <div className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                          {formatStake(bet.suggestedStake, currency)}
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          {(bet.kellyFraction * 100).toFixed(1)}% Kelly
                        </div>
                      </td>

                      {/* Injuries */}
                      <td className="px-3 py-3">
                        {bet.injuries && bet.injuries.length > 0 ? (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-500">
                            {bet.injuries[0].player.split(' ').pop()}: {bet.injuries[0].status}
                          </span>
                        ) : (
                          <span className="text-[10px] text-zinc-500">Completa</span>
                        )}
                      </td>

                      {/* Actions with IDEA 4 Parlay Button */}
                      <td className="py-3 pl-3 pr-4 text-center">
                        <div className="flex items-center justify-center space-x-1.5">
                          <button
                            onClick={() => onAnalyzeBet(bet)}
                            className={`flex items-center space-x-1 rounded-lg border px-2 py-1 text-xs font-semibold transition ${
                              isDark
                                ? 'border-cyan-500/40 bg-cyan-950/30 text-cyan-400 hover:bg-cyan-900/50'
                                : 'border-cyan-500/40 bg-cyan-50 text-cyan-700 hover:bg-cyan-100'
                            }`}
                            title="Desglose Cuantitativo de Factores y Kelly"
                          >
                            <Calculator className="h-3 w-3" />
                            <span>Desglose</span>
                          </button>

                          {/* IDEA 4: Parlay Slip Button */}
                          <button
                            onClick={() => onToggleParlayLeg && onToggleParlayLeg(bet)}
                            className={`flex items-center space-x-1 rounded-lg border px-2 py-1 text-xs font-semibold transition ${
                              isBetInParlay && isBetInParlay(bet.id)
                                ? 'border-purple-500 bg-purple-500/30 text-purple-200 shadow-sm shadow-purple-500/30 font-bold'
                                : isDark
                                ? 'border-purple-500/40 bg-purple-950/30 text-purple-400 hover:bg-purple-900/50'
                                : 'border-purple-400 bg-purple-50 text-purple-700 hover:bg-purple-100'
                            }`}
                            title="Añadir a la combinada inteligente"
                          >
                            <Layers className="h-3 w-3" />
                            <span>{isBetInParlay && isBetInParlay(bet.id) ? '✓ Boleto' : '+ Boleto'}</span>
                          </button>

                          <button
                            onClick={() => onPlaceBet(bet)}
                            className="flex items-center space-x-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-bold text-zinc-950 hover:bg-emerald-400 shadow-sm"
                            title="Registrar Apuesta"
                          >
                            <PlusCircle className="h-3 w-3 fill-current" />
                            <span>Apostar</span>
                          </button>

                          <button
                            onClick={() => toggleRow(bet.id)}
                            className="rounded p-1 text-zinc-500 hover:text-zinc-300"
                            title="Factores y Cuotas Multicasa"
                          >
                            {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Expanded Row: Multicasa Comparison, Sharp Money, & L5 Rolling Momentum */}
                    {isExpanded && (
                      <tr className={isDark ? 'bg-zinc-950/90' : 'bg-slate-50'}>
                        <td colSpan={8} className={`px-6 py-4 border-y font-mono text-xs space-y-3 ${
                          isDark ? 'border-zinc-800 text-zinc-300' : 'border-slate-200 text-slate-700'
                        }`}>
                          {/* Row 1: Line Shopping All Books */}
                          {bet.bookmakers && (
                            <div className="p-2.5 rounded-xl border border-zinc-800 bg-zinc-900/60 flex items-center justify-between">
                              <div className="flex items-center space-x-2">
                                <Scale className="h-4 w-4 text-emerald-400" />
                                <span className="font-sans font-bold text-[11px] uppercase tracking-wider text-zinc-300">
                                  Comparador Multicasa de Cuotas (Line Shopping):
                                </span>
                              </div>
                              <div className="flex items-center space-x-3 text-xs">
                                <span className={`px-2 py-1 rounded border ${bet.bookmakers.bestBook === 'Pinnacle' ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400 font-bold' : 'border-zinc-800 bg-zinc-900'}`}>
                                  Pinnacle: <strong>{bet.bookmakers.pinnacle.toFixed(2)}</strong>
                                </span>
                                <span className={`px-2 py-1 rounded border ${bet.bookmakers.bestBook === 'Bet365' ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400 font-bold' : 'border-zinc-800 bg-zinc-900'}`}>
                                  Bet365: <strong>{bet.bookmakers.bet365.toFixed(2)}</strong>
                                </span>
                                <span className={`px-2 py-1 rounded border ${bet.bookmakers.bestBook === 'DraftKings' ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400 font-bold' : 'border-zinc-800 bg-zinc-900'}`}>
                                  DraftKings: <strong>{bet.bookmakers.draftkings.toFixed(2)}</strong>
                                </span>
                                <span className={`px-2 py-1 rounded border ${bet.bookmakers.bestBook === 'FanDuel' ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400 font-bold' : 'border-zinc-800 bg-zinc-900'}`}>
                                  FanDuel: <strong>{bet.bookmakers.fanduel.toFixed(2)}</strong>
                                </span>
                                <span className="text-emerald-400 font-bold font-sans text-[11px]">
                                  +{bet.bookmakers.extraEvPct}% EV extra
                                </span>
                              </div>
                            </div>
                          )}

                          {/* Row 2: Sharp Money & Factors Grid */}
                          <div className="grid grid-cols-4 gap-4">
                            {bet.sharpSignal ? (
                              <div className="col-span-2 p-2 rounded-lg bg-zinc-900/40 border border-zinc-800 font-sans">
                                <span className="text-[10px] text-zinc-500 uppercase block font-bold font-mono mb-1">
                                  Flujo de Apuestas y Dinero Inteligente (Sharp Action):
                                </span>
                                <div className="flex items-center justify-between text-xs font-mono mb-1">
                                  <span>Boletos: <strong>{bet.sharpSignal.publicTicketsPct}%</strong></span>
                                  <span>Volumen Real: <strong className="text-cyan-400">{bet.sharpSignal.sharpMoneyPct}%</strong></span>
                                  <span className="text-purple-400">CLV: +{bet.sharpSignal.expectedClvPct}%</span>
                                </div>
                                <p className="text-[11px] text-zinc-300 leading-tight">
                                  {bet.sharpSignal.divergenceNote}
                                </p>
                              </div>
                            ) : null}

                            <div className="p-2 rounded-lg bg-zinc-900/40 border border-zinc-800">
                              <span className="text-zinc-500 block text-[10px]">Racha L5 & Momentum:</span>
                              <div>{bet.factors.homeFormStreak}</div>
                              <div className="text-[10px] text-zinc-400">NetRtg L5: {bet.factors.homeL5NetRating ? `${bet.factors.homeL5NetRating > 0 ? '+' : ''}${bet.factors.homeL5NetRating}` : '0'}</div>
                            </div>

                            <div className="p-2 rounded-lg bg-zinc-900/40 border border-zinc-800">
                              <span className="text-zinc-500 block text-[10px]">Fatiga / Calendario:</span>
                              <div>{bet.factors.homeRestDays}d local / {bet.factors.awayRestDays}d vis</div>
                              <div className="text-[10px] text-zinc-400">Ventaja neta: {bet.factors.fatigueAdvantagePts} pts</div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
