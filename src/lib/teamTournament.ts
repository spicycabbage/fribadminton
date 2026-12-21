import { getMaxRound, Match, Player, Tournament } from '@/lib/gameLogic';

export type TeamEventSummary = {
  id: string;
  title: string;
  date: string;
  isFinalized: boolean;
};

export type TeamEventConfig = {
  id: string;
  accessCode: string;
  title: string;
  rounds: number;
  courts: number;
  teamANames: readonly string[];
  teamBNames: readonly string[];
  displayNames: Record<string, string>;
  roundMatchups: { teamA: [string, string]; teamB: [string, string] }[][];
  roundNotes?: Record<number, string>;
};

export const CURRENT_TEAM_EVENT_ID = 'team-2026-2';
export const LEGACY_TEAM_EVENT_ID = 'team-2026';

/**
 * Canonical DB names for the new 12v12 Team Tournament (team-matchup2.pdf)
 * Mapped so analytics merge with historical records:
 * - "Alex Luk" -> "Alex L"
 * - "Heelor"   -> "Eddie"
 * - "Jason Ng" -> "JasonNg"
 * - "Alexander" -> "Alexander"
 */
export const TEAM_A_NAMES = [
  'Mike',
  'Josh',
  'Alexander',
  'Jason',
  'Chi Ho',
  'Yorkie',
  'Alex L',
  'Eddie',
  'JasonNg',
  'Alex',
  'Dan',
  'Justin',
] as const;

export const TEAM_B_NAMES = [
  'Trevor',
  'Ian',
  'Kim',
  'Linus',
  'Jim',
  'Abel',
  'Tonny',
  'Steven',
  'Peter',
  'Ray',
  'Stevie',
  'Yves',
] as const;

export const TEAM_ROUNDS = 9;
export const TEAM_COURTS = 5;

export type TeamPlayerName = (typeof TEAM_A_NAMES)[number] | (typeof TEAM_B_NAMES)[number];

type Pair = [TeamPlayerName, TeamPlayerName];

/** team-matchup2.pdf — 9 rounds, 5 courts (Courts 1–2 in Round 9), 42 matches, 7 games per player. */
export const TEAM_ROUND_MATCHUPS: { teamA: Pair; teamB: Pair }[][] = [
  // Round 1 (Sitting out: Alex, Jason, Ray, Steven)
  [
    { teamA: ['Alexander', 'Chi Ho'], teamB: ['Linus', 'Abel'] },
    { teamA: ['Mike', 'Justin'], teamB: ['Trevor', 'Yves'] },
    { teamA: ['Yorkie', 'Alex L'], teamB: ['Peter', 'Tonny'] },
    { teamA: ['Eddie', 'Josh'], teamB: ['Stevie', 'Jim'] },
    { teamA: ['Dan', 'JasonNg'], teamB: ['Ian', 'Kim'] },
  ],
  // Round 2 (Sitting out: Mike, Alex Luk, Kim, Stevie)
  [
    { teamA: ['Jason', 'Alex'], teamB: ['Steven', 'Jim'] },
    { teamA: ['Yorkie', 'Eddie'], teamB: ['Ray', 'Trevor'] },
    { teamA: ['Dan', 'Chi Ho'], teamB: ['Peter', 'Linus'] },
    { teamA: ['Justin', 'Alexander'], teamB: ['Ian', 'Tonny'] },
    { teamA: ['Josh', 'JasonNg'], teamB: ['Abel', 'Yves'] },
  ],
  // Round 3 (Sitting out: Jason Ng, Heelor, Linus, Abel)
  [
    { teamA: ['Chi Ho', 'Alex'], teamB: ['Ian', 'Ray'] },
    { teamA: ['Justin', 'Josh'], teamB: ['Steven', 'Peter'] },
    { teamA: ['Yorkie', 'Mike'], teamB: ['Kim', 'Stevie'] },
    { teamA: ['Jason', 'Dan'], teamB: ['Trevor', 'Tonny'] },
    { teamA: ['Alex L', 'Alexander'], teamB: ['Jim', 'Yves'] },
  ],
  // Round 4 (Sitting out: Dan, Josh, Jim, Peter)
  [
    { teamA: ['Alexander', 'Yorkie'], teamB: ['Ian', 'Linus'] },
    { teamA: ['Mike', 'Alex'], teamB: ['Trevor', 'Stevie'] },
    { teamA: ['Alex L', 'Jason'], teamB: ['Ray', 'Abel'] },
    { teamA: ['Eddie', 'Justin'], teamB: ['Kim', 'Yves'] },
    { teamA: ['JasonNg', 'Chi Ho'], teamB: ['Steven', 'Tonny'] },
  ],
  // Round 5 (Sitting out: Yorkie, Justin, Ian, Trevor)
  [
    { teamA: ['Josh', 'Jason'], teamB: ['Kim', 'Tonny'] },
    { teamA: ['JasonNg', 'Mike'], teamB: ['Linus', 'Jim'] },
    { teamA: ['Chi Ho', 'Alex L'], teamB: ['Stevie', 'Ray'] },
    { teamA: ['Alex', 'Alexander'], teamB: ['Peter', 'Abel'] },
    { teamA: ['Eddie', 'Dan'], teamB: ['Steven', 'Yves'] },
  ],
  // Round 6 (Sitting out: Chi Ho, Alexander, Tonny, Yves)
  [
    { teamA: ['Dan', 'Alex L'], teamB: ['Trevor', 'Jim'] },
    { teamA: ['Alex', 'Josh'], teamB: ['Ray', 'Kim'] },
    { teamA: ['Eddie', 'Mike'], teamB: ['Peter', 'Ian'] },
    { teamA: ['Yorkie', 'JasonNg'], teamB: ['Steven', 'Abel'] },
    { teamA: ['Justin', 'Jason'], teamB: ['Stevie', 'Linus'] },
  ],
  // Round 7 (Sitting out: Jason Ng, Alex Luk, Peter, Jim)
  [
    { teamA: ['Eddie', 'Alexander'], teamB: ['Stevie', 'Tonny'] },
    { teamA: ['Justin', 'Alex'], teamB: ['Abel', 'Ian'] },
    { teamA: ['Josh', 'Yorkie'], teamB: ['Linus', 'Steven'] },
    { teamA: ['Dan', 'Mike'], teamB: ['Ray', 'Yves'] },
    { teamA: ['Chi Ho', 'Jason'], teamB: ['Kim', 'Trevor'] },
  ],
  // Round 8 (Sitting out: Alex, Mike, Abel, Tonny)
  [
    { teamA: ['Alexander', 'Jason'], teamB: ['Yves', 'Stevie'] },
    { teamA: ['JasonNg', 'Alex L'], teamB: ['Trevor', 'Linus'] },
    { teamA: ['Dan', 'Josh'], teamB: ['Jim', 'Ian'] },
    { teamA: ['Justin', 'Yorkie'], teamB: ['Peter', 'Ray'] },
    { teamA: ['Eddie', 'Chi Ho'], teamB: ['Kim', 'Steven'] },
  ],
  // Round 9 — Final Round (Courts 3–5 unused; remaining 8 players finish their 7th game)
  [
    { teamA: ['Alex', 'JasonNg'], teamB: ['Jim', 'Peter'] },
    { teamA: ['Alex L', 'Mike'], teamB: ['Abel', 'Tonny'] },
  ],
];

const LEGACY_2026_TEAM_A = [
  'Kim',
  'Jason',
  'Chi Ho',
  'Jim',
  'JasonNg',
  'Victor',
  'Steven',
  'Ray',
  'Stevie',
  'Mike',
] as const;

const LEGACY_2026_TEAM_B = [
  'Ian',
  'Tonny',
  'Linus',
  'Abel',
  'Yorkie',
  'Wilson',
  'Eddie',
  'Peter',
  'Dan',
  'Trevor',
] as const;

/** Jim-yearly.pdf — 10 rounds × 4 courts. Preserved so past event views accurately. */
const LEGACY_2026_MATCHUPS: { teamA: [string, string]; teamB: [string, string] }[][] = [
  [
    { teamA: ['Chi Ho', 'Jason'], teamB: ['Eddie', 'Ian'] },
    { teamA: ['JasonNg', 'Jim'], teamB: ['Abel', 'Dan'] },
    { teamA: ['Kim', 'Mike'], teamB: ['Tonny', 'Trevor'] },
    { teamA: ['Ray', 'Steven'], teamB: ['Linus', 'Peter'] },
  ],
  [
    { teamA: ['Stevie', 'Victor'], teamB: ['Abel', 'Eddie'] },
    { teamA: ['Chi Ho', 'JasonNg'], teamB: ['Wilson', 'Yorkie'] },
    { teamA: ['Jason', 'Jim'], teamB: ['Linus', 'Tonny'] },
    { teamA: ['Kim', 'Ray'], teamB: ['Dan', 'Ian'] },
  ],
  [
    { teamA: ['Mike', 'Steven'], teamB: ['Abel', 'Wilson'] },
    { teamA: ['Chi Ho', 'Stevie'], teamB: ['Peter', 'Trevor'] },
    { teamA: ['Jason', 'Victor'], teamB: ['Dan', 'Yorkie'] },
    { teamA: ['JasonNg', 'Kim'], teamB: ['Eddie', 'Linus'] },
  ],
  [
    { teamA: ['Jim', 'Mike'], teamB: ['Ian', 'Peter'] },
    { teamA: ['Ray', 'Stevie'], teamB: ['Abel', 'Linus'] },
    { teamA: ['Steven', 'Victor'], teamB: ['Trevor', 'Yorkie'] },
    { teamA: ['Chi Ho', 'Kim'], teamB: ['Tonny', 'Wilson'] },
  ],
  [
    { teamA: ['Jason', 'JasonNg'], teamB: ['Abel', 'Trevor'] },
    { teamA: ['Jim', 'Ray'], teamB: ['Peter', 'Wilson'] },
    { teamA: ['Mike', 'Stevie'], teamB: ['Ian', 'Tonny'] },
    { teamA: ['Chi Ho', 'Steven'], teamB: ['Dan', 'Eddie'] },
  ],
  [
    { teamA: ['JasonNg', 'Victor'], teamB: ['Peter', 'Tonny'] },
    { teamA: ['Jason', 'Kim'], teamB: ['Ian', 'Trevor'] },
    { teamA: ['Jim', 'Steven'], teamB: ['Dan', 'Linus'] },
    { teamA: ['Mike', 'Ray'], teamB: ['Eddie', 'Yorkie'] },
  ],
  [
    { teamA: ['Jason', 'Stevie'], teamB: ['Eddie', 'Peter'] },
    { teamA: ['Chi Ho', 'Victor'], teamB: ['Ian', 'Linus'] },
    { teamA: ['JasonNg', 'Mike'], teamB: ['Dan', 'Wilson'] },
    { teamA: ['Jim', 'Kim'], teamB: ['Abel', 'Yorkie'] },
  ],
  [
    { teamA: ['Ray', 'Victor'], teamB: ['Abel', 'Ian'] },
    { teamA: ['Steven', 'Stevie'], teamB: ['Trevor', 'Wilson'] },
    { teamA: ['Chi Ho', 'Jim'], teamB: ['Tonny', 'Yorkie'] },
    { teamA: ['Jason', 'Mike'], teamB: ['Dan', 'Peter'] },
  ],
  [
    { teamA: ['JasonNg', 'Ray'], teamB: ['Eddie', 'Tonny'] },
    { teamA: ['Kim', 'Steven'], teamB: ['Peter', 'Yorkie'] },
    { teamA: ['Jim', 'Stevie'], teamB: ['Ian', 'Wilson'] },
    { teamA: ['Mike', 'Victor'], teamB: ['Linus', 'Trevor'] },
  ],
  [
    { teamA: ['Chi Ho', 'Ray'], teamB: ['Dan', 'Trevor'] },
    { teamA: ['Jason', 'Steven'], teamB: ['Abel', 'Tonny'] },
    { teamA: ['JasonNg', 'Stevie'], teamB: ['Linus', 'Yorkie'] },
    { teamA: ['Kim', 'Victor'], teamB: ['Eddie', 'Wilson'] },
  ],
];

export const TEAM_EVENTS: readonly TeamEventConfig[] = [
  {
    id: CURRENT_TEAM_EVENT_ID,
    accessCode: 'TEAM26B',
    title: 'Team Tournament',
    rounds: TEAM_ROUNDS,
    courts: TEAM_COURTS,
    teamANames: TEAM_A_NAMES,
    teamBNames: TEAM_B_NAMES,
    displayNames: {
      'JasonNg': 'Jason Ng',
      'Alex L': 'Alex Luk',
      'Eddie': 'Heelor',
    },
    roundMatchups: TEAM_ROUND_MATCHUPS as unknown as { teamA: [string, string]; teamB: [string, string] }[][],
    roundNotes: {
      9: 'Final Round · Courts 3–5 unused (all 24 players finish with 7 games)',
    },
  },
  {
    id: LEGACY_TEAM_EVENT_ID,
    accessCode: 'TEAM2026',
    title: "Jim's 40th Bday Tournament",
    rounds: 10,
    courts: 4,
    teamANames: LEGACY_2026_TEAM_A,
    teamBNames: LEGACY_2026_TEAM_B,
    displayNames: {
      'JasonNg': 'Jason Ng',
      'Tonny': 'Tony',
    },
    roundMatchups: LEGACY_2026_MATCHUPS,
  },
];

export function getTeamEventConfig(eventId?: string | null): TeamEventConfig {
  if (eventId) {
    const found = TEAM_EVENTS.find((e) => e.id === eventId);
    if (found) return found;
  }
  return TEAM_EVENTS[0];
}

export function getTeamEventTitle(eventId: string, date?: string): string {
  const found = TEAM_EVENTS.find((e) => e.id === eventId);
  if (found) return found.title;
  return date ? `Team Tournament (${date})` : 'Team Tournament';
}

export function teamDisplayName(name: string, tournamentId?: string): string {
  const config = getTeamEventConfig(tournamentId);
  return config.displayNames[name] ?? name;
}

export function teamTournamentId(year?: number): string {
  if (year !== undefined && `team-${year}` !== LEGACY_TEAM_EVENT_ID) {
    return `team-${year}`;
  }
  return CURRENT_TEAM_EVENT_ID;
}

export function currentPstYear(): number {
  return parseInt(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
    }).format(new Date()),
    10
  );
}

function resolvePlayerId(config: TeamEventConfig, name: string): number {
  const a = config.teamANames.indexOf(name);
  if (a >= 0) return a + 1;
  const b = config.teamBNames.indexOf(name);
  if (b >= 0) return b + config.teamANames.length + 1;
  throw new Error(`Unknown team player "${name}" in event "${config.id}"`);
}

export function createTeamTournament(eventIdOrYear?: string | number, date?: string): Tournament {
  const eventId =
    typeof eventIdOrYear === 'string'
      ? eventIdOrYear
      : CURRENT_TEAM_EVENT_ID;
  const config = getTeamEventConfig(eventId);
  const teamACount = config.teamANames.length;

  const players: Player[] = [
    ...config.teamANames.map((name, index) => ({
      id: index + 1,
      name,
      scores: new Array(config.rounds).fill(0),
      totalScore: 0,
    })),
    ...config.teamBNames.map((name, index) => ({
      id: index + teamACount + 1,
      name,
      scores: new Array(config.rounds).fill(0),
      totalScore: 0,
    })),
  ];

  const matches: Match[] = [];
  let matchId = 1;
  config.roundMatchups.forEach((roundMatches, roundIndex) => {
    roundMatches.forEach((matchup) => {
      matches.push({
        id: matchId++,
        round: roundIndex + 1,
        teamA: {
          player1: resolvePlayerId(config, matchup.teamA[0]),
          player2: resolvePlayerId(config, matchup.teamA[1]),
        },
        teamB: {
          player1: resolvePlayerId(config, matchup.teamB[0]),
          player2: resolvePlayerId(config, matchup.teamB[1]),
        },
        scoreA: null,
        scoreB: null,
        completed: false,
        winnerTeam: null,
      });
    });
  });

  return {
    id: config.id,
    accessCode: config.accessCode,
    date:
      date ||
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Los_Angeles',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date()),
    players,
    matches,
    currentRound: 1,
    isFinalized: false,
    createdAt: new Date(),
    type: 'team',
  };
}

export function getTeamACount(tournament: Tournament): number {
  const found = TEAM_EVENTS.find((e) => e.id === tournament.id);
  if (found) return found.teamANames.length;
  return Math.floor(tournament.players.length / 2);
}

export function getTotalTeamRounds(tournament: Tournament): number {
  const found = TEAM_EVENTS.find((e) => e.id === tournament.id);
  if (found) return found.rounds;
  return getMaxRound(tournament);
}

export function getTeamRoundNote(tournament: Tournament, round: number): string | null {
  const found = TEAM_EVENTS.find((e) => e.id === tournament.id);
  return found?.roundNotes?.[round] ?? null;
}

export function getTeamStandings(tournament: Tournament): {
  winsA: number;
  winsB: number;
  pointsA: number;
  pointsB: number;
} {
  let winsA = 0;
  let winsB = 0;
  let pointsA = 0;
  let pointsB = 0;

  for (const match of tournament.matches) {
    if (!match.completed || match.scoreA == null || match.scoreB == null) continue;
    pointsA += match.scoreA;
    pointsB += match.scoreB;
    if (match.winnerTeam === 'A' || match.scoreA === 21) winsA += 1;
    else winsB += 1;
  }

  return { winsA, winsB, pointsA, pointsB };
}

export function getSittingOut(tournament: Tournament, round: number): {
  teamA: { id: number; name: string }[];
  teamB: { id: number; name: string }[];
} {
  const playing = new Set<number>();
  for (const match of tournament.matches) {
    if (match.round !== round) continue;
    playing.add(match.teamA.player1);
    playing.add(match.teamA.player2);
    playing.add(match.teamB.player1);
    playing.add(match.teamB.player2);
  }

  const teamACount = getTeamACount(tournament);
  const toChip = (p: Player) => ({ id: p.id, name: teamDisplayName(p.name, tournament.id) });

  return {
    teamA: tournament.players.filter((p) => p.id <= teamACount && !playing.has(p.id)).map(toChip),
    teamB: tournament.players.filter((p) => p.id > teamACount && !playing.has(p.id)).map(toChip),
  };
}

export type PlayerRoundResult = 'W' | 'L' | 'sit' | 'pending';

export type PlayerMatchRow = {
  round: number;
  partner: string | null;
  opponents: [string, string] | null;
  scoreFor: number | null;
  scoreAgainst: number | null;
  result: PlayerRoundResult;
};

export type PlayerMatchSummary = {
  playerId: number;
  displayName: string;
  squad: 'A' | 'B';
  wins: number;
  losses: number;
  points: number;
  rows: PlayerMatchRow[];
};

function playerName(tournament: Tournament, id: number): string {
  return teamDisplayName(
    tournament.players.find((p) => p.id === id)?.name || `P${id}`,
    tournament.id
  );
}

export function getPlayerMatchSummary(tournament: Tournament, playerId: number): PlayerMatchSummary {
  const player = tournament.players.find((p) => p.id === playerId);
  const teamACount = getTeamACount(tournament);
  const totalRounds = getTotalTeamRounds(tournament);
  const squad: 'A' | 'B' = playerId <= teamACount ? 'A' : 'B';
  const rows: PlayerMatchRow[] = [];

  for (let round = 1; round <= totalRounds; round++) {
    const match = tournament.matches.find(
      (m) =>
        m.round === round &&
        (m.teamA.player1 === playerId ||
          m.teamA.player2 === playerId ||
          m.teamB.player1 === playerId ||
          m.teamB.player2 === playerId)
    );

    if (!match) {
      rows.push({
        round,
        partner: null,
        opponents: null,
        scoreFor: null,
        scoreAgainst: null,
        result: 'sit',
      });
      continue;
    }

    const onA = match.teamA.player1 === playerId || match.teamA.player2 === playerId;
    const partnerId = onA
      ? match.teamA.player1 === playerId
        ? match.teamA.player2
        : match.teamA.player1
      : match.teamB.player1 === playerId
        ? match.teamB.player2
        : match.teamB.player1;
    const opp = onA ? match.teamB : match.teamA;
    const scoreFor = onA ? match.scoreA : match.scoreB;
    const scoreAgainst = onA ? match.scoreB : match.scoreA;

    let result: PlayerRoundResult = 'pending';
    if (match.completed && scoreFor != null && scoreAgainst != null) {
      result = scoreFor === 21 ? 'W' : 'L';
    }

    rows.push({
      round,
      partner: playerName(tournament, partnerId),
      opponents: [playerName(tournament, opp.player1), playerName(tournament, opp.player2)],
      scoreFor,
      scoreAgainst,
      result,
    });
  }

  const decided = rows.filter((r) => r.result === 'W' || r.result === 'L');
  return {
    playerId,
    displayName: teamDisplayName(player?.name || `P${playerId}`, tournament.id),
    squad,
    wins: decided.filter((r) => r.result === 'W').length,
    losses: decided.filter((r) => r.result === 'L').length,
    points: decided.reduce((sum, r) => sum + (r.scoreFor || 0), 0),
    rows,
  };
}
