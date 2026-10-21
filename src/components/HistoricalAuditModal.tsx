import React, { useState } from 'react';
import {
  History,
  X,
  CheckCircle2,
  XCircle,
  Clock,
  TrendingUp,
  BarChart3,
  Check,
  Percent,
  DollarSign,
  RotateCcw,
  AlertTriangle
} from 'lucide-react';
import { BetAuditLog, MarketType } from '../types/index.ts';
import { Currency, formatCurrency } from '../utils/currency.ts';

interface HistoricalAuditModalProps {
  logs: BetAuditLog[];
  marketPerformance: Record<MarketType, { bets: number; wins: number; winRate: number; profit: number; roi: number }>;
  clvSummary: { avgClvPct: number; positiveClvCount: number; totalTracked: number };
  onClose: () => void;
  onSettleBet: (betId: string, status: 'WIN' | 'LOSS' | 'PUSH', score: string, closingOdds?: number) => void;
  onResetHistory?: () => void;
  theme?: 'dark' | 'light';
  currency?: Currency;
}

export const HistoricalAuditModal: React.FC<HistoricalAuditModalProps> = ({
  logs,
  marketPerformance,
  clvSummary,
  onClose,
  onSettleBet,
  onResetHistory,
  theme = 'dark',
  currency = 'USD'
}) => {
  const isDark = theme === 'dark';
  const [activeTab, setActiveTab] = useState<'LOGS' | 'PERFORMANCE' | 'CLV'>('LOGS');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'WIN' | 'LOSS' | 'PENDING'>('ALL');
  const [showConfirmReset, setShowConfirmReset] = useState(false);

  const filteredLogs = logs.filter((log) => {
    if (filterStatus === 'ALL') return true;
    return log.resultStatus === filterStatus;
  });

  const totalWins = logs.filter((l) => l.resultStatus === 'WIN').length;
  const totalSettled = logs.filter((l) => l.resultStatus === 'WIN' || l.resultStatus === 'LOSS').length;
  const overallWinRate = totalSettled > 0 ? ((totalWins / totalSettled) * 100).toFixed(1) : '0';
  const totalPnL = logs.reduce((acc, l) => acc + l.pnl, 0);

  const handleConfirmReset = () => {
    if (onResetHistory) {
      onResetHistory();
    }
    setShowConfirmReset(false);
  };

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
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/20 text-blue-500 border border-blue-500/30">
              <History className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-sm sm:text-base font-bold">
                  Rendimiento Histórico & Auditoría
                </h2>
                <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                  isDark ? 'bg-zinc-800 border-zinc-700 text-zinc-300' : 'bg-slate-200 border-slate-300 text-slate-700 font-bold'
                }`}>
                  Moneda: {currency}
                </span>
              </div>
              <p className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                Registro verificable de apuestas pasadas, P&L y CLV (Closing Line Value)
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {/* Reset History Trigger */}
            {onResetHistory && (
              <button
                onClick={() => setShowConfirmReset(true)}
                className="flex items-center space-x-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-500 hover:bg-rose-500/20 transition"
                title="Restablecer historial de apuestas a cero"
              >
                <RotateCcw className="h-3 w-3" />
                <span className="hidden sm:inline">Restablecer Historial</span>
                <span className="sm:hidden">Reset</span>
              </button>
            )}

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
        </div>

        {/* Confirmation Banner for Reset History */}
        {showConfirmReset && (
          <div className="border-b border-rose-500/40 bg-rose-500/15 p-3 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2.5">
            <div className="flex items-center space-x-2 text-xs font-medium text-rose-600 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />
              <span>
                ¿Confirmas restablecer todo el historial de apuestas? Se borrarán todos los registros y se reiniciará el saldo.
              </span>
            </div>
            <div className="flex items-center space-x-2 shrink-0">
              <button
                onClick={() => setShowConfirmReset(false)}
                className={`rounded px-3 py-1 text-xs font-semibold ${
                  isDark ? 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700' : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                }`}
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmReset}
                className="rounded bg-rose-600 px-3 py-1 text-xs font-bold text-white hover:bg-rose-500 shadow-sm"
              >
                Sí, restablecer todo
              </button>
            </div>
          </div>
        )}

        {/* Tab Selection */}
        <div className={`flex border-b px-3 sm:px-6 py-2 space-x-3 sm:space-x-4 text-xs font-semibold overflow-x-auto whitespace-nowrap transition-colors ${
          isDark
            ? 'border-zinc-800 bg-zinc-950/80'
            : 'border-slate-200 bg-slate-100/80 text-slate-700'
        }`}>
          <button
            onClick={() => setActiveTab('LOGS')}
            className={`py-1.5 border-b-2 transition ${
              activeTab === 'LOGS'
                ? 'border-blue-500 text-blue-500 font-bold'
                : isDark ? 'border-transparent text-zinc-400 hover:text-zinc-200' : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Registro de Apuestas ({logs.length})
          </button>
          <button
            onClick={() => setActiveTab('PERFORMANCE')}
            className={`py-1.5 border-b-2 transition ${
              activeTab === 'PERFORMANCE'
                ? 'border-emerald-500 text-emerald-500 font-bold'
                : isDark ? 'border-transparent text-zinc-400 hover:text-zinc-200' : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Acierto por Mercado ({overallWinRate}%)
          </button>
          <button
            onClick={() => setActiveTab('CLV')}
            className={`py-1.5 border-b-2 transition ${
              activeTab === 'CLV'
                ? 'border-amber-500 text-amber-500 font-bold'
                : isDark ? 'border-transparent text-zinc-400 hover:text-zinc-200' : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            CLV (+{clvSummary.avgClvPct}%)
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6">
          {activeTab === 'LOGS' && (
            <div className="space-y-4">
              {/* Quick Summary Pill & Status Filters */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-1.5 text-xs">
                  <span className={isDark ? 'text-zinc-400' : 'text-slate-500'}>Filtrar:</span>
                  {(['ALL', 'WIN', 'LOSS', 'PENDING'] as const).map((st) => (
                    <button
                      key={st}
                      onClick={() => setFilterStatus(st)}
                      className={`rounded px-2.5 py-1 font-semibold text-xs transition ${
                        filterStatus === st
                          ? 'bg-blue-600 text-white'
                          : isDark
                          ? 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                          : 'bg-slate-200 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st === 'ALL' ? 'Todos' : st === 'WIN' ? 'Ganadas' : st === 'LOSS' ? 'Perdidas' : 'Pendientes'}
                    </button>
                  ))}
                </div>

                <div className="flex items-center space-x-3 font-mono text-xs">
                  <span className={isDark ? 'text-zinc-400' : 'text-slate-600'}>
                    Acierto: <strong className={isDark ? 'text-white' : 'text-slate-900 font-bold'}>{overallWinRate}%</strong>
                  </span>
                  <span className={isDark ? 'text-zinc-400' : 'text-slate-600'}>
                    P&L Neto:{' '}
                    <strong className={totalPnL >= 0 ? 'text-emerald-500 font-bold' : 'text-rose-500 font-bold'}>
                      {totalPnL >= 0 ? '+' : ''}{formatCurrency(totalPnL, currency)}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Table or Empty State */}
              {logs.length === 0 ? (
                <div className={`p-10 text-center rounded-xl border ${
                  isDark ? 'border-zinc-800 bg-zinc-950/40 text-zinc-400' : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}>
                  <History className="mx-auto h-8 w-8 text-zinc-500 mb-2 opacity-60" />
                  <p className="text-sm font-semibold">El historial está vacío</p>
                  <p className="text-xs text-zinc-500 mt-1">
                    Puedes realizar apuestas desde la tabla principal o simularlas para comenzar a registrar tu rendimiento.
                  </p>
                </div>
              ) : (
                <div className={`overflow-x-auto rounded-xl border ${
                  isDark ? 'border-zinc-800' : 'border-slate-200'
                }`}>
                  <table className="w-full text-left text-xs">
                    <thead className={`uppercase tracking-wider text-[10px] font-semibold ${
                      isDark ? 'bg-zinc-950 text-zinc-400' : 'bg-slate-100 text-slate-600'
                    }`}>
                      <tr>
                        <th className="py-2.5 px-3">Fecha / Partido</th>
                        <th className="py-2.5 px-3">Mercado / Selección</th>
                        <th className="py-2.5 px-3 text-right">Cuota Entrada</th>
                        <th className="py-2.5 px-3 text-right">Cuota Cierre</th>
                        <th className="py-2.5 px-3 text-right">Edge / CLV</th>
                        <th className="py-2.5 px-3 text-right">Stake / PnL</th>
                        <th className="py-2.5 px-3 text-center">Resultado</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y font-medium ${
                      isDark ? 'divide-zinc-800 text-zinc-300' : 'divide-slate-200 text-slate-700'
                    }`}>
                      {filteredLogs.map((log) => (
                        <tr
                          key={log.id}
                          className={`transition-colors ${
                            isDark ? 'hover:bg-zinc-800/40' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-2.5 px-3">
                            <div className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>{log.match}</div>
                            <span className="text-[10px] text-zinc-500 font-mono">{log.gameDate}</span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className={isDark ? 'text-zinc-200 font-semibold' : 'text-slate-800 font-semibold'}>{log.selection}</div>
                            <span className="text-[10px] text-zinc-500">{log.marketLabel}</span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold">
                            {log.bookOdds.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-zinc-400">
                            {log.closingOdds ? log.closingOdds.toFixed(2) : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            <div className="text-emerald-500 font-bold">+{log.edge}%</div>
                            {log.clvPct !== undefined && log.clvPct !== 0 && (
                              <span className="text-[10px] text-amber-500">
                                CLV: +{log.clvPct}%
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            <div className="font-semibold">{formatCurrency(log.actualStake, currency, { showCode: false })}</div>
                            <div
                              className={`text-[10px] font-bold ${
                                log.pnl > 0
                                  ? 'text-emerald-500'
                                  : log.pnl < 0
                                  ? 'text-rose-500'
                                  : 'text-zinc-500'
                              }`}
                            >
                              {log.pnl > 0
                                ? `+${formatCurrency(log.pnl, currency, { showCode: false })}`
                                : log.pnl < 0
                                ? `-${formatCurrency(Math.abs(log.pnl), currency, { showCode: false })}`
                                : formatCurrency(0, currency, { showCode: false })}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {log.resultStatus === 'WIN' ? (
                              <span className="inline-flex items-center space-x-1 rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-500 border border-emerald-500/30">
                                <CheckCircle2 className="h-3 w-3" />
                                <span>ACIERTO</span>
                              </span>
                            ) : log.resultStatus === 'LOSS' ? (
                              <span className="inline-flex items-center space-x-1 rounded bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-500 border border-rose-500/30">
                                <XCircle className="h-3 w-3" />
                                <span>FALLO</span>
                              </span>
                            ) : (
                              <div className="flex items-center justify-center space-x-1">
                                <button
                                  onClick={() => onSettleBet(log.id, 'WIN', 'Marcador verificado', log.bookOdds - 0.05)}
                                  className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-500"
                                  title="Marcar como Ganada"
                                >
                                  Ganó
                                </button>
                                <button
                                  onClick={() => onSettleBet(log.id, 'LOSS', 'Marcador verificado', log.bookOdds)}
                                  className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-rose-500"
                                  title="Marcar como Perdida"
                                >
                                  Perdió
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'PERFORMANCE' && (
            <div className="space-y-4">
              <div className={`rounded-xl border p-4 ${
                isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50'
              }`}>
                <h3 className={`text-sm font-bold mb-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  Desglose de Acierto y Rentabilidad por Mercado
                </h3>
                <p className={`text-xs mb-4 ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                  El modelo cuantifica la eficiencia predictiva por categoría de mercado ({currency}).
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {Object.entries(marketPerformance).map(([market, stats]) => (
                    <div
                      key={market}
                      className={`rounded-lg border p-3.5 space-y-2 ${
                        isDark ? 'border-zinc-800 bg-zinc-900' : 'border-slate-200 bg-white shadow-sm'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`font-bold text-xs ${isDark ? 'text-white' : 'text-slate-900'}`}>{market}</span>
                        <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                          isDark ? 'bg-zinc-800 text-zinc-400' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {stats.bets} apuestas
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between font-mono">
                        <span className="text-xl font-extrabold text-cyan-500">
                          {stats.winRate}%
                        </span>
                        <span
                          className={`text-xs font-bold ${
                            stats.profit >= 0 ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          P&L: {formatCurrency(stats.profit, currency, { showCode: false, compact: true })}
                        </span>
                      </div>
                      <div className={`w-full h-1.5 rounded-full overflow-hidden ${
                        isDark ? 'bg-zinc-800' : 'bg-slate-200'
                      }`}>
                        <div
                          className="bg-emerald-500 h-full rounded-full"
                          style={{ width: `${Math.min(100, stats.winRate)}%` }}
                        ></div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'CLV' && (
            <div className="space-y-4">
              <div className={`rounded-xl border p-4 ${
                isDark
                  ? 'border-amber-500/30 bg-amber-950/10'
                  : 'border-amber-500/30 bg-amber-50/50'
              }`}>
                <div className="flex items-center space-x-2 text-amber-500 text-sm font-bold mb-2">
                  <BarChart3 className="h-5 w-5" />
                  <span>¿Por qué el CLV (Closing Line Value) es la Métrica Definitiva?</span>
                </div>
                <p className={`text-xs leading-relaxed mb-3 ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                  El <strong>Closing Line Value</strong> compara la cuota que apostaste con la cuota final de cierre antes del salto inicial.
                  Las casas de apuestas son más eficientes en el minuto previo al partido al absorber todo el volumen de mercado.
                  Si de manera consistente tomas cuotas superiores a la línea de cierre (CLV positivo), tienes una <strong>ventaja matemática garantizada a largo plazo</strong>.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono mt-4">
                  <div className={`rounded-lg p-3 border ${
                    isDark ? 'bg-zinc-950/80 border-zinc-800' : 'bg-white border-slate-200 shadow-sm'
                  }`}>
                    <span className="text-zinc-500 text-[10px] block uppercase">CLV Medio Acumulado</span>
                    <span className="text-2xl font-extrabold text-amber-500">
                      +{clvSummary.avgClvPct.toFixed(2)}%
                    </span>
                  </div>
                  <div className={`rounded-lg p-3 border ${
                    isDark ? 'bg-zinc-950/80 border-zinc-800' : 'bg-white border-slate-200 shadow-sm'
                  }`}>
                    <span className="text-zinc-500 text-[10px] block uppercase">Tasa de Superación</span>
                    <span className={`text-2xl font-extrabold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      {((clvSummary.positiveClvCount / (clvSummary.totalTracked || 1)) * 100).toFixed(0)}%
                    </span>
                  </div>
                  <div className={`rounded-lg p-3 border ${
                    isDark ? 'bg-zinc-950/80 border-zinc-800' : 'bg-white border-slate-200 shadow-sm'
                  }`}>
                    <span className="text-zinc-500 text-[10px] block uppercase">Muestra Auditada</span>
                    <span className="text-2xl font-extrabold text-cyan-500">
                      {clvSummary.totalTracked} partidos
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={`border-t px-4 sm:px-6 py-3 flex items-center justify-between transition-colors ${
          isDark ? 'border-zinc-800 bg-zinc-950' : 'border-slate-200 bg-slate-50'
        }`}>
          {onResetHistory ? (
            <button
              onClick={() => setShowConfirmReset(true)}
              className="text-xs text-rose-500 hover:underline flex items-center space-x-1 font-semibold"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Restablecer Historial</span>
            </button>
          ) : (
            <div></div>
          )}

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
