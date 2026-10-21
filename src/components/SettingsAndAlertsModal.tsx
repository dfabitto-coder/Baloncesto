import React, { useState } from 'react';
import {
  SlidersHorizontal,
  X,
  DollarSign,
  Coins,
  ShieldCheck,
  RotateCcw,
  CheckCircle2,
  TrendingUp,
  AlertTriangle
} from 'lucide-react';
import { BankrollState } from '../types/index.ts';
import { Currency, COP_PER_USD, formatCurrency, convertAmount, convertBackToUSD } from '../utils/currency.ts';

interface SettingsAndAlertsModalProps {
  bankroll: BankrollState | null;
  onUpdateBankroll: (initial: number, isPaperTrading: boolean) => void;
  onResetBankroll: () => void;
  onResetAuditHistory?: () => void;
  onClose: () => void;
  theme?: 'dark' | 'light';
  currency: Currency;
  onChangeCurrency: (c: Currency) => void;
}

export const SettingsAndAlertsModal: React.FC<SettingsAndAlertsModalProps> = ({
  bankroll,
  onUpdateBankroll,
  onResetBankroll,
  onResetAuditHistory,
  onClose,
  theme = 'dark',
  currency,
  onChangeCurrency
}) => {
  const isDark = theme === 'dark';
  const initialInUSD = bankroll?.initialBankroll || 1000;
  
  // Show input according to current currency
  const [initialInput, setInitialInput] = useState<number>(() => {
    return convertAmount(initialInUSD, currency);
  });
  const [showConfirmResetHistory, setShowConfirmResetHistory] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // When currency changes, update the input display
  const handleCurrencySelect = (newCurrency: Currency) => {
    if (newCurrency === currency) return;
    onChangeCurrency(newCurrency);
    // Convert the current input
    const inUSD = convertBackToUSD(initialInput, currency);
    setInitialInput(convertAmount(inUSD, newCurrency));
  };

  const handleSaveBankroll = (e: React.FormEvent) => {
    e.preventDefault();
    const usdAmount = convertBackToUSD(Number(initialInput) || (currency === 'COP' ? 4000000 : 1000), currency);
    onUpdateBankroll(usdAmount, false);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 backdrop-blur-sm animate-in fade-in duration-150">
      <div className={`w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[94vh] transition-colors ${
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
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-500 border border-emerald-500/30">
              <SlidersHorizontal className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold">
                Ajustes & Moneda
              </h2>
              <p className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                Cambio de divisa (COP / USD), gestión de Bankroll y reinicio de historial
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar configuración"
            className={`rounded-lg p-1.5 transition ${
              isDark ? 'text-zinc-400 hover:bg-zinc-800 hover:text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-4 sm:space-y-6">
          {/* 1. SELECCIÓN DE MONEDA (COP / USD) - REQUERIMIENTO EXPLÍCITO */}
          <div className={`rounded-xl border p-4 transition-colors ${
            isDark ? 'border-zinc-800 bg-zinc-950/70' : 'border-slate-200 bg-slate-50'
          }`}>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-500 flex items-center space-x-1.5">
                <Coins className="h-4 w-4" />
                <span>Moneda de la Aplicación</span>
              </h3>
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                isDark ? 'bg-zinc-900 border-zinc-700 text-cyan-400' : 'bg-white border-slate-300 text-cyan-700 font-bold'
              }`}>
                Actual: {currency}
              </span>
            </div>

            <p className={`text-xs mb-3 leading-relaxed ${isDark ? 'text-zinc-300' : 'text-slate-600'}`}>
              Selecciona tu moneda de preferencia. El cambio se aplica inmediatamente a <strong>toda la aplicación</strong>:
              al <strong>pasado</strong> (historial de auditoría y P&L acumulado), al <strong>presente</strong> (saldo de cartera y apuestas actuales) y al <strong>futuro</strong> (dimensionamiento Kelly sugerido).
            </p>

            {/* Currency Choice Buttons */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleCurrencySelect('COP')}
                className={`p-3 rounded-xl border text-left transition select-none flex flex-col justify-between ${
                  currency === 'COP'
                    ? 'border-emerald-500 bg-emerald-500/15 ring-2 ring-emerald-500/50 shadow-md'
                    : isDark
                    ? 'border-zinc-800 bg-zinc-900 hover:border-zinc-700'
                    : 'border-slate-300 bg-white hover:border-slate-400'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-extrabold text-sm sm:text-base text-emerald-500 font-mono">
                    COP ($)
                  </span>
                  {currency === 'COP' && (
                    <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
                  )}
                </div>
                <span className={`text-xs font-semibold ${isDark ? 'text-zinc-200' : 'text-slate-800'}`}>
                  Peso Colombiano
                </span>
                <span className={`text-[10px] font-mono mt-1 ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                  Tasa: 1 USD = 4.000 COP
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleCurrencySelect('USD')}
                className={`p-3 rounded-xl border text-left transition select-none flex flex-col justify-between ${
                  currency === 'USD'
                    ? 'border-emerald-500 bg-emerald-500/15 ring-2 ring-emerald-500/50 shadow-md'
                    : isDark
                    ? 'border-zinc-800 bg-zinc-900 hover:border-zinc-700'
                    : 'border-slate-300 bg-white hover:border-slate-400'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-extrabold text-sm sm:text-base text-emerald-500 font-mono">
                    USD ($)
                  </span>
                  {currency === 'USD' && (
                    <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
                  )}
                </div>
                <span className={`text-xs font-semibold ${isDark ? 'text-zinc-200' : 'text-slate-800'}`}>
                  Dólar Estadounidense
                </span>
                <span className={`text-[10px] font-mono mt-1 ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                  Moneda base internacional
                </span>
              </button>
            </div>
          </div>

          {/* 2. Bankroll Management */}
          <form onSubmit={handleSaveBankroll} className={`rounded-xl border p-4 space-y-4 transition-colors ${
            isDark ? 'border-zinc-800 bg-zinc-950/70' : 'border-slate-200 bg-slate-50'
          }`}>
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-500 flex items-center space-x-1.5">
              <DollarSign className="h-4 w-4" />
              <span>Gestión de Bankroll ({currency})</span>
            </h3>

            <div className="text-xs">
              <div>
                <label className={`block mb-1 font-semibold ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                  Bankroll Inicial ({currency}):
                </label>
                <input
                  type="number"
                  step={currency === 'COP' ? '100000' : '50'}
                  min={currency === 'COP' ? '400000' : '100'}
                  max={currency === 'COP' ? '1000000000' : '1000000'}
                  value={initialInput}
                  onChange={(e) => setInitialInput(parseFloat(e.target.value) || 0)}
                  className={`w-full rounded-lg border px-3 py-2 font-mono text-sm font-bold focus:outline-none focus:border-emerald-500 ${
                    isDark
                      ? 'border-zinc-700 bg-zinc-800 text-white'
                      : 'border-slate-300 bg-white text-slate-900'
                  }`}
                />
                <span className={`text-[10px] block mt-1 font-mono ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                  {currency === 'COP'
                    ? `Equivalente: $${(initialInput / COP_PER_USD).toFixed(0)} USD`
                    : `Equivalente: $${(initialInput * COP_PER_USD).toLocaleString('es-CO')} COP`}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={onResetBankroll}
                className="flex items-center space-x-1 text-xs text-amber-500 hover:underline font-semibold"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reiniciar Saldo al Inicial</span>
              </button>

              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400 shadow-md transition"
              >
                {savedSuccess ? '¡Guardado!' : 'Guardar Bankroll'}
              </button>
            </div>
          </form>

          {/* 3. RESTABLECER HISTORIAL DE APUESTAS - REQUERIMIENTO EXPLÍCITO */}
          {onResetAuditHistory && (
            <div className={`rounded-xl border p-4 space-y-3 transition-colors ${
              isDark ? 'border-rose-900/40 bg-rose-950/20' : 'border-rose-200 bg-rose-50/50'
            }`}>
              <div className="flex items-center space-x-2 text-rose-500 font-bold text-xs">
                <RotateCcw className="h-4 w-4" />
                <span>Restablecer Historial Completo</span>
              </div>

              <p className={`text-xs ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                Borra todas las apuestas archivadas, liquidadas y pendientes, y reinicia el ROI, P&L acumulado y estadísticas históricas a cero.
              </p>

              {showConfirmResetHistory ? (
                <div className="flex items-center space-x-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onResetAuditHistory();
                      setShowConfirmResetHistory(false);
                    }}
                    className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-500 shadow-sm"
                  >
                    Confirmar: Borrar Todo el Historial
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowConfirmResetHistory(false)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      isDark ? 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700' : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                    }`}
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowConfirmResetHistory(true)}
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-500 hover:bg-rose-500/20 transition flex items-center space-x-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Restablecer Historial de Apuestas</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={`border-t px-4 sm:px-6 py-3 flex justify-end transition-colors ${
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
