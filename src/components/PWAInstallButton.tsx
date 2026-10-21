import React, { useState } from 'react';
import { Download, Smartphone, Share, PlusSquare, MoreVertical, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  theme?: 'dark' | 'light';
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  theme = 'dark',
  compact = false
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const isDark = theme === 'dark';

  // Hide when already running as an installed standalone app
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        onClick={handleClick}
        className={`flex items-center space-x-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer shrink-0 ${
          isDark
            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25'
            : 'border-emerald-500/60 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
        }`}
        title="Instalar aplicación y crear acceso directo en tu celular"
      >
        <Download className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
        <span>{compact ? 'Instalar' : 'Instalar App'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div
            className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl ${
              isDark
                ? 'border-zinc-700 bg-zinc-900 text-zinc-100'
                : 'border-slate-200 bg-white text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between border-b pb-3 mb-4 border-zinc-800">
              <div className="flex items-center space-x-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  <Smartphone className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold">Instalar en tu Celular (Acceso Directo)</h3>
                  <p className="text-[11px] text-zinc-400">Modo App Completa (PWA) desde Vercel</p>
                </div>
              </div>
              <button
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {isIOS ? (
                <div className={`rounded-xl border p-3.5 space-y-2.5 ${isDark ? 'border-zinc-800 bg-zinc-950/70' : 'border-slate-200 bg-slate-50'}`}>
                  <div className="font-bold text-emerald-400 flex items-center space-x-1.5">
                    <span>📱 En iPhone / iPad (Safari):</span>
                  </div>
                  <ol className="space-y-2 list-decimal list-inside text-zinc-300 dark:text-zinc-300">
                    <li className="flex items-center gap-1.5">
                      <span>1. Toca el botón <strong>Compartir</strong></span>
                      <Share className="h-4 w-4 text-blue-400 inline shrink-0" />
                      <span>en la barra inferior de Safari.</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <span>2. Desliza hacia abajo y selecciona <strong>"Agregar a pantalla de inicio"</strong></span>
                      <PlusSquare className="h-4 w-4 text-emerald-400 inline shrink-0" />
                    </li>
                    <li>
                      3. Toca <strong>"Agregar"</strong> arriba a la derecha y aparecerá el ícono de <strong>baloncesto</strong> en tu celular.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className={`rounded-xl border p-3.5 space-y-2.5 ${isDark ? 'border-zinc-800 bg-zinc-950/70' : 'border-slate-200 bg-slate-50'}`}>
                  <div className="font-bold text-emerald-400 flex items-center space-x-1.5">
                    <span>🤖 En Android (Chrome / Edge / Samsung Browser):</span>
                  </div>
                  <ol className="space-y-2 text-zinc-300">
                    <li className="flex items-center gap-1.5">
                      <span>1. Toca el menú de 3 puntos</span>
                      <MoreVertical className="h-4 w-4 text-emerald-400 inline shrink-0" />
                      <span>arriba a la derecha en tu navegador.</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <span>2. Selecciona <strong>"Instalar aplicación"</strong> o <strong>"Agregar a la pantalla principal"</strong>.</span>
                    </li>
                    <li>
                      3. Confirma en <strong>Instalar</strong> y tendrás el acceso directo como aplicación nativa en tu celular.
                    </li>
                  </ol>
                </div>
              )}
            </div>

            <button
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-bold text-white transition cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};
