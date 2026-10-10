import { Match, Player, Tournament } from '@/lib/gameLogic';

export const TEAM_ROUNDS = 10;

/** Canonical names — match weekly DEFAULT_PLAYER_NAMES so analytics merge. */
export const TEAM_A_NAMES = [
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

export const TEAM_B_NAMES = [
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

export type TeamPlayerName = (typeof TEAM_A_NAMES)[number] | (typeof TEAM_B_NAMES)[number];

const DISPLAY_NAMES: Record<string, string> = {
  'JasonNg': 'Jason Ng',
  'Tonny': 'Tony',
};

export function teamDisplayName(name: string): string {
  return DISPLAY_NAMES[name] ?? name;
}

type Pair = [TeamPlayerName, TeamPlayerName];

/** Jim-yearly.pdf — 10 rounds × 4 courts. Team A pair vs Team B pair. */
export const TEAM_ROUND_MATCHUPS: { teamA: Pair; teamB: Pair }[][] = [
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

function playerId(name: TeamPlayerName): number {
  const a = TEAM_A_NAMES.indexOf(name as (typeof TEAM_A_NAMES)[number]);
  if (a >= 0) return a + 1;
  const b = TEAM_B_NAMES.indexOf(name as (typeof TEAM_B_NAMES)[number]);
  if (b >= 0) return b + 11;
  throw new Error(`Unknown team player: ${name}`);
}

export function teamTournamentId(year: number): string {
  return `team-${year}`;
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

export function createTeamTournament(year: number, date?: string): Tournament {
  const players: Player[] = [
    ...TEAM_A_NAMES.map((name, index) => ({
      id: index + 1,
      name,
      scores: new Array(TEAM_ROUNDS).fill(0),
      totalScore: 0,
    })),
    ...TEAM_B_NAMES.map((name, index) => ({
      id: index + 11,
      name,
      scores: new Array(TEAM_ROUNDS).fill(0),
      totalScore: 0,
    })),
  ];

  const matches: Match[] = [];
  let matchId = 1;
  TEAM_ROUND_MATCHUPS.forEach((roundMatches, roundIndex) => {
    roundMatches.forEach((matchup) => {
      matches.push({
        id: matchId++,
        round: roundIndex + 1,
        teamA: { player1: playerId(matchup.teamA[0]), player2: playerId(matchup.teamA[1]) },
        teamB: { player1: playerId(matchup.teamB[0]), player2: playerId(matchup.teamB[1]) },
        scoreA: null,
        scoreB: null,
        completed: false,
        winnerTeam: null,
      });
    });
  });

  return {
    id: teamTournamentId(year),
    accessCode: `TEAM${year}`,
    date: date || new Intl.DateTimeFormat('en-CA', {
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

  const toChip = (p: Player) => ({ id: p.id, name: teamDisplayName(p.name) });

  return {
    teamA: tournament.players.filter((p) => p.id <= 10 && !playing.has(p.id)).map(toChip),
    teamB: tournament.players.filter((p) => p.id > 10 && !playing.has(p.id)).map(toChip),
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
  return teamDisplayName(tournament.players.find((p) => p.id === id)?.name || `P${id}`);
}

export function getPlayerMatchSummary(tournament: Tournament, playerId: number): PlayerMatchSummary {
  const player = tournament.players.find((p) => p.id === playerId);
  const squad: 'A' | 'B' = playerId <= 10 ? 'A' : 'B';
  const rows: PlayerMatchRow[] = [];

  for (let round = 1; round <= TEAM_ROUNDS; round++) {
    const match = tournament.matches.find((m) =>
      m.round === round &&
      (m.teamA.player1 === playerId || m.teamA.player2 === playerId ||
        m.teamB.player1 === playerId || m.teamB.player2 === playerId)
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
      ? (match.teamA.player1 === playerId ? match.teamA.player2 : match.teamA.player1)
      : (match.teamB.player1 === playerId ? match.teamB.player2 : match.teamB.player1);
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
    displayName: teamDisplayName(player?.name || `P${playerId}`),
    squad,
    wins: decided.filter((r) => r.result === 'W').length,
    losses: decided.filter((r) => r.result === 'L').length,
    points: decided.reduce((sum, r) => sum + (r.scoreFor || 0), 0),
    rows,
  };
}
