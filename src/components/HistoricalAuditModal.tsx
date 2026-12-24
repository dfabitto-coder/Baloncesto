import React, { useMemo, useState } from 'react';
import {
  History,
  CheckCircle2,
  XCircle,
  BarChart3,
  RotateCcw,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  PlayCircle,
  Send,
  ChevronsDown,
  Target // 👈 ICONO PARA EL RESUMEN
} from 'lucide-react';
import { BetAuditLog, MarketType } from '../types/index.ts';
import { Currency, formatCurrency } from '../utils/currency.ts';
import type { TelegramHistoryRecord } from '../lib/uptash.ts';

interface HistoricalAuditModalProps {
  logs: BetAuditLog[];
  telegramHistory?: TelegramHistoryRecord[]; 
  marketPerformance: Record<MarketType, { bets: number; wins: number; winRate: number; profit: number; roi: number }>;
  clvSummary: { avgClvPct: number; positiveClvCount: number; totalTracked: number };
  onClose?: () => void;
  onSettleBet: (betId: string, status: 'WIN' | 'LOSS' | 'PUSH', score: string, closingOdds?: number) => void;
  onResetHistory?: () => void;
  onEvaluateFinishedGames?: () => void;
  isEvaluating?: boolean;
  onResetFilters?: () => void;
  totalUnfilteredCount?: number;
  theme?: 'dark' | 'light';
  currency?: Currency;
}

interface GroupedMatchAudit {
  groupKey: string;
  gameId: string;
  match: string;
  gameDate: string;
  finalScore: string;
  items: BetAuditLog[];
  winsCount: number;
  lossesCount: number;
  pendingCount: number;
  netPnL: number;
}

export const HistoricalAuditModal: React.FC<HistoricalAuditModalProps> = ({
  logs,
  telegramHistory = [], 
  marketPerformance,
  clvSummary,
  onSettleBet,
  onResetHistory,
  onEvaluateFinishedGames,
  isEvaluating = false,
  onResetFilters,
  totalUnfilteredCount = 0,
  theme = 'dark',
  currency = 'USD'
}) => {
  const isDark = theme === 'dark';
  const [activeTab, setActiveTab] = useState<'LOGS' | 'PERFORMANCE' | 'CLV'>('LOGS');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'WIN' | 'LOSS' | 'PENDING'>('ALL');
  const [showConfirmReset, setShowConfirmReset] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const [visibleCount, setVisibleCount] = useState(10); 

  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      if (filterStatus === 'ALL') return true;
      return log.resultStatus === filterStatus;
    });
  }, [logs, filterStatus]);

  const recentTelegramAlerts = useMemo(() => {
    if (!telegramHistory || telegramHistory.length === 0) return [];
    return [...telegramHistory]
      .sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime())
      .slice(0, 20);
  }, [telegramHistory]);

  // 👇 CÁLCULO ESTADÍSTICO PARA TELEGRAM (Solo Aciertos y Fallos)
  const telegramStats = useMemo(() => {
    let wins = 0;
    let losses = 0;
    let pending = 0;

    recentTelegramAlerts.forEach(alert => {
      if (alert.status === 'ganado') wins++;
      else if (alert.status === 'perdido') losses++;
      else pending++;
    });

    const settled = wins + losses;
    const winRate = settled > 0 ? ((wins / settled) * 100).toFixed(1) : '0.0';

    return { wins, losses, pending, winRate };
  }, [recentTelegramAlerts]);

  const groupedMatches: GroupedMatchAudit[] = useMemo(() => {
    const map = new Map<string, GroupedMatchAudit>();
    for (const log of filteredLogs) {
      const key = `${log.gameId || log.match}-${log.gameDate}`;
      let group = map.get(key);
      if (!group) {
        const rawScore = log.actualScore ? log.actualScore.split('(')[0].trim() : 'Finalizado';
        group = {
          groupKey: key,
          gameId: log.gameId,
          match: log.match,
          gameDate: log.gameDate,
          finalScore: rawScore,
          items: [],
          winsCount: 0,
          lossesCount: 0,
          pendingCount: 0,
          netPnL: 0
        };
        map.set(key, group);
      }
      group.items.push(log);
      if (log.resultStatus === 'WIN') group.winsCount += 1;
      else if (log.resultStatus === 'LOSS') group.lossesCount += 1;
      else group.pendingCount += 1;
      group.netPnL = Number((group.netPnL + (log.pnl || 0)).toFixed(2));
    }
    return Array.from(map.values());
  }, [filteredLogs]);

  const handleLoadMore = () => {
    setVisibleCount(prev => prev + 10);
  };

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [key]: prev[key] === undefined ? false : !prev[key]
    }));
  };

  const isGroupExpanded = (key: string, index: number) => {
    if (expandedGroups[key] !== undefined) return expandedGroups[key];
    return index === 0; 
  };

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
    <div className={`w-full rounded-2xl border shadow-sm overflow-hidden flex flex-col transition-colors ${
      isDark
        ? 'border-zinc-800 bg-zinc-900/90 text-zinc-100'
        : 'border-slate-200 bg-white text-slate-900'
    }`}>
      {/* Header */}
      <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-6 sm:py-4 transition-colors ${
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
                Historial de Partidos Finalizados & Auditoría Cuantitativa
              </h2>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                isDark ? 'bg-zinc-800 border-zinc-700 text-zinc-300' : 'bg-slate-200 border-slate-300 text-slate-700 font-bold'
              }`}>
                Moneda: {currency}
              </span>
            </div>
            <p className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
              Partidos finalizados agrupados por encuentro con desplegable de mercados evaluados (Acertado / Fallado), P&L y CLV
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {onResetHistory && (
            <button
              onClick={() => setShowConfirmReset(true)}
              className="flex items-center space-x-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-500/20 transition cursor-pointer"
              title="Restablecer historial a cero"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Restablecer Historial</span>
              <span className="sm:hidden">Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Confirmation Banner for Reset History */}
      {showConfirmReset && (
        <div className="border-b border-rose-500/40 bg-rose-500/15 p-3 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <div className="flex items-center space-x-2 text-xs font-medium text-rose-600 dark:text-rose-300">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />
            <span>
              ¿Confirmas restablecer todo el historial? Se borrarán los registros y las métricas volverán a 0%.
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
          className={`py-1.5 border-b-2 transition cursor-pointer ${
            activeTab === 'LOGS'
              ? 'border-blue-500 text-blue-500 font-bold'
              : isDark ? 'border-transparent text-zinc-400 hover:text-zinc-200' : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Partidos Finalizados ({groupedMatches.length} partidos • {filteredLogs.length} mercados)
        </button>
        <button
          onClick={() => setActiveTab('PERFORMANCE')}
          className={`py-1.5 border-b-2 transition cursor-pointer ${
            activeTab === 'PERFORMANCE'
              ? 'border-emerald-500 text-emerald-500 font-bold'
              : isDark ? 'border-transparent text-zinc-400 hover:text-zinc-200' : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Acierto por Mercado ({overallWinRate}%)
        </button>
        <button
          onClick={() => setActiveTab('CLV')}
          className={`py-1.5 border-b-2 transition cursor-pointer ${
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
            
            {/* SECCIÓN RENDIMIENTO DE ALERTAS DE TELEGRAM */}
            {recentTelegramAlerts.length > 0 && (
              <div className={`rounded-xl border-2 p-4 mb-2 shadow-sm ${
                isDark ? 'border-purple-500/40 bg-purple-500/5' : 'border-purple-400 bg-purple-50'
              }`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                  <div className="flex items-center space-x-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-purple-500/20 text-purple-500 border border-purple-500/30">
                      <Send className="h-4 w-4" />
                    </div>
                    <h3 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      📱 Rendimiento de Alertas de Telegram
                    </h3>
                  </div>
                  
                  {/* 👇 PORCENTAJE Y RÉCORD (SIN DINERO) 👇 */}
                  <div className="flex items-center space-x-2 font-mono text-xs bg-purple-500/10 px-3 py-1.5 rounded-lg border border-purple-500/20">
                    <Target className="h-3.5 w-3.5 text-purple-500" />
                    <span className={`font-bold ${Number(telegramStats.winRate) >= 50 ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {telegramStats.winRate}% Acierto
                    </span>
                    <span className="text-purple-500/50">|</span>
                    <span className="text-zinc-400 text-[11px]">{telegramStats.wins}A - {telegramStats.losses}F</span>
                  </div>
                </div>
                
                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {recentTelegramAlerts.map((alert) => (
                    <div key={alert.id} className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-lg border text-xs ${
                      isDark ? 'bg-zinc-900/60 border-zinc-800' : 'bg-white border-slate-200'
                    }`}>
                      <div className="flex-1 min-w-0">
                        <div className={`font-bold truncate ${isDark ? 'text-zinc-200' : 'text-slate-800'}`}>
                          {alert.matchName}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                          <span className="text-[11px] text-zinc-500 truncate">{alert.selectionName}</span>
                          <span className="text-[10px] font-mono text-cyan-500">@{alert.odds.toFixed(2)}</span>
                          {alert.actualScore && (
                            <span className={`text-[10px] font-mono ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                              • {alert.actualScore.replace(/\s+vs\s+[^)]+/gi, '').replace(/,\s*L[ií]nea:\s*[^)]+/gi, '').trim()}
                            </span>
                          )}
                        </div>
                      </div>
                      
                      <div className="flex items-center space-x-3 shrink-0">
                        {alert.status === 'ganado' && (
                          <span className="flex items-center space-x-1 text-emerald-500 font-bold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                            <CheckCircle2 className="h-3 w-3" /> <span>GANADO</span>
                          </span>
                        )}
                        {alert.status === 'perdido' && (
                          <span className="flex items-center space-x-1 text-rose-500 font-bold bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20">
                            <XCircle className="h-3 w-3" /> <span>PERDIDO</span>
                          </span>
                        )}
                        {alert.status === 'pendiente' && (
                          <span className="flex items-center space-x-1 text-amber-500 font-bold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                            <span>PENDIENTE</span>
                          </span>
                        )}

                        {alert.status !== 'pendiente' && alert.pnl !== undefined && (
                          <span className={`font-mono font-bold w-16 text-right ${alert.pnl >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                            {alert.pnl >= 0 ? '+' : ''}{formatCurrency(alert.pnl, currency)}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Quick Summary Pill & Status Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-1.5 text-xs">
                <span className={isDark ? 'text-zinc-400' : 'text-slate-500'}>Filtrar resultado:</span>
                {(['ALL', 'WIN', 'LOSS'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => {
                      setFilterStatus(st);
                      setVisibleCount(10); 
                    }}
                    className={`rounded px-2.5 py-1 font-semibold text-xs transition cursor-pointer ${
                      filterStatus === st
                        ? 'bg-blue-600 text-white'
                        : isDark
                        ? 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                        : 'bg-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'ALL' ? 'Todos' : st === 'WIN' ? 'Acertados' : 'Fallados'}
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

            {/* Grouped Match Cards with Collapsible Market Results */}
            {groupedMatches.length === 0 ? (
              <div className={`p-10 text-center rounded-xl border ${
                isDark ? 'border-zinc-800 bg-zinc-950/40 text-zinc-400' : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}>
                <History className="mx-auto h-8 w-8 text-zinc-500 mb-2 opacity-60" />
                <p className="text-sm font-semibold">
                  {totalUnfilteredCount > 0
                    ? 'Ningún mercado del historial coincide con los filtros globales actuales'
                    : 'No hay partidos finalizados registrados en el historial'}
                </p>
                <p className="text-xs text-zinc-500 mt-1 mb-3">
                  {totalUnfilteredCount > 0
                    ? 'Ajusta o restablece los filtros globales para ver todos los mercados liquidados.'
                    : 'El modelo cuantitativo evalúa automáticamente todos los mercados una vez finalizan los partidos.'}
                </p>
                {totalUnfilteredCount > 0 && onResetFilters && (
                  <button
                    onClick={onResetFilters}
                    className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400 transition cursor-pointer"
                  >
                    Restablecer Filtros Globales
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {groupedMatches.slice(0, visibleCount).map((group, idx) => {
                  const expanded = isGroupExpanded(group.groupKey, idx);
                  const totalMarkets = group.items.length;
                  const winRateGroup =
                    group.winsCount + group.lossesCount > 0
                      ? Math.round((group.winsCount / (group.winsCount + group.lossesCount)) * 100)
                      : 0;

                  return (
                    <div
                      key={group.groupKey}
                      className={`rounded-xl border overflow-hidden transition-colors ${
                        isDark
                          ? 'border-zinc-800 bg-zinc-950/60'
                          : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      {/* Match Header Card (Click to toggle dropdown of markets) */}
                      <div
                        onClick={() => toggleGroup(group.groupKey)}
                        className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 cursor-pointer select-none transition-colors ${
                          isDark
                            ? 'bg-zinc-900/90 hover:bg-zinc-800/80'
                            : 'bg-white hover:bg-slate-100/80'
                        }`}
                      >
                        <div className="flex items-center space-x-3">
                          <span className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 font-mono text-xs font-bold text-emerald-400">
                            FINAL
                          </span>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`text-sm font-extrabold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {group.match}
                              </span>
                              <span className="text-xs font-mono text-cyan-400 font-bold">
                                ({group.finalScore})
                              </span>
                            </div>
                            <span className="text-[11px] font-mono text-zinc-500">
                              Fecha: {group.gameDate} • {totalMarkets} {totalMarkets === 1 ? 'mercado cumplido' : 'mercados cumplidos'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center space-x-3 font-mono text-xs">
                          <div className="flex items-center space-x-1.5">
                            <span className="inline-flex items-center rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-400 border border-emerald-500/30">
                              ✓ {group.winsCount} Acertados
                            </span>
                            <span className="inline-flex items-center rounded bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-400 border border-rose-500/30">
                              ✕ {group.lossesCount} Fallados
                            </span>
                            <span className="hidden sm:inline text-[11px] text-zinc-400">
                              ({winRateGroup}%)
                            </span>
                          </div>

                          <span
                            className={`font-bold ${
                              group.netPnL >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {group.netPnL >= 0 ? '+' : ''}
                            {formatCurrency(group.netPnL, currency, { showCode: false })}
                          </span>

                          <div
                            className={`flex items-center space-x-1 rounded-lg border px-2 py-1 text-[11px] font-sans font-semibold ${
                              isDark
                                ? 'border-zinc-700 bg-zinc-800 text-zinc-300'
                                : 'border-slate-300 bg-slate-100 text-slate-700'
                            }`}
                          >
                            <span>{expanded ? 'Ocultar' : 'Desplegar'}</span>
                            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          </div>
                        </div>
                      </div>

                      {/* Dropdown Content: Table of Markets for this Match */}
                      {expanded && (
                        <div className={`border-t overflow-x-auto ${isDark ? 'border-zinc-800' : 'border-slate-200'}`}>
                          <table className="w-full text-left text-xs">
                            <thead className={`uppercase tracking-wider text-[10px] font-semibold ${
                              isDark ? 'bg-zinc-950 text-zinc-400' : 'bg-slate-100 text-slate-600'
                            }`}>
                              <tr>
                                <th className="py-2 px-3">Mercado / Selección</th>
                                <th className="py-2 px-3">Detalle Verificado</th>
                                <th className="py-2 px-3 text-right">Cuota Entrada</th>
                                <th className="py-2 px-3 text-right">Cuota Cierre</th>
                                <th className="py-2 px-3 text-right">Edge / CLV</th>
                                <th className="py-2 px-3 text-right">Stake / PnL</th>
                                <th className="py-2 px-3 text-center">Resultado</th>
                              </tr>
                            </thead>
                            <tbody className={`divide-y font-medium ${
                              isDark ? 'divide-zinc-800/70 text-zinc-300' : 'divide-slate-200 text-slate-700'
                            }`}>
                              {group.items.map((log) => (
                                <tr
                                  key={log.id}
                                  className={`transition-colors ${
                                    isDark ? 'hover:bg-zinc-900/50' : 'hover:bg-white'
                                  }`}
                                >
                                  <td className="py-2.5 px-3">
                                    <div className={isDark ? 'text-zinc-100 font-bold' : 'text-slate-900 font-bold'}>
                                      {log.selection}
                                    </div>
                                    <span className="text-[10px] text-zinc-500 font-mono">{log.marketLabel}</span>
                                  </td>
                                  <td className="py-2.5 px-3 text-[11px] font-mono text-zinc-400">
                                    {log.actualScore || 'Marcador oficial'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono font-bold">
                                    {log.bookOdds.toFixed(2)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono text-zinc-400">
                                    {log.closingOdds ? log.closingOdds.toFixed(2) : '-'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono">
                                    <div className="text-emerald-500 font-bold">
                                      {log.edge >= 0 ? `+${log.edge}%` : `${log.edge}%`}
                                    </div>
                                    {log.clvPct !== undefined && log.clvPct !== 0 && (
                                      <span className="text-[10px] text-amber-500">
                                        CLV: {log.clvPct > 0 ? `+${log.clvPct}%` : `${log.clvPct}%`}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono">
                                    <div className="font-semibold">
                                      {formatCurrency(log.actualStake, currency, { showCode: false })}
                                    </div>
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
                                        <span>ACERTADO</span>
                                      </span>
                                    ) : log.resultStatus === 'LOSS' ? (
                                      <span className="inline-flex items-center space-x-1 rounded bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-500 border border-rose-500/30">
                                        <XCircle className="h-3 w-3" />
                                        <span>FALLADO</span>
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center space-x-1 rounded bg-zinc-500/20 px-2 py-0.5 text-[11px] font-bold text-zinc-400 border border-zinc-500/30">
                                        <span>AUTO-EVALUACIÓN</span>
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}

                {visibleCount < groupedMatches.length && (
                  <div className="pt-4 pb-2 flex justify-center">
                    <button
                      onClick={handleLoadMore}
                      className={`flex items-center space-x-2 rounded-xl px-6 py-2.5 text-sm font-bold transition-all shadow-md ${
                        isDark 
                          ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700 border border-zinc-700' 
                          : 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-300'
                      }`}
                    >
                      <ChevronsDown className="h-4 w-4" />
                      <span>Cargar más partidos ({groupedMatches.length - visibleCount} restantes)</span>
                    </button>
                  </div>
                )}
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
                        {stats.bets} evaluadas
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
                El <strong>Closing Line Value</strong> compara la cuota de la predicción con la cuota final de cierre antes del salto inicial.
                Superar consistentemente la línea de cierre (CLV positivo) demuestra ventaja matemática real a largo plazo.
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
                    {clvSummary.totalTracked} mercados
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
