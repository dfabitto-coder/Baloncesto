import React, { useState } from 'react';
import {
  Cloud,
  X,
  Mail,
  Lock,
  UserCheck,
  CheckCircle2,
  RefreshCw,
  LogOut,
  Shield,
  Database,
  ArrowRight,
  Sliders,
  DollarSign,
  AlertCircle,
  Sparkles
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  auth,
  loginOrCreateWithEmail,
  loginWithGoogle,
  logoutFirebase,
  saveUserSettingsToCloud,
  getUserSettingsFromCloud,
  saveUserCalibrationToCloud,
  getUserCalibrationFromCloud,
  getUserBetsFromCloud,
  saveUserBetToCloud,
  CloudUserSettings,
  AppUser
} from '../lib/firebase.ts';
import { BankrollState, BetAuditLog, ModelCalibrationState } from '../types/index.ts';
import { Currency } from '../utils/currency.ts';

interface FirebaseAuthModalProps {
  currentUser: User | AppUser | null;
  onUserChanged: (user: User | AppUser | null) => void;
  onClose: () => void;
  theme: 'dark' | 'light';
  currency: Currency;
  onChangeCurrency: (c: Currency) => void;
  bankroll: BankrollState | null;
  onUpdateBankroll: (initial: number, isPaperTrading: boolean) => void;
  modelState: ModelCalibrationState | null;
  onUpdateModelState: (state: ModelCalibrationState) => void;
  auditLogs: BetAuditLog[];
  onUpdateAuditLogs: (logs: BetAuditLog[]) => void;
  onShowToast: (msg: string) => void;
}

export const FirebaseAuthModal: React.FC<FirebaseAuthModalProps> = ({
  currentUser,
  onUserChanged,
  onClose,
  theme,
  currency,
  onChangeCurrency,
  bankroll,
  onUpdateBankroll,
  modelState,
  onUpdateModelState,
  auditLogs,
  onUpdateAuditLogs,
  onShowToast
}) => {
  const isDark = theme === 'dark';
  const [emailInput, setEmailInput] = useState(currentUser?.email || 'd.fabitto@gmail.com');
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim() || !emailInput.includes('@')) {
      setErrorMessage('Por favor ingresa un correo electrónico válido (ej. tu_correo@hotmail.com o gmail.com).');
      return;
    }
    setErrorMessage(null);
    setIsLoading(true);
    setStatusMessage(`Conectando ${emailInput.trim()} con Firebase...`);
    try {
      const user = await loginOrCreateWithEmail(emailInput.trim());
      onUserChanged(user);
      setStatusMessage(`¡Conectado exitosamente en Firebase: ${user.email || emailInput}!`);
      onShowToast(`Sesión activa en Firebase: ${user.email || emailInput}`);

      // Auto-load data if available in cloud
      await handleRestoreFromCloud(user.uid);
    } catch (err: any) {
      console.error('Firebase Auth error:', err);
      setErrorMessage(err?.message || 'Error al conectar el correo con Firebase.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setErrorMessage(null);
    setIsLoading(true);
    setStatusMessage('Iniciando sesión con Google...');
    try {
      const user = await loginWithGoogle(emailInput.trim());
      onUserChanged(user);
      setStatusMessage(`¡Conectado exitosamente con Google: ${user.email}!`);
      onShowToast(`Sesión activa en Firebase: ${user.email}`);
      await handleRestoreFromCloud(user.uid);
    } catch (err: any) {
      console.error('Google Auth error:', err);
      setErrorMessage('No se pudo completar el inicio de sesión con Google: ' + (err.message || 'Ventana cancelada'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logoutFirebase();
      onUserChanged(null);
      setStatusMessage('Has cerrado sesión en Firebase.');
      onShowToast('Sesión de Firebase cerrada.');
    } catch (e) {
      console.error(e);
    }
  };

  // Save current app configurations, bankroll and model calibration into Firestore
  const handleSaveToCloud = async () => {
    if (!currentUser) {
      setErrorMessage('Debes iniciar sesión con tu correo primero para guardar en la nube.');
      return;
    }
    setIsSyncing(true);
    setErrorMessage(null);
    try {
      // 1. Settings (currency, theme, bankroll)
      const cloudSettings: CloudUserSettings = {
        currency,
        theme,
        initialBankroll: bankroll?.initialBankroll || 1000,
        isPaperTrading: false,
        updatedAt: new Date().toISOString()
      };
      await saveUserSettingsToCloud(currentUser.uid, cloudSettings);

      // 2. Model Calibration
      if (modelState) {
        await saveUserCalibrationToCloud(currentUser.uid, modelState);
      }

      // 3. User Bets (batch upload top 15 recent bets)
      for (const bet of auditLogs.slice(0, 15)) {
        await saveUserBetToCloud(currentUser.uid, bet);
      }

      setStatusMessage('¡Configuraciones, modelo y apuestas guardados en Firebase Firestore!');
      onShowToast('Datos sincronizados en Firebase Firestore.');
    } catch (err: any) {
      console.error('Error saving to cloud:', err);
      setErrorMessage('Error al guardar datos en Firestore: ' + (err.message || 'Desconocido'));
    } finally {
      setIsSyncing(false);
    }
  };

  // Restore user configurations and model calibration from Firestore
  const handleRestoreFromCloud = async (targetUid?: string) => {
    const uid = targetUid || currentUser?.uid;
    if (!uid) return;

    setIsSyncing(true);
    try {
      // 1. Retrieve settings
      const settings = await getUserSettingsFromCloud(uid);
      if (settings) {
        if (settings.currency && settings.currency !== currency) {
          onChangeCurrency(settings.currency);
        }
        if (settings.initialBankroll) {
          onUpdateBankroll(settings.initialBankroll, false);
        }
      }

      // 2. Retrieve calibration
      const calibration = await getUserCalibrationFromCloud(uid);
      if (calibration) {
        onUpdateModelState(calibration);
      }

      // 3. Retrieve user bets
      const bets = await getUserBetsFromCloud(uid);
      if (bets && bets.length > 0) {
        onUpdateAuditLogs(bets);
      }

      setStatusMessage('¡Datos del usuario recuperados desde Firebase Firestore!');
      onShowToast('Datos de usuario cargados desde Firebase.');
    } catch (err: any) {
      console.error('Error restoring from cloud:', err);
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 backdrop-blur-sm animate-in fade-in duration-150">
      <div className={`w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[92vh] transition-colors ${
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
              <Cloud className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold">
                Base de Datos Firebase (Firestore)
              </h2>
              <p className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                Guarda tus configuraciones, saldo, historial y modelo según tu correo
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar modal de Firebase"
            className={`rounded-lg p-1.5 transition ${
              isDark ? 'text-zinc-400 hover:bg-zinc-800 hover:text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5">
          {/* Active User Card or Login Form */}
          {currentUser ? (
            <div className={`rounded-xl border p-4 space-y-3 transition ${
              isDark ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-emerald-500/40 bg-emerald-50'
            }`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 text-zinc-950 font-bold text-xs uppercase shadow">
                    {(currentUser.email || 'U')[0]}
                  </div>
                  <div>
                    <div className="flex items-center space-x-1.5">
                      <span className="font-bold text-xs sm:text-sm">
                        {currentUser.email || 'Usuario conectado'}
                      </span>
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    </div>
                    <span className="text-[10px] text-zinc-400 font-mono">
                      UID: {currentUser.uid.substring(0, 14)}...
                    </span>
                  </div>
                </div>

                <button
                  onClick={handleLogout}
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-500 hover:bg-rose-500/20 transition flex items-center space-x-1"
                >
                  <LogOut className="h-3 w-3" />
                  <span>Salir</span>
                </button>
              </div>

              {/* Cloud Sync Actions */}
              <div className="pt-2 border-t border-emerald-500/20 grid grid-cols-2 gap-2">
                <button
                  onClick={handleSaveToCloud}
                  disabled={isSyncing}
                  className="rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs py-2 px-3 shadow transition flex items-center justify-center space-x-1.5 disabled:opacity-50"
                >
                  {isSyncing ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Database className="h-3.5 w-3.5" />
                  )}
                  <span>Guardar en Nube</span>
                </button>

                <button
                  onClick={() => handleRestoreFromCloud()}
                  disabled={isSyncing}
                  className={`rounded-lg border py-2 px-3 text-xs font-semibold transition flex items-center justify-center space-x-1.5 ${
                    isDark
                      ? 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>Cargar de Nube</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Universal Email Connection Card (Supports Any Email Provider) */}
              <form onSubmit={handleEmailAuth} className={`rounded-xl border p-4 sm:p-5 space-y-4 transition ${
                isDark ? 'border-zinc-800 bg-zinc-950/80' : 'border-slate-200 bg-slate-50'
              }`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-emerald-500">
                    <Mail className="h-4 w-4" />
                    <span>Conectar con Cualquier Correo</span>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                    isDark ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    Universal
                  </span>
                </div>

                <p className={`text-xs ${isDark ? 'text-zinc-300' : 'text-slate-600'}`}>
                  Ingresa <strong>cualquier correo</strong> (Hotmail, Gmail, Outlook, Yahoo, correo corporativo o personal). Tu saldo, apuestas y configuraciones quedarán respaldados de forma permanente en Firebase Firestore.
                </p>

                <div>
                  <label className={`block mb-1.5 text-xs font-semibold ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                    Tu Correo Electrónico:
                  </label>
                  <div className="relative">
                    <input
                      type="email"
                      required
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="ej. tu_correo@hotmail.com o d.fabitto@gmail.com"
                      className={`w-full rounded-xl border px-3.5 py-2.5 pl-9 text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 transition ${
                        isDark
                          ? 'border-zinc-700 bg-zinc-900 text-white placeholder-zinc-500'
                          : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400'
                      }`}
                    />
                    <Mail className="absolute left-3 top-3 h-4 w-4 text-zinc-400" />
                  </div>
                </div>

                {/* Quick domain helper chips */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className={`text-[10px] font-medium mr-1 ${isDark ? 'text-zinc-500' : 'text-slate-400'}`}>Dominios:</span>
                  {['@gmail.com', '@hotmail.com', '@outlook.com', '@yahoo.com'].map((domain) => (
                    <button
                      key={domain}
                      type="button"
                      onClick={() => {
                        const base = emailInput.includes('@') ? emailInput.split('@')[0] : (emailInput || 'usuario');
                        setEmailInput(`${base}${domain}`);
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono border transition ${
                        isDark
                          ? 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-emerald-400 hover:border-emerald-500/40'
                          : 'border-slate-200 bg-white text-slate-600 hover:text-emerald-700 hover:border-emerald-300'
                      }`}
                    >
                      {domain}
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs sm:text-sm py-2.5 sm:py-3 px-4 shadow-lg shadow-emerald-500/10 transition flex items-center justify-center space-x-2 disabled:opacity-50"
                >
                  {isLoading ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <Cloud className="h-4 w-4" />
                  )}
                  <span>
                    {isLoading ? 'Conectando con Firebase...' : `Vincular ${emailInput.trim() || 'Correo'} con Firebase`}
                  </span>
                </button>
              </form>

              {/* Alternative Google Sign-in */}
              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-zinc-700/50"></div>
                <span className={`flex-shrink mx-3 text-[10px] font-bold uppercase tracking-wider ${
                  isDark ? 'text-zinc-500' : 'text-slate-400'
                }`}>
                  O si prefieres acceso con Google
                </span>
                <div className="flex-grow border-t border-zinc-700/50"></div>
              </div>

              <div className={`rounded-xl border p-3.5 text-center transition ${
                isDark ? 'border-zinc-800 bg-zinc-900/50' : 'border-slate-200 bg-white'
              }`}>
                <button
                  type="button"
                  onClick={handleGoogleAuth}
                  disabled={isLoading}
                  className={`w-full rounded-xl border font-bold text-xs py-2.5 px-4 transition flex items-center justify-center space-x-2.5 shadow-sm ${
                    isDark
                      ? 'border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-white'
                      : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-800'
                  } disabled:opacity-50`}
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span>Continuar con Google</span>
                </button>
              </div>
            </div>
          )}

          {/* Feedback messages */}
          {statusMessage && (
            <div className={`p-3 rounded-lg border text-xs flex items-center space-x-2 animate-in fade-in ${
              isDark ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-emerald-300 bg-emerald-50 text-emerald-800'
            }`}>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className={`p-3 rounded-lg border text-xs flex items-center space-x-2 animate-in fade-in ${
              isDark ? 'border-rose-500/30 bg-rose-500/10 text-rose-300' : 'border-rose-300 bg-rose-50 text-rose-800'
            }`}>
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* What gets saved in Firestore */}
          <div className={`rounded-xl border p-4 space-y-2.5 transition text-xs ${
            isDark ? 'border-zinc-800 bg-zinc-950/40 text-zinc-400' : 'border-slate-200 bg-slate-50 text-slate-600'
          }`}>
            <span className={`font-semibold uppercase tracking-wider text-[10px] block ${
              isDark ? 'text-zinc-300' : 'text-slate-700'
            }`}>
              Datos sincronizados para cada usuario:
            </span>
            <ul className="space-y-1.5 list-disc list-inside">
              <li>
                <strong>Configuraciones:</strong> Moneda activa ({currency}), modo de interfaz ({theme}) y bankroll inicial.
              </li>
              <li>
                <strong>Modelo Personalizado:</strong> Pesos de Platt Scaling calculados, Brier Score y tasa de acierto.
              </li>
              <li>
                <strong>Historial de Apuestas:</strong> Registro de apuestas auditadas, P&L acumulado y Closing Line Value (CLV).
              </li>
            </ul>
          </div>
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
