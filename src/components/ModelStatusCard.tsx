import React, { useState } from 'react';
import {
  Cpu,
  RefreshCw,
  CheckCircle2,
  TrendingUp,
  AlertTriangle,
  X
} from 'lucide-react';
import { ModelCalibrationState } from '../types/index.ts';

interface ModelStatusCardProps {
  modelState: ModelCalibrationState | null;
  onRecalibrate: () => Promise<void>;
  onClose?: () => void;
  isModal?: boolean;
  theme?: 'dark' | 'light';
}

export const ModelStatusCard: React.FC<ModelStatusCardProps> = ({
  modelState,
  onRecalibrate,
  onClose,
  isModal = false,
  theme = 'dark'
}) => {
  const isDark = theme === 'dark';
  const [recalibrating, setRecalibrating] = useState(false);
  const [successMsg, setSuccessMsg] = useState(false);

  const handleRecalibrateClick = async () => {
    setRecalibrating(true);
    try {
      await onRecalibrate();
      setSuccessMsg(true);
      setTimeout(() => setSuccessMsg(false), 3000);
    } finally {
      setRecalibrating(false);
    }
  };

  const content = (
    <div className={`rounded-2xl border p-5 shadow-2xl space-y-4 transition-colors ${
      isDark
        ? 'border-zinc-800 bg-zinc-900/95 text-zinc-100'
        : 'border-slate-200 bg-white text-slate-900 shadow-2xl'
    }`}>
      {/* Header */}
      <div className={`flex items-center justify-between border-b pb-3.5 transition-colors ${
        isDark ? 'border-zinc-800' : 'border-slate-200'
      }`}>
        <div className="flex items-center space-x-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-500/20 text-purple-500 border border-purple-500/30">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <h3 className={`text-sm sm:text-base font-bold flex items-center space-x-2 ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}>
              <span>Estado del Modelo & Calibración</span>
              <span className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold border ${
                isDark ? 'bg-purple-500/20 text-purple-300 border-purple-500/30' : 'bg-purple-100 text-purple-800 border-purple-300'
              }`}>
                {modelState?.version || 'v3.0-CollectingEvidence'}
              </span>
            </h3>
            <p className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
              Comparación continua Modelo vs Mercado (se calibra al alcanzar 200 resultados liquidados)
            </p>
          </div>
        </div>

        {isModal && onClose && (
          <button
            onClick={onClose}
            aria-label="Cerrar modal"
            className={`rounded-lg p-1.5 transition ${
              isDark ? 'text-zinc-400 hover:text-white hover:bg-zinc-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Metric Badges */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
        <div className={`rounded-xl p-3 border transition-colors ${
          isDark ? 'bg-zinc-950/80 border-zinc-800' : 'bg-slate-50 border-slate-200 shadow-sm'
        }`}>
          <span className={`text-[10px] block uppercase font-sans font-bold ${isDark ? 'text-zinc-500' : 'text-slate-500'}`}>
            Brier Modelo / Mercado
          </span>
          <span className="text-lg font-extrabold text-purple-500 dark:text-purple-400">
            {modelState?.brierScore ?? '0.000'}
          </span>
          <span className={`text-[10px] block ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
            {typeof modelState?.marketBrierScore === 'number'
              ? `Mkt: ${modelState.marketBrierScore.toFixed(4)} (${(modelState.brierDiffVsMarket ?? 0) > 0 ? '+' : ''}${(modelState.brierDiffVsMarket ?? 0).toFixed(4)})`
              : `Err. Calibración: ${modelState?.calibrationErrorPct ?? '0.0'}%`}
          </span>
        </div>

        <div className={`rounded-xl p-3 border transition-colors ${
          isDark ? 'bg-zinc-950/80 border-zinc-800' : 'bg-slate-50 border-slate-200 shadow-sm'
        }`}>
          <span className={`text-[10px] block uppercase font-sans font-bold ${isDark ? 'text-zinc-500' : 'text-slate-500'}`}>
            Acierto Global
          </span>
          <span className="text-lg font-extrabold text-cyan-500 dark:text-cyan-400">
            {modelState?.overallAccuracyPct ?? '0.0'}%
          </span>
          <span className={`text-[10px] block ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
            Muestra: {modelState?.sampleSize ?? 0} partidos
          </span>
        </div>

        <div className={`rounded-xl p-3 border transition-colors ${
          isDark ? 'bg-zinc-950/80 border-zinc-800' : 'bg-slate-50 border-slate-200 shadow-sm'
        }`}>
          <span className={`text-[10px] block uppercase font-sans font-bold ${isDark ? 'text-zinc-500' : 'text-slate-500'}`}>
            Mezcla vs Mercado
          </span>
          <span className={`text-sm font-extrabold ${isDark ? 'text-white' : 'text-slate-900'}`}>
            Peso: {typeof modelState?.marketBlendWeight === 'number' ? `${Math.round(modelState.marketBlendWeight * 100)}%` : 'Sin calibrar'}
          </span>
          <span className={`text-[10px] block ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
            {(modelState?.sampleSize ?? 0) >= 200 ? `Interc: ${modelState?.plattIntercept ?? '0.000'}` : `${modelState?.sampleSize ?? 0}/200 muestras`}
          </span>
        </div>

        <div className={`rounded-xl p-3 border transition-colors ${
          isDark ? 'bg-zinc-950/80 border-zinc-800' : 'bg-slate-50 border-slate-200 shadow-sm'
        }`}>
          <span className={`text-[10px] block uppercase font-sans font-bold ${isDark ? 'text-zinc-500' : 'text-slate-500'}`}>
            Última Calibración
          </span>
          <span className={`text-xs font-bold block truncate ${isDark ? 'text-zinc-300' : 'text-slate-800'}`}>
            {modelState?.lastCalibratedAt
              ? new Date(modelState.lastCalibratedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : 'Hoy'}
          </span>
          <span className="text-[10px] text-emerald-500 font-semibold block">
            Auto-ajuste diario activo
          </span>
        </div>
      </div>

      {/* Historical Accuracy Progression */}
      {modelState?.historyPoints && modelState.historyPoints.length > 0 && (
        <div className={`rounded-xl p-3.5 border transition-colors ${
          isDark ? 'bg-zinc-950/60 border-zinc-800' : 'bg-slate-50 border-slate-200'
        }`}>
          <div className={`text-xs mb-2 font-bold ${isDark ? 'text-zinc-400' : 'text-slate-700'}`}>
            Evolución de Precisión y Brier Score (Últimas Jornadas):
          </div>
          <div className="flex items-center justify-between space-x-2 text-xs font-mono">
            {modelState.historyPoints.map((pt, i) => (
              <div
                key={i}
                className={`flex-1 rounded-lg p-2 text-center border transition-colors ${
                  isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200 shadow-sm'
                }`}
              >
                <span className={`text-[10px] block ${isDark ? 'text-zinc-500' : 'text-slate-500'}`}>
                  {pt.date.split('-').slice(1).join('/')}
                </span>
                <span className="text-xs font-bold text-cyan-500 block">{pt.accuracy}%</span>
                <span className="text-[10px] text-purple-500 dark:text-purple-400 block font-semibold">
                  BS: {pt.brierScore}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recalibrate Trigger Button */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-2">
        <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
          Reajusta pesos y sesgos sistemáticos contra el historial reciente de resultados reales.
        </p>

        <button
          onClick={handleRecalibrateClick}
          disabled={recalibrating}
          className="flex items-center space-x-2 rounded-lg bg-purple-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-purple-500 disabled:opacity-50 shadow-md shadow-purple-600/30 shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${recalibrating ? 'animate-spin' : ''}`} />
          <span>{recalibrating ? 'Recalibrando...' : 'Ejecutar Recalibración'}</span>
        </button>
      </div>

      {successMsg && (
        <div className={`rounded-xl border p-2.5 text-xs flex items-center space-x-2 ${
          isDark
            ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
            : 'bg-emerald-50 border-emerald-500/40 text-emerald-800'
        }`}>
          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          <span>¡Modelo recalibrado exitosamente! Nuevos pesos de Platt Scaling aplicados a las probabilidades.</span>
        </div>
      )}
    </div>
  );

  if (isModal) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-in fade-in duration-150">
        <div className="w-full max-w-2xl">{content}</div>
      </div>
    );
  }

  return content;
};
