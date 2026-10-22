import { fetchWithExponentialBackoff } from './rateLimiter.ts';
import { CONTINGENCY_MATCHUPS, NBA_TEAMS_DATA } from './contingencyData.ts';

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const CACHE_TTL_MS = 15 * 1000; // 15 seconds for real-time live game updates

class EspnDataService {
  private scoreboardCache: CacheEntry<any> | null = null;
  private injuriesCache: CacheEntry<any> | null = null;
  public activeSource: 'ESPN' | 'FALLBACK' = 'ESPN';
  public lastError: string | null = null;
  public lastSuccessfulFetch: string = new Date().toISOString();

  private getUsEasternDateString(): string {
    try {
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/New_York',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      });
      return formatter.format(new Date()).replace(/-/g, '');
    } catch (e) {
      const today = new Date();
      const yyyy = today.getFullYear();
      const mm = String(today.getMonth() + 1).padStart(2, '0');
      const dd = String(today.getDate()).padStart(2, '0');
      return `${yyyy}${mm}${dd}`;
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

  public async getScoreboard(dateParam?: string, forceRefresh = false): Promise<{ data: any; source: 'ESPN' | 'FALLBACK'; cached: boolean }> {
    const now = Date.now();

    if (!forceRefresh && this.scoreboardCache && (now - this.scoreboardCache.timestamp < CACHE_TTL_MS)) {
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
          const isLive = ev.status?.type?.state === 'in';
          if (isLive || eventsMap.has(ev.id) || !dateHadEvents) {
            const existing = eventsMap.get(ev.id);
            if (!existing || isLive) {
              eventsMap.set(ev.id, ev);
            }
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

      if (!events || events.length === 0) {
        const fallbackPayload = this.generateFallbackScoreboard();
        this.scoreboardCache = { data: fallbackPayload, timestamp: now };
        this.activeSource = 'FALLBACK';
        this.lastSuccessfulFetch = new Date().toISOString();
        return {
          data: fallbackPayload,
          source: 'FALLBACK',
          cached: false
        };
      }

      this.scoreboardCache = { data: baseJson, timestamp: now };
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

      const fallbackPayload = this.generateFallbackScoreboard();
      this.scoreboardCache = { data: fallbackPayload, timestamp: now };
      return {
        data: fallbackPayload,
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
        const injuryMap: Record<string, any[]> = {};
        if (Array.isArray(json.injuries)) {
          for (const item of json.injuries) {
            const teamAbbrev = item.team?.abbreviation || 'NBA';
            injuryMap[teamAbbrev] = (item.injuries || []).map((inj: any) => ({
              player: inj.athlete?.displayName || 'Unknown Player',
              status: inj.status || 'Out',
              description: inj.details?.injuryStatus || inj.details?.type || 'Day-To-Day',
              isKeyStar: false
            }));
          }
        }
        this.injuriesCache = { data: injuryMap, timestamp: now };
        return injuryMap;
      }
    } catch (e) {
      // Fallback to internal team injury list
    }

    const fallbackInjuries: Record<string, any[]> = {};
    for (const [abbrev, team] of Object.entries(NBA_TEAMS_DATA)) {
      const injs = team.starPlayers
        .filter((p) => p.status !== 'Healthy')
        .map((p) => ({
          player: p.name,
          status: p.status,
          description: p.statusNote || p.status,
          isKeyStar: true
        }));
      fallbackInjuries[abbrev] = injs;
    }

    this.injuriesCache = { data: fallbackInjuries, timestamp: now };
    return fallbackInjuries;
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
        const dynamicClock = isLive ? `${dynamicClockMin}:${dynamicClockSec}` : (m.clock || '0:00');
        const dynamicDetail = isLive ? `${m.period || 3}Q - ${dynamicClock}` : m.statusDetail;

        return {
          id: m.id,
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
            period: m.period || (m.status === 'final' ? 4 : 0),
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
