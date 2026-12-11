export type MarketType =
  | 'MONEYLINE'
  | 'SPREAD'
  | 'TOTAL'
  | 'TEAM_TOTAL'
  | 'QUARTERS_HALVES'
  | 'PLAYER_PROPS'
  | 'TEAM_PROPS';

export interface InjuryReport {
  player: string;
  team: string;
  status: 'Out' | 'GTD' | 'Day-To-Day' | 'Questionable' | 'Probable';
  impactDescription: string;
  isKeyStar: boolean;
}

export interface BetRecommendation {
  id: string;
  gameId: string;
  gameDate: string;
  homeTeam: {
    name: string;
    abbrev: string;
    score?: number;
    record: string;
    logo?: string;
  };
  awayTeam: {
    name: string;
    abbrev: string;
    score?: number;
    record: string;
    logo?: string;
  };
  status: 'pre' | 'in' | 'final';
  clock?: string;
  period?: number;
  marketType: MarketType;
  marketLabel: string;
  selection: string;
  line?: number;
  bookOdds: number; // Decimal (e.g. 1.95)
  bookImpliedProb: number; // Percentage (e.g. 51.28)
  modelProb: number; // Percentage (e.g. 63.4)
  edge: number; // Percentage points (e.g. +12.12)
  evPct: number; // Expected Value %
  isPositiveValue: boolean;
  kellyStakePct?: number;
  kellyFraction: number; // 25% fractional Kelly (0.00 to 0.10 max)
  suggestedStake: number; // In USD based on bankroll
  confidenceScore: number; // 0 to 100
  clv?: number; // Closing line value in % if tracked
  closingOdds?: number;
  hasRealOdds?: boolean;
  injuries: InjuryReport[];
  factors: {
    homeRestDays: number;
    awayRestDays: number;
    homeB2B: boolean;
    awayB2B: boolean;
    paceProjected: number;
    homeOffRating: number;
    homeDefRating: number;
    awayOffRating: number;
    awayDefRating: number;
    injuryShiftPts: number;
    keyInjuries?: InjuryReport[];
    // IDEA 1: Rolling Momentum & Schedule Fatigue
    homeL5NetRating?: number;
    awayL5NetRating?: number;
    homeFormStreak?: string;
    awayFormStreak?: string;
    fatigueAdvantagePts?: number;
    altitudeFactor?: number;
    statsSource?: 'ESPN_BOXSCORE' | 'ESPN_STANDINGS' | 'FALLBACK';
  };
  // IDEA 2: Line Shopping across top sportsbooks
  bookmakers?: {
    pinnacle: number;
    bet365: number;
    draftkings: number;
    fanduel: number;
    betmgm?: number;
    bestBook: 'Pinnacle' | 'Bet365' | 'DraftKings' | 'FanDuel' | 'BetMGM';
    bestOdds: number;
    extraEvPct: number;
  };
  // IDEA 3: Sharp Money / Whale Flow & Predictive CLV
  sharpSignal?: {
    isSharpAction: boolean;
    isTrapLine: boolean;
    publicTicketsPct: number; // % of public betting tickets
    sharpMoneyPct: number; // % of actual money handle
    lineMovement: string;
    expectedClvPct: number;
    sentiment: 'SHARP_FAVOR' | 'PUBLIC_HEAVY' | 'TRAP_CAUTION' | 'BALANCED';
    divergenceNote: string;
  };
  aiAnalysis?: {
    summary: string;
    edgeRationale: string;
    riskRating: 'Bajo' | 'Medio' | 'Alto';
    matchupKey: string;
    tacticalInsight: string;
  };
}

// IDEA 4: Correlated Same-Game Parlay Types
export interface CorrelatedLeg {
  betId: string;
  match: string;
  marketType: MarketType;
  selection: string;
  bookOdds: number;
  modelProb: number;
  teamAbbrev?: string;
}

export interface CorrelatedParlay {
  id: string;
  legs: CorrelatedLeg[];
  combinedBookOdds: number;
  correlatedTrueOdds: number;
  correlationCoeff: number; // r from -1 to +1
  correlationType: 'POSITIVE_SYNERGY' | 'NEUTRAL' | 'NEGATIVE_CORRELATION';
  correlationInsight: string;
  parlayEvPct: number;
  suggestedStake: number;
}

export interface GameSummary {
  id: string;
  date: string;
  time: string;
  venue: string;
  status: 'pre' | 'in' | 'final';
  statusDetail: string;
  period?: number;
  clock?: string;
  homeTeam: {
    id: string;
    name: string;
    displayName: string;
    abbrev: string;
    score: number;
    record: string;
    logo: string;
  };
  awayTeam: {
    id: string;
    name: string;
    displayName: string;
    abbrev: string;
    score: number;
    record: string;
    logo: string;
  };
  oddsConsensus?: {
    details: string;
    overUnder?: number;
    spread?: number;
    provider?: string;
  };
  injuries: InjuryReport[];
}

export interface FilterSettings {
  mode: 'VALUE' | 'HIGH_PROB';
  minEdge: number;
  minProb: number;
  minOdds: number;
  maxOdds: number;
  selectedMarkets: MarketType[];
  includedTeams: string[];
  excludedTeams: string[];
  minConfidence: number;
  onlyInjuryGames: boolean;
  onlySharpMoney?: boolean;
  preferredBookmaker?: 'ALL' | 'Pinnacle' | 'Bet365' | 'DraftKings' | 'FanDuel';
  dateFilter: 'today' | 'tomorrow' | 'week' | 'all';
  searchQuery: string;
  sortField: keyof BetRecommendation | 'edge' | 'modelProb' | 'bookOdds' | 'suggestedStake';
  sortDirection: 'asc' | 'desc';
}

export interface FilterPreset {
  id: string;
  name: string;
  mode: 'VALUE' | 'HIGH_PROB';
  settings: Partial<FilterSettings>;
  createdAt: string;
}

export interface PredictionDataSnapshot {
  statsSource: 'ESPN_BOXSCORE' | 'ESPN_STANDINGS' | 'FALLBACK';
  oddsSource: string;
  paceProjected: number;
  homeOffRating: number;
  homeDefRating: number;
  awayOffRating: number;
  awayDefRating: number;
  homeL5NetRating?: number;
  awayL5NetRating?: number;
  homeRestDays: number;
  awayRestDays: number;
  homeB2B: boolean;
  awayB2B: boolean;
  injuryShiftPts: number;
  injuriesCount: number;
}

export interface BetAuditLog {
  id: string;
  gameId: string;
  gameDate: string;
  match: string;
  marketType: MarketType;
  marketLabel: string;
  selection: string;
  line?: number | null;
  bookmaker?: string;
  bookOdds: number;
  modelProb: number;
  impliedProb: number;
  edge: number;
  suggestedStake: number;
  actualStake: number;
  resultStatus: 'WIN' | 'LOSS' | 'PUSH' | 'PENDING';
  actualScore?: string;
  closingOdds?: number;
  clvPct?: number;
  pnl: number;
  simulated: boolean;
  hasRealOdds?: boolean;
  passedFilter?: boolean;
  dataSnapshot?: PredictionDataSnapshot;
  timestamp: string;
}

export interface ModelCalibrationState {
  version: string;
  lastCalibratedAt: string;
  sampleSize: number;
  brierScore: number;
  calibrationErrorPct: number;
  plattIntercept: number;
  plattSlope: number;
  overallAccuracyPct: number;
  roiSimulatedPct: number;
  calibrated?: boolean;
  historyPoints: { date: string; brierScore: number; accuracy: number }[];
}

export interface BankrollState {
  initialBankroll: number;
  currentBankroll: number;
  peakBankroll: number;
  currency: string;
  totalBetsPlaced: number;
  winningBets: number;
  losingBets: number;
  totalWagered: number;
  netProfit: number;
  roiPct: number;
  maxDrawdownPct: number;
  isPaperTrading: boolean;
  paperDurationDays: number;
}

export interface BacktestResult {
  totalMatches: number;
  totalBetsTriggered: number;
  wins: number;
  losses: number;
  pushes: number;
  winRatePct: number;
  totalWagered: number;
  netProfit: number;
  roiPct: number;
  maxDrawdownPct: number;
  profitFactor: number;
  avgEdgePct: number;
  avgCLVPct: number;
  equityCurve: {
    matchNumber: number;
    date: string;
    balance: number;
    profit: number;
  }[];
}

export interface AlertConfig {
  minEdgeTrigger: number;
  minProbTrigger: number;
  notifyOnFinal: boolean;
  browserNotifications: boolean;
  webhookUrl: string;
  emailAlert: string;
}
