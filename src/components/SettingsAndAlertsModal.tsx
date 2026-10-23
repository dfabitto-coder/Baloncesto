import React, { useState, useEffect } from 'react';
import {
  SlidersHorizontal,
  X,
  DollarSign,
  Coins,
  ShieldCheck,
  RotateCcw,
  CheckCircle2,
  TrendingUp,
  AlertTriangle,
  Key,
  Eye,
  EyeOff,
  RefreshCw,
  Trash2,
  Bell,
  Send,
  Clock,
  Globe,
  Check,
  Sparkles
} from 'lucide-react';
import { BankrollState } from '../types/index.ts';
import { Currency, COP_PER_USD, formatCurrency, convertAmount, convertBackToUSD } from '../utils/currency.ts';
import { testOddsApiKeyHybrid } from '../services/quantRuntime.ts';
import {
  saveUserNotificationConfigToCloud,
  getUserNotificationConfigFromCloud,
  NotificationScheduleConfig,
  DEFAULT_NOTIFICATION_CONFIG
} from '../lib/firebase.ts';

interface SettingsAndAlertsModalProps {
  bankroll: BankrollState | null;
  onUpdateBankroll: (initial: number, isPaperTrading: boolean) => void;
  onResetBankroll: () => void;
  onResetAuditHistory?: () => void;
  oddsApiKey?: string;
  onSaveOddsApiKey?: (apiKey: string) => void;
  onClose: () => void;
  theme?: 'dark' | 'light';
  currency: Currency;
  onChangeCurrency: (c: Currency) => void;
  userId?: string;
  defaultTab?: 'general' | 'notifications';
  onShowToast?: (msg: string) => void;
}

const PRESET_SCHEDULES: Record<number, string[]> = {
  1: ['17:00'],
  2: ['12:00', '18:00'],
  3: ['10:00', '16:00', '22:00'],
  4: ['09:00', '13:00', '17:00', '21:00'],
  5: ['08:00', '11:00', '15:00', '18:00', '22:00']
};

export const SettingsAndAlertsModal: React.FC<SettingsAndAlertsModalProps> = ({
  bankroll,
  onUpdateBankroll,
  onResetBankroll,
  onResetAuditHistory,
  oddsApiKey = '',
  onSaveOddsApiKey,
  onClose,
  theme = 'dark',
  currency,
  onChangeCurrency,
  userId,
  defaultTab = 'general',
  onShowToast
}) => {
  const isDark = theme === 'dark';
  const initialInUSD = bankroll?.initialBankroll || 1000;
  const minAllowedInCurrentCurrency = currency === 'COP' ? 50000 : 12.5;

  const [activeTab, setActiveTab] = useState<'general' | 'notifications'>(defaultTab);

  // General Settings State
  const [initialInput, setInitialInput] = useState<number>(() => {
    return convertAmount(initialInUSD, currency);
  });
  const [bankrollError, setBankrollError] = useState<string | null>(null);
  const [showConfirmResetHistory, setShowConfirmResetHistory] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // The Odds API Key State
  const [apiKeyInput, setApiKeyInput] = useState<string>(() => {
    if (oddsApiKey) return oddsApiKey;
    try {
      return localStorage.getItem('baloncesto_odds_api_key') || '';
    } catch (e) {
      return '';
    }
  });
  const [showApiKey, setShowApiKey] = useState(false);
  const [isTestingApi, setIsTestingApi] = useState(false);
  const [apiKeySavedMsg, setApiKeySavedMsg] = useState<string | null>(null);
  const [apiTestResult, setApiTestResult] = useState<{
    ok: boolean;
    message: string;
    remaining?: string | null;
  } | null>(null);

  // -------------------------------------------------------------
  // Notification & Telegram Schedule State
  // -------------------------------------------------------------
  const [notifEnabled, setNotifEnabled] = useState<boolean>(() => {
    try {
      const s = localStorage.getItem('nba_notif_enabled');
      if (s !== null) return s === 'true';
    } catch (e) {}
    return true;
  });

  const [notifFrequency, setNotifFrequency] = useState<number>(() => {
    try {
      const s = localStorage.getItem('nba_notif_frequency');
      if (s && !isNaN(Number(s))) return Math.min(5, Math.max(1, Number(s)));
    } catch (e) {}
    return 3;
  });

  const [notifTimes, setNotifTimes] = useState<string[]>(() => {
    try {
      const s = localStorage.getItem('nba_notif_times');
      if (s) {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return ['10:00', '16:00', '22:00'];
  });

  const [notifTimezone, setNotifTimezone] = useState<string>(() => {
    try {
      return localStorage.getItem('nba_notif_timezone') || 'America/Bogota';
    } catch (e) {}
    return 'America/Bogota';
  });

  const [telegramChatId, setTelegramChatId] = useState<string>(() => {
    try {
      return localStorage.getItem('nba_telegram_chat_id') || '5768108940';
    } catch (e) {}
    return '5768108940';
  });

  const [telegramBotToken, setTelegramBotToken] = useState<string>(() => {
    try {
      return localStorage.getItem('nba_telegram_bot_token') || '8736180052:AAGqIjWCs2stWwZK3BO__Xv3wrOUZwLsbgI';
    } catch (e) {}
    return '8736180052:AAGqIjWCs2stWwZK3BO__Xv3wrOUZwLsbgI';
  });

  const [showBotToken, setShowBotToken] = useState(false);
  const [isTestingTelegram, setIsTestingTelegram] = useState(false);
  const [telegramTestResult, setTelegramTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isSavingNotification, setIsSavingNotification] = useState(false);
  const [notifSavedSuccess, setNotifSavedSuccess] = useState(false);

  // Sync bankroll input if prop changes
  useEffect(() => {
    if (bankroll?.initialBankroll) {
      setInitialInput(convertAmount(bankroll.initialBankroll, currency));
    }
  }, [bankroll?.initialBankroll, currency]);

  useEffect(() => {
    if (oddsApiKey !== undefined) {
      setApiKeyInput(oddsApiKey);
    }
  }, [oddsApiKey]);

  // Load cloud notification settings from Firebase if available
  useEffect(() => {
    const loadCloudNotifications = async () => {
      const targetUid = userId || 'usr_default';
      try {
        const cloudCfg = await getUserNotificationConfigFromCloud(targetUid);
        if (cloudCfg) {
          setNotifEnabled(cloudCfg.enabled);
          setNotifFrequency(cloudCfg.frequency);
          if (Array.isArray(cloudCfg.times) && cloudCfg.times.length > 0) {
            setNotifTimes(cloudCfg.times);
          }
          if (cloudCfg.timezone) setNotifTimezone(cloudCfg.timezone);
          if (cloudCfg.telegramChatId) setTelegramChatId(cloudCfg.telegramChatId);
          if (cloudCfg.telegramBotToken) setTelegramBotToken(cloudCfg.telegramBotToken);
        }
      } catch (e) {
        // ignore
      }
    };
    loadCloudNotifications();
  }, [userId]);

  // Handle change in frequency (1 to 5 times per day)
  const handleFrequencyChange = (newFreq: number) => {
    const clamped = Math.min(5, Math.max(1, newFreq));
    setNotifFrequency(clamped);

    // If current times array length doesn't match new frequency, adapt it
    setNotifTimes((prev) => {
      if (prev.length === clamped) return prev;
      const defaults = PRESET_SCHEDULES[clamped] || ['10:00', '16:00', '22:00'];
      if (clamped > prev.length) {
        // Add default extra slots
        const merged = [...prev];
        for (let i = prev.length; i < clamped; i++) {
          merged.push(defaults[i] || '20:00');
        }
        return merged;
      } else {
        // Slice to new length
        return prev.slice(0, clamped);
      }
    });
  };

  const handleTimeChange = (index: number, newTime: string) => {
    setNotifTimes((prev) => {
      const updated = [...prev];
      updated[index] = newTime;
      return updated;
    });
  };

  const applyPresetSchedule = (freq: number) => {
    handleFrequencyChange(freq);
    setNotifTimes(PRESET_SCHEDULES[freq] || ['10:00', '16:00', '22:00']);
  };

  // -------------------------------------------------------------
  // Test Telegram Integration
  // -------------------------------------------------------------
  const handleTestTelegram = async () => {
    const token = telegramBotToken.trim();
    const chat = telegramChatId.trim();

    if (!token || !chat) {
      setTelegramTestResult({
        ok: false,
        message: 'Por favor ingresa tanto el Token del Bot como el Chat ID de Telegram.'
      });
      return;
    }

    setIsTestingTelegram(true);
    setTelegramTestResult(null);

    const testText =
      `🧪 <b>Prueba de Conexión — NBA Quant Analytics</b>\n\n` +
      `✅ ¡El Bot de Telegram está conectado y activo!\n\n` +
      `⏰ <b>Horarios programados:</b> ${notifTimes.join(', ')} (${notifTimezone})\n` +
      `🤖 <b>Despertador en la nube (GitHub Actions):</b> Activo cada hora con filtro inteligente de cuota.\n` +
      `🟢 Los picks con valor (+EV) se enviarán individualmente con cuotas, probabilidades del modelo y stake Kelly en cada horario programado.`;

    try {
      // 1. Direct call to Telegram official API (CORS enabled by Telegram for all web apps)
      const telegramUrl = `https://api.telegram.org/bot${token}/sendMessage`;
      const res = await fetch(telegramUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chat,
          text: testText,
          parse_mode: 'HTML',
          disable_web_page_preview: true
        })
      });

      const data = await res.json();
      if (data && data.ok) {
        setTelegramTestResult({
          ok: true,
          message: '¡Prueba exitosa! Mensaje enviado a tu Telegram. Revisa tu aplicación de Telegram.'
        });
        return;
      } else {
        setTelegramTestResult({
          ok: false,
          message: data?.description || 'Telegram rechazó el envío. Verifica que el Chat ID y Token sean correctos.'
        });
        return;
      }
    } catch (directErr: any) {
      // 2. Fallback to server route with safe json parsing
      try {
        const proxyRes = await fetch('/api/notifications/test-telegram', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            botToken: token,
            chatId: chat,
            times: notifTimes,
            timezone: notifTimezone
          })
        });

        const contentType = proxyRes.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = await proxyRes.json();
          if (data.success) {
            setTelegramTestResult({
              ok: true,
              message: '¡Prueba exitosa! Mensaje enviado a tu Telegram.'
            });
            return;
          } else {
            setTelegramTestResult({
              ok: false,
              message: data.error || 'Error al conectar con la API de Telegram.'
            });
            return;
          }
        }
      } catch (proxyErr) {}

      setTelegramTestResult({
        ok: false,
        message: directErr?.message || 'Error de conexión con Telegram API.'
      });
    } finally {
      setIsTestingTelegram(false);
    }
  };

  // -------------------------------------------------------------
  // 1. Guardado en la nube (Firebase Firestore) + Guardar y Cerrar
  // -------------------------------------------------------------
  const handleSaveAndCloseNotifications = async () => {
    setIsSavingNotification(true);

    const configPayload: NotificationScheduleConfig = {
      enabled: notifEnabled,
      frequency: notifFrequency,
      times: notifTimes,
      timezone: notifTimezone,
      telegramChatId: telegramChatId.trim(),
      telegramBotToken: telegramBotToken.trim(),
      minEdge: 1.5,
      updatedAt: new Date().toISOString()
    };

    // 1. Inmediato y síncrono: Guardar en LocalStorage y limpiar slots previos para permitir disparo inmediato en la nueva hora
    try {
      const prevTimes = localStorage.getItem('nba_notif_times');
      const nextTimes = JSON.stringify(notifTimes);
      if (prevTimes !== nextTimes) {
        localStorage.removeItem('nba_dispatched_slots');
      }
      localStorage.setItem('nba_notif_enabled', String(notifEnabled));
      localStorage.setItem('nba_notif_frequency', String(notifFrequency));
      localStorage.setItem('nba_notif_times', nextTimes);
      localStorage.setItem('nba_notif_timezone', notifTimezone);
      localStorage.setItem('nba_telegram_chat_id', telegramChatId.trim());
      localStorage.setItem('nba_telegram_bot_token', telegramBotToken.trim());
      window.dispatchEvent(new CustomEvent('nba-notif-config-updated', { detail: configPayload }));
    } catch (e) {}

    // 2. Guardar en Base de Datos de Firebase Firestore (con timeout interno de 2.5s)
    const targetUid = userId || 'usr_default';
    const firestorePromise = saveUserNotificationConfigToCloud(targetUid, configPayload);

    // 3. Sincronizar en segundo plano con el backend Express
    const backendPromise = fetch('/api/notifications/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(configPayload)
    }).catch(() => {});

    // Notificar al usuario con toast
    setNotifSavedSuccess(true);
    if (onShowToast) {
      onShowToast(`Horarios registrados en Firebase (${notifTimes.join(', ')}). Despertador automático activo.`);
    }

    // Esperar un máximo de 600ms y cerrar el modal inmediatamente sin congelar jamás la interfaz
    await Promise.race([
      Promise.allSettled([firestorePromise, backendPromise]),
      new Promise((res) => setTimeout(res, 600))
    ]);

    setIsSavingNotification(false);
    onClose();
  };

  // General Settings Handlers
  const handleSaveApiKeyForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();

    if (trimmed) {
      setIsTestingApi(true);
      setApiTestResult(null);
      const res = await testOddsApiKeyHybrid(trimmed);
      if (onSaveOddsApiKey) {
        await onSaveOddsApiKey(trimmed);
      }
      setIsTestingApi(false);
      setApiKeySavedMsg('¡Clave guardada!');
      setTimeout(() => setApiKeySavedMsg(null), 2500);

      if (res.ok) {
        setApiTestResult({
          ok: true,
          message: `Conectada y aplicada (${res.gamesCount} partidos NBA en The Odds API). Cuotas, Edges (+EV) y Stakes recalculados.`,
          remaining: res.remainingRequests
        });
      } else {
        setApiTestResult({
          ok: false,
          message: res.error || 'Clave inválida o sin cuota disponible en The Odds API.'
        });
      }
    } else {
      if (onSaveOddsApiKey) {
        await onSaveOddsApiKey('');
      }
      setApiTestResult(null);
      setApiKeySavedMsg('Clave eliminada');
      setTimeout(() => setApiKeySavedMsg(null), 2500);
    }
  };

  const handleTestApiKeyOnly = async () => {
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setApiTestResult({
        ok: false,
        message: 'Ingresa primero una clave API de The Odds API para probar la conexión.'
      });
      return;
    }
    setIsTestingApi(true);
    setApiTestResult(null);
    const res = await testOddsApiKeyHybrid(trimmed);
    if (res.ok && onSaveOddsApiKey) {
      await onSaveOddsApiKey(trimmed);
    }
    setIsTestingApi(false);
    if (res.ok) {
      setApiKeySavedMsg('¡Clave activa!');
      setTimeout(() => setApiKeySavedMsg(null), 2500);
      setApiTestResult({
        ok: true,
        message: `Conexión verificada y activada: ${res.gamesCount} partidos NBA detectados. Cuotas y Edges (+EV) actualizados.`,
        remaining: res.remainingRequests
      });
    } else {
      setApiTestResult({
        ok: false,
        message: res.error || 'Error al verificar la clave API.'
      });
    }
  };

  const handleClearApiKey = () => {
    setApiKeyInput('');
    setApiTestResult(null);
    if (onSaveOddsApiKey) {
      onSaveOddsApiKey('');
    }
    setApiKeySavedMsg('Clave borrada');
    setTimeout(() => setApiKeySavedMsg(null), 2500);
  };

  const handleCurrencySelect = (newCurrency: Currency) => {
    if (newCurrency === currency) return;
    setBankrollError(null);
    onChangeCurrency(newCurrency);
    const inUSD = convertBackToUSD(initialInput, currency);
    setInitialInput(convertAmount(inUSD, newCurrency));
  };

  const handleSaveBankroll = (e: React.FormEvent) => {
    e.preventDefault();
    const numericVal = Number(initialInput);
    if (isNaN(numericVal) || numericVal < minAllowedInCurrentCurrency) {
      setBankrollError(
        currency === 'COP'
          ? 'El bankroll mínimo permitido es de $50.000 COP.'
          : 'El bankroll mínimo permitido es de $12.50 USD ($50.000 COP).'
      );
      return;
    }
    setBankrollError(null);
    const usdAmount = convertBackToUSD(numericVal, currency);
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
        <div className={`flex items-center justify-between border-b px-4 py-3 sm:px-6 sm:py-3.5 transition-colors ${
          isDark
            ? 'border-zinc-800 bg-zinc-950/90 text-white'
            : 'border-slate-200 bg-slate-50 text-slate-900'
        }`}>
          <div className="flex items-center space-x-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-500 border border-emerald-500/30">
              {activeTab === 'notifications' ? (
                <Bell className="h-4.5 w-4.5 text-emerald-400" />
              ) : (
                <SlidersHorizontal className="h-4.5 w-4.5" />
              )}
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold">
                {activeTab === 'notifications' ? 'Notificaciones Automáticas & Telegram' : 'Ajustes & Moneda'}
              </h2>
              <p className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                {activeTab === 'notifications'
                  ? 'Despertador en la nube (GitHub Actions) y envío de picks 🟢 APOSTAR a Telegram'
                  : 'Cambio de divisa (COP / USD), gestión de Bankroll y clave The Odds API'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar configuración"
            className={`rounded-lg p-1.5 transition cursor-pointer ${
              isDark ? 'text-zinc-400 hover:bg-zinc-800 hover:text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab Selector */}
        <div className={`flex border-b px-4 sm:px-6 pt-2 gap-2 text-xs font-bold transition-colors ${
          isDark ? 'border-zinc-800 bg-zinc-950/40' : 'border-slate-200 bg-slate-100/50'
        }`}>
          <button
            type="button"
            onClick={() => setActiveTab('general')}
            className={`flex items-center space-x-2 py-2 px-3 border-b-2 font-semibold transition cursor-pointer ${
              activeTab === 'general'
                ? 'border-emerald-500 text-emerald-400 font-bold'
                : isDark
                ? 'border-transparent text-zinc-400 hover:text-zinc-200'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Ajustes Generales</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            className={`flex items-center space-x-2 py-2 px-3 border-b-2 font-semibold transition cursor-pointer ${
              activeTab === 'notifications'
                ? 'border-emerald-500 text-emerald-400 font-bold'
                : isDark
                ? 'border-transparent text-zinc-400 hover:text-zinc-200'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Bell className="h-3.5 w-3.5" />
            <span>🔔 Notificaciones & Telegram</span>
            {notifEnabled && (
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
            )}
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-4 sm:space-y-6">
          {activeTab === 'notifications' ? (
            /* TAB DE NOTIFICACIONES AUTOMÁTICAS Y TELEGRAM */
            <div className="space-y-4 sm:space-y-5">
              {/* 1. Switch de Activación y Resumen */}
              <div className={`rounded-xl border p-4 transition-colors ${
                isDark ? 'border-zinc-800 bg-zinc-950/70' : 'border-slate-200 bg-slate-50'
              }`}>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center space-x-1.5">
                      <Bell className="h-4 w-4" />
                      <span>Despertador Automático & Nube (GitHub Actions)</span>
                    </h3>
                    <p className={`text-xs mt-1 leading-relaxed ${isDark ? 'text-zinc-300' : 'text-slate-600'}`}>
                      Se ejecuta automáticamente en tus horas programadas (tanto en la app/servidor como en GitHub Actions). Analiza los partidos y te envía a Telegram los picks en <strong>🟢 APOSTAR</strong>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifEnabled((prev) => !prev)}
                    className={`ml-3 relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      notifEnabled ? 'bg-emerald-500' : isDark ? 'bg-zinc-700' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        notifEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* 2. Cuántas veces al día quieres el análisis (de 1 a 5) */}
              <div className={`rounded-xl border p-4 transition-colors ${
                isDark ? 'border-zinc-800 bg-zinc-950/70' : 'border-slate-200 bg-slate-50'
              }`}>
                <div className="flex items-center justify-between mb-2">
                  <label className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-zinc-200' : 'text-slate-800'}`}>
                    1. Análisis al día (de 1 a 5 veces):
                  </label>
                  <span className="font-mono text-xs font-bold text-emerald-400">
                    {notifFrequency} {notifFrequency === 1 ? 'vez' : 'veces'} al día
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-1.5 sm:gap-2 mb-3">
                  {[1, 2, 3, 4, 5].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => handleFrequencyChange(num)}
                      className={`py-2 rounded-lg text-xs font-bold border transition cursor-pointer text-center ${
                        notifFrequency === num
                          ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400 shadow-sm ring-1 ring-emerald-500/50'
                          : isDark
                          ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      {num} {num === 1 ? 'vez' : 'veces'}
                    </button>
                  ))}
                </div>

                {/* 3. Horas exactas */}
                <div className="pt-2 border-t border-zinc-800/60">
                  <div className="flex items-center justify-between mb-2">
                    <label className={`text-xs font-semibold flex items-center space-x-1.5 ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                      <Clock className="h-3.5 w-3.5 text-cyan-400" />
                      <span>Horas exactas programadas:</span>
                    </label>
                    <span className={`text-[10px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Formato 24h (HH:MM)
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {Array.from({ length: notifFrequency }).map((_, index) => (
                      <div key={index} className="flex flex-col space-y-1">
                        <span className={`text-[10px] font-mono ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                          Horario #{index + 1}:
                        </span>
                        <input
                          type="time"
                          value={notifTimes[index] || '10:00'}
                          onChange={(e) => handleTimeChange(index, e.target.value)}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-mono font-bold focus:outline-none focus:border-emerald-500 ${
                            isDark
                              ? 'border-zinc-700 bg-zinc-800 text-white'
                              : 'border-slate-300 bg-white text-slate-900'
                          }`}
                        />
                      </div>
                    ))}
                  </div>

                  {/* Presets rápidos */}
                  <div className="mt-3 pt-2 flex flex-wrap items-center gap-1.5">
                    <span className={`text-[10px] font-semibold ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Horarios recomendados:
                    </span>
                    <button
                      type="button"
                      onClick={() => applyPresetSchedule(3)}
                      className={`text-[10px] px-2 py-0.5 rounded border transition cursor-pointer ${
                        notifFrequency === 3 && notifTimes.join(',') === '10:00,16:00,22:00'
                          ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300 font-bold'
                          : isDark
                          ? 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-zinc-600'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      10:00, 16:00, 22:00 (3x)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetSchedule(2)}
                      className={`text-[10px] px-2 py-0.5 rounded border transition cursor-pointer ${
                        notifFrequency === 2 && notifTimes.join(',') === '12:00,18:00'
                          ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300 font-bold'
                          : isDark
                          ? 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-zinc-600'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      12:00, 18:00 (2x)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetSchedule(4)}
                      className={`text-[10px] px-2 py-0.5 rounded border transition cursor-pointer ${
                        notifFrequency === 4 && notifTimes.join(',') === '09:00,13:00,17:00,21:00'
                          ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300 font-bold'
                          : isDark
                          ? 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-zinc-600'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      09:00, 13:00, 17:00, 21:00 (4x)
                    </button>
                  </div>
                </div>
              </div>

              {/* 3. Filtro inteligente de cuota & Zona Horaria */}
              <div className={`rounded-xl border p-4 space-y-3 transition-colors ${
                isDark ? 'border-zinc-800 bg-zinc-950/70' : 'border-slate-200 bg-slate-50'
              }`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center space-x-1.5">
                    <Globe className="h-4 w-4" />
                    <span>Zona Horaria de tu País</span>
                  </h3>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                    isDark ? 'bg-zinc-900 border-zinc-700 text-cyan-400' : 'bg-white border-slate-300 text-cyan-700'
                  }`}>
                    {notifTimezone}
                  </span>
                </div>

                <div className="space-y-2">
                  <select
                    value={notifTimezone}
                    onChange={(e) => setNotifTimezone(e.target.value)}
                    className={`w-full rounded-lg border px-3 py-2 text-xs font-semibold focus:outline-none focus:border-cyan-500 ${
                      isDark
                        ? 'border-zinc-700 bg-zinc-800 text-white'
                        : 'border-slate-300 bg-white text-slate-900'
                    }`}
                  >
                    <option value="America/Bogota">🇨🇴 Colombia / Bogotá (GMT-5)</option>
                    <option value="America/Mexico_City">🇲🇽 México / Ciudad de México (GMT-6)</option>
                    <option value="America/Argentina/Buenos_Aires">🇦🇷 Argentina / Buenos Aires (GMT-3)</option>
                    <option value="America/Santiago">🇨🇱 Chile / Santiago (GMT-3)</option>
                    <option value="America/Lima">🇵🇪 Perú / Lima (GMT-5)</option>
                    <option value="Europe/Madrid">🇪🇸 España / Madrid (GMT+1)</option>
                    <option value="America/New_York">🇺🇸 EE.UU. Este / New York (ET)</option>
                  </select>
                </div>

                {/* Explicación Filtro Inteligente de Cuota */}
                <div className={`rounded-lg border p-3 text-[11px] leading-relaxed flex items-start space-x-2 ${
                  isDark ? 'border-cyan-500/30 bg-cyan-950/20 text-cyan-200' : 'border-cyan-500/30 bg-cyan-50 text-cyan-800'
                }`}>
                  <ShieldCheck className="h-4 w-4 shrink-0 text-cyan-400 mt-0.5" />
                  <div>
                    <strong className="block mb-0.5">3. Filtro inteligente de cuota:</strong>
                    Compara la hora actual de tu país con las horas que guardaste en Firebase. Si no es tu hora, se apaga en 1 segundo sin gastar peticiones de la API (protegiendo tus 500 solicitudes mensuales).
                  </div>
                </div>
              </div>

              {/* 4. Envío directo a Telegram (Chat ID y Bot Token) */}
              <div className={`rounded-xl border p-4 space-y-3 transition-colors ${
                isDark ? 'border-zinc-800 bg-zinc-950/70' : 'border-slate-200 bg-slate-50'
              }`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center space-x-1.5">
                    <Send className="h-4 w-4" />
                    <span>4. Envío directo a Telegram</span>
                  </h3>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                    telegramChatId
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400 font-bold'
                      : isDark
                      ? 'bg-zinc-900 border-zinc-700 text-zinc-400'
                      : 'bg-white border-slate-300 text-slate-600'
                  }`}>
                    Chat ID: {telegramChatId || 'No configurado'}
                  </span>
                </div>

                <p className={`text-xs leading-relaxed ${isDark ? 'text-zinc-300' : 'text-slate-600'}`}>
                  Cuando sea una de tus horas programadas, analiza los partidos que aún no han comenzado y, si encuentra 1 o más en <strong>🟢 APOSTAR</strong>, te los envía <strong>todos individualmente y con todos los detalles</strong> al Telegram.
                </p>

                <div className="space-y-3">
                  <div>
                    <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                      Chat ID de Telegram:
                    </label>
                    <input
                      type="text"
                      value={telegramChatId}
                      onChange={(e) => {
                        setTelegramChatId(e.target.value);
                        setTelegramTestResult(null);
                      }}
                      placeholder="Ej: 5768108940"
                      className={`w-full rounded-lg border px-3 py-2 font-mono text-xs focus:outline-none focus:border-emerald-500 ${
                        isDark
                          ? 'border-zinc-700 bg-zinc-800 text-white placeholder-zinc-500'
                          : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400'
                      }`}
                    />
                  </div>

                  <div>
                    <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                      Token del Bot de Telegram:
                    </label>
                    <div className="relative flex items-center">
                      <input
                        type={showBotToken ? 'text' : 'password'}
                        value={telegramBotToken}
                        onChange={(e) => {
                          setTelegramBotToken(e.target.value);
                          setTelegramTestResult(null);
                        }}
                        placeholder="Token proporcionado por @BotFather..."
                        className={`w-full rounded-lg border pl-3 pr-10 py-2 font-mono text-xs focus:outline-none focus:border-emerald-500 ${
                          isDark
                            ? 'border-zinc-700 bg-zinc-800 text-white placeholder-zinc-500'
                            : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowBotToken((prev) => !prev)}
                        title={showBotToken ? 'Ocultar token' : 'Mostrar token'}
                        className={`absolute right-2.5 p-1 rounded transition ${
                          isDark ? 'text-zinc-400 hover:text-zinc-200' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {showBotToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {telegramTestResult && (
                  <div className={`rounded-lg border px-3 py-2 text-[11px] font-semibold flex items-center space-x-1.5 ${
                    telegramTestResult.ok
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                      : 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                  }`}>
                    {telegramTestResult.ok ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                    )}
                    <span>{telegramTestResult.message}</span>
                  </div>
                )}

                <div className="pt-1 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={handleTestTelegram}
                    disabled={isTestingTelegram}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition flex items-center space-x-1.5 cursor-pointer ${
                      isDark
                        ? 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Send className={`h-3.5 w-3.5 text-cyan-400 ${isTestingTelegram ? 'animate-pulse' : ''}`} />
                    <span>{isTestingTelegram ? 'Enviando prueba...' : '🧪 Probar Envío a Telegram'}</span>
                  </button>
                </div>
              </div>

              {/* Botón Guardar y Cerrar (Requerimiento 1) */}
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveAndCloseNotifications}
                  disabled={isSavingNotification}
                  className="w-full sm:w-auto rounded-xl bg-emerald-500 px-6 py-2.5 text-sm font-bold text-zinc-950 hover:bg-emerald-400 shadow-lg transition flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  <span>{isSavingNotification ? 'Registrando en Firebase...' : 'Guardar y Cerrar'}</span>
                </button>
              </div>
            </div>
          ) : (
            /* TAB DE AJUSTES GENERALES (MONEDA, BANKROLL, THE ODDS API, HISTORIAL) */
            <>
              {/* 1. SELECCIÓN DE MONEDA (COP / USD) */}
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
                    className={`p-3 rounded-xl border text-left transition select-none flex flex-col justify-between cursor-pointer ${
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
                    className={`p-3 rounded-xl border text-left transition select-none flex flex-col justify-between cursor-pointer ${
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

                <div className="text-xs space-y-2.5">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className={`font-semibold ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                        Bankroll Inicial ({currency}):
                      </label>
                      <span className="text-[10px] font-mono text-emerald-400">
                        Mínimo: {currency === 'COP' ? '$50.000 COP' : '$12.50 USD'}
                      </span>
                    </div>
                    <input
                      type="number"
                      step="any"
                      min={currency === 'COP' ? 50000 : 12.5}
                      max={currency === 'COP' ? 1000000000 : 1000000}
                      value={initialInput || ''}
                      onChange={(e) => {
                        setBankrollError(null);
                        setInitialInput(parseFloat(e.target.value) || 0);
                      }}
                      className={`w-full rounded-lg border px-3 py-2 font-mono text-sm font-bold focus:outline-none focus:border-emerald-500 ${
                        isDark
                          ? 'border-zinc-700 bg-zinc-800 text-white'
                          : 'border-slate-300 bg-white text-slate-900'
                      }`}
                    />
                    <div className="flex items-center justify-between mt-1">
                      <span className={`text-[10px] font-mono ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                        {currency === 'COP'
                          ? `Equivalente: $${(initialInput / COP_PER_USD).toFixed(2)} USD`
                          : `Equivalente: $${Math.round(initialInput * COP_PER_USD).toLocaleString('es-CO')} COP`}
                      </span>
                      <span className="text-[10px] font-mono text-cyan-400">
                        Tope Máx Kelly (3%): {currency === 'COP'
                          ? `$${Math.round(initialInput * 0.03).toLocaleString('es-CO')} COP`
                          : `$${(initialInput * 0.03).toFixed(2)} USD`}
                      </span>
                    </div>
                  </div>

                  {/* Quick Bankroll Amounts Starting at 50.000 COP */}
                  <div className="pt-1">
                    <span className={`text-[10px] block mb-1.5 font-semibold ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                      Selección rápida de capital:
                    </span>
                    <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                      {(currency === 'COP'
                        ? [
                            { label: '$50.000', val: 50000 },
                            { label: '$100.000', val: 100000 },
                            { label: '$200.000', val: 200000 },
                            { label: '$500.000', val: 500000 },
                            { label: '$1.000.000', val: 1000000 }
                          ]
                        : [
                            { label: '$12.50 (50k COP)', val: 12.5 },
                            { label: '$25', val: 25 },
                            { label: '$50', val: 50 },
                            { label: '$125', val: 125 },
                            { label: '$250', val: 250 }
                          ]
                      ).map((item) => (
                        <button
                          key={item.val}
                          type="button"
                          onClick={() => {
                            setBankrollError(null);
                            setInitialInput(item.val);
                          }}
                          className={`rounded-lg border px-2.5 py-1 font-bold transition cursor-pointer ${
                            initialInput === item.val
                              ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400'
                              : isDark
                              ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                              : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {bankrollError && (
                    <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] font-semibold text-rose-400 flex items-center space-x-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                      <span>{bankrollError}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={onResetBankroll}
                    className="flex items-center space-x-1 text-xs text-amber-500 hover:underline font-semibold cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reiniciar Saldo al Inicial</span>
                  </button>

                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400 shadow-md transition cursor-pointer"
                  >
                    {savedSuccess ? '¡Guardado!' : 'Guardar Bankroll'}
                  </button>
                </div>
              </form>

              {/* 3. CONEXIÓN THE ODDS API (CUOTAS REALES MULTICASA EN VIVO) */}
              <form onSubmit={handleSaveApiKeyForm} className={`rounded-xl border p-4 space-y-3 transition-colors ${
                isDark ? 'border-zinc-800 bg-zinc-950/70' : 'border-slate-200 bg-slate-50'
              }`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center space-x-1.5">
                    <Key className="h-4 w-4" />
                    <span>Clave API de The Odds API</span>
                  </h3>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                    oddsApiKey && oddsApiKey.trim().length > 0
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400 font-bold'
                      : isDark
                      ? 'bg-zinc-900 border-zinc-700 text-zinc-400'
                      : 'bg-white border-slate-300 text-slate-600'
                  }`}>
                    {oddsApiKey && oddsApiKey.trim().length > 0 ? 'API Activa' : 'Modo ESPN Consenso'}
                  </span>
                </div>

                <p className={`text-xs leading-relaxed ${isDark ? 'text-zinc-300' : 'text-slate-600'}`}>
                  Conecta tu clave de <strong>The Odds API</strong> (<span className="font-mono text-[11px]">the-odds-api.com</span>) para obtener las cuotas reales en vivo de <strong>Pinnacle, FanDuel, DraftKings, BetMGM y Bet365</strong> en todos los partidos de la NBA.
                </p>

                <div className="space-y-2">
                  <label className={`block text-xs font-semibold ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                    API Key (The Odds API v4):
                  </label>
                  <div className="relative flex items-center">
                    <input
                      type={showApiKey ? 'text' : 'password'}
                      value={apiKeyInput}
                      onChange={(e) => {
                        setApiKeyInput(e.target.value);
                        setApiTestResult(null);
                      }}
                      placeholder="Ingresa tu API Key de the-odds-api.com..."
                      className={`w-full rounded-lg border pl-3 pr-10 py-2 font-mono text-xs focus:outline-none focus:border-emerald-500 ${
                        isDark
                          ? 'border-zinc-700 bg-zinc-800 text-white placeholder-zinc-500'
                          : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey((prev) => !prev)}
                      title={showApiKey ? 'Ocultar clave' : 'Mostrar clave'}
                      className={`absolute right-2.5 p-1 rounded transition cursor-pointer ${
                        isDark ? 'text-zinc-400 hover:text-zinc-200' : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {apiTestResult && (
                  <div className={`rounded-lg border px-3 py-2 text-[11px] font-semibold flex items-start justify-between gap-2 ${
                    apiTestResult.ok
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                      : 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                  }`}>
                    <div className="flex items-center space-x-1.5">
                      {apiTestResult.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                      )}
                      <span>{apiTestResult.message}</span>
                    </div>
                    {apiTestResult.remaining && (
                      <span className="font-mono text-[10px] shrink-0 px-1.5 py-0.5 rounded bg-black/20">
                        Cuota disp: {apiTestResult.remaining}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={handleTestApiKeyOnly}
                      disabled={isTestingApi}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition flex items-center space-x-1.5 cursor-pointer ${
                        isDark
                          ? 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isTestingApi ? 'animate-spin text-emerald-400' : ''}`} />
                      <span>{isTestingApi ? 'Verificando...' : 'Probar Conexión'}</span>
                    </button>

                    {(apiKeyInput || oddsApiKey) && (
                      <button
                        type="button"
                        onClick={handleClearApiKey}
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-400 hover:bg-rose-500/20 transition flex items-center space-x-1 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Quitar</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={isTestingApi}
                    className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400 shadow-md transition cursor-pointer"
                  >
                    {apiKeySavedMsg || 'Guardar Clave API'}
                  </button>
                </div>
              </form>

              {/* 4. RESTABLECER HISTORIAL DE APUESTAS */}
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
                        className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-500 shadow-sm cursor-pointer"
                      >
                        Confirmar: Borrar Todo el Historial
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowConfirmResetHistory(false)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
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
                      className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-500 hover:bg-rose-500/20 transition flex items-center space-x-1.5 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Restablecer Historial de Apuestas</span>
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className={`border-t px-4 sm:px-6 py-3 flex justify-between items-center transition-colors ${
          isDark ? 'border-zinc-800 bg-zinc-950' : 'border-slate-200 bg-slate-50'
        }`}>
          {activeTab === 'notifications' ? (
            <button
              onClick={() => setActiveTab('general')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                isDark ? 'text-zinc-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              ← Ir a Ajustes Generales
            </button>
          ) : (
            <button
              onClick={() => setActiveTab('notifications')}
              className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 flex items-center space-x-1 cursor-pointer"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>Configurar Alertas Telegram →</span>
            </button>
          )}

          <button
            onClick={onClose}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition cursor-pointer ${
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
