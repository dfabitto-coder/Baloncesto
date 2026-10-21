import React from 'react';
import {
  RefreshCw,
  ShieldCheck,
  Activity,
  History,
  SlidersHorizontal,
  Cpu,
  AlertTriangle,
  Sun,
  Moon,
  Cloud,
  Brain,
  CheckCircle2
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AppUser } from '../lib/firebase.ts';
import { BankrollState } from '../types/index.ts';
import { Currency } from '../utils/currency.ts';

interface HeaderProps {
  activeSource: 'ESPN' | 'FALLBACK';
  isRefreshing: boolean;
  onRefresh: () => void;
  lastUpdated: string;
  bankroll: BankrollState | null;
  onOpenAudit: () => void;
  onOpenBacktest: () => void;
  onOpenSettings: () => void;
  onOpenFirebase: () => void;
  firebaseUser: User | AppUser | null;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  currency: Currency;
  onToggleCurrency: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeSource,
  isRefreshing,
  onRefresh,
  lastUpdated,
  bankroll,
  onOpenAudit,
  onOpenBacktest,
  onOpenSettings,
  onOpenFirebase,
  firebaseUser,
  theme,
  onToggleTheme,
  currency,
  onToggleCurrency
}) => {
  const isDark = theme === 'dark';
  const formattedTime = lastUpdated
    ? new Date(lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '--:--';

  return (
    <header className={`sticky top-0 z-40 border-b backdrop-blur-md transition-colors ${
      isDark
        ? 'border-zinc-800/80 bg-zinc-950/90 text-white'
        : 'border-slate-200/90 bg-white/95 text-slate-900 shadow-sm'
    }`}>
      <div className="mx-auto flex max-w-7xl items-center justify-between px-3 py-2.5 sm:px-6">
        {/* Brand: "baloncesto" (lowercase, no logo) */}
        <div className="flex items-center space-x-2">
          <div className="flex flex-col">
            <div className="flex items-center space-x-2">
              <span className={`text-xl font-extrabold tracking-tight lowercase ${
                isDark ? 'text-white' : 'text-slate-900'
              }`}>
                baloncesto
              </span>
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.2 font-mono text-[9px] font-bold tracking-wide text-emerald-500 border border-emerald-500/30">
                +EV NBA
              </span>
            </div>
            <span className="text-[10px] text-zinc-400 dark:text-zinc-500 hidden sm:inline">
              Detección cuantitativa de valor & Kelly
            </span>
          </div>
        </div>

        {/* Center: Live Source Status */}
        <div className="flex items-center space-x-2">
          {activeSource === 'ESPN' ? (
            <div className={`flex items-center space-x-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
              isDark
                ? 'border-emerald-500/30 bg-emerald-950/40 text-emerald-300'
                : 'border-emerald-500/30 bg-emerald-50 text-emerald-700'
            }`}>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span className="hidden xs:inline">ESPN en vivo</span>
              <span className="xs:hidden">ESPN</span>
            </div>
          ) : (
            <div className={`flex items-center space-x-1 rounded-full px-2 py-0.5 text-[11px] font-medium border ${
              isDark
                ? 'border-amber-500/40 bg-amber-950/40 text-amber-300'
                : 'border-amber-500/30 bg-amber-50 text-amber-700'
            }`}>
              <AlertTriangle className="h-3 w-3 text-amber-500" />
              <span>Respaldo</span>
            </div>
          )}

          {/* Refresh Button */}
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            title="Refrescar partidos"
            className={`flex items-center space-x-1 rounded-lg border p-1.5 sm:px-2.5 sm:py-1 text-xs transition disabled:opacity-50 ${
              isDark
                ? 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-emerald-500' : ''}`} />
            <span className="hidden md:inline font-medium">Refrescar</span>
          </button>
        </div>

        {/* Right Action buttons */}
        <div className="flex items-center space-x-1.5 sm:space-x-2">
          {/* Currency Toggle (USD / COP) */}
          <button
            onClick={onToggleCurrency}
            className={`flex items-center space-x-1 rounded-lg border px-2 py-1 text-xs font-mono font-bold transition ${
              currency === 'COP'
                ? isDark
                  ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-400 hover:bg-emerald-900/40'
                  : 'border-emerald-500/50 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                : isDark
                  ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  : 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
            }`}
            title={`Moneda activa: ${currency}. Clic para alternar entre USD y COP.`}
            aria-label="Alternar moneda entre USD y COP"
          >
            <span className="text-[10px] text-zinc-400 dark:text-zinc-500 font-normal">Divisa:</span>
            <span className={currency === 'COP' ? 'text-emerald-500 font-extrabold' : 'text-cyan-500 font-extrabold'}>
              {currency}
            </span>
          </button>

          {/* Light / Dark Mode Toggle */}
          <button
            onClick={onToggleTheme}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
              isDark
                ? 'border-zinc-800 bg-zinc-900 text-amber-300 hover:bg-zinc-800'
                : 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
            }`}
            title={isDark ? 'Cambiar a Modo Claro' : 'Cambiar a Modo Oscuro'}
            aria-label="Alternar tema claro y oscuro"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {/* Firebase Cloud Sync button */}
          <button
            onClick={onOpenFirebase}
            className={`flex items-center space-x-1.5 rounded-lg border px-2 sm:px-2.5 py-1 text-xs font-semibold transition ${
              firebaseUser
                ? isDark
                  ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-400'
                  : 'border-emerald-500/60 bg-emerald-50 text-emerald-800'
                : isDark
                  ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  : 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
            }`}
            title={firebaseUser ? `Conectado en Firebase: ${firebaseUser.email}` : 'Vincular correo con Firebase Firestore'}
          >
            <Cloud className={`h-3.5 w-3.5 ${firebaseUser ? 'text-emerald-500' : 'text-zinc-400'}`} />
            {firebaseUser ? (
              <span className="hidden md:inline max-w-[110px] truncate font-mono text-[11px]">
                {firebaseUser.email?.split('@')[0]}
              </span>
            ) : (
              <span className="hidden md:inline">Firebase</span>
            )}
            {firebaseUser && <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />}
          </button>

          {/* Backtesting button */}
          <button
            onClick={onOpenBacktest}
            className={`hidden lg:flex items-center space-x-1 rounded-lg border px-2.5 py-1 text-xs transition ${
              isDark
                ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            title="Simulador de Backtesting"
          >
            <Activity className="h-3.5 w-3.5 text-amber-500" />
            <span>Backtest</span>
          </button>

          {/* Audit & History button */}
          <button
            onClick={onOpenAudit}
            className={`flex items-center space-x-1 rounded-lg border p-1.5 sm:px-2.5 sm:py-1 text-xs transition ${
              isDark
                ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            title="Historial de Apuestas & Auditoría"
          >
            <History className="h-3.5 w-3.5 text-blue-500" />
            <span className="hidden sm:inline">Historial</span>
          </button>

          {/* Settings button */}
          <button
            onClick={onOpenSettings}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border p-1.5 transition ${
              isDark
                ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            title="Configuración de Bankroll y Alertas"
            aria-label="Abrir configuración"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
