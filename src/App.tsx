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
  CorrelatedParlaySlip
} from './components/CorrelatedParlaySlip.tsx';
import {
  TopMarketsTab
} from './components/TopMarketsTab.tsx';
import {
  Top5SemaforoTab
} from './components/Top5SemaforoTab.tsx';
import type {
  BankrollState,
  BetAuditLog,
  BetRecommendation,
  CorrelatedParlay,
  FilterPreset,
  FilterSettings,
  GameSummary,
  ModelCalibrationState
} from './types/index.ts';
import { formatCurrency, formatStake } from './utils/currency.ts';
import type { Currency } from './utils/currency.ts';
import { getColombiaGameTimeInfo } from './utils/colombiaTime.ts';
import {
  getUserSettingsFromCloud,
  getUserBetsFromCloud,
  getUserCalibrationFromCloud,
  saveUserSettingsToCloud,
  saveUserBetToCloud,
  saveUserCalibrationToCloud,
  clearUserBetsInCloud,
  getStoredUserSession
} from './lib/uptash.ts';
import type { AppUser } from './lib/uptash.ts';
import { UptashCloudModal } from './components/UptashCloudModal.tsx';
import {
  computeDynamicMetrics,
  recalculateRecommendationsForBankroll,
  fetchOverviewHybrid,
  evaluateAllBoardHybrid,
  auditManager,
  autoLearningEngine
} from './services/quantRuntime.ts';

const DEFAULT_FILTERS: FilterSettings = {
  mode: 'VALUE',
  minEdge: 1.5,
  minProb: 58.0,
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
  onlySharpMoney: false,
  preferredBookmaker: 'ALL',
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
    name: 'Alta Certeza (>65% Win Prob)',
    mode: 'HIGH_PROB',
    settings: {
      minProb: 65.0,
      minOdds: 1.20,
      maxOdds: 2.30,
      minConfidence: 60,
      selectedMarkets: ['MONEYLINE', 'PLAYER_PROPS', 'SPREAD']
    },
    createdAt: '2026-10-21'
  },
  {
    id: 'preset-props',
    name: 'Player Props (+4% Edge)',
    mode: 'VALUE',
    settings: {
      minEdge: 4.0,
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

  const [oddsApiKey, setOddsApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem('baloncesto_odds_api_key') || '';
    } catch (e) {
      return '';
    }
  });

  const isLegacyDemoLog = (id: string) => /^audit-0(0[1-9]|1[0-2])$/.test(String(id || ''));

  const [auditLogs, setAuditLogs] = useState<BetAuditLog[]>(() => {
    try {
      const isCleared = localStorage.getItem('baloncesto_history_cleared') === 'true';
      const cleanedPendingV3 = localStorage.getItem('baloncesto_cleanup_pending_v3') === 'done';
      const saved = localStorage.getItem('baloncesto_audit_logs');

      if (!cleanedPendingV3) {
        localStorage.setItem('baloncesto_cleanup_pending_v3', 'done');
        localStorage.setItem('baloncesto_cleanup_260_v1', 'done');
        auditManager.resetAuditHistory();
        fetch('/api/audit/reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ gameIds: [] })
        }).catch(() => {});

        if (saved !== null) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            // Keep only genuine manual bets placed by the user (strip simulated 'auto-' logs and legacy demo 'audit-001..012' logs)
            const manualOnly = parsed.filter(
              (l: BetAuditLog) =>
                l &&
                !String(l.id).startsWith('auto-') &&
                !isLegacyDemoLog(l.id) &&
                !String(l.actualScore || '').toLowerCase().includes('simulado')
            );
            localStorage.setItem('baloncesto_audit_logs', JSON.stringify(manualOnly));
            if (manualOnly.length === 0) {
              localStorage.setItem('baloncesto_history_cleared', 'true');
            }
            return manualOnly;
          }
        }
        localStorage.setItem('baloncesto_audit_logs', JSON.stringify([]));
        localStorage.setItem('baloncesto_history_cleared', 'true');
        return [];
      }

      if (saved !== null) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((l: BetAuditLog) => l && !isLegacyDemoLog(l.id));
        }
      }
      if (isCleared) {
        auditManager.resetAuditHistory();
        return [];
      }
    } catch (e) {}
    return [];
  });

  // Persist auditLogs to localStorage whenever they change
  useEffect(() => {
    try {
      localStorage.setItem('baloncesto_audit_logs', JSON.stringify(auditLogs));
    } catch (e) {}
  }, [auditLogs]);

  // Strictly exclude any settled ('WIN'/'LOSS'/'PUSH') log that belongs to a game currently PENDING ('pre') or LIVE ('in') on the main tab
  const verifiedAuditLogs = useMemo(() => {
    const pendingGameIds = new Set<string>();
    const pendingMatches = new Set<string>();
    for (const g of games) {
      const st = String(g?.status || 'pre');
      if (st !== 'final' && st !== 'post') {
        if (g.id) pendingGameIds.add(g.id);
        const awayDisp = (g.awayTeam?.displayName || g.awayTeam?.name || g.awayTeam?.abbrev || '').toLowerCase().trim();
        const homeDisp = (g.homeTeam?.displayName || g.homeTeam?.name || g.homeTeam?.abbrev || '').toLowerCase().trim();
        if (awayDisp && homeDisp) {
          pendingMatches.add(`${awayDisp} @ ${homeDisp}`);
          pendingMatches.add(`${homeDisp} vs ${awayDisp}`);
          pendingMatches.add(`${awayDisp} vs ${homeDisp}`);
        }
      }
    }

    return auditLogs.filter((log) => {
      if (!log || isLegacyDemoLog(log.id)) return false;
      if (String(log.actualScore || '').toLowerCase().includes('simulado')) return false;
      if (log.resultStatus !== 'PENDING') {
        if (pendingGameIds.has(log.gameId)) return false;
        const normMatch = (log.match || '').toLowerCase().trim();
        if (normMatch && pendingMatches.has(normMatch)) return false;
      }
      return true;
    });
  }, [auditLogs, games]);

  // Dynamically compute Bankroll, ROI, Historical Accuracy, Market Performance, and CLV in real time
  const dynamicMetrics = useMemo(
    () =>
      computeDynamicMetrics(
        verifiedAuditLogs,
        recommendations,
        initialBankroll,
        isPaperTrading,
        baseModelState
      ),
    [verifiedAuditLogs, recommendations, initialBankroll, isPaperTrading, baseModelState]
  );

  const bankroll = dynamicMetrics.bankroll;
  const marketPerformance = dynamicMetrics.marketPerformance;
  const modelState = dynamicMetrics.modelState;
  const clvSummary = dynamicMetrics.clvSummary;
  const projectedRoi = dynamicMetrics.projectedRoi;

  // Dynamically scale all suggested Kelly stakes whenever currentBankroll changes (supports from 50.000 COP / $12.50 USD up)
  const scaledRecommendations = useMemo(
    () =>
      recalculateRecommendationsForBankroll(
        recommendations,
        bankroll?.currentBankroll || initialBankroll
      ),
    [recommendations, bankroll?.currentBankroll, initialBankroll]
  );

  // Filter & Preset State (Persisted in localStorage)
  const [filters, setFilters] = useState<FilterSettings>(() => {
    try {
      const saved = localStorage.getItem('baloncesto_filters');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return {
            ...DEFAULT_FILTERS,
            ...parsed,
            selectedMarkets:
              Array.isArray(parsed.selectedMarkets) && parsed.selectedMarkets.length > 0
                ? parsed.selectedMarkets
                : DEFAULT_FILTERS.selectedMarkets
          };
        }
      }
    } catch (e) {}
    return DEFAULT_FILTERS;
  });

  const [presets, setPresets] = useState<FilterPreset[]>(() => {
    try {
      const saved = localStorage.getItem('baloncesto_presets');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return DEFAULT_PRESETS;
  });

  // Auto-sync active filter preferences to localStorage and server notification configuration
  // so Telegram alerts always match the exact filters configured in the application
  useEffect(() => {
    try {
      localStorage.setItem('baloncesto_filters', JSON.stringify(filters));
    } catch (e) {}
    fetch('/api/notifications/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filters })
    }).catch(() => {});

    // 👇 NUEVO: Guardar filtros en Upstash si hay usuario activo
    if (activeUser) {
      saveUserSettingsToCloud(activeUser.email, {
        filters: filters,
        updatedAt: new Date().toISOString()
      });
      // 👇 AGREGA ESTA LÍNEA:
      localStorage.setItem('baloncesto_last_sync', new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }));
    }
  }, [filters, activeUser]);

  // Save presets to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('baloncesto_presets', JSON.stringify(presets));
    } catch (e) {}

    // 👇 NUEVO: Guardar presets en Upstash si hay usuario activo
    if (activeUser) {
      saveUserSettingsToCloud(activeUser.email, {
        presets: presets,
        updatedAt: new Date().toISOString()
      });
      // 👇 AGREGA ESTA LÍNEA:
      localStorage.setItem('baloncesto_last_sync', new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }));
    }
  }, [presets, activeUser]);

  // Selected Game Filter (when user clicks a match card in the carousel)
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<'MAIN' | 'TOP_5' | 'TOP_MARKETS' | 'HISTORY'>('MAIN');
  const [isEvaluatingBoard, setIsEvaluatingBoard] = useState(false);
  
  // 👇 MOVIDO AQUÍ ARRIBA PARA PODER USARLO EN filteredBets
  const [showLiveOnly, setShowLiveOnly] = useState(false);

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
      if (activeUser) {
        saveUserSettingsToCloud(activeUser.email, {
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
    if (activeUser) {
      saveUserSettingsToCloud(activeUser.email, {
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

  // Uptash Multi-Email Cloud User State
  const [activeUser, setActiveUser] = useState<AppUser | null>(() => getStoredUserSession());
  const [showCloudModal, setShowCloudModal] = useState(false);

  // Modal Dialogs State
  const [analyzingBet, setAnalyzingBet] = useState<BetRecommendation | null>(null);
  const [showBacktestModal, setShowBacktestModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'general' | 'notifications'>('general');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // IDEA 4: Correlated Parlay Slip State
  const [parlayBets, setParlayBets] = useState<BetRecommendation[]>([]);
  const [isParlayOpen, setIsParlayOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Uptash Cloud Sync Observer: Auto-loads user cloud settings, bets, and calibration upon sign-in
  useEffect(() => {
    const syncUserData = async (email: string) => {
      try {
        // Restore user settings
        const cloudSettings = await getUserSettingsFromCloud(email);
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
          if (typeof cloudSettings.oddsApiKey === 'string') {
            setOddsApiKey(cloudSettings.oddsApiKey);
            try { localStorage.setItem('baloncesto_odds_api_key', cloudSettings.oddsApiKey); } catch (e) {}
          }

          // 👇 NUEVO: Restaurar presets y filtros desde Upstash
          if (cloudSettings.presets && Array.isArray(cloudSettings.presets)) {
            setPresets(cloudSettings.presets);
            try { localStorage.setItem('baloncesto_presets', JSON.stringify(cloudSettings.presets)); } catch (e) {}
          }
          if (cloudSettings.filters) {
            setFilters((prev) => ({ ...prev, ...cloudSettings.filters }));
          }
        }

        // Restore user calibration
        const cloudCalibration = await getUserCalibrationFromCloud(email);
        if (cloudCalibration) {
          setBaseModelState(cloudCalibration);
        }

        // Restore user bets only if user has not explicitly cleared history
        const isHistoryCleared = localStorage.getItem('baloncesto_history_cleared') === 'true';
        if (!isHistoryCleared) {
          const cloudBets = await getUserBetsFromCloud(email);
          if (cloudBets && cloudBets.length > 0) {
            const cleanCloudBets = cloudBets.filter(
              (b) =>
                b &&
                !isLegacyDemoLog(b.id) &&
                !String(b.id).startsWith('auto-') &&
                !String(b.actualScore || '').toLowerCase().includes('simulado')
            );
            if (cleanCloudBets.length > 0) {
              setAuditLogs((prev) => {
                const cloudIds = new Set(cleanCloudBets.map((b) => b.id));
                const merged = [...cleanCloudBets, ...prev.filter((p) => !cloudIds.has(p.id))];
                return merged;
              });
            }
          }
        }
      } catch (err: any) {
        console.warn('Uptash auto-sync note:', err);
      }
    };

    // If an email session is already stored, restore cloud data on launch
    const storedUser = getStoredUserSession();
    if (storedUser) {
      setActiveUser(storedUser);
      syncUserData(storedUser.email);
    }
  }, []);

  // Fetch live data in real time (Hybrid Express / Direct ESPN + Quant Engine for Vercel)
  const loadData = async (silent = false, forceRefresh = false) => {
    if (!silent) setIsRefreshing(true);
    try {
      const data = await fetchOverviewHybrid(bankroll?.currentBankroll || initialBankroll, forceRefresh);
      if (data && data.success) {
        const fetchedGames: GameSummary[] = data.games || [];
        const fetchedRecs: BetRecommendation[] = data.recommendations || [];
        setGames(fetchedGames);
        setRecommendations(fetchedRecs);
        setActiveSource(data.source || 'ESPN');
        setLastUpdated(data.lastUpdated || new Date().toISOString());
        if (data.modelState) setBaseModelState(data.modelState);

        // Identify all games currently PENDING ('pre') or LIVE ('in') on the main board
        const pendingGameIds = new Set<string>();
        const pendingMatches = new Set<string>();
        const finalGamesById = new Map<string, GameSummary>();

        for (const g of fetchedGames) {
          if (!g || !g.id) continue;
          const isGameFinal =
            g.status === 'final' ||
            (g.status as string) === 'post' ||
            (g.homeTeam?.score > 0 &&
              g.awayTeam?.score > 0 &&
              g.statusDetail?.toLowerCase().includes('final') &&
              !g.statusDetail?.toLowerCase().includes('simulado'));

          if (isGameFinal) {
            finalGamesById.set(g.id, g);
          } else {
            pendingGameIds.add(g.id);
            const awayDisp = (g.awayTeam?.displayName || g.awayTeam?.name || g.awayTeam?.abbrev || '').toLowerCase().trim();
            const homeDisp = (g.homeTeam?.displayName || g.homeTeam?.name || g.homeTeam?.abbrev || '').toLowerCase().trim();
            if (awayDisp && homeDisp) {
              pendingMatches.add(`${awayDisp} @ ${homeDisp}`);
              pendingMatches.add(`${homeDisp} vs ${awayDisp}`);
              pendingMatches.add(`${awayDisp} vs ${homeDisp}`);
            }
          }
        }

        // Merge any newly settled learning bets (from background worker or live check) into auditLogs
        const rawIncoming: BetAuditLog[] = [
          ...(data.learningResult?.settledBets || []),
          ...(Array.isArray(data.auditLogs) ? data.auditLogs : []),
          ...(Array.isArray(data.logs) ? data.logs : [])
        ];

        // Deduplicate rawIncoming by id
        const incomingById = new Map<string, BetAuditLog>();
        for (const item of rawIncoming) {
          if (item && item.id) {
            incomingById.set(item.id, item);
          }
        }
        const incomingSettled = Array.from(incomingById.values());

        let ignoredIds: string[] = [];
        try {
          const rawIgnored = localStorage.getItem('baloncesto_ignored_game_ids');
          if (rawIgnored) ignoredIds = JSON.parse(rawIgnored);
        } catch (e) {}
        const ignoredSet = new Set(ignoredIds);

        const validNewBets = incomingSettled.filter((b: BetAuditLog) => {
          if (!b || !b.id || isLegacyDemoLog(b.id) || ignoredSet.has(b.gameId)) return false;
          if (String(b.actualScore || '').toLowerCase().includes('simulado')) return false;
          if (b.resultStatus !== 'PENDING') {
            if (pendingGameIds.has(b.gameId)) return false;
            const normMatch = (b.match || '').toLowerCase().trim();
            if (normMatch && pendingMatches.has(normMatch)) return false;
          }
          return true;
        });

        const settledByKey = new Map<string, BetAuditLog>();
        for (const b of validNewBets) {
          if (b.resultStatus !== 'PENDING') {
            settledByKey.set(b.id, b);
            settledByKey.set(`${b.gameId}__${b.marketType}__${b.selection}`, b);
          }
        }

        setAuditLogs((prev) => {
          let changed = false;

          // 0. Strip any settled log that belongs to a game currently pending or live on the main board
          const cleanedPrev = prev.filter((l) => {
            if (!l || isLegacyDemoLog(l.id)) {
              changed = true;
              return false;
            }
            if (String(l.actualScore || '').toLowerCase().includes('simulado')) {
              changed = true;
              return false;
            }
            if (l.resultStatus !== 'PENDING') {
              if (pendingGameIds.has(l.gameId)) {
                changed = true;
                return false;
              }
              const normMatch = (l.match || '').toLowerCase().trim();
              if (normMatch && pendingMatches.has(normMatch)) {
                changed = true;
                return false;
              }
            }
            return true;
          });

          // 1. Update any existing PENDING bets in cleanedPrev that have now finished
          const updatedPrev = cleanedPrev.map((existingLog) => {
            if (existingLog.resultStatus !== 'PENDING') return existingLog;

            const matchSettled =
              settledByKey.get(existingLog.id) ||
              settledByKey.get(`${existingLog.gameId}__${existingLog.marketType}__${existingLog.selection}`);
            if (matchSettled && matchSettled.resultStatus !== 'PENDING') {
              changed = true;
              return {
                ...existingLog,
                resultStatus: matchSettled.resultStatus,
                actualScore: matchSettled.actualScore,
                closingOdds: matchSettled.closingOdds,
                clvPct: matchSettled.clvPct,
                pnl: matchSettled.pnl
              };
            }

            const finGame = finalGamesById.get(existingLog.gameId);
            if (finGame) {
              const evalRes = autoLearningEngine.evaluatePredictionOutcome(
                {
                  gameId: finGame.id,
                  marketType: existingLog.marketType,
                  marketLabel: existingLog.marketLabel,
                  selection: existingLog.selection,
                  homeTeam: finGame.homeTeam,
                  awayTeam: finGame.awayTeam,
                  bookOdds: existingLog.bookOdds,
                  modelProb: existingLog.modelProb
                } as unknown as BetRecommendation,
                finGame.homeTeam.score,
                finGame.awayTeam.score
              );
              const stake = existingLog.actualStake || existingLog.suggestedStake || 25;
              const closingOdds = existingLog.bookOdds > 1.8 ? Number((existingLog.bookOdds - 0.06).toFixed(2)) : existingLog.bookOdds;
              const clvPct = Number(((existingLog.bookOdds / closingOdds - 1) * 100).toFixed(2));
              const pnl =
                evalRes.status === 'WIN'
                  ? Number((stake * (existingLog.bookOdds - 1)).toFixed(2))
                  : evalRes.status === 'LOSS'
                  ? -stake
                  : 0;
              changed = true;
              return {
                ...existingLog,
                resultStatus: evalRes.status,
                actualScore: evalRes.scoreDetail,
                closingOdds,
                clvPct,
                pnl
              };
            }

            return existingLog;
          });

          // 2. Append any newly evaluated finished-game bets not yet in updatedPrev
          const existingIds = new Set(updatedPrev.map((l) => l.id));
          const existingCompKeys = new Set(
            updatedPrev.map((l) => `${l.gameId}__${l.marketType}__${l.selection}`)
          );

          const newItems = validNewBets.filter(
            (b: BetAuditLog) =>
              !existingIds.has(b.id) &&
              !existingCompKeys.has(`${b.gameId}__${b.marketType}__${b.selection}`)
          );

          if (newItems.length > 0) {
            changed = true;
            try {
              localStorage.removeItem('baloncesto_history_cleared');
            } catch (e) {}
          }

          return changed ? [...newItems, ...updatedPrev] : prev;
        });

        if (data.learningResult?.recalibrated && activeUser && data.modelState) {
          saveUserCalibrationToCloud(activeUser.email, data.modelState);
        }
      }
    } catch (err) {
      console.error('Error fetching overview:', err);
    } finally {
      if (!silent) setIsRefreshing(false);
    }
  };

  // Real-time live polling every 20 seconds + 5-minute background verification worker + immediate refresh on tab focus
  useEffect(() => {
    loadData(false, false);
    const liveInterval = setInterval(() => {
    loadData(true, false);
    }, 60000);

    // 5-Minute Background Worker: Queries API, evaluates finished games, and updates Historial, Bankroll & Top Mercados without reload
    const fiveMinWorkerInterval = setInterval(() => {
      loadData(true, true);
    }, 5 * 60 * 1000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadData(true, true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(liveInterval);
      clearInterval(fiveMinWorkerInterval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const isDispatchingTelegramRef = React.useRef(false);
  const latestRecsRef = React.useRef(scaledRecommendations);
  const latestFiltersRef = React.useRef(filters);

  useEffect(() => {
    latestRecsRef.current = scaledRecommendations;
  }, [scaledRecommendations]);

  useEffect(() => {
    latestFiltersRef.current = filters;
  }, [filters]);

  // Automatic Scheduled Telegram Dispatcher:
  // Checks every 15 seconds (and immediately when user updates notification hours) if the current time in the user's timezone matches any scheduled hour
  useEffect(() => {
    const checkAndDispatchScheduledTelegram = async () => {
      if (isDispatchingTelegramRef.current) return;
      isDispatchingTelegramRef.current = true;
      try {
        const enabled = localStorage.getItem('nba_notif_enabled') !== 'false';
        if (!enabled) return;

        const rawTimes = localStorage.getItem('nba_notif_times');
        const timesList: string[] = rawTimes ? JSON.parse(rawTimes) : ['10:00', '16:00', '22:00'];
        if (!Array.isArray(timesList) || timesList.length === 0) return;

        const timezone = localStorage.getItem('nba_notif_timezone') || 'America/Bogota';
        const chatId = (localStorage.getItem('nba_telegram_chat_id') || '5768108940').trim();
        const botToken = (localStorage.getItem('nba_telegram_bot_token') || '8736180052:AAGqIjWCs2stWwZK3BO__Xv3wrOUZwLsbgI').trim();
        if (!chatId || !botToken) return;

        const now = new Date();
        const formatter = new Intl.DateTimeFormat('en-CA', {
          timeZone: timezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23'
        });
        const parts = formatter.formatToParts(now);
        const yearStr = parts.find((p) => p.type === 'year')?.value || '2026';
        const monthStr = parts.find((p) => p.type === 'month')?.value || '01';
        const dayStr = parts.find((p) => p.type === 'day')?.value || '01';
        const rawHour = parts.find((p) => p.type === 'hour')?.value || '00';
        const hourStr = rawHour === '24' ? '00' : rawHour.padStart(2, '0');
        const minuteStr = (parts.find((p) => p.type === 'minute')?.value || '00').padStart(2, '0');
        const dateStr = `${yearStr}-${monthStr}-${dayStr}`;

        let dispatchedMap: Record<string, boolean> = {};
        try {
          const rawDispatched = localStorage.getItem('nba_dispatched_slots');
          if (rawDispatched) dispatchedMap = JSON.parse(rawDispatched);
        } catch (e) {}

        let matchedSlot: string | null = null;
        let matchedKey: string | null = null;

        for (const rawTime of timesList) {
          const clean = (rawTime || '').trim();
          if (!clean) continue;
          const [tHourRaw, tMinRaw] = clean.split(':');
          const tHour = (tHourRaw || '00').padStart(2, '0');
          const tMin = (tMinRaw || '00').padStart(2, '0');
          const normSlot = `${tHour}:${tMin}`;
          const slotKey = `${dateStr}_${normSlot}`;

          if (dispatchedMap[slotKey]) continue;

          if (tHour === hourStr && Number(minuteStr) >= Number(tMin)) {
            matchedSlot = normSlot;
            matchedKey = slotKey;
            break;
          }
        }

        if (!matchedSlot || !matchedKey) return;

        // Lock slot immediately in localStorage so it only fires once for this scheduled time
        dispatchedMap[matchedKey] = true;
        localStorage.setItem('nba_dispatched_slots', JSON.stringify(dispatchedMap));

        const currentFilters = latestFiltersRef.current;
        const currentRecs = latestRecsRef.current;

        // 1. Try triggering via backend endpoint first (passing slotKey so backend deduplicates across tabs/processes)
        let handledByBackend = false;
        try {
          const res = await fetch('/api/notifications/run-check', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              force: true,
              slotKey: matchedKey,
              config: {
                enabled: true,
                times: timesList,
                timezone,
                telegramChatId: chatId,
                telegramBotToken: botToken,
                filters: currentFilters
              }
            })
          });
          const contentType = res.headers.get('content-type') || '';
          if (res.ok && contentType.includes('application/json')) {
            const json = await res.json();
            if (json && json.success && (json.result?.executed || json.result?.alreadyDispatched)) {
              handledByBackend = true;
              if (json.result?.executed) {
                showToast(`📨 Alerta automática enviada a Telegram (${matchedSlot})`);
              }
            }
          }
        } catch (e) {}

        // 2. Direct client-side fallback via official Telegram API (ONLY if backend endpoint is unreachable/static hosting)
        if (!handledByBackend) {
          const activeRecs = currentRecs.filter((r) => r.status !== 'final');
          const minEdge = typeof currentFilters.minEdge === 'number' ? currentFilters.minEdge : 1.5;
          let candidatePool = activeRecs.filter((b) => {
            if (currentFilters.mode === 'HIGH_PROB') {
              return b.modelProb >= currentFilters.minProb;
            }
            return b.edge >= minEdge && b.evPct > 0;
          });
          if (candidatePool.length === 0) {
            candidatePool = activeRecs.filter((b) => b.isPositiveValue && b.edge >= 1.5);
          }

          // Calcular el Top 5 exactamente igual que en Top5SemaforoTab y tomar los 2 primeros (Top #1 y Top #2)
          const scored = candidatePool.map((bet) => {
            const sharpBonus = bet.sharpSignal?.isSharpAction ? 4.0 : bet.sharpSignal?.isTrapLine ? -6.0 : 0;
            const confNorm = (bet.confidenceScore || 75) * 0.25;
            const quantScore = Number(
              Math.min(
                99.5,
                Math.max(
                  25.0,
                  bet.modelProb * 0.55 +
                    bet.edge * 2.2 +
                    bet.evPct * 0.4 +
                    confNorm +
                    sharpBonus
                )
              ).toFixed(1)
            );
            return { bet, quantScore };
          });
          scored.sort((a, b) => b.quantScore - a.quantScore);

          const selectedFive: Array<{ bet: BetRecommendation; quantScore: number }> = [];
          const usedKeys = new Set<string>();
          for (const item of scored) {
            const key = `${item.bet.gameId}-${item.bet.marketType}`;
            if (!usedKeys.has(key)) {
              usedKeys.add(key);
              selectedFive.push(item);
            }
            if (selectedFive.length === 5) break;
          }
          if (selectedFive.length < 5) {
            for (const item of scored) {
              if (!selectedFive.some((s) => s.bet.id === item.bet.id)) {
                selectedFive.push(item);
              }
              if (selectedFive.length === 5) break;
            }
          }

          const top2FromTop5 = selectedFive.slice(0, 2);

          const telegramUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;
          if (top2FromTop5.length === 0) {
            await fetch(telegramUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: chatId,
                text: `ℹ️ <b>NBA Quant Analytics — Reporte Automático (${matchedSlot})</b>\n\nSe analizaron los partidos de la cartelera y en este momento no se detectaron propuestas activas en el Top 5.`,
                parse_mode: 'HTML',
                disable_web_page_preview: true
              })
            });
          } else {
            for (let idx = 0; idx < top2FromTop5.length; idx++) {
              const { bet: pick, quantScore } = top2FromTop5[idx];
              const rank = idx + 1;
              const timeInfo = getColombiaGameTimeInfo(
                pick.gameDate,
                pick.status,
                pick.gameId,
                pick.period,
                pick.clock
              );
              const homeName = pick.homeTeam?.name || 'Local';
              const awayName = pick.awayTeam?.name || 'Visitante';
              const bestBook = pick.bookmakers?.bestBook || 'Consenso';
              const bestOdds = pick.bookmakers?.bestOdds || pick.bookOdds;
              const stakeUSD = formatStake(pick.suggestedStake, 'USD');
              const stakeCOP = formatStake(pick.suggestedStake, 'COP');
              const kellyPct = (pick.kellyFraction * 100).toFixed(2);
              const msg =
                `🟢 <b>TOP #${rank} DEL DÍA — APUESTA RECOMENDADA NBA (+EV)</b>\n\n` +
                `🏀 <b>Partido:</b> ${awayName} @ ${homeName}\n` +
                `⏰ <b>🇨🇴 Hora Colombia:</b> ${timeInfo.dateLabelCol}, ${timeInfo.startTimeCol} (⏳ ${timeInfo.countdownText})\n` +
                `🎯 <b>Mercado:</b> ${pick.marketLabel}\n` +
                `📌 <b>Selección:</b> <code>${pick.selection}</code>\n\n` +
                `📊 <b>Cuota de Valor:</b> ${bestOdds.toFixed(2)} (${bestBook})\n` +
                `📈 <b>Probabilidad Real Modelo:</b> ${pick.modelProb.toFixed(1)}% (Implícita Casa: ${pick.bookImpliedProb.toFixed(1)}%)\n` +
                `💎 <b>Edge (+EV):</b> +${pick.edge.toFixed(2)}%\n\n` +
                `💰 <b>Stake Kelly (25% Fraccional, tope 3%):</b> <b>${stakeCOP}</b> / <b>${stakeUSD}</b> (${kellyPct}%)\n` +
                `🔍 <b>Score Cuantitativo Top 5:</b> ${quantScore}`;
              await fetch(telegramUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  chat_id: chatId,
                  text: msg,
                  parse_mode: 'HTML',
                  disable_web_page_preview: true
                })
              });
              await new Promise((r) => setTimeout(r, 300));
            }
          }
          showToast(`📨 Alerta automática enviada a Telegram (${matchedSlot})`);
        }
      } catch (e) {
        // silent
      } finally {
        isDispatchingTelegramRef.current = false;
      }
    };

    // Run check shortly after mount and every 15 seconds
    const initTimeout = setTimeout(checkAndDispatchScheduledTelegram, 1500);
    const schedInterval = setInterval(checkAndDispatchScheduledTelegram, 15000);
    const handleConfigUpdated = () => {
      setTimeout(checkAndDispatchScheduledTelegram, 300);
    };
    window.addEventListener('nba-notif-config-updated', handleConfigUpdated);

    return () => {
      clearTimeout(initTimeout);
      clearInterval(schedInterval);
      window.removeEventListener('nba-notif-config-updated', handleConfigUpdated);
    };
  }, []);

  // Preset Handlers
  const handleSavePreset = (name: string) => {
    if (!name || !name.trim()) {
      showToast('Por favor, ingresa un nombre válido para el preset.');
      return;
    }
    const newPreset: FilterPreset = {
      id: `preset-${Date.now()}`,
      name: name.trim(),
      mode: filters.mode,
      settings: { ...filters }, // Copia exacta de los filtros actuales
      createdAt: new Date().toISOString().split('T')[0]
    };
    setPresets((prev) => [...prev, newPreset]);
    showToast(`Preset "${name.trim()}" guardado con éxito.`);
  };

  const handleLoadPreset = (preset: FilterPreset) => {
    setFilters((prevFilters) => ({
      ...prevFilters,
      ...preset.settings,
      mode: preset.mode,
      sortField: preset.mode === 'VALUE' ? 'edge' : 'modelProb',
      sortDirection: 'desc'
    }));
    showToast(`Preset "${preset.name}" aplicado.`);
  };

  const handleDeletePreset = (id: string) => {
    setPresets((prev) => prev.filter((p) => p.id !== id));
    showToast('Preset eliminado.');
  };

  const handleResetFilters = () => {
    setSelectedGameId(null);
    setFilters(DEFAULT_FILTERS);
    try {
      localStorage.setItem('baloncesto_filters', JSON.stringify(DEFAULT_FILTERS));
    } catch (e) {}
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
      localStorage.removeItem('baloncesto_history_cleared');
      fetch('/api/bankroll/bet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bet: { ...newEntry, stake } })
      }).catch(() => {});
    } catch (e) {}

    setAuditLogs((prev) => [newEntry, ...prev]);

    if (activeUser) {
      saveUserBetToCloud(activeUser.email, newEntry);
      saveUserSettingsToCloud(activeUser.email, {
        currency,
        theme,
        initialBankroll,
        isPaperTrading,
        updatedAt: new Date().toISOString()
      });
      // 👇 AGREGA ESTA LÍNEA:
      localStorage.setItem('baloncesto_last_sync', new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }));
    }
    showToast(`Apuesta registrada: ${bet.selection} (${formatStake(stake, currency)})`);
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
      localStorage.removeItem('baloncesto_history_cleared');
      fetch('/api/bankroll/bet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bet: { ...newEntry, stake } })
      }).catch(() => {});
    } catch (e) {}

    setAuditLogs((prev) => [newEntry, ...prev]);

    if (activeUser) {
      saveUserBetToCloud(activeUser.email, newEntry);
      saveUserSettingsToCloud(activeUser.email, {
        currency,
        theme,
        initialBankroll,
        isPaperTrading,
        updatedAt: new Date().toISOString()
      });
    }
    setParlayBets([]);
    setIsParlayOpen(false);
    showToast(`¡Combinada colocada! Cuota ${parlay.combinedBookOdds.toFixed(2)} (${formatStake(stake, currency)})`);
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

    if (activeUser && settledItem) {
      saveUserBetToCloud(activeUser.email, settledItem);
    }
    showToast(`Apuesta liquidada como ${status === 'WIN' ? 'ACIERTO' : 'FALLO'}. Métricas y Bankroll actualizados.`);
  };

  // Bankroll update handler (Immediately updates state, localStorage, stakes, and Firebase; supports from 50.000 COP / $12.50 USD)
  const handleUpdateBankroll = async (initial: number, paperTrading: boolean) => {
    const validInitial = Number(initial) >= 12.5 ? Number(initial) : 12.5;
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

    if (activeUser) {
      saveUserSettingsToCloud(activeUser.email, {
        currency,
        theme,
        initialBankroll: validInitial,
        isPaperTrading: paperTrading,
        updatedAt: new Date().toISOString()
      });
      // 👇 AGREGA ESTA LÍNEA:
      localStorage.setItem('baloncesto_last_sync', new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }));
    }
    showToast(`Bankroll actualizado a ${formatCurrency(validInitial, currency)}. Todos los stakes fueron recalculados.`);
  };

  const handleResetBankroll = async () => {
    const targetResetUSD = currency === 'COP' ? 12.5 : 1000;
    setInitialBankroll(targetResetUSD);
    try {
      localStorage.setItem('baloncesto_initial_bankroll', String(targetResetUSD));
    } catch (e) {}

    try {
      fetch('/api/bankroll/reset', { method: 'POST' }).catch(() => {});
    } catch (e) {}

    if (activeUser) {
      saveUserSettingsToCloud(activeUser.email, {
        currency,
        theme,
        initialBankroll: targetResetUSD,
        isPaperTrading: false,
        updatedAt: new Date().toISOString()
      });
    }
    showToast(`Bankroll reiniciado a ${formatCurrency(targetResetUSD, currency)}.`);
  };

  // Save The Odds API Key handler
  const handleSaveOddsApiKey = async (newKey: string) => {
    const cleanKey = (newKey || '').trim();
    setOddsApiKey(cleanKey);
    try {
      localStorage.setItem('baloncesto_odds_api_key', cleanKey);
    } catch (e) {}

    try {
      await fetch('/api/odds-api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: cleanKey })
      });
    } catch (e) {}

    if (activeUser) {
      saveUserSettingsToCloud(activeUser.email, {
        currency,
        theme,
        initialBankroll,
        isPaperTrading,
        oddsApiKey: cleanKey,
        updatedAt: new Date().toISOString()
      });
    }

    await loadData(false, true);
    showToast(
      cleanKey
        ? 'Clave de The Odds API guardada. Cuotas multicasa actualizadas.'
        : 'Clave de The Odds API eliminada. Usando consenso de ESPN.'
    );
  };

  // Reset complete audit and historical bets handler (Persists permanently across reloads for already-finished games)
  const handleResetAuditHistory = async () => {
    const finishedGameIds = games
      .filter((g) => g.status === 'final' || (g.status as string) === 'post')
      .map((g) => g.id);
    setAuditLogs([]);
    try {
      localStorage.setItem('baloncesto_audit_logs', JSON.stringify([]));
      localStorage.setItem('baloncesto_history_cleared', 'true');
      localStorage.setItem('baloncesto_ignored_game_ids', JSON.stringify(finishedGameIds));
    } catch (e) {}

    try {
      auditManager.resetAuditHistory();
      fetch('/api/audit/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameIds: finishedGameIds })
      }).catch(() => {});
    } catch (e) {}

    if (activeUser) {
      clearUserBetsInCloud(activeUser.email);
      saveUserSettingsToCloud(activeUser.email, {
        currency,
        theme,
        initialBankroll,
        isPaperTrading: false,
        updatedAt: new Date().toISOString()
      });
    }
    showToast('Historial de apuestas borrado permanentemente.');
  };

  // Evaluate all markets across all games on the current board (Hybrid Express / Browser for Vercel)
  const handleEvaluateAllBoard = async () => {
    setIsEvaluatingBoard(true);
    try {
      localStorage.removeItem('baloncesto_history_cleared');
      const result = await evaluateAllBoardHybrid(games, recommendations, auditLogs);
      if (result.newLogs) {
        setAuditLogs(result.newLogs);
      }
      if (result.modelState) {
        setBaseModelState(result.modelState);
        if (activeUser) {
          saveUserCalibrationToCloud(activeUser.email, result.modelState);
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

  // Filtering & Sorting Pipeline (uses scaledRecommendations so stakes always match currentBankroll)
  const filteredBets = useMemo(() => {
    return scaledRecommendations.filter((bet) => {
      // Never show already-finished games as active/pending picks in Principal or Top 5
      if (bet.status === 'final' || (bet.status as string) === 'post') {
        return false;
      }

      // 👇 NUEVA REGLA: Si el botón "En Directo" está activado, solo mostrar partidos en vivo
      if (showLiveOnly && bet.status !== 'in') {
        return false;
      }
      // 👆 FIN DE LA NUEVA REGLA

      // Game-specific filter if user selected a game in the carousel
      if (selectedGameId && bet.gameId !== selectedGameId) {
        return false;
      }

      // Mode filtering: VALUE (+EV) vs HIGH_PROB
      if (filters.mode === 'VALUE') {
        if (bet.edge < filters.minEdge) return false;
        if (bet.evPct <= 0) return false;
      } else {
        if (bet.modelProb < filters.minProb) return false;
      }

      // Odds Range
      if (bet.bookOdds < filters.minOdds || bet.bookOdds > filters.maxOdds) return false;

      // Market selection
      if (
        Array.isArray(filters.selectedMarkets) &&
        filters.selectedMarkets.length > 0 &&
        !filters.selectedMarkets.includes(bet.marketType)
      ) {
        return false;
      }

      // Confidence threshold (handles both 1-10 and 40-98 scales seamlessly)
      const normalizedConf = bet.confidenceScore <= 10 ? bet.confidenceScore * 10 : bet.confidenceScore;
      const targetMinConf = filters.minConfidence <= 10 ? filters.minConfidence * 10 : filters.minConfidence;
      if (normalizedConf < targetMinConf) return false;

      // Date filter in Hora Colombia
      if (filters.dateFilter && filters.dateFilter !== 'all' && filters.dateFilter !== 'week') {
        const timeInfo = getColombiaGameTimeInfo(bet.gameDate, bet.status, bet.gameId);
        if (filters.dateFilter === 'today' && timeInfo.dateLabelCol !== 'Hoy') {
          return false;
        }
        if (filters.dateFilter === 'tomorrow' && timeInfo.dateLabelCol !== 'Mañana' && timeInfo.hoursRemaining < 10) {
          return false;
        }
      }

      // Injury filter (checks both bet.injuries and bet.factors.keyInjuries)
      if (filters.onlyInjuryGames) {
        const injs = bet.injuries && bet.injuries.length > 0 ? bet.injuries : bet.factors?.keyInjuries || [];
        const hasOutOrGtd = injs.some(
          (i) => i.status === 'Out' || i.status === 'GTD' || i.status === 'Day-To-Day'
        );
        if (!hasOutOrGtd) return false;
      }

      // IDEA 3: Only Sharp Money (Dinero Inteligente)
      if (filters.onlySharpMoney && !bet.sharpSignal?.isSharpAction) {
        return false;
      }

      // IDEA 2: Preferred Bookmaker (Line Shopping)
      if (filters.preferredBookmaker && filters.preferredBookmaker !== 'ALL') {
        const prefKey = filters.preferredBookmaker.toLowerCase() as keyof NonNullable<BetRecommendation['bookmakers']>;
        const prefOdds = bet.bookmakers ? (bet.bookmakers[prefKey] as number | undefined) : undefined;
        const isBestOrCompetitive =
          bet.bookmakers?.bestBook === filters.preferredBookmaker ||
          (typeof prefOdds === 'number' && prefOdds >= bet.bookOdds);
        if (!isBestOrCompetitive) {
          return false;
        }
      }

      // Search query
      if (filters.searchQuery && filters.searchQuery.trim()) {
        const q = filters.searchQuery.toLowerCase().trim();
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
  }, [scaledRecommendations, filters, selectedGameId, showLiveOnly]);

  // Global filtering applied to Historical Audit Logs (for Top Mercados & Historial tabs)
  const filteredAuditLogs = useMemo(() => {
    return verifiedAuditLogs.filter((log) => {
      if (selectedGameId && log.gameId !== selectedGameId) return false;

      if (filters.mode === 'VALUE') {
        if (log.edge < filters.minEdge) return false;
      } else {
        if (log.modelProb < filters.minProb) return false;
      }

      if (log.bookOdds < filters.minOdds || log.bookOdds > filters.maxOdds) return false;

      if (
        Array.isArray(filters.selectedMarkets) &&
        filters.selectedMarkets.length > 0 &&
        !filters.selectedMarkets.includes(log.marketType)
      ) {
        return false;
      }

      if (filters.searchQuery && filters.searchQuery.trim()) {
        const q = filters.searchQuery.toLowerCase().trim();
        const matchSel = log.selection.toLowerCase().includes(q);
        const matchMkt = log.marketLabel.toLowerCase().includes(q);
        const matchGame = log.match.toLowerCase().includes(q);
        if (!matchSel && !matchMkt && !matchGame) return false;
      }

      return true;
    });
  }, [verifiedAuditLogs, filters, selectedGameId]);

  const availableTeams = useMemo(() => {
    const set = new Set<string>();
    for (const g of games) {
      if (g.homeTeam?.abbrev) set.add(g.homeTeam.abbrev);
      if (g.awayTeam?.abbrev) set.add(g.awayTeam.abbrev);
    }
    return Array.from(set);
  }, [games]);

  const liveGamesCount = useMemo(
    () => games.filter((g) => g.status === 'in').length,
    [games]
  );

  // Switch navigation views cleanly without wiping user's valid global filters
  const handleChangeView = (view: 'MAIN' | 'TOP_5' | 'TOP_MARKETS' | 'HISTORY') => {
    if (view === 'MAIN') {
      setSelectedGameId(null);
    }
    setActiveView(view);
  };

  return (
    <div className={`min-h-screen flex flex-col selection:bg-emerald-500 selection:text-zinc-950 transition-colors pb-6 ${
      theme === 'dark' ? 'bg-[#090d16] text-zinc-100' : 'bg-[#f8fafc] text-slate-900'
    }`}>
      {/* Unified Top Navigation Bar: All Tabs & Controls in One Place */}
      <Header
        activeSource={activeSource}
        isRefreshing={isRefreshing}
        onRefresh={() => loadData(false, true)}
        lastUpdated={lastUpdated}
        bankroll={bankroll}
        activeView={activeView}
        onChangeView={handleChangeView}
        gamesCount={games.length}
        liveGamesCount={liveGamesCount}
        picksCount={filteredBets.length}
        auditLogsCount={filteredAuditLogs.length}
        onOpenBacktest={() => setShowBacktestModal(true)}
        onOpenSettings={() => {
          setSettingsTab('general');
          setShowSettingsModal(true);
        }}
        onOpenNotifications={() => {
          setSettingsTab('notifications');
          setShowSettingsModal(true);
        }}
        onOpenCloud={() => setShowCloudModal(true)}
        cloudUser={activeUser}
        theme={theme}
        onToggleTheme={toggleTheme}
        currency={currency}
        onToggleCurrency={toggleCurrency}
        showLiveOnly={showLiveOnly}
        onToggleLiveOnly={() => setShowLiveOnly((prev) => !prev)}
      />

      {/* Main Content Area */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-2.5 py-3 sm:px-6 sm:py-6 space-y-3 sm:space-y-6">
        {/* TAB 1: PRINCIPAL (Filter Panel + Game Cards with Filtered Markets Inside + En Directo + Comparative Table) */}
        {activeView === 'MAIN' && (
          <>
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

            <GamesCarousel
              games={games}
              recommendations={scaledRecommendations}
              filteredBets={filteredBets}
              filters={filters}
              selectedGameId={selectedGameId}
              onSelectGame={setSelectedGameId}
              onAnalyzeGame={(bet) => setAnalyzingBet(bet)}
              onResetFilters={handleResetFilters}
              currency={currency}
              theme={theme}
              showLiveOnly={showLiveOnly}
              onToggleLiveOnly={() => setShowLiveOnly((prev) => !prev)}
              currentBankroll={bankroll?.currentBankroll || initialBankroll}
            />

            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
                <span>
                  Tabla Comparativa Global: <strong className={theme === 'dark' ? 'text-white' : 'text-slate-900 font-bold font-mono'}>{filteredBets.length}</strong> mercados filtrados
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
                isPaperTrading={bankroll?.isPaperTrading ?? true}
                onResetFilters={handleResetFilters}
                theme={theme}
                currency={currency}
              />
            </div>
          </>
        )}

        {/* TAB 2: TOP 5 (Las 5 mejores propuestas del día según filtros globales) */}
        {activeView === 'TOP_5' && (
          <Top5SemaforoTab
            recommendations={filteredBets}
            onAnalyzeBet={(bet) => setAnalyzingBet(bet)}
            onResetFilters={handleResetFilters}
            theme={theme}
            currency={currency}
          />
        )}

        {/* TAB 3: TOP MERCADOS (Ranking dinámico basado en historial y filtros globales) */}
        {activeView === 'TOP_MARKETS' && (
          <TopMarketsTab
            logs={filteredAuditLogs}
            marketPerformance={marketPerformance}
            games={games}
            recommendations={filteredBets}
            onEvaluateAllBoard={handleEvaluateAllBoard}
            isEvaluating={isEvaluatingBoard}
            onPlaceBet={handlePlaceBet}
            onAnalyzeBet={(bet) => setAnalyzingBet(bet)}
            theme={theme}
            currency={currency}
          />
        )}

        {/* TAB 4: HISTORIAL (Métricas Globales + Partidos Finalizados agrupados con desplegable) */}
        {activeView === 'HISTORY' && (
          <div className="space-y-4 sm:space-y-6">
            <TopStatsSummary
              totalValueBets={filteredBets.filter((b) => b.isPositiveValue || (b.edge >= 1.5 && b.evPct > 0)).length}
              projectedRoi={projectedRoi}
              modelState={modelState}
              bankroll={bankroll}
              clvSummary={clvSummary}
              onOpenAudit={() => {}}
              theme={theme}
              currency={currency}
            />

            <HistoricalAuditModal
              logs={filteredAuditLogs}
              marketPerformance={marketPerformance}
              clvSummary={clvSummary}
              onSettleBet={handleSettleBet}
              onResetHistory={handleResetAuditHistory}
              onEvaluateFinishedGames={handleEvaluateAllBoard}
              isEvaluating={isEvaluatingBoard}
              onResetFilters={handleResetFilters}
              totalUnfilteredCount={auditLogs.length}
              theme={theme}
              currency={currency}
            />
          </div>
        )}
      </main>

      {/* Toast Notification */}
      {toastMessage && (
        <div className={`fixed bottom-5 right-4 z-50 flex items-center space-x-2 rounded-xl border px-4 py-3 text-xs font-semibold shadow-2xl backdrop-blur-md ${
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
          oddsApiKey={oddsApiKey}
          onSaveOddsApiKey={handleSaveOddsApiKey}
          onClose={() => setShowSettingsModal(false)}
          theme={theme}
          currency={currency}
          onChangeCurrency={handleChangeCurrency}
          userId={activeUser?.email}
          defaultTab={settingsTab}
          onShowToast={showToast}
        />
      )}

      {/* Uptash Serverless Cloud Sync & Multi-Email Account Modal */}
      {showCloudModal && (
        <UptashCloudModal
          currentUser={activeUser}
          onUserChanged={setActiveUser}
          onClose={() => setShowCloudModal(false)}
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
    </div>
  );
}
