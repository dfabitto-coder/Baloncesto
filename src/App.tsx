import React, { useState, useEffect, useMemo } from 'react';
import {
  Header
} from './components/Header.tsx';
import {
  TopStatsSummary
} from './components/TopStatsSummary.tsx';
import {
  GamesCarousel
} from './components/GamesCarousel.tsx';
import {
  FilterPanel
} from './components/FilterPanel.tsx';
import {
  BetsTable
} from './components/BetsTable.tsx';
import {
  StatisticalBreakdownModal
} from './components/StatisticalBreakdownModal.tsx';
import {
  HistoricalAuditModal
} from './components/HistoricalAuditModal.tsx';
import {
  BacktestModal
} from './components/BacktestModal.tsx';
import {
  SettingsAndAlertsModal
} from './components/SettingsAndAlertsModal.tsx';
import {
  FirebaseAuthModal
} from './components/FirebaseAuthModal.tsx';
import {
  CorrelatedParlaySlip
} from './components/CorrelatedParlaySlip.tsx';
import {
  BankrollState,
  BetAuditLog,
  BetRecommendation,
  CorrelatedParlay,
  FilterPreset,
  FilterSettings,
  GameSummary,
  ModelCalibrationState
} from './types/index.ts';
import { Currency } from './utils/currency.ts';
import {
  auth,
  getUserSettingsFromCloud,
  getUserBetsFromCloud,
  getUserCalibrationFromCloud,
  saveUserSettingsToCloud,
  saveUserBetToCloud,
  saveUserCalibrationToCloud,
  clearUserBetsInCloud,
  getStoredUserSession,
  AppUser
} from './lib/firebase.ts';
import { onAuthStateChanged, User } from 'firebase/auth';

const DEFAULT_FILTERS: FilterSettings = {
  mode: 'VALUE',
  minEdge: 1.5,
  minProb: 60.0,
  minOdds: 1.15,
  maxOdds: 5.50,
  selectedMarkets: [
    'MONEYLINE',
    'SPREAD',
    'TOTAL',
    'TEAM_TOTAL',
    'QUARTERS_HALVES',
    'PLAYER_PROPS',
    'TEAM_PROPS'
  ],
  includedTeams: [],
  excludedTeams: [],
  minConfidence: 45,
  onlyInjuryGames: false,
  dateFilter: 'all',
  searchQuery: '',
  sortField: 'edge',
  sortDirection: 'desc'
};

const DEFAULT_PRESETS: FilterPreset[] = [
  {
    id: 'preset-conservative',
    name: 'Conservador (+4% Edge, Principales)',
    mode: 'VALUE',
    settings: {
      minEdge: 4.0,
      minOdds: 1.30,
      maxOdds: 2.60,
      minConfidence: 65,
      selectedMarkets: ['MONEYLINE', 'SPREAD', 'TOTAL']
    },
    createdAt: '2026-10-21'
  },
  {
    id: 'preset-high-prob',
    name: 'Alta Certeza (>68% Win Prob)',
    mode: 'HIGH_PROB',
    settings: {
      minProb: 68.0,
      minOdds: 1.20,
      maxOdds: 2.30,
      minConfidence: 60,
      selectedMarkets: ['MONEYLINE', 'PLAYER_PROPS', 'SPREAD']
    },
    createdAt: '2026-10-21'
  },
  {
    id: 'preset-props',
    name: 'Player Props (+5% Edge)',
    mode: 'VALUE',
    settings: {
      minEdge: 5.0,
      minOdds: 1.50,
      maxOdds: 3.50,
      selectedMarkets: ['PLAYER_PROPS']
    },
    createdAt: '2026-10-21'
  }
];

export default function App() {
  // Data State
  const [games, setGames] = useState<GameSummary[]>([]);
  const [recommendations, setRecommendations] = useState<BetRecommendation[]>([]);
  const [activeSource, setActiveSource] = useState<'ESPN' | 'FALLBACK'>('ESPN');
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [modelState, setModelState] = useState<ModelCalibrationState | null>(null);
  const [bankroll, setBankroll] = useState<BankrollState | null>(null);
  const [auditLogs, setAuditLogs] = useState<BetAuditLog[]>([]);
  const [marketPerformance, setMarketPerformance] = useState<any>({});
  const [clvSummary, setClvSummary] = useState({ avgClvPct: 4.8, positiveClvCount: 5, totalTracked: 6 });

  // Filter & Preset State (Persisted in localStorage)
  const [filters, setFilters] = useState<FilterSettings>(() => {
    try {
      const saved = localStorage.getItem('baloncesto_filters');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return DEFAULT_FILTERS;
  });

  const [presets, setPresets] = useState<FilterPreset[]>(() => {
    try {
      const saved = localStorage.getItem('baloncesto_presets');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return DEFAULT_PRESETS;
  });

  // Selected Game Filter (when user clicks a match card in the carousel)
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<'ALL' | 'MATCHES' | 'BETS' | 'FILTERS'>('ALL');

  // Theme State (Dark / Light)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('baloncesto_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (e) {}
    return 'dark';
  });

  useEffect(() => {
    if (theme === 'light') {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      document.body.classList.remove('dark');
      document.body.classList.add('light');
    } else {
      document.documentElement.classList.remove('light');
      document.documentElement.classList.add('dark');
      document.body.classList.remove('light');
      document.body.classList.add('dark');
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('baloncesto_theme', next);
      } catch (e) {}
      if (firebaseUser) {
        saveUserSettingsToCloud(firebaseUser.uid, {
          currency,
          theme: next,
          initialBankroll: bankroll?.currentBankroll || 1000,
          isPaperTrading: false,
          updatedAt: new Date().toISOString()
        });
      }
      return next;
    });
  };

  // Currency State ('USD' | 'COP') - Persisted across application
  const [currency, setCurrency] = useState<Currency>(() => {
    try {
      const saved = localStorage.getItem('baloncesto_currency');
      if (saved === 'COP' || saved === 'USD') return saved;
    } catch (e) {}
    return 'USD';
  });

  const handleChangeCurrency = (newCurrency: Currency) => {
    setCurrency(newCurrency);
    try {
      localStorage.setItem('baloncesto_currency', newCurrency);
    } catch (e) {}
    if (firebaseUser) {
      saveUserSettingsToCloud(firebaseUser.uid, {
        currency: newCurrency,
        theme,
        initialBankroll: bankroll?.currentBankroll || 1000,
        isPaperTrading: false,
        updatedAt: new Date().toISOString()
      });
    }
    showToast(`Moneda cambiada a ${newCurrency} (${newCurrency === 'COP' ? 'Pesos Colombianos' : 'Dólares USD'}).`);
  };

  const toggleCurrency = () => {
    handleChangeCurrency(currency === 'USD' ? 'COP' : 'USD');
  };

  // Firebase User & Cloud State (Supports Google and Any Email Provider)
  const [firebaseUser, setFirebaseUser] = useState<User | AppUser | null>(() => getStoredUserSession());
  const [showFirebaseModal, setShowFirebaseModal] = useState(false);

  // Modal Dialogs State
  const [analyzingBet, setAnalyzingBet] = useState<BetRecommendation | null>(null);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [showBacktestModal, setShowBacktestModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // IDEA 4: Correlated Parlay Slip State
  const [parlayBets, setParlayBets] = useState<BetRecommendation[]>([]);
  const [isParlayOpen, setIsParlayOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Firebase Auth & Cloud Sync Observer: Auto-loads user cloud settings and bets upon sign-in
  useEffect(() => {
    const syncUserData = async (uid: string) => {
      try {
        // Restore user settings
        const cloudSettings = await getUserSettingsFromCloud(uid);
        if (cloudSettings) {
          if (cloudSettings.currency) {
            setCurrency(cloudSettings.currency);
            try { localStorage.setItem('baloncesto_currency', cloudSettings.currency); } catch (e) {}
          }
          if (cloudSettings.theme) {
            setTheme(cloudSettings.theme);
            try { localStorage.setItem('baloncesto_theme', cloudSettings.theme); } catch (e) {}
          }
        }

        // Restore user calibration
        const cloudCalibration = await getUserCalibrationFromCloud(uid);
        if (cloudCalibration) {
          setModelState(cloudCalibration);
        }

        // Restore user bets
        const cloudBets = await getUserBetsFromCloud(uid);
        if (cloudBets && cloudBets.length > 0) {
          setAuditLogs(cloudBets);
        }
      } catch (err) {
        console.error('Error auto-syncing from Firebase:', err);
      }
    };

    // If an email session is already stored, restore cloud data on launch
    const storedUser = getStoredUserSession();
    if (storedUser) {
      setFirebaseUser(storedUser);
      syncUserData(storedUser.uid);
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setFirebaseUser(user);
        showToast(`Sesión conectada en Firebase: ${user.email || 'Usuario'}`);
        syncUserData(user.uid);
      }
    });
    return () => unsubscribe();
  }, []);

  // Fetch initial data
  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch('/api/nba/overview');
      const data = await res.json();
      if (data.success) {
        setGames(data.games || []);
        setRecommendations(data.recommendations || []);
        setActiveSource(data.source || 'ESPN');
        setLastUpdated(data.lastUpdated || new Date().toISOString());
        setModelState(data.modelState);
        setBankroll(data.bankroll);
        setMarketPerformance(data.marketPerformance || {});
        setClvSummary(data.clvSummary || { avgClvPct: 4.8, positiveClvCount: 5, totalTracked: 6 });
      }
    } catch (err) {
      console.error('Error fetching overview:', err);
    } finally {
      setIsRefreshing(false);
    }

    // Also fetch audit logs
    try {
      const auditRes = await fetch('/api/audit');
      const auditData = await auditRes.json();
      if (auditData.success) {
        setAuditLogs(auditData.logs || []);
      }
    } catch (e) {}
  };

  useEffect(() => {
    loadData();
    // Refresh feed automatically every 90 seconds
    const interval = setInterval(loadData, 90000);
    return () => clearInterval(interval);
  }, []);

  // Save filters to localStorage whenever modified
  useEffect(() => {
    try {
      localStorage.setItem('baloncesto_filters', JSON.stringify(filters));
    } catch (e) {}
  }, [filters]);

  // Save presets to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('baloncesto_presets', JSON.stringify(presets));
    } catch (e) {}
  }, [presets]);

  // Preset Handlers
  const handleSavePreset = (name: string) => {
    const newPreset: FilterPreset = {
      id: `preset-${Date.now()}`,
      name,
      mode: filters.mode,
      settings: { ...filters },
      createdAt: new Date().toISOString().split('T')[0]
    };
    setPresets((prev) => [...prev, newPreset]);
    showToast(`Preset "${name}" guardado.`);
  };

  const handleLoadPreset = (preset: FilterPreset) => {
    setFilters({
      ...filters,
      ...preset.settings,
      mode: preset.mode,
      sortField: preset.mode === 'VALUE' ? 'edge' : 'modelProb',
      sortDirection: 'desc'
    });
    showToast(`Preset "${preset.name}" aplicado.`);
  };

  const handleDeletePreset = (id: string) => {
    setPresets((prev) => prev.filter((p) => p.id !== id));
  };

  const handleResetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    showToast('Filtros restablecidos a los valores por defecto.');
  };

  // Sorting Handler
  const handleSortChange = (field: any) => {
    if (filters.sortField === field) {
      setFilters({
        ...filters,
        sortDirection: filters.sortDirection === 'asc' ? 'desc' : 'asc'
      });
    } else {
      setFilters({
        ...filters,
        sortField: field,
        sortDirection: 'desc'
      });
    }
  };

  // Place Paper Bet Handler
  const handlePlaceBet = async (bet: BetRecommendation) => {
    try {
      const res = await fetch('/api/bankroll/bet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bet: {
            gameId: bet.gameId,
            gameDate: bet.gameDate,
            match: `${bet.awayTeam?.name || 'Vis'} @ ${bet.homeTeam?.name || 'Local'}`,
            marketType: bet.marketType,
            marketLabel: bet.marketLabel,
            selection: bet.selection,
            bookOdds: bet.bookOdds,
            modelProb: bet.modelProb,
            impliedProb: bet.bookImpliedProb,
            edge: bet.edge,
            stake: bet.suggestedStake || 25
          }
        })
      });
      const data = await res.json();
      if (data.success) {
        setBankroll(data.bankroll);
        setAuditLogs((prev) => [data.placed, ...prev]);
        // Auto-save to Firebase Firestore in real-time
        if (firebaseUser) {
          saveUserBetToCloud(firebaseUser.uid, data.placed);
          saveUserSettingsToCloud(firebaseUser.uid, {
            currency,
            theme,
            initialBankroll: data.bankroll.currentBankroll,
            isPaperTrading: false,
            updatedAt: new Date().toISOString()
          });
        }
        showToast(`Apuesta registrada: ${bet.selection} ($${bet.suggestedStake})`);
      }
    } catch (e) {
      console.error(e);
    }
  };

  // IDEA 4: Parlay Slip Handlers
  const handleToggleParlayLeg = (bet: BetRecommendation) => {
    setParlayBets((prev) => {
      const exists = prev.some((b) => b.id === bet.id);
      if (exists) {
        showToast(`Quitada del boleto: ${bet.selection}`);
        return prev.filter((b) => b.id !== bet.id);
      } else {
        if (prev.length >= 6) {
          showToast('Máximo 6 selecciones por combinada.');
          return prev;
        }
        showToast(`Añadida al boleto inteligente: ${bet.selection}`);
        setIsParlayOpen(true);
        return [...prev, bet];
      }
    });
  };

  const handlePlaceParlay = async (parlay: CorrelatedParlay, stake: number) => {
    try {
      const matchLabel = `SGP Combinada (${parlay.legs.length} selecciones)`;
      const res = await fetch('/api/bankroll/bet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bet: {
            gameId: parlay.id,
            gameDate: new Date().toISOString(),
            match: matchLabel,
            marketType: 'TEAM_PROPS',
            marketLabel: `Combinada SGP (${parlay.correlationType === 'POSITIVE_SYNERGY' ? 'Correlacionada' : 'Multievento'})`,
            selection: parlay.legs.map((l) => l.selection).join(' & '),
            bookOdds: parlay.combinedBookOdds,
            modelProb: Number(((1 / parlay.correlatedTrueOdds) * 100).toFixed(1)),
            impliedProb: Number(((1 / parlay.combinedBookOdds) * 100).toFixed(1)),
            edge: parlay.parlayEvPct,
            stake: stake
          }
        })
      });
      const data = await res.json();
      if (data.success) {
        setBankroll(data.bankroll);
        setAuditLogs((prev) => [data.placed, ...prev]);
        // Auto-save parlay to Firebase Firestore in real-time
        if (firebaseUser) {
          saveUserBetToCloud(firebaseUser.uid, data.placed);
          saveUserSettingsToCloud(firebaseUser.uid, {
            currency,
            theme,
            initialBankroll: data.bankroll.currentBankroll,
            isPaperTrading: false,
            updatedAt: new Date().toISOString()
          });
        }
        setParlayBets([]);
        setIsParlayOpen(false);
        showToast(`¡Combinada colocada! Cuota ${parlay.combinedBookOdds.toFixed(2)} ($${stake})`);
      }
    } catch (e) {
      console.error('Error al colocar parlay:', e);
      showToast('Error al colocar la combinada.');
    }
  };

  // Settle Bet in Audit Handler (Auto-saved to Firebase)
  const handleSettleBet = async (betId: string, status: 'WIN' | 'LOSS' | 'PUSH', score: string, closingOdds?: number) => {
    try {
      const res = await fetch('/api/audit/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ betId, resultStatus: status, actualScore: score, closingOdds })
      });
      const data = await res.json();
      if (data.success) {
        setAuditLogs((prev) =>
          prev.map((log) => (log.id === betId ? data.settled : log))
        );
        setBankroll(data.bankroll);
        setMarketPerformance(data.marketPerformance);
        // Auto-save settled result to Firebase Firestore
        if (firebaseUser) {
          saveUserBetToCloud(firebaseUser.uid, data.settled);
          saveUserSettingsToCloud(firebaseUser.uid, {
            currency,
            theme,
            initialBankroll: data.bankroll.currentBankroll,
            isPaperTrading: false,
            updatedAt: new Date().toISOString()
          });
        }
        showToast(`Apuesta liquidada como ${status}.`);
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Bankroll update handler (Auto-saved to Firebase)
  const handleUpdateBankroll = async (initial: number, isPaperTrading: boolean) => {
    try {
      const res = await fetch('/api/bankroll/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initial, isPaperTrading })
      });
      const data = await res.json();
      if (data.success) {
        setBankroll(data.bankroll);
        if (firebaseUser) {
          saveUserSettingsToCloud(firebaseUser.uid, {
            currency,
            theme,
            initialBankroll: initial,
            isPaperTrading,
            updatedAt: new Date().toISOString()
          });
        }
        showToast('Configuración de Bankroll guardada.');
      }
    } catch (e) {}
  };

  const handleResetBankroll = async () => {
    try {
      const res = await fetch('/api/bankroll/reset', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setBankroll(data.bankroll);
        if (firebaseUser) {
          saveUserSettingsToCloud(firebaseUser.uid, {
            currency,
            theme,
            initialBankroll: data.bankroll.initialBankroll || 1000,
            isPaperTrading: false,
            updatedAt: new Date().toISOString()
          });
        }
        showToast('Bankroll reiniciado.');
      }
    } catch (e) {}
  };

  // Reset complete audit and historical bets handler (Clears in Firebase too)
  const handleResetAuditHistory = async () => {
    try {
      const res = await fetch('/api/audit/reset', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setAuditLogs(data.logs || []);
        setBankroll(data.bankroll);
        setMarketPerformance(data.marketPerformance || {});
        setClvSummary(data.clvSummary || { avgClvPct: 0, positiveClvCount: 0, totalTracked: 0 });
        if (firebaseUser) {
          clearUserBetsInCloud(firebaseUser.uid);
          saveUserSettingsToCloud(firebaseUser.uid, {
            currency,
            theme,
            initialBankroll: data.bankroll.currentBankroll || 1000,
            isPaperTrading: false,
            updatedAt: new Date().toISOString()
          });
        }
        showToast('Historial de apuestas y saldo restablecidos a cero.');
      }
    } catch (e) {
      console.error('Error al restablecer historial:', e);
      showToast('Error al restablecer el historial.');
    }
  };

  // Filtering & Sorting Pipeline
  const filteredBets = useMemo(() => {
    return recommendations.filter((bet) => {
      // Game-specific filter if user selected a game in the carousel
      if (selectedGameId && bet.gameId !== selectedGameId) {
        return false;
      }

      // Mode filtering
      if (filters.mode === 'VALUE') {
        if (bet.edge < filters.minEdge) return false;
        if (bet.evPct <= 0) return false;
      } else {
        // High Probability mode
        if (bet.modelProb < filters.minProb) return false;
      }

      // Odds Range
      if (bet.bookOdds < filters.minOdds || bet.bookOdds > filters.maxOdds) return false;

      // Market selection
      if (!filters.selectedMarkets.includes(bet.marketType)) return false;

      // Confidence threshold
      if (bet.confidenceScore < filters.minConfidence) return false;

      // Injury filter
      if (filters.onlyInjuryGames) {
        const hasOutOrGtd = bet.injuries && bet.injuries.some((i) => i.status === 'Out' || i.status === 'GTD');
        if (!hasOutOrGtd) return false;
      }

      // IDEA 3: Only Sharp Money (Dinero Inteligente)
      if (filters.onlySharpMoney && !bet.sharpSignal?.isSharpAction) {
        return false;
      }

      // IDEA 2: Preferred Bookmaker (Line Shopping)
      if (filters.preferredBookmaker && filters.preferredBookmaker !== 'ALL') {
        if (bet.bookmakers && bet.bookmakers.bestBook !== filters.preferredBookmaker) {
          return false;
        }
      }

      // Search query
      if (filters.searchQuery.trim()) {
        const q = filters.searchQuery.toLowerCase();
        const matchSelection = bet.selection.toLowerCase().includes(q);
        const matchMarket = bet.marketLabel.toLowerCase().includes(q);
        const matchHome = bet.homeTeam?.name?.toLowerCase().includes(q) || bet.homeTeam?.abbrev?.toLowerCase().includes(q);
        const matchAway = bet.awayTeam?.name?.toLowerCase().includes(q) || bet.awayTeam?.abbrev?.toLowerCase().includes(q);
        if (!matchSelection && !matchMarket && !matchHome && !matchAway) return false;
      }

      return true;
    }).sort((a: any, b: any) => {
      const field = filters.sortField;
      const dir = filters.sortDirection === 'asc' ? 1 : -1;
      if (a[field] < b[field]) return -1 * dir;
      if (a[field] > b[field]) return 1 * dir;
      return 0;
    });
  }, [recommendations, filters, selectedGameId]);

  // Projected ROI of current Value Bets
  const projectedRoi = useMemo(() => {
    const valueBets = recommendations.filter((r) => r.edge > 0);
    if (valueBets.length === 0) return 10.5;
    const avgEdge = valueBets.reduce((acc, r) => acc + r.edge, 0) / valueBets.length;
    return Number((avgEdge * 1.15).toFixed(1));
  }, [recommendations]);

  const availableTeams = useMemo(() => {
    const set = new Set<string>();
    for (const g of games) {
      if (g.homeTeam?.abbrev) set.add(g.homeTeam.abbrev);
      if (g.awayTeam?.abbrev) set.add(g.awayTeam.abbrev);
    }
    return Array.from(set);
  }, [games]);

  return (
    <div className={`min-h-screen flex flex-col selection:bg-emerald-500 selection:text-zinc-950 transition-colors pb-20 sm:pb-6 ${
      theme === 'dark' ? 'bg-[#090d16] text-zinc-100' : 'bg-[#f8fafc] text-slate-900'
    }`}>
      {/* Top Navigation Bar: "baloncesto" */}
      <Header
        activeSource={activeSource}
        isRefreshing={isRefreshing}
        onRefresh={loadData}
        lastUpdated={lastUpdated}
        bankroll={bankroll}
        onOpenAudit={() => setShowAuditModal(true)}
        onOpenBacktest={() => setShowBacktestModal(true)}
        onOpenSettings={() => setShowSettingsModal(true)}
        onOpenFirebase={() => setShowFirebaseModal(true)}
        firebaseUser={firebaseUser}
        theme={theme}
        onToggleTheme={toggleTheme}
        currency={currency}
        onToggleCurrency={toggleCurrency}
      />

      {/* Main Content Area */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-2.5 py-3 sm:px-6 sm:py-6 space-y-3 sm:space-y-6">
        {/* Top Summary Stats Cards */}
        <TopStatsSummary
          totalValueBets={recommendations.filter((r) => r.isPositiveValue).length}
          projectedRoi={projectedRoi}
          modelState={modelState}
          bankroll={bankroll}
          clvSummary={clvSummary}
          onOpenAudit={() => setShowAuditModal(true)}
          theme={theme}
          currency={currency}
        />

        {/* Responsive Section Bar for Mobile / Desktop */}
        <div className={`flex items-center justify-between border-b pb-2 ${
          theme === 'dark' ? 'border-zinc-800' : 'border-slate-200'
        }`}>
          <div className="flex items-center space-x-1 sm:space-x-2 text-xs font-semibold overflow-x-auto">
            <button
              onClick={() => setActiveView('ALL')}
              className={`rounded-lg px-2.5 sm:px-3 py-1.5 transition text-xs whitespace-nowrap ${
                activeView === 'ALL'
                  ? theme === 'dark' ? 'bg-zinc-800 text-white font-bold border border-zinc-700' : 'bg-slate-200 text-slate-900 font-bold border border-slate-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Todo
            </button>
            <button
              onClick={() => setActiveView('MATCHES')}
              className={`rounded-lg px-2.5 sm:px-3 py-1.5 transition text-xs whitespace-nowrap ${
                activeView === 'MATCHES'
                  ? theme === 'dark' ? 'bg-zinc-800 text-white font-bold border border-zinc-700' : 'bg-slate-200 text-slate-900 font-bold border border-slate-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Partidos ({games.length})
            </button>
            <button
              onClick={() => setActiveView('BETS')}
              className={`rounded-lg px-2.5 sm:px-3 py-1.5 transition text-xs whitespace-nowrap ${
                activeView === 'BETS'
                  ? theme === 'dark' ? 'bg-zinc-800 text-white font-bold border border-zinc-700' : 'bg-slate-200 text-slate-900 font-bold border border-slate-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Apuestas ({filteredBets.length})
            </button>
            <button
              onClick={() => setActiveView('FILTERS')}
              className={`sm:hidden rounded-lg px-2.5 py-1.5 transition text-xs whitespace-nowrap ${
                activeView === 'FILTERS'
                  ? theme === 'dark' ? 'bg-zinc-800 text-white font-bold border border-zinc-700' : 'bg-slate-200 text-slate-900 font-bold border border-slate-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Filtros
            </button>
          </div>

          {selectedGameId && (
            <div className="text-xs text-zinc-400 flex items-center space-x-1.5 shrink-0 ml-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
              <span className="hidden sm:inline">1 Partido filtrado</span>
              <button
                onClick={() => setSelectedGameId(null)}
                className="text-emerald-500 hover:underline font-bold"
              >
                (Ver todos)
              </button>
            </div>
          )}
        </div>

        {/* 1. Games Carousel / Match Board */}
        {(activeView === 'ALL' || activeView === 'MATCHES') && (
          <GamesCarousel
            games={games}
            recommendations={recommendations}
            selectedGameId={selectedGameId}
            onSelectGame={setSelectedGameId}
            onAnalyzeGame={(bet) => setAnalyzingBet(bet)}
            onPlaceBet={handlePlaceBet}
            theme={theme}
          />
        )}

        {/* 2. Interactive Filter Panel */}
        {(activeView === 'ALL' || activeView === 'BETS' || activeView === 'FILTERS') && (
          <FilterPanel
            filters={filters}
            onChange={setFilters}
            onReset={handleResetFilters}
            presets={presets}
            onSavePreset={handleSavePreset}
            onLoadPreset={handleLoadPreset}
            onDeletePreset={handleDeletePreset}
            matchingCount={filteredBets.length}
            totalGamesCount={games.length}
            availableTeams={availableTeams}
            theme={theme}
          />
        )}

        {/* 3. Bets Data Table & Mobile Cards */}
        {(activeView === 'ALL' || activeView === 'BETS') && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
              <span>
                Mostrando <strong className={theme === 'dark' ? 'text-white' : 'text-slate-900 font-bold font-mono'}>{filteredBets.length}</strong> apuestas
                {selectedGameId ? ' para el partido seleccionado' : ` en ${games.length} partidos`}
              </span>
              {filteredBets.length === 0 && (
                <button
                  onClick={handleResetFilters}
                  className="rounded bg-emerald-500/20 px-2.5 py-1 text-emerald-500 border border-emerald-500/30 hover:bg-emerald-500/30 font-semibold"
                >
                  Restablecer Filtros
                </button>
              )}
            </div>

            <BetsTable
              bets={filteredBets}
              filters={filters}
              onSortChange={handleSortChange}
              onAnalyzeBet={(bet) => setAnalyzingBet(bet)}
              onPlaceBet={handlePlaceBet}
              onToggleParlayLeg={handleToggleParlayLeg}
              isBetInParlay={(id) => parlayBets.some((b) => b.id === id)}
              isPaperTrading={bankroll?.isPaperTrading ?? true}
              onResetFilters={handleResetFilters}
              theme={theme}
              currency={currency}
            />
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Toolbar (Optimized for Smartphones) */}
      <nav className={`sm:hidden fixed bottom-0 left-0 right-0 z-40 border-t backdrop-blur-lg flex justify-around py-2 px-1 text-[10px] font-semibold transition-colors ${
        theme === 'dark'
          ? 'bg-zinc-950/95 border-zinc-800 text-zinc-400'
          : 'bg-white/95 border-slate-200 text-slate-700 shadow-lg'
      }`}>
        <button
          onClick={() => setActiveView('MATCHES')}
          className={`flex flex-col items-center py-1 px-1.5 rounded-lg transition ${
            activeView === 'MATCHES' ? 'text-emerald-500 font-bold' : ''
          }`}
        >
          <span>Partidos</span>
          <span className="text-[9px] opacity-70">({games.length})</span>
        </button>

        <button
          onClick={() => setActiveView('ALL')}
          className={`flex flex-col items-center py-1 px-1.5 rounded-lg transition ${
            activeView === 'ALL' ? 'text-emerald-500 font-bold' : ''
          }`}
        >
          <span>Principal</span>
          <span className="text-[9px] opacity-70">Todo</span>
        </button>

        <button
          onClick={() => setActiveView('BETS')}
          className={`flex flex-col items-center py-1 px-1.5 rounded-lg transition ${
            activeView === 'BETS' ? 'text-emerald-500 font-bold' : ''
          }`}
        >
          <span>Apuestas</span>
          <span className="text-[9px] opacity-70">({filteredBets.length})</span>
        </button>

        <button
          onClick={() => setShowAuditModal(true)}
          className="flex flex-col items-center py-1 px-1.5 rounded-lg transition"
        >
          <span>Historial</span>
          <span className="text-[9px] opacity-70">Auditoría</span>
        </button>

        <button
          onClick={() => setShowFirebaseModal(true)}
          className="flex flex-col items-center py-1 px-1.5 rounded-lg text-cyan-400 transition"
        >
          <span>☁️ Nube</span>
          <span className="text-[9px] opacity-70">Firebase</span>
        </button>

        <button
          onClick={toggleCurrency}
          className="flex flex-col items-center py-1 px-1.5 rounded-lg text-emerald-500 font-mono transition"
          title={`Moneda actual: ${currency}. Toca para cambiar a ${currency === 'USD' ? 'COP' : 'USD'}.`}
        >
          <span className="font-bold">{currency}</span>
          <span className="text-[9px] opacity-70">Moneda</span>
        </button>

        <button
          onClick={toggleTheme}
          className="flex flex-col items-center py-1 px-1.5 rounded-lg text-amber-500 transition"
        >
          <span>{theme === 'dark' ? '☀️' : '🌙'}</span>
          <span className="text-[9px] opacity-70">Tema</span>
        </button>
      </nav>

      {/* Toast Notification */}
      {toastMessage && (
        <div className={`fixed bottom-16 sm:bottom-5 right-4 z-50 flex items-center space-x-2 rounded-xl border px-4 py-3 text-xs font-semibold shadow-2xl backdrop-blur-md ${
          theme === 'dark'
            ? 'border-emerald-500/40 bg-zinc-900/95 text-emerald-300'
            : 'border-emerald-500/50 bg-white/95 text-emerald-800 shadow-emerald-500/10'
        }`}>
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Pure Mathematical & Statistical Factor Breakdown Modal (NO AI) */}
      {analyzingBet && (
        <StatisticalBreakdownModal
          bet={analyzingBet}
          onClose={() => setAnalyzingBet(null)}
          onPlaceBet={handlePlaceBet}
          theme={theme}
          currency={currency}
        />
      )}

      {/* Audit & Settlement Modal */}
      {showAuditModal && (
        <HistoricalAuditModal
          logs={auditLogs}
          marketPerformance={marketPerformance}
          clvSummary={clvSummary}
          onClose={() => setShowAuditModal(false)}
          onSettleBet={handleSettleBet}
          onResetHistory={handleResetAuditHistory}
          theme={theme}
          currency={currency}
        />
      )}

      {/* Backtesting Simulator Modal */}
      {showBacktestModal && (
        <BacktestModal
          onClose={() => setShowBacktestModal(false)}
          theme={theme}
          currency={currency}
        />
      )}

      {/* Settings & Bankroll Configuration Modal */}
      {showSettingsModal && (
        <SettingsAndAlertsModal
          bankroll={bankroll}
          onUpdateBankroll={handleUpdateBankroll}
          onResetBankroll={handleResetBankroll}
          onResetAuditHistory={handleResetAuditHistory}
          onClose={() => setShowSettingsModal(false)}
          theme={theme}
          currency={currency}
          onChangeCurrency={handleChangeCurrency}
        />
      )}

      {/* Firebase Cloud Sync & User Profile Modal */}
      {showFirebaseModal && (
        <FirebaseAuthModal
          currentUser={firebaseUser}
          onUserChanged={setFirebaseUser}
          onClose={() => setShowFirebaseModal(false)}
          theme={theme}
          currency={currency}
          onChangeCurrency={handleChangeCurrency}
          bankroll={bankroll}
          onUpdateBankroll={handleUpdateBankroll}
          modelState={modelState}
          onUpdateModelState={setModelState}
          auditLogs={auditLogs}
          onUpdateAuditLogs={setAuditLogs}
          onShowToast={showToast}
        />
      )}

      {/* IDEA 4: Interactive Correlated Parlay Slip */}
      <CorrelatedParlaySlip
        selectedBets={parlayBets}
        onRemoveBet={(betId) => setParlayBets((prev) => prev.filter((b) => b.id !== betId))}
        onClearAll={() => setParlayBets([])}
        onPlaceParlay={handlePlaceParlay}
        isOpen={isParlayOpen}
        onToggleOpen={() => setIsParlayOpen((prev) => !prev)}
        bankroll={bankroll?.currentBankroll || 1000}
        currency={currency}
        theme={theme}
      />
    </div>
  );
}
