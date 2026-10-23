import React, { useState, useEffect } from 'react';
import { Database, X, LogOut, Mail, User, CheckCircle2 } from 'lucide-react';
import { AppUser } from '../lib/uptash.ts';
import { Currency, formatCurrency } from '../utils/currency.ts';
import { BankrollState, BetAuditLog, ModelCalibrationState } from '../types/index.ts';

// 👇 DEFINIMOS LAS FUNCIONES AQUÍ PARA EVITAR EL ERROR DE VERCEL Y LA PANTALLA NEGRA
const getStoredSavedEmails = (): string[] => {
  try {
    if (typeof window === 'undefined') return [];
    const saved = localStorage.getItem('uptash_saved_emails');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    }
    const sessionRaw = localStorage.getItem('nba_user_session');
    if (sessionRaw) {
      const session = JSON.parse(sessionRaw);
      if (session && session.email) return [session.email];
    }
  } catch (e) {}
  return [];
};

const saveEmailToList = (email: string) => {
  try {
    if (typeof window === 'undefined' || !email) return;
    const current = getStoredSavedEmails();
    if (!current.includes(email)) {
      const updated = [...current, email];
      localStorage.setItem('uptash_saved_emails', JSON.stringify(updated));
    }
  } catch (e) {}
};
// 👆 FIN DE LAS FUNCIONES LOCALES

interface UptashCloudModalProps {
  currentUser: AppUser | null;
  onUserChanged: (user: AppUser | null) => void;
  onClose: () => void;
  theme: 'dark' | 'light';
  currency: Currency;
  onChangeCurrency: (c: Currency) => void;
  bankroll: BankrollState;
  onUpdateBankroll: (initial: number, paper: boolean) => void;
  modelState: ModelCalibrationState;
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
  onShowToast
}) => {
  const isDark = theme === 'dark';
  const [emailInput, setEmailInput] = useState('');
  const [savedEmails, setSavedEmails] = useState<string[]>([]);
  const [lastSyncTime, setLastSyncTime] = useState<string>('Pendiente...');

  useEffect(() => {
    setSavedEmails(getStoredSavedEmails());
    const savedTime = localStorage.getItem('baloncesto_last_sync');
    if (savedTime) {
      setLastSyncTime(savedTime);
    } else {
      const now = new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
      setLastSyncTime(now);
    }
  }, [currentUser]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim() || !emailInput.includes('@')) {
      onShowToast('Por favor ingresa un correo válido.');
      return;
    }
    
    // 👇 CORREGIDO: Agregamos uid y displayName para que React no se rompa
    const cleanEmail = emailInput.trim().toLowerCase();
    const newUser: AppUser = { 
      uid: cleanEmail,
      email: cleanEmail, 
      displayName: cleanEmail.split('@')[0],
      photoURL: null,
      isCustomEmail: true
    };
    
    onUserChanged(newUser);
    saveEmailToList(newUser.email);
    setSavedEmails(getStoredSavedEmails());
    setEmailInput('');
    
    const now = new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
    setLastSyncTime(now);
    localStorage.setItem('baloncesto_last_sync', now);
    
    onShowToast('Sesión iniciada correctamente.');
  };

  const handleLogout = () => {
    onUserChanged(null);
    onShowToast('Sesión cerrada.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden flex flex-col ${
        isDark ? 'border-zinc-800 bg-zinc-950 text-white' : 'border-slate-200 bg-white text-slate-900'
      }`}>
        
        {/* Header */}
        <div className={`flex items-start justify-between p-5 border-b ${
          isDark ? 'border-zinc-800' : 'border-slate-200'
        }`}>
          <div className="flex items-center space-x-3">
            <div className={`p-2 rounded-xl border ${
              isDark ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' : 'bg-emerald-50 border-emerald-200 text-emerald-600'
            }`}>
              <Database className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Nube Upstash Redis</h2>
              <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                Sincronización multi-correo sin cuotas restrictivas
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            {/* Badge de Conexión */}
            <span className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide uppercase ${
              currentUser 
                ? (isDark ? 'bg-emerald-500/20 text-emerald-400' : 'bg-emerald-100 text-emerald-700')
                : (isDark ? 'bg-zinc-800 text-zinc-400' : 'bg-slate-100 text-slate-500')
            }`}>
              <span className={`h-1.5 w-1.5 rounded-full ${currentUser ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`}></span>
              {currentUser ? 'Conectado' : 'Desconectado'}
            </span>
            <button onClick={onClose} className={`p-1.5 rounded-lg transition ${
              isDark ? 'hover:bg-zinc-800 text-zinc-400' : 'hover:bg-slate-100 text-slate-500'
            }`}>
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5">
          
          {currentUser ? (
            /* Vista Logueado */
            <div className="space-y-5">
              <div className={`flex items-center justify-between p-3 rounded-xl border ${
                isDark ? 'border-zinc-800 bg-zinc-900/50' : 'border-slate-200 bg-slate-50'
              }`}>
                <div className="flex items-center space-x-3">
                  <div className={`h-10 w-10 rounded-full flex items-center justify-center font-bold text-sm ${
                    isDark ? 'bg-emerald-500/20 text-emerald-400' : 'bg-emerald-100 text-emerald-700'
                  }`}>
                    {currentUser.email.substring(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <p className="text-sm font-bold flex items-center gap-1">
                      {currentUser.email}
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    </p>
                    <p className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>Sincronizado con Upstash Redis</p>
                  </div>
                </div>
                <button 
                  onClick={handleLogout}
                  className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                    isDark ? 'border-zinc-700 hover:bg-zinc-800 text-zinc-300' : 'border-slate-300 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Salir</span>
                </button>
              </div>
            </div>
          ) : (
            /* Vista Deslogueado */
            <div className="space-y-4 py-4 text-center">
              <User className="h-12 w-12 mx-auto text-zinc-400 mb-2" />
              <p className={`text-sm ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                Inicia sesión con tu correo para guardar tus presets, bankroll e historial en la nube.
              </p>
              <form onSubmit={handleLogin} className="flex space-x-2 pt-2">
                <div className="relative flex-1">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                  <input
                    type="email"
                    placeholder="tu@correo.com"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    className={`w-full pl-9 pr-3 py-2 text-sm rounded-xl border focus:outline-none focus:border-emerald-500 ${
                      isDark ? 'bg-zinc-900 border-zinc-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-sm font-bold bg-emerald-500 text-zinc-950 hover:bg-emerald-400 transition"
                >
                  Entrar
                </button>
              </form>
            </div>
          )}

          {/* Correos Guardados */}
          {savedEmails.length > 0 && (
            <div className="pt-2">
              <p className={`text-[11px] font-semibold uppercase tracking-wider mb-2 ${isDark ? 'text-zinc-500' : 'text-slate-500'}`}>
                Correos guardados en la app:
              </p>
              <div className="space-y-2 max-h-32 overflow-y-auto pr-1">
                {savedEmails.map((email) => {
                  const isActive = currentUser?.email === email;
                  return (
                    <div key={email} className={`flex items-center justify-between p-2 rounded-lg border ${
                      isActive 
                        ? (isDark ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-emerald-500/30 bg-emerald-50')
                        : (isDark ? 'border-zinc-800 bg-zinc-900/50' : 'border-slate-200 bg-slate-50')
                    }`}>
                      <div className="flex items-center space-x-2 truncate pr-2">
                        <Mail className={`h-3.5 w-3.5 ${isActive ? 'text-emerald-500' : 'text-zinc-500'}`} />
                        <span className={`text-xs truncate ${isActive ? 'font-semibold text-emerald-500' : ''}`}>{email}</span>
                      </div>
                      {isActive ? (
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                          isDark ? 'bg-emerald-500/20 text-emerald-400' : 'bg-emerald-200 text-emerald-800'
                        }`}>Activo</span>
                      ) : (
                        <button 
                          onClick={() => {
                            // 👇 CORREGIDO: Agregamos uid y displayName aquí también
                            const user: AppUser = { 
                              uid: email,
                              email: email, 
                              displayName: email.split('@')[0],
                              photoURL: null,
                              isCustomEmail: true
                            };
                            onUserChanged(user);
                            
                            const now = new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
                            setLastSyncTime(now);
                            localStorage.setItem('baloncesto_last_sync', now);

                            onShowToast(`Sesión cambiada a ${email}`);
                          }}
                          className={`text-[11px] font-semibold hover:underline ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}
                        >
                          Cambiar
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer con última sincronización */}
        <div className={`px-5 py-3 border-t flex items-center justify-between text-[11px] ${
          isDark ? 'border-zinc-800 bg-zinc-900/50 text-zinc-500' : 'border-slate-200 bg-slate-50 text-slate-500'
        }`}>
          <div>
            <span>Base de datos: Upstash Redis Serverless</span>
            <span className="mx-1">•</span>
            <span>Última sinc: <strong className={isDark ? 'text-zinc-300' : 'text-slate-700'}>{lastSyncTime}</strong></span>
          </div>
          <button onClick={onClose} className={`px-3 py-1 rounded-lg border font-semibold transition ${
            isDark ? 'border-zinc-700 hover:bg-zinc-800 text-zinc-300' : 'border-slate-300 hover:bg-slate-200 text-slate-700'
          }`}>
            Cerrar
          </button>
        </div>

      </div>
    </div>
  );
};
