import test from 'node:test';
import assert from 'node:assert/strict';
import { generateAllMarketRecommendations } from '../server/predictionEngine.ts';
import type { RealTeamSnapshot } from '../server/espnClient.ts';

function makeTeamSnapshot(abbrev: string, l10SampleCount: number): RealTeamSnapshot {
  return {
    abbrev,
    record: '10-8',
    avgPointsFor: 112.5,
    avgPointsAgainst: 110.2,
    offRating: 114.0,
    defRating: 112.0,
    pace: 99.0,
    l5NetRating: 2.1,
    l5Wins: 3,
    l5Losses: 2,
    l10PtsMean: 113.0,
    l10PtsStdDev: 9.2,
    l10MarginMean: 2.0,
    l10SampleCount,
    restDays: 2,
    isB2B: false,
    statsSource: 'ESPN_BOXSCORE'
  };
}

function makeBaseEvent(options: {
  homeL10Count: number;
  awayL10Count: number;
  withRealOdds: boolean;
  withRealStats?: boolean;
}) {
  const odds = options.withRealOdds
    ? [
        {
          provider: { name: 'DraftKings' },
          overUnder: 224.5,
          spread: -3.5,
          moneyline: {
            home: { close: { odds: '-150' } },
            away: { close: { odds: '+130' } }
          },
          pointSpread: {
            home: { close: { odds: '-110' } },
            away: { close: { odds: '-110' } }
          },
          total: {
            over: { close: { odds: '-110' } },
            under: { close: { odds: '-110' } }
          }
        }
      ]
    : [];

  return {
    id: 'test-game-1',
    date: new Date(Date.now() + 3 * 3600 * 1000).toISOString(),
    status: {
      period: 0,
      displayClock: '0:00',
      type: { state: 'pre', completed: false }
    },
    competitions: [
      {
        competitors: [
          {
            homeAway: 'home',
            score: '0',
            team: { abbreviation: 'BOS', displayName: 'Boston Celtics' }
          },
          {
            homeAway: 'away',
            score: '0',
            team: { abbreviation: 'LAL', displayName: 'Los Angeles Lakers' }
          }
        ],
        odds
      }
    ],
    ...(options.withRealStats === false
      ? {}
      : {
          _realStats: {
            home: makeTeamSnapshot('BOS', options.homeL10Count),
            away: makeTeamSnapshot('LAL', options.awayL10Count)
          }
        })
  };
}

test('sin cuota real (hasRealOddsFlag false) devuelve 0 picks', () => {
  const game = makeBaseEvent({ homeL10Count: 10, awayL10Count: 10, withRealOdds: false });
  const recs = generateAllMarketRecommendations(game, [], 100);
  assert.equal(recs.length, 0);
});

test('sin l10SampleCount >= 3 devuelve 0 picks aunque haya cuota real', () => {
  const gameLowHome = makeBaseEvent({ homeL10Count: 2, awayL10Count: 10, withRealOdds: true });
  const gameLowAway = makeBaseEvent({ homeL10Count: 10, awayL10Count: 2, withRealOdds: true });
  const gameMissingStats = makeBaseEvent({
    homeL10Count: 10,
    awayL10Count: 10,
    withRealOdds: true,
    withRealStats: false
  });

  assert.equal(generateAllMarketRecommendations(gameLowHome, [], 100).length, 0);
  assert.equal(generateAllMarketRecommendations(gameLowAway, [], 100).length, 0);
  assert.equal(generateAllMarketRecommendations(gameMissingStats, [], 100).length, 0);
});

test('con cuota real y l10SampleCount >= 3 sí genera picks reales', () => {
  const game = makeBaseEvent({ homeL10Count: 10, awayL10Count: 10, withRealOdds: true });
  const recs = generateAllMarketRecommendations(game, [], 100);
  assert.ok(recs.length > 0);
  assert.ok(recs.every((r) => r.hasRealOdds === true));
});
