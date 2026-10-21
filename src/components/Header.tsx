import React from 'react';
import {
  RefreshCw,
  Activity,
  History,
  SlidersHorizontal,
  AlertTriangle,
  Sun,
  Moon,
  Cloud,
  CheckCircle2
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AppUser } from '../lib/firebase.ts';
import { BankrollState } from '../types/index.ts';
import { Currency } from '../utils/currency.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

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

  return (
    <header
      className={`sticky top-0 z-40 border-b backdrop-blur-md transition-colors ${
        isDark
          ? 'border-zinc-800/80 bg-zinc-950/95 text-white'
          : 'border-slate-200/90 bg-white/95 text-slate-900 shadow-sm'
      }`}
    >
      <div className="mx-auto max-w-7xl px-2.5 py-2 sm:px-6 sm:py-2.5 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        {/* Top Row on Mobile / Left+Center on Desktop: Brand + Live Status + Refresh + Install App */}
        <div className="flex items-center justify-between gap-2">
          {/* Brand */}
          <div className="flex items-center space-x-2 shrink-0">
            <div className="flex flex-col">
              <div className="flex items-center space-x-1.5">
                <span
                  className={`text-lg sm:text-xl font-extrabold tracking-tight lowercase ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  baloncesto
                </span>
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wide text-emerald-500 border border-emerald-500/30">
                  +EV NBA
                </span>
              </div>
              <span className="text-[10px] text-zinc-400 hidden sm:inline">
                Detección cuantitativa de valor & Kelly
              </span>
            </div>
          </div>

          {/* Live Status + Refresh + PWA Install */}
          <div className="flex items-center space-x-1.5 sm:space-x-2">
            {activeSource === 'ESPN' ? (
              <div
                className={`flex items-center space-x-1.5 rounded-full px-2 py-0.5 text-[10px] sm:text-[11px] font-medium border ${
                  isDark
                    ? 'border-emerald-500/30 bg-emerald-950/40 text-emerald-300'
                    : 'border-emerald-500/30 bg-emerald-50 text-emerald-700'
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>ESPN Vivo</span>
              </div>
            ) : (
              <div
                className={`flex items-center space-x-1 rounded-full px-2 py-0.5 text-[10px] sm:text-[11px] font-medium border ${
                  isDark
                    ? 'border-amber-500/40 bg-amber-950/40 text-amber-300'
                    : 'border-amber-500/30 bg-amber-50 text-amber-700'
                }`}
              >
                <AlertTriangle className="h-3 w-3 text-amber-500" />
                <span>Respaldo</span>
              </div>
            )}

            <button
              onClick={onRefresh}
              disabled={isRefreshing}
              title="Actualizar partidos y cuotas en tiempo real"
              className={`flex items-center space-x-1 rounded-lg border px-2 py-1.5 text-xs transition disabled:opacity-50 cursor-pointer ${
                isDark
                  ? 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                  : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-emerald-500' : ''}`} />
              <span className="hidden sm:inline font-medium">Refrescar</span>
            </button>

            {/* PWA Install / Shortcut Button */}
            <PWAInstallButton theme={theme} compact />
          </div>
        </div>

        {/* Second Row on Mobile / Right Action Toolbar on Desktop: All Controls Clearly Visible on Mobile */}
        <div className="flex items-center justify-between sm:justify-end gap-1.5 overflow-x-auto no-scrollbar pt-1 md:pt-0 border-t md:border-t-0 border-zinc-800/60">
          {/* Ajustes / Bankroll Button (Always visible with label on mobile & desktop) */}
          <button
            onClick={onOpenSettings}
            className={`flex items-center justify-center space-x-1 rounded-lg border px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold transition shrink-0 cursor-pointer ${
              isDark
                ? 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                : 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
            }`}
            title="Configuración de Bankroll, Moneda y Alertas"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
            <span>Ajustes</span>
          </button>

          {/* Backtest Button (Now visible on mobile too!) */}
          <button
            onClick={onOpenBacktest}
            className={`flex items-center justify-center space-x-1 rounded-lg border px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold transition shrink-0 cursor-pointer ${
              isDark
                ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            title="Simulador de Backtesting Histórico"
          >
            <Activity className="h-3.5 w-3.5 text-amber-500 shrink-0" />
            <span>Backtest</span>
          </button>

          {/* Historial Button */}
          <button
            onClick={onOpenAudit}
            className={`flex items-center justify-center space-x-1 rounded-lg border px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold transition shrink-0 cursor-pointer ${
              isDark
                ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            title="Ir a la pestaña de Historial y Auditoría"
          >
            <History className="h-3.5 w-3.5 text-blue-500 shrink-0" />
            <span>Historial</span>
          </button>

          {/* Firebase Cloud Sync Button */}
          <button
            onClick={onOpenFirebase}
            className={`flex items-center justify-center space-x-1 rounded-lg border px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold transition shrink-0 cursor-pointer ${
              firebaseUser
                ? isDark
                  ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-400'
                  : 'border-emerald-500/60 bg-emerald-50 text-emerald-800'
                : isDark
                ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                : 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
            }`}
            title={firebaseUser ? `Conectado en Firebase: ${firebaseUser.email}` : 'Sincronizar cuenta en Firebase'}
          >
            <Cloud className={`h-3.5 w-3.5 shrink-0 ${firebaseUser ? 'text-emerald-500' : 'text-cyan-400'}`} />
            <span className="max-w-[75px] truncate">
              {firebaseUser ? firebaseUser.email?.split('@')[0] : 'Nube'}
            </span>
            {firebaseUser && <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />}
          </button>

          {/* Currency Toggle (USD / COP) */}
          <button
            onClick={onToggleCurrency}
            className={`flex items-center justify-center space-x-1 rounded-lg border px-2 py-1.5 text-[11px] sm:text-xs font-mono font-bold transition shrink-0 cursor-pointer ${
              currency === 'COP'
                ? isDark
                  ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-400'
                  : 'border-emerald-500/50 bg-emerald-50 text-emerald-800'
                : isDark
                ? 'border-zinc-800 bg-zinc-900 text-cyan-400'
                : 'border-slate-300 bg-slate-100 text-cyan-700'
            }`}
            title={`Moneda activa: ${currency}. Toca para cambiar USD/COP`}
          >
            <span>{currency}</span>
          </button>

          {/* Theme Toggle */}
          <button
            onClick={onToggleTheme}
            className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg border transition shrink-0 cursor-pointer ${
              isDark
                ? 'border-zinc-800 bg-zinc-900 text-amber-300 hover:bg-zinc-800'
                : 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
            }`}
            title={isDark ? 'Cambiar a Modo Claro' : 'Cambiar a Modo Oscuro'}
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </header>
  );
};
