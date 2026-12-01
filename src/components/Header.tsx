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
  CheckCircle2,
  LayoutDashboard,
  Trophy,
  Flame,
  Bell,
  Zap // 👈 NUEVO ICONO PARA LOS CRÉDITOS
} from 'lucide-react';
import { AppUser } from '../lib/uptash.ts';
import { BankrollState } from '../types/index.ts';
import { Currency } from '../utils/currency.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface HeaderProps {
  activeSource: 'ESPN' | 'FALLBACK';
  isRefreshing: boolean;
  onRefresh: () => void;
  lastUpdated: string;
  bankroll: BankrollState | null;
  activeView: 'MAIN' | 'TOP_5' | 'TOP_MARKETS' | 'HISTORY';
  onChangeView: (view: 'MAIN' | 'TOP_5' | 'TOP_MARKETS' | 'HISTORY') => void;
  gamesCount: number;
  liveGamesCount: number;
  picksCount: number;
  auditLogsCount: number;
  onOpenBacktest: () => void;
  onOpenSettings: () => void;
  onOpenNotifications?: () => void;
  onOpenCloud: () => void;
  cloudUser: AppUser | null;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  currency: Currency;
  onToggleCurrency: () => void;
  showLiveOnly?: boolean;
  onToggleLiveOnly?: () => void;
  oddsApiCredits?: { remaining: string | null; used: string | null } | null; // 👈 NUEVA PROP
}

export const Header: React.FC<HeaderProps> = ({
  activeSource,
  isRefreshing,
  onRefresh,
  lastUpdated,
  activeView,
  onChangeView,
  gamesCount,
  liveGamesCount,
  picksCount,
  auditLogsCount,
  onOpenBacktest,
  onOpenSettings,
  onOpenNotifications,
  onOpenCloud,
  cloudUser,
  theme,
  onToggleTheme,
  currency,
  onToggleCurrency,
  showLiveOnly = false,
  onToggleLiveOnly,
  oddsApiCredits // 👈 NUEVA PROP
}) => {
  const isDark = theme === 'dark';

  const formattedTime = lastUpdated
    ? new Date(lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '';

  return (
    <header
      className={`sticky top-0 z-40 border-b backdrop-blur-md transition-colors ${
        isDark
          ? 'border-zinc-800/80 bg-zinc-950/95 text-white'
          : 'border-slate-200/90 bg-white/95 text-slate-900 shadow-sm'
      }`}
    >
      <div className="mx-auto max-w-7xl px-2.5 py-2 sm:px-6 sm:py-2.5 flex flex-col gap-2">
        {/* Top Row: Brand + Live Real-Time Status + Quick Controls (Refresh, Install, Currency, Theme) */}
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
                Detección cuantitativa de valor & Kelly • Tiempo real
              </span>
            </div>
          </div>

          {/* Right Quick Actions: Live Indicator + API Credits + Refresh + PWA Install + Currency + Theme */}
          <div className="flex items-center space-x-1.5 sm:space-x-2">
            
            {/* 👇 NUEVO BADGE DE CRÉDITOS ODDS API 👇 */}
            {oddsApiCredits && oddsApiCredits.remaining && (
              <div
                className={`hidden md:flex items-center space-x-1 rounded-full px-2 py-0.5 text-[10px] sm:text-[11px] font-mono font-medium border ${
                  Number(oddsApiCredits.remaining) < 50
                    ? isDark ? 'border-rose-500/40 bg-rose-950/40 text-rose-300' : 'border-rose-500/30 bg-rose-50 text-rose-700'
                    : isDark ? 'border-amber-500/30 bg-amber-950/40 text-amber-300' : 'border-amber-500/30 bg-amber-50 text-amber-700'
                }`}
                title={`Peticiones restantes en The Odds API este mes: ${oddsApiCredits.remaining}. Usadas: ${oddsApiCredits.used}`}
              >
                <Zap className={`h-3 w-3 shrink-0 ${Number(oddsApiCredits.remaining) < 50 ? 'text-rose-500' : 'text-amber-500'}`} />
                <span>Odds: {oddsApiCredits.remaining}</span>
              </div>
            )}
            {/* 👆 FIN DEL BADGE DE CRÉDITOS 👆 */}

            <button
              type="button"
              onClick={() => {
                if (activeView !== 'MAIN') onChangeView('MAIN');
                if (onToggleLiveOnly) onToggleLiveOnly();
              }}
              className={`flex items-center space-x-1.5 rounded-full px-2.5 py-1 text-[10px] sm:text-[11px] font-bold border transition cursor-pointer ${
                showLiveOnly
                  ? 'border-rose-500 bg-rose-600 text-white shadow-sm'
                  : liveGamesCount > 0
                  ? 'border-rose-500/40 bg-rose-950/50 text-rose-300 hover:bg-rose-900/60'
                  : isDark
                  ? 'border-zinc-700 bg-zinc-800/70 text-zinc-400 hover:bg-zinc-800'
                  : 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
              title="Desplegar vista de partidos En Directo con probabilidades y Edges recalculados en tiempo real"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  showLiveOnly
                    ? 'bg-white'
                    : liveGamesCount > 0
                    ? 'bg-rose-500 animate-ping'
                    : isDark
                    ? 'bg-zinc-500'
                    : 'bg-slate-400'
                }`}
              ></span>
              <span>{liveGamesCount > 0 ? `${liveGamesCount} EN DIRECTO` : '0 EN DIRECTO'}</span>
            </button>

            {activeSource === 'ESPN' ? (
              <div
                className={`flex items-center space-x-1.5 rounded-full px-2 py-0.5 text-[10px] sm:text-[11px] font-medium border ${
                  isDark
                    ? 'border-emerald-500/30 bg-emerald-950/40 text-emerald-300'
                    : 'border-emerald-500/30 bg-emerald-50 text-emerald-700'
                }`}
                title={formattedTime ? `Última actualización: ${formattedTime}` : 'Conectado a ESPN en tiempo real'}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>ESPN Vivo</span>
                {formattedTime && (
                  <span className="hidden lg:inline font-mono text-[9px] opacity-75">
                    ({formattedTime})
                  </span>
                )}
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
              title="Actualizar marcadores y cuotas en tiempo real"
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

            {/* Currency Toggle (USD / COP) */}
            <button
              onClick={onToggleCurrency}
              className={`flex items-center justify-center rounded-lg border px-2 py-1.5 text-[11px] sm:text-xs font-mono font-bold transition shrink-0 cursor-pointer ${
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
        {oddsApiCredits?.remaining && (
          <div className="flex justify-end md:hidden">
            <div
              className={`flex items-center space-x-1 rounded-full px-2 py-0.5 text-[10px] font-mono font-medium border ${
                Number(oddsApiCredits.remaining) < 50
                  ? isDark ? 'border-rose-500/40 bg-rose-950/40 text-rose-300' : 'border-rose-500/30 bg-rose-50 text-rose-700'
                  : isDark ? 'border-amber-500/30 bg-amber-950/40 text-amber-300' : 'border-amber-500/30 bg-amber-50 text-amber-700'
              }`}
              title={`Peticiones restantes en The Odds API este mes: ${oddsApiCredits.remaining}. Usadas: ${oddsApiCredits.used}`}
            >
              <Zap className={`h-3 w-3 shrink-0 ${Number(oddsApiCredits.remaining) < 50 ? 'text-rose-500' : 'text-amber-500'}`} />
              <span>Odds: {oddsApiCredits.remaining}</span>
            </div>
          </div>
        )}

        {/* Second Row: All Navigation Tabs (Principal, Top 5, Top Mercados, Historial) + Utility Buttons in ONE Top Bar */}
        <div
          className={`flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar pt-1.5 border-t ${
            isDark ? 'border-zinc-800/70' : 'border-slate-200/80'
          }`}
        >
          {/* Main Navigation Tabs */}
          <div className="flex items-center space-x-1 sm:space-x-1.5 shrink-0">
            <button
              onClick={() => onChangeView('MAIN')}
              className={`flex items-center space-x-1.5 rounded-lg px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                activeView === 'MAIN'
                  ? 'bg-emerald-600 text-white font-bold shadow-sm'
                  : isDark
                  ? 'bg-zinc-900 text-zinc-300 hover:text-white border border-zinc-800'
                  : 'bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-200'
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
              <span>Principal</span>
              <span className="hidden md:inline text-[10px] opacity-85 font-mono">
                ({gamesCount} Partidos • {picksCount} Picks)
              </span>
            </button>

            <button
              onClick={() => onChangeView('TOP_5')}
              className={`flex items-center space-x-1.5 rounded-lg px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                activeView === 'TOP_5'
                  ? 'bg-emerald-600 text-white font-bold shadow-sm'
                  : isDark
                  ? 'bg-zinc-900 text-zinc-300 hover:text-white border border-zinc-800'
                  : 'bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-200'
              }`}
              title="Top 5 mejores propuestas del día"
            >
              <Flame className="h-3.5 w-3.5 shrink-0" />
              <span>Top 5</span>
            </button>

            <button
              onClick={() => onChangeView('TOP_MARKETS')}
              className={`flex items-center space-x-1.5 rounded-lg px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                activeView === 'TOP_MARKETS'
                  ? 'bg-emerald-600 text-white font-bold shadow-sm'
                  : isDark
                  ? 'bg-zinc-900 text-zinc-300 hover:text-white border border-zinc-800'
                  : 'bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-200'
              }`}
            >
              <Trophy className="h-3.5 w-3.5 shrink-0" />
              <span>Top Mercados</span>
            </button>

            <button
              onClick={() => onChangeView('HISTORY')}
              className={`flex items-center space-x-1.5 rounded-lg px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                activeView === 'HISTORY'
                  ? 'bg-emerald-600 text-white font-bold shadow-sm'
                  : isDark
                  ? 'bg-zinc-900 text-zinc-300 hover:text-white border border-zinc-800'
                  : 'bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-200'
              }`}
            >
              <History className="h-3.5 w-3.5 shrink-0" />
              <span>Historial ({auditLogsCount})</span>
            </button>
          </div>

          {/* Right Tools in Top Bar: Ajustes, Backtest, Nube */}
          <div className="flex items-center space-x-1 sm:space-x-1.5 shrink-0">
            {onOpenNotifications && (
              <button
                onClick={onOpenNotifications}
                className={`flex items-center justify-center space-x-1 rounded-lg border px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold transition shrink-0 cursor-pointer ${
                  isDark
                    ? 'border-emerald-500/40 bg-zinc-900 text-emerald-400 hover:bg-zinc-800'
                    : 'border-emerald-500/50 bg-emerald-50/50 text-emerald-800 hover:bg-emerald-100/50'
                }`}
                title="Configurar Notificaciones y Horarios en la Nube"
              >
                <Bell className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                <span>Alertas</span>
              </button>
            )}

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

            <button
              onClick={onOpenCloud}
              className={`flex items-center justify-center space-x-1 rounded-lg border px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold transition shrink-0 cursor-pointer ${
                cloudUser
                  ? isDark
                    ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-400'
                    : 'border-emerald-500/60 bg-emerald-50 text-emerald-800'
                  : isDark
                  ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  : 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
              }`}
              title={cloudUser ? `Conectado en Uptash: ${cloudUser.email}` : 'Sincronizar cuenta en Uptash Redis'}
            >
              <Cloud className={`h-3.5 w-3.5 shrink-0 ${cloudUser ? 'text-emerald-500' : 'text-cyan-400'}`} />
              <span className="max-w-[85px] truncate">
                {cloudUser ? cloudUser.email?.split('@')[0] : 'Uptash'}
              </span>
              {cloudUser && <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
