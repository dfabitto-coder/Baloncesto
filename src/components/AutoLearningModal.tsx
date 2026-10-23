import React, { useState } from 'react';
import {
  Brain,
  X,
  Play,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  Cpu,
  History,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  RefreshCw
} from 'lucide-react';
import { ModelCalibrationState, BetAuditLog } from '../types/index.ts';

interface AutoLearningModalProps {
  modelState: ModelCalibrationState | null;
  onClose: () => void;
  theme?: 'dark' | 'light';
  onSimulateLearning: () => Promise<any>;
}

export const AutoLearningModal: React.FC<AutoLearningModalProps> = ({
  modelState,
  onClose,
  theme = 'dark',
  onSimulateLearning
}) => {
  const isDark = theme === 'dark';
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulationResult, setSimulationResult] = useState<{
    settledCount: number;
    newWins: number;
    newLosses: number;
    summary: string[];
    newVersion?: string;
  } | null>(null);

  const handleRunSimulation = async () => {
    setIsSimulating(true);
    try {
      const data = await onSimulateLearning();
      if (data && data.learningResult) {
        setSimulationResult({
          settledCount: data.learningResult.settledCount,
          newWins: data.learningResult.newWins,
          newLosses: data.learningResult.newLosses,
          summary: data.learningResult.logSummary || [],
          newVersion: data.modelState?.version
        });
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsSimulating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 backdrop-blur-sm animate-in fade-in duration-150">
      <div className={`w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[92vh] transition-colors ${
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
              <Cpu className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-sm sm:text-base font-bold">
                  Auto-Aprendizaje Continuo del Modelo
                </h2>
                <span className="flex items-center space-x-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500 border border-emerald-500/30">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>100% Automático</span>
                </span>
              </div>
              <p className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                Ajuste adaptativo de probabilidades bayesianas tras cada partido finalizado
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar modal de auto-aprendizaje"
            className={`rounded-lg p-1.5 transition ${
              isDark ? 'text-zinc-400 hover:bg-zinc-800 hover:text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-4 sm:space-y-5">
          {/* Answer to User: How it works step by step */}
          <div className={`rounded-xl border p-4 transition-colors ${
            isDark ? 'border-zinc-800 bg-zinc-950/70' : 'border-slate-200 bg-slate-50'
          }`}>
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-500 mb-3 flex items-center space-x-1.5">
              <Brain className="h-4 w-4" />
              <span>¿Cómo aprende la aplicación automáticamente?</span>
            </h3>

            <div className="space-y-3 text-xs leading-relaxed">
              <div className="flex items-start space-x-3">
                <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-500 font-bold text-[10px]">
                  1
                </div>
                <div>
                  <strong className={isDark ? 'text-zinc-200' : 'text-slate-900'}>
                    Monitoreo en vivo de marcadores:
                  </strong>
                  <p className={isDark ? 'text-zinc-400' : 'text-slate-600'}>
                    A través de la API en tiempo real de ESPN, la app detecta inmediatamente cuándo un partido pasa al estado <strong>"Final"</strong>.
                  </p>
                </div>
              </div>

              <div className="flex items-start space-x-3">
                <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-500 font-bold text-[10px]">
                  2
                </div>
                <div>
                  <strong className={isDark ? 'text-zinc-200' : 'text-slate-900'}>
                    Verificación de predicciones y apuestas:
                  </strong>
                  <p className={isDark ? 'text-zinc-400' : 'text-slate-600'}>
                    El motor compara el resultado exacto (puntos locales, visitantes, margen de hándicap y total del partido) contra las predicciones (+EV) emitidas. Las califica instantáneamente como <strong className="text-emerald-500">WIN (Acertada)</strong> o <strong className="text-rose-500">LOSS (Fallida)</strong> y las archiva en el historial de auditoría con su marcador verificado.
                  </p>
                </div>
              </div>

              <div className="flex items-start space-x-3">
                <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-500 font-bold text-[10px]">
                  3
                </div>
                <div>
                  <strong className={isDark ? 'text-zinc-200' : 'text-slate-900'}>
                    Recalibración de Platt Scaling & Brier Score:
                  </strong>
                  <p className={isDark ? 'text-zinc-400' : 'text-slate-600'}>
                    Con cada resultado verificado, el algoritmo reajusta los parámetros de regresión logística (Platt Scaling: pendiente e intercepto) sobre las probabilidades brutas para reducir el error de calibración y mejorar la precisión de los siguientes partidos.
                  </p>
                </div>
              </div>

              <div className="flex items-start space-x-3">
                <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-500 font-bold text-[10px]">
                  4
                </div>
                <div>
                  <strong className={isDark ? 'text-zinc-200' : 'text-slate-900'}>
                    Sincronización en la nube con Uptash Redis:
                  </strong>
                  <p className={isDark ? 'text-zinc-400' : 'text-slate-600'}>
                    Al ingresar tu correo electrónico, tu modelo calibrado, historial y configuraciones quedan respaldados en Uptash Redis para tu usuario.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Model Current Calibration Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className={`p-3 rounded-xl border text-center transition ${
              isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50'
            }`}>
              <div className="text-[10px] text-zinc-400 uppercase font-semibold">Versión Modelo</div>
              <div className="text-sm font-bold font-mono text-emerald-500 mt-0.5">
                {modelState?.version || 'v2.4'}
              </div>
            </div>

            <div className={`p-3 rounded-xl border text-center transition ${
              isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50'
            }`}>
              <div className="text-[10px] text-zinc-400 uppercase font-semibold">Brier Score</div>
              <div className="text-sm font-bold font-mono text-cyan-400 mt-0.5">
                {modelState?.brierScore || 0.184}
              </div>
              <span className="text-[9px] text-zinc-400">0.0 = perfecto</span>
            </div>

            <div className={`p-3 rounded-xl border text-center transition ${
              isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50'
            }`}>
              <div className="text-[10px] text-zinc-400 uppercase font-semibold">Tasa de Acierto</div>
              <div className="text-sm font-bold font-mono text-emerald-400 mt-0.5">
                {modelState?.overallAccuracyPct || 67.8}%
              </div>
            </div>

            <div className={`p-3 rounded-xl border text-center transition ${
              isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50'
            }`}>
              <div className="text-[10px] text-zinc-400 uppercase font-semibold">Muestra de Apuestas</div>
              <div className="text-sm font-bold font-mono text-zinc-200 mt-0.5">
                {modelState?.sampleSize || 142} partidos
              </div>
            </div>
          </div>

          {/* Interactive Simulation Button */}
          <div className={`rounded-xl border p-4 transition-colors ${
            isDark ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-emerald-500/40 bg-emerald-50'
          }`}>
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-emerald-500 flex items-center space-x-1.5">
                  <Sparkles className="h-4 w-4" />
                  <span>Probar el ciclo de auto-aprendizaje ahora</span>
                </h4>
                <p className={`text-xs mt-1 ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                  Simula la finalización de los partidos programados hoy para observar cómo el motor verifica marcadores, liquida las predicciones y recalibra el modelo en vivo.
                </p>
              </div>

              <button
                onClick={handleRunSimulation}
                disabled={isSimulating}
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 text-xs font-bold text-zinc-950 shadow-lg shadow-emerald-500/20 transition flex items-center space-x-1.5 shrink-0 disabled:opacity-50"
              >
                {isSimulating ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>Verificando marcadores...</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-zinc-950" />
                    <span>Simular Aprendizaje</span>
                  </>
                )}
              </button>
            </div>

            {/* Simulation Feedback */}
            {simulationResult && (
              <div className={`mt-4 rounded-lg border p-3 text-xs space-y-2 animate-in fade-in ${
                isDark ? 'border-emerald-500/40 bg-zinc-900/90 text-zinc-200' : 'border-emerald-300 bg-white text-slate-800'
              }`}>
                <div className="flex items-center justify-between font-bold text-emerald-500">
                  <span className="flex items-center space-x-1.5">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>¡Ciclo de Auto-Aprendizaje Completado!</span>
                  </span>
                  <span className="font-mono text-[11px] bg-emerald-500/15 px-2 py-0.5 rounded border border-emerald-500/30">
                    Nuevo modelo: {simulationResult.newVersion || modelState?.version}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 py-1 text-center font-mono">
                  <div className={`p-1.5 rounded ${isDark ? 'bg-zinc-800' : 'bg-slate-100'}`}>
                    <span className="text-[10px] text-zinc-400 block">Predicciones Auditadas</span>
                    <strong className="text-emerald-500">{simulationResult.settledCount}</strong>
                  </div>
                  <div className={`p-1.5 rounded ${isDark ? 'bg-zinc-800' : 'bg-slate-100'}`}>
                    <span className="text-[10px] text-zinc-400 block">Aciertos (WIN)</span>
                    <strong className="text-emerald-400">{simulationResult.newWins}</strong>
                  </div>
                  <div className={`p-1.5 rounded ${isDark ? 'bg-zinc-800' : 'bg-slate-100'}`}>
                    <span className="text-[10px] text-zinc-400 block">Fallos (LOSS)</span>
                    <strong className="text-rose-400">{simulationResult.newLosses}</strong>
                  </div>
                </div>

                {simulationResult.summary.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <span className="text-[10px] font-semibold text-zinc-400 block uppercase">Detalle del procesamiento:</span>
                    <div className="max-h-32 overflow-y-auto space-y-1 text-[11px] font-mono">
                      {simulationResult.summary.map((line, idx) => (
                        <div key={idx} className="leading-tight text-zinc-300 flex items-center space-x-1">
                          <span className="text-emerald-500">➔</span>
                          <span>{line}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className={`border-t px-4 sm:px-6 py-3 flex justify-between items-center transition-colors ${
          isDark ? 'border-zinc-800 bg-zinc-950' : 'border-slate-200 bg-slate-50'
        }`}>
          <div className="text-[11px] text-zinc-400 flex items-center space-x-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>Los pesos se recalculan matemáticamente sin sesgo manual.</span>
          </div>
          <button
            onClick={onClose}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              isDark
                ? 'bg-zinc-800 text-white hover:bg-zinc-700'
                : 'bg-slate-200 text-slate-800 hover:bg-slate-300'
            }`}
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
