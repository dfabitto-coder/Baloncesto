import { fetchWithExponentialBackoff } from './rateLimiter.ts';
import { CONTINGENCY_MATCHUPS, NBA_TEAMS_DATA } from './contingencyData.ts';

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const CACHE_TTL_MS = 15 * 1000; // 15 seconds for real-time live game updates (ESPN - 100% Free)
const ODDS_API_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes cache to strictly protect user's 500/month The Odds API quota
const REAL_TEAM_STATS_TTL_MS = 30 * 60 * 1000; // 30 minutes cache for ESPN standings & L10 actual game logs

export interface RealPlayerSnapshot {
  name: string;
  ptsAvg: number;
  rebAvg: number;
  astAvg: number;
  threesAvg: number;
  minAvg: number;
  gamesCount: number;
}

export interface RealTeamSnapshot {
  abbrev: string;
  record: string;
  avgPointsFor: number;
  avgPointsAgainst: number;
  offRating: number;
  defRating: number;
  pace: number;
  l5NetRating: number;
  l5Wins: number;
  l5Losses: number;
  l10PtsMean: number;
  l10PtsStdDev: number;
  l10MarginMean: number;
  l10SampleCount: number;
  restDays: number;
  isB2B: boolean;
  lastGameDate?: string;
  statsSource: 'ESPN_BOXSCORE' | 'ESPN_STANDINGS';
  realPlayers?: RealPlayerSnapshot[];
}

export interface BookmakerQuote {
  bookmaker: string;
  odds: number;
  line?: number;
}

export interface LiveBookmakerMarketOdds {
  pinnacle?: number;
  fanduel?: number;
  draftkings?: number;
  betmgm?: number;
  bet365?: number;
  caesars?: number;
  betrivers?: number;
  bovada?: number;
  quotes?: BookmakerQuote[];
  bestBook?: string;
  bestOdds?: number;
  line?: number;
}

export interface GameLiveBookmakers {
  provider: string;
  moneylineHome?: LiveBookmakerMarketOdds;
  moneylineAway?: LiveBookmakerMarketOdds;
  spreadHome?: LiveBookmakerMarketOdds;
  spreadAway?: LiveBookmakerMarketOdds;
  totalOver?: LiveBookmakerMarketOdds;
  totalUnder?: LiveBookmakerMarketOdds;
}

class EspnDataService {
  private scoreboardCache: CacheEntry<any> | null = null;
  private scoreboardCacheHasOdds = false;
  private injuriesCache: CacheEntry<any> | null = null;
  private oddsApiCache: CacheEntry<any[]> | null = null;
  private realTeamStatsCache: {
    map: Map<string, Omit<RealTeamSnapshot, 'restDays' | 'isB2B'>>;
    recentByTeam: Map<string, Array<{ eventId: string; ptsFor: number; ptsAgainst: number; date: string }>>;
    timestamp: number;
  } | null = null;
  private boxscoreSummaryCache = new Map<string, {
    teams: Record<string, { poss: number; oppPoss: number; ptsFor: number; ptsAgainst: number; pace48: number }>;
    playersByTeam: Record<string, Array<{ name: string; pts: number; reb: number; ast: number; threes: number; min: number }>>;
  }>();
  private oddsApiKey: string = (typeof process !== 'undefined' && process.env?.THE_ODDS_API_KEY) ? process.env.THE_ODDS_API_KEY : '';
  public oddsApiMeta: {
    configured: boolean;
    lastChecked: string | null;
    remainingRequests: string | null;
    usedRequests: string | null;
    matchedGamesCount: number;
    lastError: string | null;
  } = {
    configured: Boolean(typeof process !== 'undefined' && process.env?.THE_ODDS_API_KEY),
    lastChecked: null,
    remainingRequests: null,
    usedRequests: null,
    matchedGamesCount: 0,
    lastError: null
  };
  public activeSource: 'ESPN' | 'FALLBACK' = 'ESPN';
  public lastError: string | null = null;
  public lastSuccessfulFetch: string = new Date().toISOString();

  public setOddsApiKey(key: string) {
    const clean = (key || '').trim();
    if (clean !== this.oddsApiKey) {
      this.oddsApiKey = clean;
      this.oddsApiCache = null;
      this.scoreboardCache = null;
      this.scoreboardCacheHasOdds = false;
    }
    this.oddsApiMeta.configured = clean.length > 0;
    if (!clean) {
      this.oddsApiMeta.lastError = null;
      this.oddsApiMeta.matchedGamesCount = 0;
    }
  }

  public getOddsApiKey(): string {
    return this.oddsApiKey;
  }

  public getOddsApiStatus() {
    return {
      ...this.oddsApiMeta,
      configured: Boolean(this.oddsApiKey),
      maskedKey: this.oddsApiKey
        ? `${this.oddsApiKey.slice(0, 4)}••••${this.oddsApiKey.slice(-4)}`
        : ''
    };
  }

  public async testAndFetchOddsApi(customKey?: string, forceRefresh = true): Promise<{
    ok: boolean;
    gamesCount: number;
    remainingRequests: string | null;
    usedRequests: string | null;
    error?: string;
    events?: any[];
  }> {
    const activeKey = (customKey !== undefined ? customKey : this.oddsApiKey).trim();
    if (!activeKey) {
      return {
        ok: false,
        gamesCount: 0,
        remainingRequests: null,
        usedRequests: null,
        error: 'No se ha proporcionado una clave API.'
      };
    }

    const now = Date.now();
    if (!forceRefresh && this.oddsApiCache && (now - this.oddsApiCache.timestamp < ODDS_API_CACHE_TTL_MS)) {
      return {
        ok: true,
        gamesCount: this.oddsApiCache.data.length,
        remainingRequests: this.oddsApiMeta.remainingRequests,
        usedRequests: this.oddsApiMeta.usedRequests,
        events: this.oddsApiCache.data
      };
    }

    try {
      // Using specific bookmakers (<=10) counts as 1 region equivalent in The Odds API v4 instead of 3 regions (us,eu,uk), saving 66% of credits per request
      const url = `https://api.the-odds-api.com/v4/sports/basketball_nba/odds/?apiKey=${encodeURIComponent(
        activeKey
      )}&bookmakers=pinnacle,fanduel,draftkings,betmgm,williamhill_us,betrivers&markets=h2h,spreads,totals&oddsFormat=decimal`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      const remaining = res.headers.get('x-requests-remaining');
      const used = res.headers.get('x-requests-used');

      this.oddsApiMeta.remainingRequests = remaining;
      this.oddsApiMeta.usedRequests = used;
      this.oddsApiMeta.lastChecked = new Date().toISOString();

      if (!res.ok) {
        let errMsg = `Error HTTP ${res.status} al conectar con The Odds API`;
        try {
          const errJson = await res.json();
          if (errJson?.message) errMsg = errJson.message;
        } catch (e) {}
        this.oddsApiMeta.lastError = errMsg;
        return {
          ok: false,
          gamesCount: 0,
          remainingRequests: remaining,
          usedRequests: used,
          error: errMsg
        };
      }

      const data = await res.json();
      const list = Array.isArray(data) ? data : [];
      this.oddsApiCache = { data: list, timestamp: now };
      this.oddsApiMeta.matchedGamesCount = list.length;
      this.oddsApiMeta.lastError = null;
      return {
        ok: true,
        gamesCount: list.length,
        remainingRequests: remaining,
        usedRequests: used,
        events: list
      };
    } catch (err: any) {
      const msg = err?.message || 'Error de red al consultar The Odds API';
      this.oddsApiMeta.lastError = msg;
      return {
        ok: false,
        gamesCount: 0,
        remainingRequests: this.oddsApiMeta.remainingRequests,
        usedRequests: this.oddsApiMeta.usedRequests,
        error: msg
      };
    }
  }

  private enrichEventsWithTheOddsApi(events: any[], oddsEvents: any[]): void {
    if (!Array.isArray(events) || !Array.isArray(oddsEvents) || oddsEvents.length === 0) return;

    const normalizeTeam = (name: string) =>
      (name || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

    const extractMascot = (name: string) => {
      const parts = (name || '').trim().toLowerCase().split(/\s+/);
      return (parts[parts.length - 1] || '').replace(/[^a-z0-9]/g, '');
    };

    const normalizeBookmakerName = (bookKey: string, bookTitle?: string): string => {
      const key = (bookKey || '').toLowerCase();
      if (key.includes('pinnacle')) return 'Pinnacle';
      if (key.includes('fanduel')) return 'FanDuel';
      if (key.includes('draftkings')) return 'DraftKings';
      if (key.includes('betmgm') || key.includes('mgm')) return 'BetMGM';
      if (key.includes('bet365')) return 'Bet365';
      if (key.includes('williamhill') || key.includes('caesars')) return 'Caesars';
      if (key.includes('betrivers')) return 'BetRivers';
      if (key.includes('bovada')) return 'Bovada';
      if (bookTitle && bookTitle.trim()) return bookTitle.trim();
      return bookKey.trim() || 'Casa';
    };

    const setNamedBookField = (target: LiveBookmakerMarketOdds, bookName: string, price: number) => {
      if (bookName === 'Pinnacle') target.pinnacle = price;
      else if (bookName === 'FanDuel') target.fanduel = price;
      else if (bookName === 'DraftKings') target.draftkings = price;
      else if (bookName === 'BetMGM') target.betmgm = price;
      else if (bookName === 'Bet365') target.bet365 = price;
      else if (bookName === 'Caesars') target.caesars = price;
      else if (bookName === 'BetRivers') target.betrivers = price;
      else if (bookName === 'Bovada') target.bovada = price;
    };

    // Build a market comparing ONLY bookmaker prices on the exact same line (consensus/modal line for spreads & totals)
    const buildSameLineMarket = (
      rawQuotes: BookmakerQuote[],
      requireLine: boolean
    ): LiveBookmakerMarketOdds => {
      const valid = rawQuotes.filter((q) => typeof q.odds === 'number' && !isNaN(q.odds) && q.odds > 1.01);
      if (valid.length === 0) return {};

      let selectedLine: number | undefined;
      let filtered = valid;

      if (requireLine) {
        const lineCounts = new Map<number, { count: number; hasSharpOrMajor: boolean }>();
        for (const q of valid) {
          if (typeof q.line !== 'number' || isNaN(q.line)) continue;
          const roundedLine = Number(q.line.toFixed(1));
          const prev = lineCounts.get(roundedLine) || { count: 0, hasSharpOrMajor: false };
          prev.count += 1;
          if (q.bookmaker === 'Pinnacle' || q.bookmaker === 'DraftKings' || q.bookmaker === 'FanDuel') {
            prev.hasSharpOrMajor = true;
          }
          lineCounts.set(roundedLine, prev);
        }

        if (lineCounts.size === 0) return {};

        let bestEntry: { line: number; count: number; hasSharpOrMajor: boolean } | null = null;
        for (const [lineVal, info] of lineCounts.entries()) {
          if (
            !bestEntry ||
            info.count > bestEntry.count ||
            (info.count === bestEntry.count && info.hasSharpOrMajor && !bestEntry.hasSharpOrMajor)
          ) {
            bestEntry = { line: lineVal, count: info.count, hasSharpOrMajor: info.hasSharpOrMajor };
          }
        }

        if (!bestEntry) return {};
        selectedLine = bestEntry.line;
        filtered = valid.filter((q) => typeof q.line === 'number' && Number(q.line.toFixed(1)) === selectedLine);
      }

      // Deduplicate by bookmaker keeping latest quote on the selected line
      const byBook = new Map<string, BookmakerQuote>();
      for (const q of filtered) {
        byBook.set(q.bookmaker, {
          bookmaker: q.bookmaker,
          odds: Number(q.odds.toFixed(2)),
          ...(selectedLine !== undefined ? { line: selectedLine } : {})
        });
      }

      const quotes = Array.from(byBook.values()).sort((a, b) => b.odds - a.odds);
      if (quotes.length === 0) return {};

      const market: LiveBookmakerMarketOdds = {
        quotes,
        bestBook: quotes[0].bookmaker,
        bestOdds: quotes[0].odds,
        ...(selectedLine !== undefined ? { line: selectedLine } : {})
      };
      for (const q of quotes) {
        setNamedBookField(market, q.bookmaker, q.odds);
      }
      return market;
    };

    for (let idx = 0; idx < events.length; idx++) {
      const ev = events[idx];
      const comp = ev.competitions?.[0];
      if (!comp) continue;
      const homeComp = comp.competitors?.find((c: any) => c.homeAway === 'home');
      const awayComp = comp.competitors?.find((c: any) => c.homeAway === 'away');
      const homeName = homeComp?.team?.displayName || homeComp?.team?.name || '';
      const awayName = awayComp?.team?.displayName || awayComp?.team?.name || '';
      const normHome = normalizeTeam(homeName);
      const normAway = normalizeTeam(awayName);
      const mascotHome = extractMascot(homeName);
      const mascotAway = extractMascot(awayName);

      const matchesTeam = (apiName: string, espnNorm: string, espnMascot: string) => {
        const apiNorm = normalizeTeam(apiName);
        const apiMascot = extractMascot(apiName);
        if (!apiNorm) return false;
        if (espnNorm && (apiNorm === espnNorm || apiNorm.includes(espnNorm) || espnNorm.includes(apiNorm))) return true;
        if (espnMascot && espnMascot.length >= 4 && apiMascot === espnMascot) return true;
        return false;
      };

      const espnTimeMs = ev?.date ? new Date(ev.date).getTime() : NaN;
      const MAX_COMMENCE_DIFF_MS = 18 * 60 * 60 * 1000;

      const matchedOddEv = oddsEvents.find((oe: any) => {
        if (
          !matchesTeam(oe.home_team || '', normHome, mascotHome) ||
          !matchesTeam(oe.away_team || '', normAway, mascotAway)
        ) {
          return false;
        }
        const oddTimeMs = oe?.commence_time ? new Date(oe.commence_time).getTime() : NaN;
        if (!Number.isFinite(espnTimeMs) || !Number.isFinite(oddTimeMs)) {
          return false;
        }
        return Math.abs(oddTimeMs - espnTimeMs) < MAX_COMMENCE_DIFF_MS;
      });

      // Nunca asignar cuotas de otro partido: si no hay coincidencia exacta (< 18h), se salta este partido
      if (!matchedOddEv || !Array.isArray(matchedOddEv.bookmakers) || matchedOddEv.bookmakers.length === 0) {
        continue;
      }

      const rawMlHome: BookmakerQuote[] = [];
      const rawMlAway: BookmakerQuote[] = [];
      const rawSpreadHome: BookmakerQuote[] = [];
      const rawSpreadAway: BookmakerQuote[] = [];
      const rawTotalOver: BookmakerQuote[] = [];
      const rawTotalUnder: BookmakerQuote[] = [];

      for (const bm of matchedOddEv.bookmakers) {
        const bookName = normalizeBookmakerName(String(bm.key || ''), String(bm.title || ''));
        for (const mkt of bm.markets || []) {
          if (mkt.key === 'h2h' && Array.isArray(mkt.outcomes)) {
            for (const out of mkt.outcomes) {
              const price = Number(out.price);
              if (matchesTeam(out.name || '', normHome, mascotHome)) {
                rawMlHome.push({ bookmaker: bookName, odds: price });
              } else if (matchesTeam(out.name || '', normAway, mascotAway)) {
                rawMlAway.push({ bookmaker: bookName, odds: price });
              }
            }
          } else if (mkt.key === 'spreads' && Array.isArray(mkt.outcomes)) {
            for (const out of mkt.outcomes) {
              const price = Number(out.price);
              const point = Number(out.point);
              if (isNaN(point)) continue;
              if (matchesTeam(out.name || '', normHome, mascotHome)) {
                rawSpreadHome.push({ bookmaker: bookName, odds: price, line: point });
              } else if (matchesTeam(out.name || '', normAway, mascotAway)) {
                rawSpreadAway.push({ bookmaker: bookName, odds: price, line: point });
              }
            }
          } else if (mkt.key === 'totals' && Array.isArray(mkt.outcomes)) {
            for (const out of mkt.outcomes) {
              const price = Number(out.price);
              const point = Number(out.point);
              if (isNaN(point)) continue;
              const outName = String(out.name || '').toLowerCase();
              if (outName.includes('over')) {
                rawTotalOver.push({ bookmaker: bookName, odds: price, line: point });
              } else if (outName.includes('under')) {
                rawTotalUnder.push({ bookmaker: bookName, odds: price, line: point });
              }
            }
          }
        }
      }

      const liveBooks: GameLiveBookmakers = {
        provider: 'The Odds API (En Vivo)',
        moneylineHome: buildSameLineMarket(rawMlHome, false),
        moneylineAway: buildSameLineMarket(rawMlAway, false),
        spreadHome: buildSameLineMarket(rawSpreadHome, true),
        spreadAway: buildSameLineMarket(rawSpreadAway, true),
        totalOver: buildSameLineMarket(rawTotalOver, true),
        totalUnder: buildSameLineMarket(rawTotalUnder, true)
      };

      // Solo mantener un único consenso para spread (opuestos exactos) y total si existen
      ev.liveBookmakerOdds = liveBooks;

      const existingOdds = comp.odds?.[0] || {};
      const spreadLine = liveBooks.spreadHome?.line ?? existingOdds.spread;
      const totalLine = liveBooks.totalOver?.line ?? existingOdds.overUnder;
      const homeAbbrev = homeComp?.team?.abbreviation || 'LOC';
      const nextOddObj: any = {
        ...existingOdds,
        provider: { name: 'The Odds API (En Vivo)' },
        homeTeamOdds: {
          ...(existingOdds.homeTeamOdds || {}),
          ...(liveBooks.moneylineHome?.bestOdds ? { decimalOdds: liveBooks.moneylineHome.bestOdds } : {})
        },
        awayTeamOdds: {
          ...(existingOdds.awayTeamOdds || {}),
          ...(liveBooks.moneylineAway?.bestOdds ? { decimalOdds: liveBooks.moneylineAway.bestOdds } : {})
        }
      };
      if (typeof spreadLine === 'number' && !isNaN(spreadLine)) {
        nextOddObj.spread = spreadLine;
        nextOddObj.details = `${homeAbbrev} ${spreadLine > 0 ? `+${spreadLine}` : spreadLine}`;
      }
      if (typeof totalLine === 'number' && !isNaN(totalLine)) {
        nextOddObj.overUnder = totalLine;
      }
      comp.odds = [nextOddObj];
    }
  }

  private recentFinishedCache: { events: any[]; timestamp: number } | null = null;

  private getUsEasternDateString(offsetDays = 0): string {
    try {
      const target = new Date(Date.now() + offsetDays * 86400000);
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/New_York',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      });
      return formatter.format(target).replace(/-/g, '');
    } catch (e) {
      const target = new Date(Date.now() + offsetDays * 86400000);
      const yyyy = target.getFullYear();
      const mm = String(target.getMonth() + 1).padStart(2, '0');
      const dd = String(target.getDate()).padStart(2, '0');
      return `${yyyy}${mm}${dd}`;
    }
  }

  public async getRecentFinishedEvents(daysBack = 7): Promise<any[]> {
    const now = Date.now();
    if (this.recentFinishedCache && now - this.recentFinishedCache.timestamp < 5 * 60 * 1000) {
      return this.recentFinishedCache.events;
    }

    const finishedMap = new Map<string, any>();
    const safeDays = Math.min(14, Math.max(1, daysBack));
    try {
      const dateStrings = Array.from({ length: safeDays }, (_, i) => this.getUsEasternDateString(-(i + 1)));
      const results = await Promise.allSettled(
        dateStrings.map((dt) =>
          fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${dt}`, {
            headers: { Accept: 'application/json' }
          })
        )
      );

      for (const res of results) {
        if (res.status !== 'fulfilled' || !res.value.ok) continue;
        try {
          const json = await res.value.json();
          for (const ev of json.events || []) {
            const state = ev?.status?.type?.state;
            const isDone = state === 'post' || state === 'final' || Boolean(ev?.status?.type?.completed);
            if (ev?.id && isDone) {
              finishedMap.set(ev.id, ev);
            }
          }
        } catch (e) {}
      }
    } catch (e) {
      // ignore
    }

    const list = Array.from(finishedMap.values());
    this.recentFinishedCache = { events: list, timestamp: now };
    return list;
  }

  private getEasternCalendarDayNumber(isoDateStr: string): number {
    try {
      const d = new Date(isoDateStr);
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/New_York',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      });
      const ymd = formatter.format(d);
      const [y, m, day] = ymd.split('-').map(Number);
      return Math.floor(Date.UTC(y, (m || 1) - 1, day || 1) / 86400000);
    } catch (e) {
      return Math.floor(Date.now() / 86400000);
    }
  }

  public async ensureRealTeamStatsLoaded(): Promise<Map<string, Omit<RealTeamSnapshot, 'restDays' | 'isB2B'>>> {
    const now = Date.now();
    if (this.realTeamStatsCache && (now - this.realTeamStatsCache.timestamp < REAL_TEAM_STATS_TTL_MS)) {
      return this.realTeamStatsCache.map;
    }

    const statsMap = new Map<string, Omit<RealTeamSnapshot, 'restDays' | 'isB2B'>>();

    try {
      const recentDates = Array.from({ length: 12 }, (_, i) => this.getUsEasternDateString(-(i + 1)));
      const [standingsRes, ...sbResults] = await Promise.allSettled([
        fetch('https://site.api.espn.com/apis/v2/sports/basketball/nba/standings', { headers: { Accept: 'application/json' } }),
        ...recentDates.map((dt) =>
          fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${dt}`, {
            headers: { Accept: 'application/json' }
          })
        )
      ]);

      // 1. Parse real season standings (30 NBA teams)
      const standingsByAbbrev = new Map<string, {
        record: string;
        avgPointsFor: number;
        avgPointsAgainst: number;
      }>();

      if (standingsRes.status === 'fulfilled' && standingsRes.value.ok) {
        const stJson = await standingsRes.value.json();
        for (const conf of stJson.children || []) {
          for (const entry of conf.standings?.entries || []) {
            const abbrev = entry.team?.abbreviation;
            if (!abbrev) continue;
            const statLookup = new Map<string, any>();
            for (const s of entry.stats || []) {
              statLookup.set(s.name, s);
            }
            const avgFor = Number(statLookup.get('avgPointsFor')?.value) || 113.0;
            const avgAgainst = Number(statLookup.get('avgPointsAgainst')?.value) || 113.0;
            const overall = String(statLookup.get('overall')?.displayValue || `${statLookup.get('wins')?.value || 0}-${statLookup.get('losses')?.value || 0}`);
            standingsByAbbrev.set(abbrev, {
              record: overall,
              avgPointsFor: Number(avgFor.toFixed(1)),
              avgPointsAgainst: Number(avgAgainst.toFixed(1))
            });
          }
        }
      }

      // 2. Parse actual finished games over the last 12 days for real L5/L10 & rest dates
      const seenEventIds = new Set<string>();
      const finishedEvents: any[] = [];
      for (const res of sbResults) {
        if (res.status !== 'fulfilled' || !res.value.ok) continue;
        try {
          const json = await res.value.json();
          for (const ev of json.events || []) {
            if (!ev?.id || seenEventIds.has(ev.id)) continue;
            const st = ev.status?.type?.state;
            const completed = st === 'post' || st === 'final' || Boolean(ev.status?.type?.completed);
            if (!completed) continue;
            seenEventIds.add(ev.id);
            finishedEvents.push(ev);
          }
        } catch (e) {}
      }

      // Sort newest first
      finishedEvents.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());

      const teamRecentGames = new Map<string, Array<{ eventId: string; ptsFor: number; ptsAgainst: number; date: string }>>();
      for (const ev of finishedEvents) {
        const comp = ev.competitions?.[0];
        const homeComp = comp?.competitors?.find((c: any) => c.homeAway === 'home');
        const awayComp = comp?.competitors?.find((c: any) => c.homeAway === 'away');
        const hAbbrev = homeComp?.team?.abbreviation;
        const aAbbrev = awayComp?.team?.abbreviation;
        const hScore = Number(homeComp?.score || 0);
        const aScore = Number(awayComp?.score || 0);
        if (!hAbbrev || !aAbbrev || hScore <= 0 || aScore <= 0) continue;

        if (!teamRecentGames.has(hAbbrev)) teamRecentGames.set(hAbbrev, []);
        if (teamRecentGames.get(hAbbrev)!.length < 10) {
          teamRecentGames.get(hAbbrev)!.push({ eventId: String(ev.id), ptsFor: hScore, ptsAgainst: aScore, date: ev.date });
        }

        if (!teamRecentGames.has(aAbbrev)) teamRecentGames.set(aAbbrev, []);
        if (teamRecentGames.get(aAbbrev)!.length < 10) {
          teamRecentGames.get(aAbbrev)!.push({ eventId: String(ev.id), ptsFor: aScore, ptsAgainst: hScore, date: ev.date });
        }
      }

      const allAbbrevs = new Set<string>([...standingsByAbbrev.keys(), ...teamRecentGames.keys()]);
      for (const abbrev of allAbbrevs) {
        const st = standingsByAbbrev.get(abbrev);
        const recent = teamRecentGames.get(abbrev) || [];
        const l10Count = recent.length;

        const avgFor = st?.avgPointsFor || (l10Count > 0 ? recent.reduce((a, g) => a + g.ptsFor, 0) / l10Count : 113.0);
        const avgAgainst = st?.avgPointsAgainst || (l10Count > 0 ? recent.reduce((a, g) => a + g.ptsAgainst, 0) / l10Count : 113.0);

        const pace = Number(Math.min(106.0, Math.max(93.0, 99.0 * ((avgFor + avgAgainst) / 226.0))).toFixed(1));
        const offRating = Number(((avgFor / pace) * 100).toFixed(1));
        const defRating = Number(((avgAgainst / pace) * 100).toFixed(1));

        const l5Games = recent.slice(0, 5);
        const l5Wins = l5Games.filter((g) => g.ptsFor > g.ptsAgainst).length;
        const l5Losses = l5Games.length - l5Wins;
        const l5NetRating =
          l5Games.length > 0
            ? Number((l5Games.reduce((a, g) => a + (g.ptsFor - g.ptsAgainst), 0) / l5Games.length).toFixed(1))
            : Number((avgFor - avgAgainst).toFixed(1));

        const l10PtsMean =
          l10Count > 0
            ? Number((recent.reduce((a, g) => a + g.ptsFor, 0) / l10Count).toFixed(2))
            : Number(avgFor.toFixed(2));

        const l10Variance =
          l10Count > 1
            ? recent.reduce((a, g) => a + Math.pow(g.ptsFor - l10PtsMean, 2), 0) / l10Count
            : 64;
        const l10PtsStdDev = Number(Math.max(4.5, Math.sqrt(l10Variance)).toFixed(2));

        const l10MarginMean =
          l10Count > 0
            ? Number((recent.reduce((a, g) => a + (g.ptsFor - g.ptsAgainst), 0) / l10Count).toFixed(2))
            : Number((avgFor - avgAgainst).toFixed(2));

        statsMap.set(abbrev, {
          abbrev,
          record: st?.record || '0-0',
          avgPointsFor: Number(avgFor.toFixed(1)),
          avgPointsAgainst: Number(avgAgainst.toFixed(1)),
          offRating,
          defRating,
          pace,
          l5NetRating,
          l5Wins,
          l5Losses,
          l10PtsMean,
          l10PtsStdDev,
          l10MarginMean,
          l10SampleCount: l10Count,
          lastGameDate: recent[0]?.date,
          statsSource: 'ESPN_STANDINGS'
        });
      }

      if (statsMap.size > 0) {
        this.realTeamStatsCache = { map: statsMap, recentByTeam: teamRecentGames, timestamp: now };
      }
    } catch (err) {
      console.warn('[ESPN] Failed loading real team standings/L10 stats, falling back cleanly:', err);
    }

    return statsMap;
  }

  private parseBoxscoreSummary(sumJson: any) {
    const boxTeams = sumJson?.boxscore?.teams;
    const headerComp = sumJson?.header?.competitions?.[0];
    if (!Array.isArray(boxTeams) || boxTeams.length < 2) return null;

    const compLines = headerComp?.competitors?.[0]?.linescores;
    const periods = Array.isArray(compLines) && compLines.length > 4 ? compLines.length : 4;
    const totalMinutes = 48 + Math.max(0, periods - 4) * 5;

    const extractTeamTotals = (t: any) => {
      const abbrev = t?.team?.abbreviation;
      const statsMap = new Map<string, string>();
      for (const s of t?.statistics || []) {
        statsMap.set(s.name, String(s.displayValue || '0'));
      }
      const fgParts = (statsMap.get('fieldGoalsMade-fieldGoalsAttempted') || '0-0').split('-');
      const ftParts = (statsMap.get('freeThrowsMade-freeThrowsAttempted') || '0-0').split('-');
      const fga = Number(fgParts[1]) || 0;
      const fta = Number(ftParts[1]) || 0;
      const oreb = Number(statsMap.get('offensiveRebounds')) || 0;
      const tov = Number(statsMap.get('totalTurnovers') || statsMap.get('turnovers')) || 0;
      const poss = fga > 0 ? fga + 0.44 * fta - oreb + tov : 0;

      const compMatch = headerComp?.competitors?.find((c: any) => c.team?.abbreviation === abbrev);
      const pts = Number(compMatch?.score || 0);
      return { abbrev, poss, pts };
    };

    const t0 = extractTeamTotals(boxTeams[0]);
    const t1 = extractTeamTotals(boxTeams[1]);
    if (!t0.abbrev || !t1.abbrev || t0.poss <= 0 || t1.poss <= 0 || t0.pts <= 0 || t1.pts <= 0) {
      return null;
    }

    const pace48 = ((t0.poss + t1.poss) / 2) * (48 / totalMinutes);
    const teams: Record<string, { poss: number; oppPoss: number; ptsFor: number; ptsAgainst: number; pace48: number }> = {
      [t0.abbrev]: { poss: t0.poss, oppPoss: t1.poss, ptsFor: t0.pts, ptsAgainst: t1.pts, pace48 },
      [t1.abbrev]: { poss: t1.poss, oppPoss: t0.poss, ptsFor: t1.pts, ptsAgainst: t0.pts, pace48 }
    };

    const playersByTeam: Record<string, Array<{ name: string; pts: number; reb: number; ast: number; threes: number; min: number }>> = {};
    for (const pGroup of sumJson?.boxscore?.players || []) {
      const pAbbrev = pGroup?.team?.abbreviation;
      const statBlock = pGroup?.statistics?.[0];
      if (!pAbbrev || !statBlock || !Array.isArray(statBlock.labels) || !Array.isArray(statBlock.athletes)) continue;

      const labels: string[] = statBlock.labels;
      const idxMin = labels.indexOf('MIN');
      const idxPts = labels.indexOf('PTS');
      const idxReb = labels.indexOf('REB');
      const idxAst = labels.indexOf('AST');
      const idx3Pt = labels.indexOf('3PT');
      if (idxPts < 0 || idxMin < 0) continue;

      const list: Array<{ name: string; pts: number; reb: number; ast: number; threes: number; min: number }> = [];
      for (const ath of statBlock.athletes) {
        if (ath.didNotPlay || !Array.isArray(ath.stats)) continue;
        const name = ath.athlete?.displayName;
        const min = Number(String(ath.stats[idxMin] || '0').split(':')[0]) || 0;
        if (!name || min <= 0) continue;
        const pts = Number(ath.stats[idxPts]) || 0;
        const reb = idxReb >= 0 ? Number(ath.stats[idxReb]) || 0 : 0;
        const ast = idxAst >= 0 ? Number(ath.stats[idxAst]) || 0 : 0;
        const threesMade = idx3Pt >= 0 ? Number(String(ath.stats[idx3Pt] || '0-0').split('-')[0]) || 0 : 0;
        list.push({ name, pts, reb, ast, threes: threesMade, min });
      }
      playersByTeam[pAbbrev] = list;
    }

    return { teams, playersByTeam };
  }

  private async enrichPlayingTeamsWithBoxscores(
    events: any[],
    statsMap: Map<string, Omit<RealTeamSnapshot, 'restDays' | 'isB2B'>>
  ): Promise<void> {
    const recentByTeam = this.realTeamStatsCache?.recentByTeam;
    if (!recentByTeam || !Array.isArray(events) || events.length === 0) return;

    const playingAbbrevs = new Set<string>();
    for (const ev of events) {
      const comp = ev.competitions?.[0];
      for (const c of comp?.competitors || []) {
        if (c?.team?.abbreviation) playingAbbrevs.add(c.team.abbreviation);
      }
    }

    const neededEventIds = new Set<string>();
    for (const abbrev of playingAbbrevs) {
      for (const g of (recentByTeam.get(abbrev) || []).slice(0, 5)) {
        if (g.eventId && !this.boxscoreSummaryCache.has(g.eventId)) {
          neededEventIds.add(g.eventId);
        }
      }
    }

    if (neededEventIds.size > 0) {
      const ids = Array.from(neededEventIds);
      const batchSize = 12;
      for (let i = 0; i < ids.length; i += batchSize) {
        const chunk = ids.slice(i, i + batchSize);
        const results = await Promise.allSettled(
          chunk.map((id) =>
            fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${id}`, {
              headers: { Accept: 'application/json' }
            })
          )
        );
        await Promise.all(
          results.map(async (res, idx) => {
            if (res.status !== 'fulfilled' || !res.value.ok) return;
            try {
              const json = await res.value.json();
              const parsed = this.parseBoxscoreSummary(json);
              if (parsed) {
                if (this.boxscoreSummaryCache.size > 250) {
                  const firstKey = this.boxscoreSummaryCache.keys().next().value;
                  if (firstKey) this.boxscoreSummaryCache.delete(firstKey);
                }
                this.boxscoreSummaryCache.set(chunk[idx], parsed);
              }
            } catch (e) {}
          })
        );
      }
    }

    for (const abbrev of playingAbbrevs) {
      const base = statsMap.get(abbrev);
      if (!base) continue;
      const recentGames = (recentByTeam.get(abbrev) || []).slice(0, 5);
      const boxGames = recentGames
        .map((g) => this.boxscoreSummaryCache.get(g.eventId))
        .filter((b): b is NonNullable<typeof b> => Boolean(b && b.teams[abbrev]));

      if (boxGames.length < 2) continue;

      let totalPtsFor = 0;
      let totalPtsAgainst = 0;
      let totalPoss = 0;
      let totalOppPoss = 0;
      let sumPace48 = 0;
      const playerAcc = new Map<string, { pts: number; reb: number; ast: number; threes: number; min: number; games: number }>();

      for (const bg of boxGames) {
        const tm = bg.teams[abbrev];
        totalPtsFor += tm.ptsFor;
        totalPtsAgainst += tm.ptsAgainst;
        totalPoss += tm.poss;
        totalOppPoss += tm.oppPoss;
        sumPace48 += tm.pace48;

        for (const p of bg.playersByTeam[abbrev] || []) {
          const prev = playerAcc.get(p.name) || { pts: 0, reb: 0, ast: 0, threes: 0, min: 0, games: 0 };
          prev.pts += p.pts;
          prev.reb += p.reb;
          prev.ast += p.ast;
          prev.threes += p.threes;
          prev.min += p.min;
          prev.games += 1;
          playerAcc.set(p.name, prev);
        }
      }

      if (totalPoss <= 0 || totalOppPoss <= 0) continue;

      const realPace = Number((sumPace48 / boxGames.length).toFixed(1));
      const realOffRtg = Number(((totalPtsFor / totalPoss) * 100).toFixed(1));
      const realDefRtg = Number(((totalPtsAgainst / totalOppPoss) * 100).toFixed(1));
      const realL5NetRtg = Number((realOffRtg - realDefRtg).toFixed(1));

      const realPlayers: RealPlayerSnapshot[] = Array.from(playerAcc.entries())
        .filter(([, st]) => st.games >= 2 && st.min / st.games >= 15)
        .map(([name, st]) => ({
          name,
          ptsAvg: Number((st.pts / st.games).toFixed(1)),
          rebAvg: Number((st.reb / st.games).toFixed(1)),
          astAvg: Number((st.ast / st.games).toFixed(1)),
          threesAvg: Number((st.threes / st.games).toFixed(1)),
          minAvg: Number((st.min / st.games).toFixed(1)),
          gamesCount: st.games
        }))
        .sort((a, b) => b.ptsAvg - a.ptsAvg)
        .slice(0, 8);

      statsMap.set(abbrev, {
        ...base,
        pace: realPace,
        offRating: realOffRtg,
        defRating: realDefRtg,
        l5NetRating: realL5NetRtg,
        statsSource: 'ESPN_BOXSCORE',
        realPlayers
      });
    }
  }

  private attachRealStatsToEvents(events: any[], statsMap: Map<string, Omit<RealTeamSnapshot, 'restDays' | 'isB2B'>>): void {
    if (!Array.isArray(events) || statsMap.size === 0) return;

    for (const ev of events) {
      const comp = ev.competitions?.[0];
      if (!comp) continue;
      const homeComp = comp.competitors?.find((c: any) => c.homeAway === 'home');
      const awayComp = comp.competitors?.find((c: any) => c.homeAway === 'away');
      const hAbbrev = homeComp?.team?.abbreviation;
      const aAbbrev = awayComp?.team?.abbreviation;
      const gameDayNum = this.getEasternCalendarDayNumber(ev.date || new Date().toISOString());

      const buildSnapshot = (abbrev?: string): RealTeamSnapshot | undefined => {
        if (!abbrev) return undefined;
        const base = statsMap.get(abbrev);
        if (!base) return undefined;

        let restDays = 1;
        let isB2B = false;
        if (base.lastGameDate) {
          const lastDayNum = this.getEasternCalendarDayNumber(base.lastGameDate);
          const diffDays = gameDayNum - lastDayNum;
          if (diffDays >= 1) {
            restDays = Math.min(6, Math.max(0, diffDays - 1));
            isB2B = diffDays === 1;
          }
        }

        return {
          ...base,
          restDays,
          isB2B
        };
      };

      const homeReal = buildSnapshot(hAbbrev);
      const awayReal = buildSnapshot(aAbbrev);

      if (homeReal && homeComp) {
        if (!homeComp.records || homeComp.records.length === 0) {
          homeComp.records = [{ summary: homeReal.record }];
        }
      }
      if (awayReal && awayComp) {
        if (!awayComp.records || awayComp.records.length === 0) {
          awayComp.records = [{ summary: awayReal.record }];
        }
      }

      if (homeReal || awayReal) {
        ev._realStats = { home: homeReal, away: awayReal };
      }
    }
  }

  private getIsoDateFormatted(yyyymmdd: string): string {
    if (yyyymmdd && yyyymmdd.length === 8) {
      return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;
    }
    return new Date().toISOString().split('T')[0];
  }

  /**
   * Backup fetch from balldontlie.io when ESPN is unreachable or returns empty
   */
  private async fetchBallDontLieFallback(isoDate: string): Promise<any[] | null> {
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (typeof process !== 'undefined' && process.env?.BALLDONTLIE_API_KEY) {
        headers['Authorization'] = process.env.BALLDONTLIE_API_KEY;
      }
      const url = `https://api.balldontlie.io/v1/games?dates[]=${isoDate}`;
      const res = await fetchWithExponentialBackoff(url, { headers }, 1);
      if (!res.ok) return null;
      const json = await res.json();
      const games = json?.data;
      if (!Array.isArray(games) || games.length === 0) return null;

      return games.map((g: any) => {
        const homeAbbrev = g.home_team?.abbreviation || 'BOS';
        const awayAbbrev = g.visitor_team?.abbreviation || 'LAL';
        const homeData = NBA_TEAMS_DATA[homeAbbrev];
        const awayData = NBA_TEAMS_DATA[awayAbbrev];
        const rawStatus = String(g.status || '');
        const isFinal = rawStatus.toLowerCase().includes('final');
        const isLive = g.period > 0 && !isFinal;
        const state = isLive ? 'in' : isFinal ? 'final' : 'pre';

        return {
          id: String(g.id),
          name: `${g.visitor_team?.full_name || awayAbbrev} at ${g.home_team?.full_name || homeAbbrev}`,
          date: g.datetime || g.date || new Date().toISOString(),
          status: {
            type: {
              name: isLive ? 'STATUS_IN_PROGRESS' : isFinal ? 'STATUS_FINAL' : 'STATUS_SCHEDULED',
              state,
              completed: isFinal,
              description: rawStatus || 'Scheduled',
              detail: g.time || rawStatus || 'Programado',
              shortDetail: g.time || rawStatus || 'Programado'
            },
            period: g.period || 0,
            displayClock: g.time ? String(g.time).replace(/^Q\d+\s*/, '') : '12:00'
          },
          competitions: [
            {
              id: String(g.id),
              date: g.datetime || g.date || new Date().toISOString(),
              venue: { fullName: `${homeAbbrev} Arena` },
              competitors: [
                {
                  id: String(g.home_team?.id || '1'),
                  homeAway: 'home',
                  score: String(g.home_team_score || 0),
                  records: [{ summary: homeData?.record || '32-22' }],
                  team: {
                    id: String(g.home_team?.id || '1'),
                    displayName: g.home_team?.full_name || homeAbbrev,
                    name: g.home_team?.name || homeAbbrev,
                    abbreviation: homeAbbrev,
                    logo: `https://a.espncdn.com/i/teamlogos/nba/500/${homeAbbrev.toLowerCase()}.png`
                  }
                },
                {
                  id: String(g.visitor_team?.id || '2'),
                  homeAway: 'away',
                  score: String(g.visitor_team_score || 0),
                  records: [{ summary: awayData?.record || '30-24' }],
                  team: {
                    id: String(g.visitor_team?.id || '2'),
                    displayName: g.visitor_team?.full_name || awayAbbrev,
                    name: g.visitor_team?.name || awayAbbrev,
                    abbreviation: awayAbbrev,
                    logo: `https://a.espncdn.com/i/teamlogos/nba/500/${awayAbbrev.toLowerCase()}.png`
                  }
                }
              ],
              odds: []
            }
          ]
        };
      });
    } catch (e) {
      return null;
    }
  }

  public async getScoreboard(
    dateParam?: string,
    forceRefresh = false,
    skipOddsApi = false
  ): Promise<{ data: any; source: 'ESPN' | 'FALLBACK'; cached: boolean }> {
    const now = Date.now();
    const needsOddsApi = Boolean(this.oddsApiKey && !skipOddsApi);

    if (
      !forceRefresh &&
      this.scoreboardCache &&
      now - this.scoreboardCache.timestamp < CACHE_TTL_MS &&
      (!needsOddsApi || this.scoreboardCacheHasOdds)
    ) {
      return {
        data: this.scoreboardCache.data,
        source: this.activeSource,
        cached: true
      };
    }

    const todayStr = this.getUsEasternDateString();
    const targetDate = dateParam || todayStr;

    try {
      const cacheBuster = `_t=${Math.floor(now / 15000)}`;
      const defaultUrl = `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?${cacheBuster}`;
      const urlWithDate = `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${targetDate}&${cacheBuster}`;

      // Respects 1 req/sec rate limit via fetchWithExponentialBackoff queue
      const [defaultRes, dateRes] = await Promise.allSettled([
        fetchWithExponentialBackoff(defaultUrl, { headers: { Accept: 'application/json' } }, 2),
        fetchWithExponentialBackoff(urlWithDate, { headers: { Accept: 'application/json' } }, 2)
      ]);

      const eventsMap = new Map<string, any>();
      let baseJson: any = { leagues: [], events: [] };

      if (dateRes.status === 'fulfilled' && dateRes.value.ok) {
        const dtJson = await dateRes.value.json();
        baseJson = dtJson;
        for (const ev of dtJson.events || []) {
          if (ev?.id) {
            eventsMap.set(ev.id, ev);
          }
        }
      }

      if (defaultRes.status === 'fulfilled' && defaultRes.value.ok) {
        const defJson = await defaultRes.value.json();
        if (!baseJson.leagues?.length && defJson.leagues) baseJson.leagues = defJson.leagues;
        const dateHadEvents = eventsMap.size > 0;
        for (const ev of defJson.events || []) {
          if (!ev?.id) continue;
          const rawState = ev.status?.type?.state || 'pre';
          const isLive = rawState === 'in';
          const isFinished = rawState === 'post' || rawState === 'final' || Boolean(ev.status?.type?.completed);
          if (eventsMap.has(ev.id)) {
            const existing = eventsMap.get(ev.id);
            if (!existing || isLive || isFinished) {
              eventsMap.set(ev.id, ev);
            }
          } else if (isLive || !dateHadEvents) {
            eventsMap.set(ev.id, ev);
          }
        }
      }

      let events = Array.from(eventsMap.values());

      // If ESPN returned 0 events, try balldontlie.io backup before local contingency
      if (!events || events.length === 0) {
        const bdlEvents = await this.fetchBallDontLieFallback(this.getIsoDateFormatted(targetDate));
        if (bdlEvents && bdlEvents.length > 0) {
          events = bdlEvents;
        }
      }

      events.sort((a: any, b: any) => {
        const stateOrder = (s: string) => (s === 'in' ? 0 : s === 'pre' ? 1 : 2);
        const aState = a.status?.type?.state || 'pre';
        const bState = b.status?.type?.state || 'pre';
        return stateOrder(aState) - stateOrder(bState);
      });

      baseJson.events = events;

      // Load real NBA standings + L5/L10 actual game logs + real rest/B2B in parallel
      const realStatsMap = await this.ensureRealTeamStatsLoaded();

      if (!events || events.length === 0) {
        const emptyPayload = {
          leagues: baseJson?.leagues || [{ id: '46', name: 'National Basketball Association', abbreviation: 'NBA' }],
          events: []
        };
        this.scoreboardCache = { data: emptyPayload, timestamp: now };
        this.activeSource = 'FALLBACK';
        this.lastSuccessfulFetch = new Date().toISOString();
        return {
          data: emptyPayload,
          source: 'FALLBACK',
          cached: false
        };
      }

      await this.enrichPlayingTeamsWithBoxscores(events, realStatsMap);
      this.attachRealStatsToEvents(events, realStatsMap);

      let didEnrichOdds = false;
      if (this.oddsApiKey && !skipOddsApi) {
        const oddsRes = await this.testAndFetchOddsApi(undefined, false);
        if (oddsRes.ok && oddsRes.events) {
          this.enrichEventsWithTheOddsApi(events, oddsRes.events);
          didEnrichOdds = true;
        }
      }

      this.scoreboardCache = { data: baseJson, timestamp: now };
      this.scoreboardCacheHasOdds = didEnrichOdds;
      this.activeSource = 'ESPN';
      this.lastError = null;
      this.lastSuccessfulFetch = new Date().toISOString();

      return {
        data: baseJson,
        source: 'ESPN',
        cached: false
      };
    } catch (err: any) {
      this.activeSource = 'FALLBACK';
      this.lastError = err.message;

      // Try balldontlie.io backup first
      const bdlEvents = await this.fetchBallDontLieFallback(this.getIsoDateFormatted(targetDate));
      if (bdlEvents && bdlEvents.length > 0) {
        const bdlPayload = {
          leagues: [{ id: '46', name: 'National Basketball Association', abbreviation: 'NBA' }],
          events: bdlEvents
        };
        this.scoreboardCache = { data: bdlPayload, timestamp: now };
        this.lastSuccessfulFetch = new Date().toISOString();
        return {
          data: bdlPayload,
          source: 'FALLBACK',
          cached: false
        };
      }

      if (this.scoreboardCache && this.scoreboardCache.data?.events?.length > 0) {
        return {
          data: this.scoreboardCache.data,
          source: 'FALLBACK',
          cached: true
        };
      }

      const emptyPayload = {
        leagues: [{ id: '46', name: 'National Basketball Association', abbreviation: 'NBA' }],
        events: []
      };
      this.scoreboardCache = { data: emptyPayload, timestamp: now };
      return {
        data: emptyPayload,
        source: 'FALLBACK',
        cached: false
      };
    }
  }

  public async getInjuries(): Promise<Record<string, Array<{ player: string; status: string; description: string; isKeyStar: boolean }>>> {
    const now = Date.now();
    if (this.injuriesCache && (now - this.injuriesCache.timestamp < CACHE_TTL_MS * 2)) {
      return this.injuriesCache.data;
    }

    try {
      const response = await fetchWithExponentialBackoff(
        'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries',
        { headers: { Accept: 'application/json' } },
        2
      );

      if (response.ok) {
        const json = await response.json();
        const injuryMap: Record<string, Array<{ player: string; status: string; description: string; isKeyStar: boolean }>> = {};
        if (Array.isArray(json.injuries)) {
          for (const item of json.injuries) {
            const fallbackItemTeamAbbrev = item.team?.abbreviation;
            const fallbackDisplayName = String(item.displayName || '').toLowerCase();
            for (const inj of item.injuries || []) {
              const rawTeamAbbrev =
                inj?.athlete?.team?.abbreviation ||
                fallbackItemTeamAbbrev ||
                Object.entries(NBA_TEAMS_DATA).find(
                  ([, td]) => td.displayName.toLowerCase() === fallbackDisplayName || fallbackDisplayName.includes(td.name.toLowerCase())
                )?.[0];
              if (!rawTeamAbbrev) continue;
              if (!injuryMap[rawTeamAbbrev]) injuryMap[rawTeamAbbrev] = [];
              injuryMap[rawTeamAbbrev].push({
                player: inj.athlete?.displayName || 'Unknown Player',
                status: inj.status || 'Out',
                description: inj.details?.injuryStatus || inj.details?.type || inj.shortComment || 'Day-To-Day',
                isKeyStar: false
              });
            }
          }
        }
        this.injuriesCache = { data: injuryMap, timestamp: now };
        return injuryMap;
      }
    } catch (e) {
      console.warn('[ESPN] No se pudieron obtener lesiones en vivo; no se usan lesiones escritas a mano.');
    }

    return {};
  }

  public generateFallbackScoreboard() {
    // Dynamic minute-by-minute progression for live contingency games so live edges & scores update in real time
    const cycleTick = Math.floor(Date.now() / 20000) % 18;
    return {
      leagues: [{ id: '46', name: 'National Basketball Association', abbreviation: 'NBA' }],
      events: CONTINGENCY_MATCHUPS.map((m) => {
        const homeTeamData = NBA_TEAMS_DATA[m.home] || {
          displayName: m.home,
          abbrev: m.home,
          record: '30-20',
          logo: `https://a.espncdn.com/i/teamlogos/nba/500/${m.home.toLowerCase()}.png`
        };
        const awayTeamData = NBA_TEAMS_DATA[m.away] || {
          displayName: m.away,
          abbrev: m.away,
          record: '25-25',
          logo: `https://a.espncdn.com/i/teamlogos/nba/500/${m.away.toLowerCase()}.png`
        };

        const eventDateIso = new Date(
          Date.now() + ((m as any).offsetMinutesFromNow ?? 120) * 60 * 1000
        ).toISOString();

        const isLive = m.status === 'in';
        const dynamicHomeScore = isLive ? ((m as any).homeScore || 78) + Math.floor(cycleTick * 1.2) : ((m as any).homeScore ?? 0);
        const dynamicAwayScore = isLive ? ((m as any).awayScore || 74) + Math.floor(cycleTick * 1.1) : ((m as any).awayScore ?? 0);
        const dynamicClockMin = isLive ? Math.max(1, 9 - Math.floor(cycleTick / 2)) : 0;
        const dynamicClockSec = isLive ? String((59 - (cycleTick * 13) % 60)).padStart(2, '0') : '00';
        const dynamicClock = isLive ? `${dynamicClockMin}:${dynamicClockSec}` : ((m as any).clock || '0:00');
        const dynamicDetail = isLive ? `${(m as any).period || 3}Q - ${dynamicClock}` : m.statusDetail;

        return {
          id: m.id,
          isFallbackEvent: true,
          name: `${awayTeamData.displayName} at ${homeTeamData.displayName}`,
          date: eventDateIso,
          status: {
            type: {
              name: isLive ? 'STATUS_IN_PROGRESS' : m.status === 'final' ? 'STATUS_FINAL' : 'STATUS_SCHEDULED',
              state: m.status,
              completed: m.status === 'final',
              description: dynamicDetail,
              detail: dynamicDetail,
              shortDetail: dynamicDetail
            },
            period: (m as any).period || (m.status === 'final' ? 4 : 0),
            displayClock: dynamicClock
          },
          competitions: [
            {
              id: m.id,
              date: eventDateIso,
              venue: { fullName: m.venue },
              competitors: [
                {
                  id: homeTeamData.id || '1',
                  homeAway: 'home',
                  score: String(dynamicHomeScore),
                  records: [{ summary: homeTeamData.record }],
                  team: {
                    id: homeTeamData.id || '1',
                    displayName: homeTeamData.displayName,
                    abbreviation: homeTeamData.abbrev,
                    logo: homeTeamData.logo
                  }
                },
                {
                  id: awayTeamData.id || '2',
                  homeAway: 'away',
                  score: String(dynamicAwayScore),
                  records: [{ summary: awayTeamData.record }],
                  team: {
                    id: awayTeamData.id || '2',
                    displayName: awayTeamData.displayName,
                    abbreviation: awayTeamData.abbrev,
                    logo: awayTeamData.logo
                  }
                }
              ],
              odds: [
                {
                  provider: { name: m.marketOdds.provider },
                  details: `${homeTeamData.abbrev} ${m.marketOdds.spread.line}`,
                  overUnder: m.marketOdds.total.line,
                  spread: m.marketOdds.spread.line,
                  homeTeamOdds: {
                    moneyLine: m.marketOdds.moneyline.home > 2 ? Math.round((m.marketOdds.moneyline.home - 1) * 100) : Math.round(-100 / (m.marketOdds.moneyline.home - 1)),
                    decimalOdds: m.marketOdds.moneyline.home
                  },
                  awayTeamOdds: {
                    moneyLine: m.marketOdds.moneyline.away > 2 ? Math.round((m.marketOdds.moneyline.away - 1) * 100) : Math.round(-100 / (m.marketOdds.moneyline.away - 1)),
                    decimalOdds: m.marketOdds.moneyline.away
                  }
                }
              ]
            }
          ]
        };
      })
    };
  }
}

export const espnClient = new EspnDataService();
