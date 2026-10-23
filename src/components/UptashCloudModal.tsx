import React, { useState, useEffect } from 'react';
import {
  Cloud,
  X,
  Mail,
  UserCheck,
  CheckCircle2,
  RefreshCw,
  LogOut,
  Database,
  ArrowRight,
  Sliders,
  DollarSign,
  AlertCircle,
  Key,
  ShieldCheck,
  ExternalLink,
  Users
} from 'lucide-react';
import {
  AppUser,
  getStoredUserSession,
  loginWithEmail,
  clearUserSession,
  getKnownEmails,
  addKnownEmail,
  getUptashStatus,
  saveUptashCredentials,
  saveUserDataToCloud,
  getUserDataFromCloud,
  migrateLocalAndFirebaseDataToUptash,
  CloudUserSettings
} from '../lib/uptash.ts';
import { BankrollState, BetAuditLog, ModelCalibrationState } from '../types/index.ts';
import { Currency } from '../utils/currency.ts';

interface UptashCloudModalProps {
  currentUser: AppUser | null;
  onUserChanged: (user: AppUser | null) => void;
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

export const UptashCloudModal: React.FC<UptashCloudModalProps> = ({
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
  const [activeTab, setActiveTab] = useState<'account' | 'migrate' | 'config'>('account');

  // Account state
  const [emailInput, setEmailInput] = useState(currentUser?.email || 'd.fabitto@gmail.com');
  const [knownEmails, setKnownEmails] = useState<string[]>(() => getKnownEmails());
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Uptash config state
  const [uptashUrl, setUptashUrl] = useState('');
  const [uptashToken, setUptashToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [uptashStatus, setUptashStatus] = useState<{
    configured: boolean;
    connected: boolean;
    latencyMs?: number;
    url?: string;
    usersCount?: number;
    error?: string;
  } | null>(null);
  const [isTestingUptash, setIsTestingUptash] = useState(false);

  // Migration state
  const [isMigrating, setIsMigrating] = useState(false);
  const [migrationResult, setMigrationResult] = useState<{
    success: boolean;
    migratedCount: number;
    emails: string[];
    error?: string;
  } | null>(null);

  // Load status on mount
  useEffect(() => {
    checkStatus();
  }, []);

  const checkStatus = async () => {
    try {
      const status = await getUptashStatus();
      setUptashStatus(status);
    } catch (e) {
      // ignore
    }
  };

  const handleLogin = async (targetEmail: string) => {
    const clean = targetEmail.trim().toLowerCase();
    if (!clean || !clean.includes('@')) {
      setErrorMessage('Ingresa un correo electrónico válido.');
      return;
    }
    setErrorMessage(null);
    setIsLoading(true);
    setStatusMessage(`Cargando cuenta ${clean}...`);
    try {
      const user = await loginWithEmail(clean);
      onUserChanged(user);
      addKnownEmail(clean);
      setKnownEmails(getKnownEmails());

      // Restore data for this email from cloud/local
      const cloudData = await getUserDataFromCloud(clean);
      if (cloudData) {
        if (cloudData.settings?.currency) onChangeCurrency(cloudData.settings.currency);
        if (cloudData.settings?.initialBankroll) {
          onUpdateBankroll(cloudData.settings.initialBankroll, cloudData.settings.isPaperTrading ?? false);
        }
        if (cloudData.calibration) onUpdateModelState(cloudData.calibration);
        if (cloudData.bets && cloudData.bets.length > 0) onUpdateAuditLogs(cloudData.bets);
      }

      setStatusMessage(`¡Sesión activa para ${clean}!`);
      onShowToast(`Conectado como: ${clean}`);
    } catch (err: any) {
      setErrorMessage(err.message || 'Error al iniciar sesión.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = () => {
    clearUserSession();
    onUserChanged(null);
    setStatusMessage('Sesión cerrada.');
    onShowToast('Sesión cerrada.');
  };

  const handleSyncCurrentData = async () => {
    if (!currentUser) {
      setErrorMessage('Inicia sesión con un correo primero.');
      return;
    }
    setIsSyncing(true);
    setErrorMessage(null);
    try {
      const settingsPayload: CloudUserSettings = {
        currency,
        theme,
        initialBankroll: bankroll?.initialBankroll || 1000,
        isPaperTrading: bankroll?.isPaperTrading ?? false,
        updatedAt: new Date().toISOString()
      };

      await saveUserDataToCloud(currentUser.email, {
        settings: settingsPayload,
        calibration: modelState || undefined,
        bankroll: bankroll || undefined,
        bets: auditLogs
      });

      setStatusMessage(`¡Datos sincronizados para ${currentUser.email}!`);
      onShowToast(`Datos guardados en Uptash para ${currentUser.email}`);
      checkStatus();
    } catch (err: any) {
      setErrorMessage(err.message || 'Error al guardar en la nube.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleUrlChange = (val: string) => {
    const trimmed = val.trim();
    const redisMatch = trimmed.match(/rediss?:\/\/(?:([^:]+):)?([^@]+)@([^:/]+)(?::\d+)?/i);
    if (redisMatch) {
      const extractedToken = redisMatch[2];
      const host = redisMatch[3];
      setUptashUrl(`https://${host}`);
      if (extractedToken) {
        setUptashToken(extractedToken);
      }
    } else {
      setUptashUrl(val);
    }
  };

  const handleSaveUptashConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    let targetUrl = uptashUrl.trim();
    let targetToken = uptashToken.trim();

    // Auto-parse if user pasted a redis:// or redis-cli string
    const redisMatch = targetUrl.match(/rediss?:\/\/(?:([^:]+):)?([^@]+)@([^:/]+)(?::\d+)?/i);
    if (redisMatch) {
      const extractedToken = redisMatch[2];
      const host = redisMatch[3];
      targetUrl = `https://${host}`;
      if (!targetToken && extractedToken) {
        targetToken = extractedToken;
      }
      setUptashUrl(targetUrl);
      setUptashToken(targetToken);
    } else if (targetUrl.includes('upstash.io') && !targetUrl.startsWith('https://')) {
      targetUrl = `https://${targetUrl.replace(/^http:\/\//, '')}`;
      setUptashUrl(targetUrl);
    }

    if (!targetUrl || !targetToken) {
      setErrorMessage('Ingresa la URL y el Token de tu base de datos Uptash Redis.');
      return;
    }
    setIsTestingUptash(true);
    setErrorMessage(null);
    try {
      const res = await saveUptashCredentials(targetUrl, targetToken);
      if (res.ok) {
        setStatusMessage(`¡Conectado exitosamente con Uptash Redis! (${res.latencyMs || 25}ms)`);
        onShowToast('Uptash Redis conectado exitosamente.');
        await checkStatus();
      } else {
        setErrorMessage(res.error || 'No se pudo conectar a Uptash Redis.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error al conectar con Uptash.');
    } finally {
      setIsTestingUptash(false);
    }
  };

  const handleMigrateAll = async () => {
    setIsMigrating(true);
    setErrorMessage(null);
    setMigrationResult(null);
    try {
      const activeEmail = currentUser?.email || emailInput.trim().toLowerCase();
      const result = await migrateLocalAndFirebaseDataToUptash(activeEmail);
      setMigrationResult(result);
      if (result.success) {
        setStatusMessage(`¡Migración completada! ${result.migratedCount} cuentas migradas a Uptash.`);
        onShowToast(`Migración exitosa a Uptash: ${result.migratedCount} cuentas`);
        checkStatus();
      } else {
        setErrorMessage(result.error || 'Error durante la migración a Uptash.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error al migrar datos.');
    } finally {
      setIsMigrating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div
        className={`w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[92vh] ${
          isDark ? 'bg-[#0f172a] border-slate-700/80 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between ${
            isDark ? 'border-slate-800 bg-slate-900/60' : 'border-slate-100 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base sm:text-lg">Nube Uptash Redis</h3>
                {uptashStatus?.connected ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Conectado ({uptashStatus.latencyMs ? `${uptashStatus.latencyMs}ms` : 'Activo'})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
                    Modo Local
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Sincronización multi-correo sin cuotas restrictivas
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className={`flex border-b px-5 pt-2 gap-2 text-xs font-semibold ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <button
            onClick={() => { setActiveTab('account'); setErrorMessage(null); setStatusMessage(null); }}
            className={`pb-2.5 px-3 border-b-2 transition flex items-center gap-1.5 ${
              activeTab === 'account'
                ? 'border-emerald-500 text-emerald-400 font-bold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Mi Cuenta y Correos
          </button>
          <button
            onClick={() => { setActiveTab('migrate'); setErrorMessage(null); setStatusMessage(null); }}
            className={`pb-2.5 px-3 border-b-2 transition flex items-center gap-1.5 ${
              activeTab === 'migrate'
                ? 'border-emerald-500 text-emerald-400 font-bold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Migrar a Uptash
          </button>
          <button
            onClick={() => { setActiveTab('config'); setErrorMessage(null); setStatusMessage(null); }}
            className={`pb-2.5 px-3 border-b-2 transition flex items-center gap-1.5 ${
              activeTab === 'config'
                ? 'border-emerald-500 text-emerald-400 font-bold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Key className="w-3.5 h-3.5" />
            Credenciales Uptash
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Status / Error banners */}
          {statusMessage && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}
          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* TAB 1: ACCOUNTS & EMAIL MANAGEMENT */}
          {activeTab === 'account' && (
            <div className="space-y-4">
              {currentUser ? (
                <div
                  className={`p-4 rounded-xl border ${
                    isDark ? 'bg-slate-800/40 border-slate-700/60' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-sm uppercase">
                        {currentUser.email.substring(0, 2)}
                      </div>
                      <div>
                        <div className="text-sm font-bold flex items-center gap-1.5">
                          {currentUser.email}
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        </div>
                        <p className="text-xs text-slate-400">
                          {uptashStatus?.connected ? 'Sincronizado con Uptash Redis' : 'Guardado local activo'}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={handleLogout}
                      className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-700 hover:bg-rose-500/10 hover:text-rose-400 hover:border-rose-500/30 transition flex items-center gap-1 text-slate-400"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Salir
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-700/40 text-center">
                    <div className="p-2 rounded-lg bg-slate-900/40">
                      <div className="text-[10px] text-slate-400 uppercase tracking-wide">Bankroll</div>
                      <div className="text-xs font-bold font-mono text-emerald-400 mt-0.5">
                        ${bankroll?.currentBankroll.toLocaleString() || '1,000'}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900/40">
                      <div className="text-[10px] text-slate-400 uppercase tracking-wide">Moneda</div>
                      <div className="text-xs font-bold font-mono text-cyan-400 mt-0.5">{currency}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900/40">
                      <div className="text-[10px] text-slate-400 uppercase tracking-wide">Apuestas</div>
                      <div className="text-xs font-bold font-mono text-amber-400 mt-0.5">{auditLogs.length}</div>
                    </div>
                  </div>

                  <button
                    onClick={handleSyncCurrentData}
                    disabled={isSyncing}
                    className="w-full mt-3 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    {isSyncing ? 'Sincronizando...' : 'Guardar y Sincronizar en Uptash'}
                  </button>
                </div>
              ) : (
                <div className="p-4 rounded-xl border border-dashed border-slate-700 text-center">
                  <p className="text-xs text-slate-400">No hay ninguna sesión activa. Inicia sesión abajo.</p>
                </div>
              )}

              {/* Login or Switch to Another Email */}
              <div className="space-y-3">
                <label className="text-xs font-semibold text-slate-300 block">
                  Iniciar sesión o cambiar de correo:
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Mail className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="ej. d.fabitto@gmail.com o jifb@live.com"
                      className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs border outline-none font-medium transition ${
                        isDark
                          ? 'bg-slate-900/70 border-slate-700 text-white focus:border-emerald-500'
                          : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-emerald-600'
                      }`}
                    />
                  </div>
                  <button
                    onClick={() => handleLogin(emailInput)}
                    disabled={isLoading}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    {isLoading ? 'Entrando...' : 'Entrar'}
                  </button>
                </div>
              </div>

              {/* Known Email Accounts */}
              {knownEmails.length > 0 && (
                <div className="space-y-2 pt-2">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide block">
                    Correos Guardados en la App:
                  </span>
                  <div className="space-y-1.5">
                    {knownEmails.map((email) => {
                      const isActive = currentUser?.email.toLowerCase() === email.toLowerCase();
                      return (
                        <div
                          key={email}
                          onClick={() => handleLogin(email)}
                          className={`p-2.5 rounded-xl border cursor-pointer transition flex items-center justify-between text-xs ${
                            isActive
                              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                              : isDark
                              ? 'bg-slate-900/40 border-slate-800 hover:border-slate-700 text-slate-300'
                              : 'bg-slate-50 border-slate-200 hover:border-slate-300 text-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <Mail className={`w-3.5 h-3.5 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`} />
                            <span className="font-medium">{email}</span>
                          </div>
                          {isActive ? (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-bold">
                              Activo
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400 flex items-center gap-1">
                              Cambiar <ArrowRight className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: DATA MIGRATION */}
          {activeTab === 'migrate' && (
            <div className="space-y-4">
              <div
                className={`p-4 rounded-xl border ${
                  isDark ? 'bg-slate-800/40 border-slate-700/60' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 shrink-0 mt-0.5">
                    <Database className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Migración directa de cada correo a Uptash</h4>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      Esta función toma todas tus apuestas guardadas, calibraciones del modelo y configuraciones de cada correo registrado (como <strong className="text-slate-200">d.fabitto@gmail.com</strong> y <strong className="text-slate-200">jifb@live.com</strong>) y las guarda permanentemente en tu base de datos de Uptash Redis.
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-300 block">
                  Correos listos para migrar a Uptash:
                </span>
                <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-800 space-y-2 text-xs">
                  {knownEmails.map((email) => (
                    <div key={email} className="flex items-center justify-between text-slate-300">
                      <span className="font-mono">{email}</span>
                      <span className="text-emerald-400 text-[11px]">Listo</span>
                    </div>
                  ))}
                </div>
              </div>

              {migrationResult && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ¡Migración finalizada con éxito!
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Se migraron {migrationResult.migratedCount} correos: {migrationResult.emails.join(', ')}
                  </p>
                </div>
              )}

              <button
                onClick={handleMigrateAll}
                disabled={isMigrating}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${isMigrating ? 'animate-spin' : ''}`} />
                {isMigrating ? 'Migrando datos a Uptash...' : 'Ejecutar Migración de Correos a Uptash'}
              </button>
            </div>
          )}

          {/* TAB 3: UPTASH CREDENTIALS CONFIGURATION */}
          {activeTab === 'config' && (
            <form onSubmit={handleSaveUptashConfig} className="space-y-4">
              <div
                className={`p-3.5 rounded-xl border text-xs ${
                  isDark ? 'bg-slate-800/40 border-slate-700/60' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                  ¿Dónde encuentro mis credenciales en Uptash?
                </div>
                <p className="text-slate-400 mt-1 leading-relaxed">
                  1. Entra a tu consola de <a href="https://console.uptash.com" target="_blank" rel="noreferrer" className="text-emerald-400 hover:underline inline-flex items-center gap-0.5">console.uptash.com <ExternalLink className="w-2.5 h-2.5" /></a><br />
                  2. Abre tu base de datos Redis.<br />
                  3. Ve a la sección <strong>REST API</strong> y copia el <strong>UPSTASH_REDIS_REST_URL</strong> y el <strong>UPSTASH_REDIS_REST_TOKEN</strong>.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    UPSTASH_REDIS_REST_URL
                  </label>
                  <input
                    type="text"
                    value={uptashUrl}
                    onChange={(e) => handleUrlChange(e.target.value)}
                    placeholder="https://xxx-xxx-12345.upstash.io"
                    className={`w-full px-3 py-2 rounded-xl text-xs border outline-none font-mono transition ${
                      isDark
                        ? 'bg-slate-900/70 border-slate-700 text-white focus:border-emerald-500'
                        : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-emerald-600'
                    }`}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-300">
                      UPSTASH_REDIS_REST_TOKEN
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowToken(!showToken)}
                      className="text-[11px] text-emerald-400 hover:underline"
                    >
                      {showToken ? 'Ocultar' : 'Mostrar'}
                    </button>
                  </div>
                  <input
                    type={showToken ? 'text' : 'password'}
                    value={uptashToken}
                    onChange={(e) => setUptashToken(e.target.value)}
                    placeholder="AYxxxxx..."
                    className={`w-full px-3 py-2 rounded-xl text-xs border outline-none font-mono transition ${
                      isDark
                        ? 'bg-slate-900/70 border-slate-700 text-white focus:border-emerald-500'
                        : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-emerald-600'
                    }`}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isTestingUptash}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 disabled:opacity-50"
              >
                <Key className="w-4 h-4" />
                {isTestingUptash ? 'Probando conexión...' : 'Probar Conexión y Guardar en Uptash'}
              </button>
            </form>
          )}
        </div>

        {/* Footer */}
        <div
          className={`px-5 py-3 border-t flex items-center justify-between text-xs text-slate-400 ${
            isDark ? 'border-slate-800 bg-slate-900/40' : 'border-slate-100 bg-slate-50'
          }`}
        >
          <span>Base de datos: Uptash Redis Serverless</span>
          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-300 transition"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
