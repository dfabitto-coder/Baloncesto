import { fetchWithExponentialBackoff } from './rateLimiter.ts';
import { CONTINGENCY_MATCHUPS, NBA_TEAMS_DATA } from './contingencyData.ts';

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const CACHE_TTL_MS = 60 * 1000; // 60 seconds as required

class EspnDataService {
  private scoreboardCache: CacheEntry<any> | null = null;
  private injuriesCache: CacheEntry<any> | null = null;
  public activeSource: 'ESPN' | 'FALLBACK' = 'ESPN';
  public lastError: string | null = null;
  public lastSuccessfulFetch: string = new Date().toISOString();

  public async getScoreboard(dateParam?: string, forceRefresh = false): Promise<{ data: any; source: 'ESPN' | 'FALLBACK'; cached: boolean }> {
    const now = Date.now();

    // Check valid cache unless forceRefresh
    if (!forceRefresh && this.scoreboardCache && (now - this.scoreboardCache.timestamp < CACHE_TTL_MS)) {
      return {
        data: this.scoreboardCache.data,
        source: this.activeSource,
        cached: true
      };
    }

    try {
      // Calculate today's date in YYYYMMDD for NBA scoreboard
      const today = new Date();
      const yyyy = today.getFullYear();
      const mm = String(today.getMonth() + 1).padStart(2, '0');
      const dd = String(today.getDate()).padStart(2, '0');
      const todayStr = `${yyyy}${mm}${dd}`;

      const targetDate = dateParam || todayStr;
      const urlWithDate = `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${targetDate}`;
      const defaultUrl = `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard`;

      // Fetch today's slate
      const response = await fetchWithExponentialBackoff(urlWithDate, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'CourtEdge-Predictive/1.0'
        }
      }, 3);

      if (!response.ok) {
        throw new Error(`ESPN responded with status ${response.status}`);
      }

      const json = await response.json();
      let events = json.events || [];

      // If todayStr returned fewer than 2 games, also fetch default scoreboard and merge
      if (events.length < 2) {
        try {
          const defRes = await fetchWithExponentialBackoff(defaultUrl, {
            headers: { 'Accept': 'application/json' }
          }, 2);
          if (defRes.ok) {
            const defJson = await defRes.json();
            const existingIds = new Set(events.map((e: any) => e.id));
            for (const ev of (defJson.events || [])) {
              if (!existingIds.has(ev.id)) {
                events.push(ev);
              }
            }
          }
        } catch (e) {}
      }

      json.events = events;

      // If ESPN returned 0 games (off-day, season break, or timezone mismatch), activate fallback
      if (!events || events.length === 0) {
        console.warn(`[ESPN Service] 0 events returned from ESPN for ${targetDate}. Activating standby contingency schedule.`);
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

      // Update cache
      this.scoreboardCache = { data: json, timestamp: now };
      this.activeSource = 'ESPN';
      this.lastError = null;
      this.lastSuccessfulFetch = new Date().toISOString();

      return {
        data: json,
        source: 'ESPN',
        cached: false
      };
    } catch (err: any) {
      console.warn(`[ESPN Service Warning] Failed to fetch live ESPN scoreboard: ${err.message}. Activating contingency fallback.`);
      this.activeSource = 'FALLBACK';
      this.lastError = err.message;

      // If we have previous cache with events, use it
      if (this.scoreboardCache && this.scoreboardCache.data?.events?.length > 0) {
        return {
          data: this.scoreboardCache.data,
          source: 'FALLBACK',
          cached: true
        };
      }

      // Format contingency matchups into ESPN-compatible scoreboard structure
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
        { headers: { 'Accept': 'application/json' } },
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
      // Ignore and fallback to internal team injury list
    }

    // Build from fallback database
    const fallbackInjuries: Record<string, any[]> = {};
    for (const [abbrev, team] of Object.entries(NBA_TEAMS_DATA)) {
      const injs = team.starPlayers
        .filter(p => p.status !== 'Healthy')
        .map(p => ({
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

        return {
          id: m.id,
          name: `${awayTeamData.displayName} at ${homeTeamData.displayName}`,
          date: new Date().toISOString(),
          status: {
            type: {
              name: m.status === 'in' ? 'STATUS_IN_PROGRESS' : m.status === 'final' ? 'STATUS_FINAL' : 'STATUS_SCHEDULED',
              state: m.status,
              completed: m.status === 'final',
              description: m.statusDetail,
              detail: m.statusDetail,
              shortDetail: m.statusDetail
            },
            period: m.period || (m.status === 'final' ? 4 : 0),
            displayClock: m.clock || '0:00'
          },
          competitions: [
            {
              id: m.id,
              date: new Date().toISOString(),
              venue: { fullName: m.venue },
              competitors: [
                {
                  id: homeTeamData.id || '1',
                  homeAway: 'home',
                  score: (m as any).homeScore !== undefined ? String((m as any).homeScore) : '0',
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
                  score: (m as any).awayScore !== undefined ? String((m as any).awayScore) : '0',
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
