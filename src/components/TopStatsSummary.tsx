import React from 'react';
import {
  TrendingUp,
  DollarSign,
  Target,
  BarChart3,
  Award,
  ArrowUpRight
} from 'lucide-react';
import { BankrollState, ModelCalibrationState } from '../types/index.ts';
import { Currency, formatCurrency } from '../utils/currency.ts';

interface TopStatsSummaryProps {
  totalValueBets: number;
  projectedRoi: number;
  modelState: ModelCalibrationState | null;
  bankroll: BankrollState | null;
  clvSummary: { avgClvPct: number; positiveClvCount: number; totalTracked: number } | null;
  onOpenAudit: () => void;
  theme?: 'dark' | 'light';
  currency?: Currency;
}

export const TopStatsSummary: React.FC<TopStatsSummaryProps> = ({
  totalValueBets,
  projectedRoi,
  modelState,
  bankroll,
  clvSummary,
  onOpenAudit,
  theme = 'dark',
  currency = 'USD'
}) => {
  const isDark = theme === 'dark';
  const currentBankroll = bankroll?.currentBankroll || 1000;
  const initialBankroll = bankroll?.initialBankroll || 1000;
  const netProfit = currentBankroll - initialBankroll;
  const isProfit = netProfit >= 0;

  const cardBaseStyle = `relative overflow-hidden rounded-xl border p-3.5 sm:p-4 transition ${
    isDark
      ? 'border-zinc-800 bg-zinc-900/80 text-white hover:border-zinc-700'
      : 'border-slate-200 bg-white text-slate-900 shadow-sm hover:border-slate-300'
  }`;

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-5">
      {/* 1. Total Value Bets */}
      <div className={cardBaseStyle}>
        <div className="flex items-center justify-between text-xs">
          <span className={`text-[11px] sm:text-xs font-bold ${isDark ? 'text-zinc-400' : 'text-slate-700'}`}>
            Value Bets (+EV)
          </span>
          <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-500">
            En Vivo
          </span>
        </div>
        <div className="mt-1.5 sm:mt-2 flex items-baseline space-x-1.5">
          <span className="font-display text-2xl sm:text-3xl font-extrabold">
            {totalValueBets}
          </span>
          <span className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>picks</span>
        </div>
        <div className="mt-1 sm:mt-2 flex items-center text-[11px] text-emerald-500 font-medium">
          <TrendingUp className="mr-1 h-3 w-3" />
          <span className="truncate">Edge Positivo (+EV)</span>
        </div>
      </div>

      {/* 2. ROI Proyectado */}
      <div className={cardBaseStyle}>
        <div className="flex items-center justify-between text-xs">
          <span className={`text-[11px] sm:text-xs font-bold ${isDark ? 'text-zinc-400' : 'text-slate-700'}`}>
            ROI Proyectado
          </span>
          <ArrowUpRight className="h-3.5 w-3.5 text-cyan-500" />
        </div>
        <div className="mt-1.5 sm:mt-2 flex items-baseline space-x-1">
          <span className="font-display text-2xl sm:text-3xl font-extrabold text-cyan-500 font-mono">
            +{projectedRoi.toFixed(1)}%
          </span>
        </div>
        <div className={`mt-1 sm:mt-2 text-[11px] truncate ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
          Ponderado Kelly 25%
        </div>
      </div>

      {/* 3. Acierto Histórico Acumulado */}
      <div className={cardBaseStyle}>
        <div className="flex items-center justify-between text-xs">
          <span className={`text-[11px] sm:text-xs font-bold ${isDark ? 'text-zinc-400' : 'text-slate-700'}`}>
            Acierto Histórico
          </span>
          <Award className="h-3.5 w-3.5 text-purple-500" />
        </div>
        <div className="mt-1.5 sm:mt-2 flex items-baseline space-x-1">
          <span className="font-display text-2xl sm:text-3xl font-extrabold text-purple-500 dark:text-purple-400 font-mono">
            {modelState ? `${modelState.overallAccuracyPct.toFixed(1)}%` : '0.0%'}
          </span>
        </div>
        <div className={`mt-1 sm:mt-2 text-[11px] truncate ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
          Brier: {(modelState?.brierScore ?? 0).toFixed(3)} ({modelState?.sampleSize ?? 0} eval.)
        </div>
      </div>

      {/* 4. Bankroll Dinámico Actual (Formateado en la Moneda Activa: COP o USD) */}
      <div className={cardBaseStyle}>
        <div className="flex items-center justify-between text-xs">
          <span className={`text-[11px] sm:text-xs font-bold ${isDark ? 'text-zinc-400' : 'text-slate-700'}`}>
            Bankroll ({currency})
          </span>
          <DollarSign className="h-3.5 w-3.5 text-emerald-500" />
        </div>
        <div className="mt-1.5 sm:mt-2 flex items-baseline space-x-1">
          <span className="font-display text-lg sm:text-2xl font-extrabold font-mono tracking-tight">
            {formatCurrency(currentBankroll, currency, {
              showCode: false,
              compact: currency === 'COP' && currentBankroll * 4000 >= 10_000_000
            })}
          </span>
          <span className={`text-[10px] font-mono ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
            {currency}
          </span>
        </div>
        <div className="mt-1 sm:mt-2 flex items-center justify-between text-[11px]">
          <span className={`font-mono font-bold ${isProfit ? 'text-emerald-500' : 'text-rose-500'}`}>
            {isProfit ? '+' : ''}{formatCurrency(netProfit, currency, { showCode: false, compact: currency === 'COP' && Math.abs(netProfit) * 4000 >= 1_000_000 })} ({isProfit ? '+' : ''}{((netProfit / (initialBankroll || 1)) * 100).toFixed(1)}%)
          </span>
        </div>
      </div>

      {/* 5. Auditoría de CLV (Closing Line Value) */}
      <div
        onClick={onOpenAudit}
        className={`${cardBaseStyle} cursor-pointer group col-span-2 lg:col-span-1`}
      >
        <div className="flex items-center justify-between text-xs">
          <span className={`text-[11px] sm:text-xs font-bold ${isDark ? 'text-zinc-400' : 'text-slate-700'}`}>
            CLV Promedio
          </span>
          <BarChart3 className="h-3.5 w-3.5 text-amber-500" />
        </div>
        <div className="mt-1.5 sm:mt-2 flex items-baseline space-x-1">
          <span className="font-display text-2xl sm:text-3xl font-extrabold text-amber-500 font-mono">
            +{(clvSummary?.avgClvPct ?? 0).toFixed(2)}%
          </span>
        </div>
        <div className="mt-1 sm:mt-2 text-[11px] text-amber-500 group-hover:underline truncate">
          {clvSummary?.positiveClvCount ?? 0}/{clvSummary?.totalTracked ?? 0} baten cierre
        </div>
      </div>
    </div>
  );
};
