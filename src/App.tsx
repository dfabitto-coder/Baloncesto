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
  TopMarketsTab
} from './components/TopMarketsTab.tsx';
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
import {
  computeDynamicMetrics,
  fetchOverviewHybrid,
  evaluateAllBoardHybrid,
  auditManager
} from './services/quantRuntime.ts';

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
  const [baseModelState, setBaseModelState] = useState<ModelCalibrationState | null>(null);

  // Persisted Bankroll Config & Audit Logs (works on Express, Vercel, and Firebase)
  const [initialBankroll, setInitialBankroll] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('baloncesto_initial_bankroll');
      if (saved && !isNaN(Number(saved)) && Number(saved) > 0) return Number(saved);
    } catch (e) {}
    return 1000;
  });

  const [isPaperTrading, setIsPaperTrading] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('baloncesto_paper_trading');
      if (saved !== null) return saved === 'true';
    } catch (e) {}
    return false;
  });

  const [auditLogs, setAuditLogs] = useState<BetAuditLog[]>(() => {
    try {
      const saved = localStorage.getItem('baloncesto_audit_logs');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return auditManager.getAuditLogs();
  });

  // Persist auditLogs to localStorage whenever they change
  useEffect(() => {
    try {
      localStorage.setItem('baloncesto_audit_logs', JSON.stringify(auditLogs));
    } catch (e) {}
  }, [auditLogs]);

  // Dynamically compute Bankroll, ROI, Historical Accuracy, Market Performance, and CLV in real time
  const dynamicMetrics = useMemo(
    () =>
      computeDynamicMetrics(
        auditLogs,
        recommendations,
        initialBankroll,
        isPaperTrading,
        baseModelState
      ),
    [auditLogs, recommendations, initialBankroll, isPaperTrading, baseModelState]
  );

  const bankroll = dynamicMetrics.bankroll;
  const marketPerformance = dynamicMetrics.marketPerformance;
  const modelState = dynamicMetrics.modelState;
  const clvSummary = dynamicMetrics.clvSummary;
  const projectedRoi = dynamicMetrics.projectedRoi;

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
  const [activeView, setActiveView] = useState<'MAIN' | 'TOP_MARKETS' | 'HISTORY'>('MAIN');
  const [isEvaluatingBoard, setIsEvaluatingBoard] = useState(false);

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
          if (cloudSettings.initialBankroll && cloudSettings.initialBankroll > 0) {
            setInitialBankroll(cloudSettings.initialBankroll);
            try { localStorage.setItem('baloncesto_initial_bankroll', String(cloudSettings.initialBankroll)); } catch (e) {}
          }
        }

        // Restore user calibration
        const cloudCalibration = await getUserCalibrationFromCloud(uid);
        if (cloudCalibration) {
          setBaseModelState(cloudCalibration);
        }

        // Restore user bets
        const cloudBets = await getUserBetsFromCloud(uid);
        if (cloudBets && cloudBets.length > 0) {
          setAuditLogs((prev) => {
            const cloudIds = new Set(cloudBets.map((b) => b.id));
            const merged = [...cloudBets, ...prev.filter((p) => !cloudIds.has(p.id))];
            return merged;
          });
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

  // Fetch initial data (Hybrid Express / Direct ESPN + Quant Engine for Vercel)
  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const data = await fetchOverviewHybrid(bankroll?.currentBankroll || initialBankroll);
      if (data && data.success) {
        setGames(data.games || []);
        setRecommendations(data.recommendations || []);
        setActiveSource(data.source || 'ESPN');
        setLastUpdated(data.lastUpdated || new Date().toISOString());
        if (data.modelState) setBaseModelState(data.modelState);

        // Merge any newly settled learning bets into auditLogs
        if (data.learningResult?.settledBets && data.learningResult.settledBets.length > 0) {
          setAuditLogs((prev) => {
            const existingIds = new Set(prev.map((l) => l.id));
            const newItems = data.learningResult.settledBets.filter((b: BetAuditLog) => !existingIds.has(b.id));
            return newItems.length > 0 ? [...newItems, ...prev] : prev;
          });
        }

        if (data.learningResult?.recalibrated && firebaseUser && data.modelState) {
          saveUserCalibrationToCloud(firebaseUser.uid, data.modelState);
        }
      }
    } catch (err) {
      console.error('Error fetching overview:', err);
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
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

  // Place Bet Handler (Works on both Express backend and Vercel client-side runtime)
  const handlePlaceBet = async (bet: BetRecommendation) => {
    const stake = bet.suggestedStake || 25;
    const newEntry: BetAuditLog = {
      id: `audit-${Date.now()}`,
      gameId: bet.gameId,
      gameDate: bet.gameDate ? bet.gameDate.split('T')[0] : new Date().toISOString().split('T')[0],
      match: `${bet.awayTeam?.name || 'Vis'} @ ${bet.homeTeam?.name || 'Local'}`,
      marketType: bet.marketType,
      marketLabel: bet.marketLabel,
      selection: bet.selection,
      bookOdds: bet.bookOdds,
      modelProb: bet.modelProb,
      impliedProb: bet.bookImpliedProb,
      edge: bet.edge,
      suggestedStake: stake,
      actualStake: stake,
      resultStatus: 'PENDING',
      pnl: 0,
      simulated: isPaperTrading,
      timestamp: new Date().toISOString()
    };

    try {
      fetch('/api/bankroll/bet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bet: { ...newEntry, stake } })
      }).catch(() => {});
    } catch (e) {}

    setAuditLogs((prev) => [newEntry, ...prev]);

    if (firebaseUser) {
      saveUserBetToCloud(firebaseUser.uid, newEntry);
      saveUserSettingsToCloud(firebaseUser.uid, {
        currency,
        theme,
        initialBankroll,
        isPaperTrading,
        updatedAt: new Date().toISOString()
      });
    }
    showToast(`Apuesta registrada: ${bet.selection} ($${stake})`);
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
    const matchLabel = `SGP Combinada (${parlay.legs.length} selecciones)`;
    const newEntry: BetAuditLog = {
      id: `audit-parlay-${Date.now()}`,
      gameId: parlay.id,
      gameDate: new Date().toISOString().split('T')[0],
      match: matchLabel,
      marketType: 'TEAM_PROPS',
      marketLabel: `Combinada SGP (${parlay.correlationType === 'POSITIVE_SYNERGY' ? 'Correlacionada' : 'Multievento'})`,
      selection: parlay.legs.map((l) => l.selection).join(' & '),
      bookOdds: parlay.combinedBookOdds,
      modelProb: Number(((1 / parlay.correlatedTrueOdds) * 100).toFixed(1)),
      impliedProb: Number(((1 / parlay.combinedBookOdds) * 100).toFixed(1)),
      edge: parlay.parlayEvPct,
      suggestedStake: stake,
      actualStake: stake,
      resultStatus: 'PENDING',
      pnl: 0,
      simulated: isPaperTrading,
      timestamp: new Date().toISOString()
    };

    try {
      fetch('/api/bankroll/bet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bet: { ...newEntry, stake } })
      }).catch(() => {});
    } catch (e) {}

    setAuditLogs((prev) => [newEntry, ...prev]);

    if (firebaseUser) {
      saveUserBetToCloud(firebaseUser.uid, newEntry);
      saveUserSettingsToCloud(firebaseUser.uid, {
        currency,
        theme,
        initialBankroll,
        isPaperTrading,
        updatedAt: new Date().toISOString()
      });
    }
    setParlayBets([]);
    setIsParlayOpen(false);
    showToast(`¡Combinada colocada! Cuota ${parlay.combinedBookOdds.toFixed(2)} ($${stake})`);
  };

  // Settle Bet in Audit Handler (Immediately updates Bankroll, ROI, Accuracy, Top Markets & Firebase)
  const handleSettleBet = async (
    betId: string,
    status: 'WIN' | 'LOSS' | 'PUSH',
    score: string,
    closingOdds?: number
  ) => {
    let settledItem: BetAuditLog | null = null;

    setAuditLogs((prev) =>
      prev.map((log) => {
        if (log.id !== betId) return log;
        let pnl = 0;
        if (status === 'WIN') {
          pnl = Number((log.actualStake * (log.bookOdds - 1)).toFixed(2));
        } else if (status === 'LOSS') {
          pnl = -log.actualStake;
        }
        const close = closingOdds || Number((log.bookOdds - 0.05).toFixed(2));
        const clvPct = Number((((log.bookOdds / close) - 1) * 100).toFixed(2));
        const updated: BetAuditLog = {
          ...log,
          resultStatus: status,
          actualScore: score,
          closingOdds: close,
          clvPct,
          pnl
        };
        settledItem = updated;
        return updated;
      })
    );

    try {
      fetch('/api/audit/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ betId, resultStatus: status, actualScore: score, closingOdds })
      }).catch(() => {});
    } catch (e) {}

    if (firebaseUser && settledItem) {
      saveUserBetToCloud(firebaseUser.uid, settledItem);
    }
    showToast(`Apuesta liquidada como ${status === 'WIN' ? 'ACIERTO' : 'FALLO'}. Métricas y Bankroll actualizados.`);
  };

  // Bankroll update handler (Immediately updates state, localStorage, and Firebase)
  const handleUpdateBankroll = async (initial: number, paperTrading: boolean) => {
    const validInitial = Number(initial) > 0 ? Number(initial) : 1000;
    setInitialBankroll(validInitial);
    setIsPaperTrading(paperTrading);
    try {
      localStorage.setItem('baloncesto_initial_bankroll', String(validInitial));
      localStorage.setItem('baloncesto_paper_trading', String(paperTrading));
    } catch (e) {}

    try {
      fetch('/api/bankroll/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initial: validInitial, isPaperTrading: paperTrading })
      }).catch(() => {});
    } catch (e) {}

    if (firebaseUser) {
      saveUserSettingsToCloud(firebaseUser.uid, {
        currency,
        theme,
        initialBankroll: validInitial,
        isPaperTrading: paperTrading,
        updatedAt: new Date().toISOString()
      });
    }
    showToast('Configuración de Bankroll actualizada.');
  };

  const handleResetBankroll = async () => {
    setInitialBankroll(1000);
    try {
      localStorage.setItem('baloncesto_initial_bankroll', '1000');
    } catch (e) {}

    try {
      fetch('/api/bankroll/reset', { method: 'POST' }).catch(() => {});
    } catch (e) {}

    if (firebaseUser) {
      saveUserSettingsToCloud(firebaseUser.uid, {
        currency,
        theme,
        initialBankroll: 1000,
        isPaperTrading: false,
        updatedAt: new Date().toISOString()
      });
    }
    showToast('Bankroll base reiniciado a $1,000.');
  };

  // Reset complete audit and historical bets handler
  const handleResetAuditHistory = async () => {
    setAuditLogs([]);
    try {
      localStorage.setItem('baloncesto_audit_logs', JSON.stringify([]));
    } catch (e) {}

    try {
      fetch('/api/audit/reset', { method: 'POST' }).catch(() => {});
    } catch (e) {}

    if (firebaseUser) {
      clearUserBetsInCloud(firebaseUser.uid);
      saveUserSettingsToCloud(firebaseUser.uid, {
        currency,
        theme,
        initialBankroll,
        isPaperTrading: false,
        updatedAt: new Date().toISOString()
      });
    }
    showToast('Historial de apuestas restablecido a cero.');
  };

  // Evaluate all markets across all games on the current board (Hybrid Express / Browser for Vercel)
  const handleEvaluateAllBoard = async () => {
    setIsEvaluatingBoard(true);
    try {
      const result = await evaluateAllBoardHybrid(games, recommendations, auditLogs);
      if (result.newLogs) {
        setAuditLogs(result.newLogs);
      }
      if (result.modelState) {
        setBaseModelState(result.modelState);
        if (firebaseUser) {
          saveUserCalibrationToCloud(firebaseUser.uid, result.modelState);
        }
      }
      showToast(
        `¡Se evaluaron ${result.settledCount} predicciones de todos los mercados! Top Mercados y Acierto actualizados.`
      );
    } catch (e) {
      console.error('Error evaluando mercados:', e);
      showToast('Error al evaluar los mercados de la jornada.');
    } finally {
      setIsEvaluatingBoard(false);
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
        onOpenAudit={() => setActiveView('HISTORY')}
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
          totalValueBets={dynamicMetrics.totalValueBets}
          projectedRoi={projectedRoi}
          modelState={modelState}
          bankroll={bankroll}
          clvSummary={clvSummary}
          onOpenAudit={() => setActiveView('HISTORY')}
          theme={theme}
          currency={currency}
        />

        {/* Navigation Tabs: Principal | Top Mercados | Historial */}
        <div className={`flex items-center justify-between border-b pb-2 ${
          theme === 'dark' ? 'border-zinc-800' : 'border-slate-200'
        }`}>
          <div className="flex items-center space-x-1.5 sm:space-x-2 text-xs font-semibold overflow-x-auto">
            <button
              onClick={() => setActiveView('MAIN')}
              className={`rounded-lg px-3 sm:px-4 py-1.5 transition text-xs whitespace-nowrap cursor-pointer ${
                activeView === 'MAIN'
                  ? theme === 'dark' ? 'bg-emerald-600 text-white font-bold shadow-sm' : 'bg-emerald-600 text-white font-bold shadow-sm'
                  : theme === 'dark' ? 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800' : 'bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200'
              }`}
            >
              Principal ({games.length} Partidos • {filteredBets.length} Picks)
            </button>
            <button
              onClick={() => setActiveView('TOP_MARKETS')}
              className={`rounded-lg px-3 sm:px-4 py-1.5 transition text-xs whitespace-nowrap cursor-pointer ${
                activeView === 'TOP_MARKETS'
                  ? theme === 'dark' ? 'bg-emerald-600 text-white font-bold shadow-sm' : 'bg-emerald-600 text-white font-bold shadow-sm'
                  : theme === 'dark' ? 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800' : 'bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200'
              }`}
            >
              Top Mercados (% Acierto)
            </button>
            <button
              onClick={() => setActiveView('HISTORY')}
              className={`rounded-lg px-3 sm:px-4 py-1.5 transition text-xs whitespace-nowrap cursor-pointer ${
                activeView === 'HISTORY'
                  ? theme === 'dark' ? 'bg-emerald-600 text-white font-bold shadow-sm' : 'bg-emerald-600 text-white font-bold shadow-sm'
                  : theme === 'dark' ? 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800' : 'bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200'
              }`}
            >
              Historial ({auditLogs.length})
            </button>
          </div>

          {activeView === 'MAIN' && selectedGameId && (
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

        {/* TAB 1: PRINCIPAL (Shows Matches Carousel, Filter Panel, and Bets Table all together) */}
        {activeView === 'MAIN' && (
          <>
            <GamesCarousel
              games={games}
              recommendations={recommendations}
              selectedGameId={selectedGameId}
              onSelectGame={setSelectedGameId}
              onAnalyzeGame={(bet) => setAnalyzingBet(bet)}
              onPlaceBet={handlePlaceBet}
              theme={theme}
            />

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

            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
                <span>
                  Mostrando <strong className={theme === 'dark' ? 'text-white' : 'text-slate-900 font-bold font-mono'}>{filteredBets.length}</strong> predicciones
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
          </>
        )}

        {/* TAB 2: TOP MERCADOS (Evaluación de todos los mercados por partido + Top Ranking de Acierto) */}
        {activeView === 'TOP_MARKETS' && (
          <TopMarketsTab
            logs={auditLogs}
            marketPerformance={marketPerformance}
            games={games}
            recommendations={recommendations}
            onEvaluateAllBoard={handleEvaluateAllBoard}
            isEvaluating={isEvaluatingBoard}
            onPlaceBet={handlePlaceBet}
            onAnalyzeBet={(bet) => setAnalyzingBet(bet)}
            theme={theme}
            currency={currency}
          />
        )}

        {/* TAB 3: HISTORIAL (Inline Tab View - No Floating Modal) */}
        {activeView === 'HISTORY' && (
          <HistoricalAuditModal
            logs={auditLogs}
            marketPerformance={marketPerformance}
            clvSummary={clvSummary}
            onSettleBet={handleSettleBet}
            onResetHistory={handleResetAuditHistory}
            theme={theme}
            currency={currency}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Toolbar (Optimized for Smartphones) */}
      <nav className={`sm:hidden fixed bottom-0 left-0 right-0 z-40 border-t backdrop-blur-lg flex justify-around py-2 px-1 text-[10px] font-semibold transition-colors ${
        theme === 'dark'
          ? 'bg-zinc-950/95 border-zinc-800 text-zinc-400'
          : 'bg-white/95 border-slate-200 text-slate-700 shadow-lg'
      }`}>
        <button
          onClick={() => setActiveView('MAIN')}
          className={`flex flex-col items-center py-1 px-1.5 rounded-lg transition ${
            activeView === 'MAIN' ? 'text-emerald-500 font-bold' : ''
          }`}
        >
          <span>Principal</span>
          <span className="text-[9px] opacity-70">Todo</span>
        </button>

        <button
          onClick={() => setActiveView('TOP_MARKETS')}
          className={`flex flex-col items-center py-1 px-1.5 rounded-lg transition ${
            activeView === 'TOP_MARKETS' ? 'text-emerald-500 font-bold' : ''
          }`}
        >
          <span>Top Mercados</span>
          <span className="text-[9px] opacity-70">Acierto</span>
        </button>

        <button
          onClick={() => setActiveView('HISTORY')}
          className={`flex flex-col items-center py-1 px-1.5 rounded-lg transition ${
            activeView === 'HISTORY' ? 'text-emerald-500 font-bold' : ''
          }`}
        >
          <span>Historial</span>
          <span className="text-[9px] opacity-70">({auditLogs.length})</span>
        </button>

        <button
          onClick={() => setShowSettingsModal(true)}
          className="flex flex-col items-center py-1 px-1.5 rounded-lg text-emerald-400 transition"
        >
          <span>⚙️ Ajustes</span>
          <span className="text-[9px] opacity-70">Bankroll</span>
        </button>

        <button
          onClick={() => setShowFirebaseModal(true)}
          className="flex flex-col items-center py-1 px-1.5 rounded-lg text-cyan-400 transition"
        >
          <span>☁️ Nube</span>
          <span className="text-[9px] opacity-70">Firebase</span>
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
          onUpdateModelState={setBaseModelState}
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
