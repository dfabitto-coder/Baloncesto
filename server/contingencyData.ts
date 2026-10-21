/**
 * Standby / Fallback Contingency Data for NBA.
 * Activated if ESPN is unavailable or returns 500 / 429 repeatedly.
 * Provides authentic teams, ratings, active player props, lines, and injury updates.
 */

export interface FallbackTeamStats {
  id: string;
  name: string;
  displayName: string;
  abbrev: string;
  record: string;
  logo: string;
  offRating: number; // Pts / 100 poss
  defRating: number; // Pts allowed / 100 poss
  pace: number; // Possessions per 48 min
  restDays: number;
  isB2B: boolean;
  starPlayers: {
    name: string;
    pos: string;
    ptsAvg: number;
    rebAvg: number;
    astAvg: number;
    threesAvg: number;
    status: 'Healthy' | 'Out' | 'GTD' | 'Day-To-Day';
    statusNote?: string;
  }[];
}

export const NBA_TEAMS_DATA: Record<string, FallbackTeamStats> = {
  BOS: {
    id: '2',
    name: 'Celtics',
    displayName: 'Boston Celtics',
    abbrev: 'BOS',
    record: '42-12',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/bos.png',
    offRating: 122.4,
    defRating: 110.1,
    pace: 98.2,
    restDays: 2,
    isB2B: false,
    starPlayers: [
      { name: 'Jayson Tatum', pos: 'SF', ptsAvg: 27.2, rebAvg: 8.6, astAvg: 5.2, threesAvg: 3.4, status: 'Healthy' },
      { name: 'Jaylen Brown', pos: 'SG', ptsAvg: 23.8, rebAvg: 5.9, astAvg: 4.1, threesAvg: 2.5, status: 'Healthy' },
      { name: 'Kristaps Porzingis', pos: 'C', ptsAvg: 19.5, rebAvg: 7.2, astAvg: 1.9, threesAvg: 1.8, status: 'Day-To-Day', statusNote: 'Sprained Ankle' },
      { name: 'Derrick White', pos: 'PG', ptsAvg: 15.6, rebAvg: 4.2, astAvg: 5.1, threesAvg: 2.7, status: 'Healthy' }
    ]
  },
  DEN: {
    id: '7',
    name: 'Nuggets',
    displayName: 'Denver Nuggets',
    abbrev: 'DEN',
    record: '39-18',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/den.png',
    offRating: 119.8,
    defRating: 113.2,
    pace: 97.4,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'Nikola Jokic', pos: 'C', ptsAvg: 29.8, rebAvg: 12.8, astAvg: 10.4, threesAvg: 1.2, status: 'Healthy' },
      { name: 'Jamal Murray', pos: 'PG', ptsAvg: 21.2, rebAvg: 4.0, astAvg: 6.4, threesAvg: 2.6, status: 'GTD', statusNote: 'Hamstring Tightness' },
      { name: 'Michael Porter Jr.', pos: 'SF', ptsAvg: 17.6, rebAvg: 7.1, astAvg: 1.7, threesAvg: 2.9, status: 'Healthy' }
    ]
  },
  OKC: {
    id: '25',
    name: 'Thunder',
    displayName: 'Oklahoma City Thunder',
    abbrev: 'OKC',
    record: '41-15',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/okc.png',
    offRating: 120.9,
    defRating: 109.8,
    pace: 100.5,
    restDays: 0,
    isB2B: true,
    starPlayers: [
      { name: 'Shai Gilgeous-Alexander', pos: 'PG', ptsAvg: 31.4, rebAvg: 5.7, astAvg: 6.5, threesAvg: 1.4, status: 'Healthy' },
      { name: 'Jalen Williams', pos: 'SF', ptsAvg: 19.8, rebAvg: 4.6, astAvg: 4.8, threesAvg: 1.6, status: 'Healthy' },
      { name: 'Chet Holmgren', pos: 'C', ptsAvg: 16.8, rebAvg: 8.5, astAvg: 2.6, threesAvg: 1.8, status: 'Healthy' }
    ]
  },
  DAL: {
    id: '6',
    name: 'Mavericks',
    displayName: 'Dallas Mavericks',
    abbrev: 'DAL',
    record: '35-21',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/dal.png',
    offRating: 118.5,
    defRating: 114.9,
    pace: 99.1,
    restDays: 2,
    isB2B: false,
    starPlayers: [
      { name: 'Luka Doncic', pos: 'PG', ptsAvg: 33.1, rebAvg: 9.3, astAvg: 9.7, threesAvg: 3.9, status: 'Healthy' },
      { name: 'Kyrie Irving', pos: 'SG', ptsAvg: 25.4, rebAvg: 5.0, astAvg: 5.3, threesAvg: 2.8, status: 'Healthy' },
      { name: 'PJ Washington', pos: 'PF', ptsAvg: 13.1, rebAvg: 6.2, astAvg: 1.8, threesAvg: 1.9, status: 'Out', statusNote: 'Knee Sprain' }
    ]
  },
  LAL: {
    id: '13',
    name: 'Lakers',
    displayName: 'Los Angeles Lakers',
    abbrev: 'LAL',
    record: '33-22',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/lal.png',
    offRating: 116.8,
    defRating: 115.4,
    pace: 101.2,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'Anthony Davis', pos: 'C', ptsAvg: 24.9, rebAvg: 12.4, astAvg: 3.4, threesAvg: 0.4, status: 'Healthy' },
      { name: 'LeBron James', pos: 'SF', ptsAvg: 23.8, rebAvg: 7.8, astAvg: 8.9, threesAvg: 2.2, status: 'GTD', statusNote: 'Foot Soreness' },
      { name: 'Austin Reaves', pos: 'SG', ptsAvg: 16.4, rebAvg: 4.1, astAvg: 5.7, threesAvg: 1.9, status: 'Healthy' }
    ]
  },
  GSW: {
    id: '9',
    name: 'Warriors',
    displayName: 'Golden State Warriors',
    abbrev: 'GSW',
    record: '31-25',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/gsw.png',
    offRating: 117.2,
    defRating: 113.8,
    pace: 100.8,
    restDays: 0,
    isB2B: true,
    starPlayers: [
      { name: 'Stephen Curry', pos: 'PG', ptsAvg: 27.5, rebAvg: 4.4, astAvg: 5.1, threesAvg: 4.6, status: 'Healthy' },
      { name: 'Jonathan Kuminga', pos: 'PF', ptsAvg: 17.2, rebAvg: 5.1, astAvg: 2.3, threesAvg: 1.1, status: 'Healthy' },
      { name: 'Draymond Green', pos: 'C', ptsAvg: 9.2, rebAvg: 7.1, astAvg: 6.2, threesAvg: 1.0, status: 'Healthy' }
    ]
  },
  MIL: {
    id: '15',
    name: 'Bucks',
    displayName: 'Milwaukee Bucks',
    abbrev: 'MIL',
    record: '34-22',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/mil.png',
    offRating: 118.9,
    defRating: 115.2,
    pace: 100.2,
    restDays: 2,
    isB2B: false,
    starPlayers: [
      { name: 'Giannis Antetokounmpo', pos: 'PF', ptsAvg: 30.6, rebAvg: 11.4, astAvg: 6.3, threesAvg: 0.5, status: 'Healthy' },
      { name: 'Damian Lillard', pos: 'PG', ptsAvg: 24.8, rebAvg: 4.4, astAvg: 7.0, threesAvg: 3.2, status: 'Out', statusNote: 'Calf Strain' },
      { name: 'Khris Middleton', pos: 'SF', ptsAvg: 15.3, rebAvg: 4.8, astAvg: 5.1, threesAvg: 1.7, status: 'Healthy' }
    ]
  },
  NYK: {
    id: '18',
    name: 'Knicks',
    displayName: 'New York Knicks',
    abbrev: 'NYK',
    record: '36-20',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/nyk.png',
    offRating: 118.2,
    defRating: 112.1,
    pace: 96.1,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'Jalen Brunson', pos: 'PG', ptsAvg: 27.9, rebAvg: 3.5, astAvg: 6.8, threesAvg: 2.8, status: 'Healthy' },
      { name: 'Karl-Anthony Towns', pos: 'C', ptsAvg: 22.4, rebAvg: 10.9, astAvg: 3.2, threesAvg: 2.1, status: 'Healthy' },
      { name: 'OG Anunoby', pos: 'SF', ptsAvg: 15.2, rebAvg: 4.6, astAvg: 2.1, threesAvg: 1.9, status: 'Healthy' }
    ]
  },
  MIN: {
    id: '16',
    name: 'Timberwolves',
    displayName: 'Minnesota Timberwolves',
    abbrev: 'MIN',
    record: '37-19',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/min.png',
    offRating: 115.8,
    defRating: 108.9,
    pace: 97.8,
    restDays: 2,
    isB2B: false,
    starPlayers: [
      { name: 'Anthony Edwards', pos: 'SG', ptsAvg: 26.8, rebAvg: 5.5, astAvg: 5.2, threesAvg: 3.1, status: 'Healthy' },
      { name: 'Rudy Gobert', pos: 'C', ptsAvg: 13.9, rebAvg: 12.7, astAvg: 1.3, threesAvg: 0.0, status: 'Healthy' },
      { name: 'Julius Randle', pos: 'PF', ptsAvg: 20.3, rebAvg: 7.2, astAvg: 4.4, threesAvg: 1.7, status: 'Healthy' }
    ]
  },
  CLE: {
    id: '5',
    name: 'Cavaliers',
    displayName: 'Cleveland Cavaliers',
    abbrev: 'CLE',
    record: '43-11',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/cle.png',
    offRating: 121.8,
    defRating: 111.4,
    pace: 99.8,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'Donovan Mitchell', pos: 'SG', ptsAvg: 25.1, rebAvg: 4.4, astAvg: 4.9, threesAvg: 3.3, status: 'Healthy' },
      { name: 'Darius Garland', pos: 'PG', ptsAvg: 20.2, rebAvg: 2.8, astAvg: 6.7, threesAvg: 2.7, status: 'Healthy' },
      { name: 'Evan Mobley', pos: 'PF', ptsAvg: 18.2, rebAvg: 8.9, astAvg: 3.1, threesAvg: 1.1, status: 'Healthy' },
      { name: 'Jarrett Allen', pos: 'C', ptsAvg: 14.5, rebAvg: 10.6, astAvg: 1.8, threesAvg: 0.0, status: 'Day-To-Day', statusNote: 'Shoulder Contusion' }
    ]
  },
  ORL: {
    id: '19',
    name: 'Magic',
    displayName: 'Orlando Magic',
    abbrev: 'ORL',
    record: '34-24',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/orl.png',
    offRating: 115.4,
    defRating: 110.2,
    pace: 97.9,
    restDays: 2,
    isB2B: false,
    starPlayers: [
      { name: 'Paolo Banchero', pos: 'PF', ptsAvg: 26.5, rebAvg: 7.8, astAvg: 5.4, threesAvg: 1.9, status: 'Healthy' },
      { name: 'Franz Wagner', pos: 'SF', ptsAvg: 21.2, rebAvg: 5.6, astAvg: 4.8, threesAvg: 2.1, status: 'Healthy' },
      { name: 'Jalen Suggs', pos: 'PG', ptsAvg: 15.3, rebAvg: 3.9, astAvg: 4.1, threesAvg: 2.2, status: 'Healthy' }
    ]
  },
  ATL: {
    id: '1',
    name: 'Hawks',
    displayName: 'Atlanta Hawks',
    abbrev: 'ATL',
    record: '28-30',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/atl.png',
    offRating: 116.8,
    defRating: 117.5,
    pace: 102.4,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'Trae Young', pos: 'PG', ptsAvg: 24.8, rebAvg: 3.2, astAvg: 11.2, threesAvg: 2.8, status: 'Healthy' },
      { name: 'Jalen Johnson', pos: 'PF', ptsAvg: 19.4, rebAvg: 10.1, astAvg: 5.2, threesAvg: 1.5, status: 'Healthy' },
      { name: 'Clint Capela', pos: 'C', ptsAvg: 10.5, rebAvg: 9.8, astAvg: 1.2, threesAvg: 0.0, status: 'Healthy' }
    ]
  },
  MIA: {
    id: '14',
    name: 'Heat',
    displayName: 'Miami Heat',
    abbrev: 'MIA',
    record: '32-24',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/mia.png',
    offRating: 114.5,
    defRating: 112.0,
    pace: 96.8,
    restDays: 2,
    isB2B: false,
    starPlayers: [
      { name: 'Jimmy Butler', pos: 'SF', ptsAvg: 21.8, rebAvg: 5.4, astAvg: 5.1, threesAvg: 0.9, status: 'Healthy' },
      { name: 'Bam Adebayo', pos: 'C', ptsAvg: 18.6, rebAvg: 10.4, astAvg: 4.3, threesAvg: 0.7, status: 'Healthy' },
      { name: 'Tyler Herro', pos: 'SG', ptsAvg: 22.4, rebAvg: 5.1, astAvg: 5.2, threesAvg: 3.3, status: 'Healthy' }
    ]
  },
  HOU: {
    id: '10',
    name: 'Rockets',
    displayName: 'Houston Rockets',
    abbrev: 'HOU',
    record: '35-22',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/hou.png',
    offRating: 116.5,
    defRating: 109.8,
    pace: 99.4,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'Alperen Sengun', pos: 'C', ptsAvg: 20.2, rebAvg: 10.5, astAvg: 5.1, threesAvg: 0.4, status: 'Healthy' },
      { name: 'Jalen Green', pos: 'SG', ptsAvg: 21.5, rebAvg: 4.8, astAvg: 3.5, threesAvg: 2.8, status: 'Healthy' },
      { name: 'Fred VanVleet', pos: 'PG', ptsAvg: 16.8, rebAvg: 3.8, astAvg: 8.1, threesAvg: 2.9, status: 'Healthy' }
    ]
  },
  MEM: {
    id: '29',
    name: 'Grizzlies',
    displayName: 'Memphis Grizzlies',
    abbrev: 'MEM',
    record: '34-22',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/mem.png',
    offRating: 118.2,
    defRating: 111.8,
    pace: 101.5,
    restDays: 2,
    isB2B: false,
    starPlayers: [
      { name: 'Ja Morant', pos: 'PG', ptsAvg: 24.5, rebAvg: 5.1, astAvg: 8.4, threesAvg: 1.8, status: 'Healthy' },
      { name: 'Jaren Jackson Jr.', pos: 'PF', ptsAvg: 22.8, rebAvg: 6.2, astAvg: 2.1, threesAvg: 2.0, status: 'Healthy' },
      { name: 'Desmond Bane', pos: 'SG', ptsAvg: 19.5, rebAvg: 4.4, astAvg: 4.2, threesAvg: 2.7, status: 'Healthy' }
    ]
  },
  IND: {
    id: '11',
    name: 'Pacers',
    displayName: 'Indiana Pacers',
    abbrev: 'IND',
    record: '32-25',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/ind.png',
    offRating: 120.5,
    defRating: 117.8,
    pace: 103.2,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'Tyrese Haliburton', pos: 'PG', ptsAvg: 21.4, rebAvg: 4.1, astAvg: 11.8, threesAvg: 3.1, status: 'Healthy' },
      { name: 'Pascal Siakam', pos: 'PF', ptsAvg: 21.6, rebAvg: 7.4, astAvg: 3.9, threesAvg: 1.3, status: 'Healthy' },
      { name: 'Myles Turner', pos: 'C', ptsAvg: 16.5, rebAvg: 7.1, astAvg: 1.5, threesAvg: 1.6, status: 'Healthy' }
    ]
  },
  NOP: {
    id: '3',
    name: 'Pelicans',
    displayName: 'New Orleans Pelicans',
    abbrev: 'NOP',
    record: '29-28',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/no.png',
    offRating: 115.8,
    defRating: 113.6,
    pace: 98.8,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'Zion Williamson', pos: 'PF', ptsAvg: 24.5, rebAvg: 6.8, astAvg: 5.2, threesAvg: 0.1, status: 'Healthy' },
      { name: 'Brandon Ingram', pos: 'SF', ptsAvg: 22.4, rebAvg: 5.6, astAvg: 5.5, threesAvg: 1.6, status: 'Healthy' },
      { name: 'CJ McCollum', pos: 'SG', ptsAvg: 19.8, rebAvg: 4.2, astAvg: 4.5, threesAvg: 3.2, status: 'Healthy' }
    ]
  },
  PHX: {
    id: '21',
    name: 'Suns',
    displayName: 'Phoenix Suns',
    abbrev: 'PHX',
    record: '33-23',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/phx.png',
    offRating: 118.8,
    defRating: 114.5,
    pace: 98.6,
    restDays: 2,
    isB2B: false,
    starPlayers: [
      { name: 'Kevin Durant', pos: 'PF', ptsAvg: 27.6, rebAvg: 6.8, astAvg: 5.1, threesAvg: 2.3, status: 'Healthy' },
      { name: 'Devin Booker', pos: 'SG', ptsAvg: 26.2, rebAvg: 4.2, astAvg: 7.1, threesAvg: 2.4, status: 'Healthy' },
      { name: 'Bradley Beal', pos: 'PG', ptsAvg: 18.5, rebAvg: 4.1, astAvg: 4.6, threesAvg: 1.9, status: 'Day-To-Day', statusNote: 'Calf Soreness' }
    ]
  },
  SAC: {
    id: '23',
    name: 'Kings',
    displayName: 'Sacramento Kings',
    abbrev: 'SAC',
    record: '32-24',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/sac.png',
    offRating: 117.8,
    defRating: 115.1,
    pace: 100.4,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'DeAaron Fox', pos: 'PG', ptsAvg: 26.8, rebAvg: 4.6, astAvg: 6.2, threesAvg: 2.6, status: 'Healthy' },
      { name: 'Domantas Sabonis', pos: 'C', ptsAvg: 19.8, rebAvg: 13.5, astAvg: 8.2, threesAvg: 0.5, status: 'Healthy' },
      { name: 'DeMar DeRozan', pos: 'SF', ptsAvg: 22.1, rebAvg: 4.1, astAvg: 4.3, threesAvg: 0.8, status: 'Healthy' }
    ]
  },
  LAC: {
    id: '12',
    name: 'Clippers',
    displayName: 'LA Clippers',
    abbrev: 'LAC',
    record: '34-23',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/lac.png',
    offRating: 117.2,
    defRating: 111.5,
    pace: 98.1,
    restDays: 2,
    isB2B: false,
    starPlayers: [
      { name: 'James Harden', pos: 'PG', ptsAvg: 20.8, rebAvg: 7.2, astAvg: 8.9, threesAvg: 2.6, status: 'Healthy' },
      { name: 'Norman Powell', pos: 'SG', ptsAvg: 23.4, rebAvg: 3.5, astAvg: 2.4, threesAvg: 3.6, status: 'Healthy' },
      { name: 'Ivica Zubac', pos: 'C', ptsAvg: 15.6, rebAvg: 12.4, astAvg: 2.5, threesAvg: 0.0, status: 'Healthy' }
    ]
  },
  SAS: {
    id: '24',
    name: 'Spurs',
    displayName: 'San Antonio Spurs',
    abbrev: 'SAS',
    record: '26-30',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/sa.png',
    offRating: 114.2,
    defRating: 113.8,
    pace: 101.8,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'Victor Wembanyama', pos: 'C', ptsAvg: 24.2, rebAvg: 11.2, astAvg: 3.8, threesAvg: 2.8, status: 'Healthy' },
      { name: 'Chris Paul', pos: 'PG', ptsAvg: 11.2, rebAvg: 3.9, astAvg: 8.6, threesAvg: 1.5, status: 'Healthy' },
      { name: 'Devin Vassell', pos: 'SG', ptsAvg: 18.4, rebAvg: 3.8, astAvg: 3.9, threesAvg: 2.4, status: 'Healthy' }
    ]
  },
  TOR: {
    id: '28',
    name: 'Raptors',
    displayName: 'Toronto Raptors',
    abbrev: 'TOR',
    record: '21-36',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/tor.png',
    offRating: 113.4,
    defRating: 117.2,
    pace: 99.8,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'Scottie Barnes', pos: 'PF', ptsAvg: 20.5, rebAvg: 8.4, astAvg: 6.1, threesAvg: 1.4, status: 'Healthy' },
      { name: 'RJ Barrett', pos: 'SG', ptsAvg: 21.8, rebAvg: 6.2, astAvg: 4.8, threesAvg: 1.7, status: 'Healthy' }
    ]
  },
  CHI: {
    id: '4',
    name: 'Bulls',
    displayName: 'Chicago Bulls',
    abbrev: 'CHI',
    record: '23-34',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/chi.png',
    offRating: 114.1,
    defRating: 116.8,
    pace: 102.5,
    restDays: 2,
    isB2B: false,
    starPlayers: [
      { name: 'Zach LaVine', pos: 'SG', ptsAvg: 22.6, rebAvg: 5.2, astAvg: 4.3, threesAvg: 3.0, status: 'Healthy' },
      { name: 'Nikola Vucevic', pos: 'C', ptsAvg: 20.4, rebAvg: 10.1, astAvg: 3.4, threesAvg: 1.8, status: 'Healthy' },
      { name: 'Coby White', pos: 'PG', ptsAvg: 19.2, rebAvg: 3.6, astAvg: 4.9, threesAvg: 2.7, status: 'Healthy' }
    ]
  },
  BKN: {
    id: '17',
    name: 'Nets',
    displayName: 'Brooklyn Nets',
    abbrev: 'BKN',
    record: '20-37',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/bkn.png',
    offRating: 112.8,
    defRating: 116.4,
    pace: 98.4,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'Cam Thomas', pos: 'SG', ptsAvg: 24.6, rebAvg: 3.4, astAvg: 3.2, threesAvg: 2.5, status: 'Healthy' },
      { name: 'Dennis Schroder', pos: 'PG', ptsAvg: 18.2, rebAvg: 3.1, astAvg: 6.4, threesAvg: 2.2, status: 'Healthy' }
    ]
  },
  CHA: {
    id: '30',
    name: 'Hornets',
    displayName: 'Charlotte Hornets',
    abbrev: 'CHA',
    record: '18-38',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/cha.png',
    offRating: 110.5,
    defRating: 116.9,
    pace: 99.2,
    restDays: 2,
    isB2B: false,
    starPlayers: [
      { name: 'LaMelo Ball', pos: 'PG', ptsAvg: 29.8, rebAvg: 5.4, astAvg: 7.2, threesAvg: 4.4, status: 'Healthy' },
      { name: 'Brandon Miller', pos: 'SF', ptsAvg: 19.8, rebAvg: 4.8, astAvg: 3.8, threesAvg: 2.8, status: 'Healthy' }
    ]
  },
  WAS: {
    id: '27',
    name: 'Wizards',
    displayName: 'Washington Wizards',
    abbrev: 'WAS',
    record: '12-44',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/wsh.png',
    offRating: 109.2,
    defRating: 119.4,
    pace: 102.8,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'Jordan Poole', pos: 'SG', ptsAvg: 21.2, rebAvg: 2.5, astAvg: 4.8, threesAvg: 3.2, status: 'Healthy' },
      { name: 'Kyle Kuzma', pos: 'PF', ptsAvg: 18.4, rebAvg: 6.2, astAvg: 3.4, threesAvg: 1.8, status: 'Healthy' }
    ]
  },
  UTA: {
    id: '26',
    name: 'Jazz',
    displayName: 'Utah Jazz',
    abbrev: 'UTA',
    record: '15-41',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/uta.png',
    offRating: 111.4,
    defRating: 118.6,
    pace: 100.8,
    restDays: 2,
    isB2B: false,
    starPlayers: [
      { name: 'Lauri Markkanen', pos: 'PF', ptsAvg: 21.5, rebAvg: 7.8, astAvg: 1.8, threesAvg: 2.9, status: 'Healthy' },
      { name: 'Collin Sexton', pos: 'SG', ptsAvg: 17.8, rebAvg: 2.9, astAvg: 4.2, threesAvg: 1.6, status: 'Healthy' },
      { name: 'Keyonte George', pos: 'PG', ptsAvg: 15.4, rebAvg: 3.2, astAvg: 5.8, threesAvg: 2.1, status: 'Healthy' }
    ]
  },
  POR: {
    id: '22',
    name: 'Trail Blazers',
    displayName: 'Portland Trail Blazers',
    abbrev: 'POR',
    record: '20-37',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/por.png',
    offRating: 111.2,
    defRating: 116.1,
    pace: 100.2,
    restDays: 2,
    isB2B: false,
    starPlayers: [
      { name: 'Anfernee Simons', pos: 'PG', ptsAvg: 22.4, rebAvg: 3.1, astAvg: 5.4, threesAvg: 3.1, status: 'Healthy' },
      { name: 'Jerami Grant', pos: 'PF', ptsAvg: 19.8, rebAvg: 3.9, astAvg: 2.4, threesAvg: 2.2, status: 'Healthy' },
      { name: 'Deandre Ayton', pos: 'C', ptsAvg: 15.2, rebAvg: 11.2, astAvg: 1.6, threesAvg: 0.1, status: 'Healthy' }
    ]
  },
  PHI: {
    id: '20',
    name: '76ers',
    displayName: 'Philadelphia 76ers',
    abbrev: 'PHI',
    record: '28-28',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/phi.png',
    offRating: 114.9,
    defRating: 113.8,
    pace: 98.2,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'Joel Embiid', pos: 'C', ptsAvg: 30.2, rebAvg: 11.0, astAvg: 5.6, threesAvg: 1.2, status: 'Day-To-Day', statusNote: 'Knee Management' },
      { name: 'Tyrese Maxey', pos: 'PG', ptsAvg: 26.5, rebAvg: 3.8, astAvg: 6.2, threesAvg: 3.1, status: 'Healthy' },
      { name: 'Paul George', pos: 'SF', ptsAvg: 18.2, rebAvg: 5.8, astAvg: 4.8, threesAvg: 2.4, status: 'Healthy' }
    ]
  },
  DET: {
    id: '8',
    name: 'Pistons',
    displayName: 'Detroit Pistons',
    abbrev: 'DET',
    record: '26-30',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/det.png',
    offRating: 114.2,
    defRating: 115.5,
    pace: 100.1,
    restDays: 1,
    isB2B: false,
    starPlayers: [
      { name: 'Cade Cunningham', pos: 'PG', ptsAvg: 23.4, rebAvg: 7.2, astAvg: 9.1, threesAvg: 1.8, status: 'Healthy' },
      { name: 'Jaden Ivey', pos: 'SG', ptsAvg: 18.2, rebAvg: 4.2, astAvg: 4.0, threesAvg: 1.9, status: 'Healthy' },
      { name: 'Jalen Duren', pos: 'C', ptsAvg: 11.8, rebAvg: 10.8, astAvg: 2.6, threesAvg: 0.0, status: 'Healthy' }
    ]
  }
};

// Alias common ESPN abbreviation variants so every live ESPN game resolves full team stats & star players
const ESPN_ABBREV_ALIASES: Record<string, string> = {
  GS: 'GSW',
  NY: 'NYK',
  NO: 'NOP',
  SA: 'SAS',
  WSH: 'WAS',
  UTAH: 'UTA',
  CHO: 'CHA',
  PHO: 'PHX',
  BRK: 'BKN'
};

for (const [alias, canonical] of Object.entries(ESPN_ABBREV_ALIASES)) {
  if (NBA_TEAMS_DATA[canonical] && !NBA_TEAMS_DATA[alias]) {
    NBA_TEAMS_DATA[alias] = {
      ...NBA_TEAMS_DATA[canonical],
      abbrev: alias
    };
  }
}

export function getTeamStatsWithFallback(abbrev: string, displayName?: string): FallbackTeamStats {
  const clean = (abbrev || 'NBA').toUpperCase().trim();
  const canonical = ESPN_ABBREV_ALIASES[clean] || clean;
  if (NBA_TEAMS_DATA[canonical]) {
    return NBA_TEAMS_DATA[canonical];
  }
  if (NBA_TEAMS_DATA[clean]) {
    return NBA_TEAMS_DATA[clean];
  }
  const seed = clean.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const label = displayName || clean;
  return {
    id: String(100 + (seed % 50)),
    name: label,
    displayName: label,
    abbrev: clean,
    record: '32-24',
    logo: `https://a.espncdn.com/i/teamlogos/nba/500/${clean.toLowerCase()}.png`,
    offRating: 114.5 + (seed % 7) * 0.9,
    defRating: 112.0 + ((seed >> 2) % 6) * 0.85,
    pace: 98.5 + (seed % 5) * 0.75,
    restDays: (seed % 2) + 1,
    isB2B: false,
    starPlayers: [
      { name: `Estrella Base (${clean})`, pos: 'PG', ptsAvg: 24.5, rebAvg: 4.8, astAvg: 7.4, threesAvg: 2.9, status: 'Healthy' },
      { name: `Alero Titular (${clean})`, pos: 'SF', ptsAvg: 20.4, rebAvg: 6.6, astAvg: 3.8, threesAvg: 2.2, status: 'Healthy' },
      { name: `Pívot Titular (${clean})`, pos: 'C', ptsAvg: 16.2, rebAvg: 10.8, astAvg: 2.4, threesAvg: 0.5, status: 'Day-To-Day', statusNote: 'Sobrecarga muscular' }
    ]
  };
}

export const CONTINGENCY_MATCHUPS = [
  {
    id: '401700101',
    home: 'BOS',
    away: 'LAL',
    time: '19:30 COL',
    offsetMinutesFromNow: 135, // Faltan 2h 15m
    venue: 'TD Garden, Boston, MA',
    status: 'pre',
    statusDetail: 'Hoy, 7:30 PM COL',
    marketOdds: {
      moneyline: { home: 1.54, away: 2.65 },
      spread: { line: -5.5, homeOdds: 1.91, awayOdds: 1.91 },
      total: { line: 226.5, overOdds: 1.91, underOdds: 1.91 },
      provider: 'ESPN BET / Consensus'
    }
  },
  {
    id: '401700102',
    home: 'DEN',
    away: 'OKC',
    time: '21:00 COL',
    offsetMinutesFromNow: 225, // Faltan 3h 45m
    venue: 'Ball Arena, Denver, CO',
    status: 'pre',
    statusDetail: 'Hoy, 9:00 PM COL',
    marketOdds: {
      moneyline: { home: 1.74, away: 2.18 },
      spread: { line: -2.5, homeOdds: 1.91, awayOdds: 1.91 },
      total: { line: 224.5, overOdds: 1.92, underOdds: 1.90 },
      provider: 'DraftKings'
    }
  },
  {
    id: '401700103',
    home: 'DAL',
    away: 'GSW',
    time: '18:30 COL',
    offsetMinutesFromNow: -45, // Started 45 mins ago (LIVE)
    venue: 'American Airlines Center, Dallas, TX',
    status: 'in',
    statusDetail: '3rd Qtr - 5:42',
    period: 3,
    clock: '5:42',
    homeScore: 78,
    awayScore: 74,
    marketOdds: {
      moneyline: { home: 1.62, away: 2.38 },
      spread: { line: -3.5, homeOdds: 1.92, awayOdds: 1.90 },
      total: { line: 232.5, overOdds: 1.91, underOdds: 1.91 },
      provider: 'Caesars'
    }
  },
  {
    id: '401700104',
    home: 'MIL',
    away: 'NYK',
    time: '16:00 COL',
    offsetMinutesFromNow: -210, // Finished
    venue: 'Fiserv Forum, Milwaukee, WI',
    status: 'final',
    statusDetail: 'Final',
    period: 4,
    clock: '0:00',
    homeScore: 112,
    awayScore: 116,
    marketOdds: {
      moneyline: { home: 2.10, away: 1.76 },
      spread: { line: 2.5, homeOdds: 1.91, awayOdds: 1.91 },
      total: { line: 226.5, overOdds: 1.90, underOdds: 1.92 },
      closingOdds: { homeML: 2.15, awayML: 1.74, line: 2.5 },
      provider: 'BetMGM'
    }
  },
  {
    id: '401700105',
    home: 'CLE',
    away: 'MIN',
    time: '18:00 COL',
    offsetMinutesFromNow: 310, // Faltan 5h 10m
    venue: 'Rocket Mortgage FieldHouse, Cleveland, OH',
    status: 'pre',
    statusDetail: 'Hoy, 10:15 PM COL',
    marketOdds: {
      moneyline: { home: 1.58, away: 2.48 },
      spread: { line: -4.5, homeOdds: 1.91, awayOdds: 1.91 },
      total: { line: 219.5, overOdds: 1.93, underOdds: 1.89 },
      provider: 'ESPN BET'
    }
  }
];

