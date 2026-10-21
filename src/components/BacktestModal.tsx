import React, { useState } from 'react';
import {
  Activity,
  X,
  Play,
  TrendingUp,
  Percent,
  DollarSign,
  AlertOctagon,
  Award,
  Layers
} from 'lucide-react';
import { BacktestResult } from '../types/index.ts';
import { Currency, formatCurrency, convertAmount } from '../utils/currency.ts';
import { runBacktestSimulation } from '../services/quantRuntime.ts';

interface BacktestModalProps {
  onClose: () => void;
  theme?: 'dark' | 'light';
  currency?: Currency;
}

export const BacktestModal: React.FC<BacktestModalProps> = ({
  onClose,
  theme = 'dark',
  currency = 'USD'
}) => {
  const isDark = theme === 'dark';
  const [minEdge, setMinEdge] = useState(3.0);
  const [minOdds, setMinOdds] = useState(1.40);
  const [maxOdds, setMaxOdds] = useState(3.20);
  const [kellyFraction, setKellyFraction] = useState(0.25);
  const [initialBankroll, setInitialBankroll] = useState(1000);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<BacktestResult | null>(null);

  const handleRunSimulation = async () => {
    setLoading(true);
    const params = {
      minEdge,
      minOdds,
      maxOdds,
      kellyFraction,
      initialBankroll
    };
    try {
      const res = await fetch('/api/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params)
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        if (data.success && data.result) {
          setResult(data.result);
          setLoading(false);
          return;
        }
      }
    } catch (err) {
      // Fallback to local backtest simulation on Vercel
    }
    const localResult = runBacktestSimulation(params);
    setResult(localResult);
    setLoading(false);
  };

  React.useEffect(() => {
    handleRunSimulation();
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 backdrop-blur-sm animate-in fade-in duration-150">
      <div className={`w-full max-w-4xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[94vh] transition-colors ${
        isDark
          ? 'border-zinc-700 bg-zinc-900 text-zinc-100'
          : 'border-slate-200 bg-white text-slate-900'
      }`}>
        {/* Header */}
        <div className={`flex items-center justify-between border-b px-4 py-3 sm:px-6 sm:py-4 transition-colors ${
          isDark
            ? 'border-zinc-800 bg-zinc-950/90 text-white'
            : 'border-slate-200 bg-slate-50 text-slate-900'
        }`}>
          <div className="flex items-center space-x-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/20 text-amber-500 border border-amber-500/30">
              <Activity className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-sm sm:text-base font-bold">
                  Simulador de Backtesting Histórico NBA
                </h2>
                <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                  isDark ? 'bg-zinc-800 border-zinc-700 text-amber-300' : 'bg-slate-200 border-slate-300 text-amber-700 font-bold'
                }`}>
                  {currency}
                </span>
              </div>
              <p className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                Valida el modelo cuantitativo y la gestión de riesgo Kelly sobre temporadas anteriores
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-4 sm:space-y-6">
          {/* Controls Bar */}
          <div className={`grid grid-cols-2 sm:grid-cols-5 gap-3 rounded-xl border p-4 text-xs transition-colors ${
            isDark ? 'border-zinc-800 bg-zinc-950/70' : 'border-slate-200 bg-slate-50'
          }`}>
            <div>
              <span className={`block mb-1 font-semibold ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                Edge Mínimo (%):
              </span>
              <input
                type="number"
                step="0.5"
                min="0"
                max="15"
                value={minEdge}
                onChange={(e) => setMinEdge(parseFloat(e.target.value) || 0)}
                className={`w-full rounded border px-2 py-1.5 font-mono focus:outline-none focus:border-amber-500 ${
                  isDark
                    ? 'border-zinc-700 bg-zinc-800 text-white'
                    : 'border-slate-300 bg-white text-slate-900'
                }`}
              />
            </div>
            <div>
              <span className={`block mb-1 font-semibold ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                Cuota Mínima:
              </span>
              <input
                type="number"
                step="0.05"
                min="1.10"
                max="3.00"
                value={minOdds}
                onChange={(e) => setMinOdds(parseFloat(e.target.value) || 1.1)}
                className={`w-full rounded border px-2 py-1.5 font-mono focus:outline-none focus:border-amber-500 ${
                  isDark
                    ? 'border-zinc-700 bg-zinc-800 text-white'
                    : 'border-slate-300 bg-white text-slate-900'
                }`}
              />
            </div>
            <div>
              <span className={`block mb-1 font-semibold ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                Cuota Máxima:
              </span>
              <input
                type="number"
                step="0.1"
                min="1.50"
                max="10.00"
                value={maxOdds}
                onChange={(e) => setMaxOdds(parseFloat(e.target.value) || 3.0)}
                className={`w-full rounded border px-2 py-1.5 font-mono focus:outline-none focus:border-amber-500 ${
                  isDark
                    ? 'border-zinc-700 bg-zinc-800 text-white'
                    : 'border-slate-300 bg-white text-slate-900'
                }`}
              />
            </div>
            <div>
              <span className={`block mb-1 font-semibold ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                Kelly Fraccional:
              </span>
              <select
                aria-label="Fracción del Criterio de Kelly para staking"
                value={kellyFraction}
                onChange={(e) => setKellyFraction(parseFloat(e.target.value))}
                className={`w-full rounded border px-2 py-1.5 font-mono focus:outline-none focus:border-amber-500 ${
                  isDark
                    ? 'border-zinc-700 bg-zinc-800 text-white'
                    : 'border-slate-300 bg-white text-slate-900'
                }`}
              >
                <option value={0.125}>12.5% (Ultra Conservador)</option>
                <option value={0.25}>25% (Recomendado)</option>
                <option value={0.5}>50% (Agresivo)</option>
              </select>
            </div>
            <div className="flex items-end col-span-2 sm:col-span-1">
              <button
                onClick={handleRunSimulation}
                disabled={loading}
                className="w-full flex items-center justify-center space-x-1.5 rounded-lg bg-amber-500 py-1.5 font-bold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50 shadow-md"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>{loading ? 'Simulando...' : 'Ejecutar'}</span>
              </button>
            </div>
          </div>

          {result && (
            <div className="space-y-6">
              {/* Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
                <div className={`rounded-xl border p-3.5 ${
                  isDark ? 'border-zinc-800 bg-zinc-950' : 'border-slate-200 bg-slate-50'
                }`}>
                  <span className="text-zinc-500 text-[10px] block uppercase">ROI Simulado</span>
                  <span className="text-2xl font-extrabold text-emerald-500">
                    +{result.roiPct}%
                  </span>
                  <span className={`text-[10px] block mt-1 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                    Beneficio: +{formatCurrency(result.netProfit, currency, { showCode: false })}
                  </span>
                </div>

                <div className={`rounded-xl border p-3.5 ${
                  isDark ? 'border-zinc-800 bg-zinc-950' : 'border-slate-200 bg-slate-50'
                }`}>
                  <span className="text-zinc-500 text-[10px] block uppercase">Tasa de Acierto</span>
                  <span className="text-2xl font-extrabold text-cyan-500">
                    {result.winRatePct}%
                  </span>
                  <span className={`text-[10px] block mt-1 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                    {result.wins}W - {result.losses}L
                  </span>
                </div>

                <div className={`rounded-xl border p-3.5 ${
                  isDark ? 'border-zinc-800 bg-zinc-950' : 'border-slate-200 bg-slate-50'
                }`}>
                  <span className="text-zinc-500 text-[10px] block uppercase">Drawdown Máximo</span>
                  <span className="text-2xl font-extrabold text-amber-500">
                    {result.maxDrawdownPct}%
                  </span>
                  <span className={`text-[10px] block mt-1 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                    Control de riesgo Kelly
                  </span>
                </div>

                <div className={`rounded-xl border p-3.5 ${
                  isDark ? 'border-zinc-800 bg-zinc-950' : 'border-slate-200 bg-slate-50'
                }`}>
                  <span className="text-zinc-500 text-[10px] block uppercase">Profit Factor</span>
                  <span className="text-2xl font-extrabold text-purple-500">
                    {result.profitFactor}x
                  </span>
                  <span className={`text-[10px] block mt-1 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                    {result.totalBetsTriggered} apuestas
                  </span>
                </div>
              </div>

              {/* Equity Curve SVG Chart */}
              <div className={`rounded-xl border p-4 ${
                isDark ? 'border-zinc-800 bg-zinc-950' : 'border-slate-200 bg-slate-50'
              }`}>
                <div className="flex items-center justify-between mb-3 text-xs">
                  <span className={`font-bold flex items-center space-x-1.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    <TrendingUp className="h-4 w-4 text-emerald-500" />
                    <span>Curva de Capital (Equity Curve)</span>
                  </span>
                  <span className={`font-mono text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                    Inicio: {formatCurrency(initialBankroll, currency, { showCode: false })} ➔ Final: {formatCurrency(initialBankroll + result.netProfit, currency, { showCode: false })}
                  </span>
                </div>

                {result.equityCurve && result.equityCurve.length > 1 && (
                  <div className="relative h-44 w-full">
                    <svg className="h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="equityGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                          <stop offset="0%" stopColor="#10b981" stopOpacity="0.3" />
                          <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                        </linearGradient>
                      </defs>

                      {(() => {
                        const points = result.equityCurve;
                        const balances = points.map((p) => p.balance);
                        const min = Math.min(...balances) * 0.95;
                        const max = Math.max(...balances) * 1.05;
                        const range = max - min || 1;

                        const coordinates = points.map((p, idx) => {
                          const x = (idx / (points.length - 1)) * 100;
                          const y = 100 - ((p.balance - min) / range) * 100;
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        });

                        const pathStr = `M 0,${100 - ((points[0].balance - min) / range) * 100} ` +
                          coordinates.map((c) => `L ${c}`).join(' ');

                        const areaStr = `${pathStr} L 100,100 L 0,100 Z`;

                        return (
                          <>
                            <path d={areaStr} fill="url(#equityGrad)" />
                            <path d={pathStr} fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" />
                          </>
                        );
                      })()}
                    </svg>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={`border-t px-6 py-3 flex justify-end transition-colors ${
          isDark ? 'border-zinc-800 bg-zinc-950' : 'border-slate-200 bg-slate-50'
        }`}>
          <button
            onClick={onClose}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              isDark
                ? 'bg-zinc-800 text-white hover:bg-zinc-700'
                : 'bg-slate-200 text-slate-800 hover:bg-slate-300'
            }`}
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
