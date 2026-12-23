import { Match, Tournament, getRankedPlayers } from './gameLogic';

export interface PlayerTournamentRoundResult {
  round: number;
  matchId: number | null;
  partnerName: string | null;
  opponentNames: [string, string] | null;
  playerScore: number | null;
  opponentScore: number | null;
  margin: number | null;
  outcome: 'win' | 'loss' | 'pending';
  isSuperstar: boolean;
}

export interface PlayerTournamentSummary {
  tournamentId: string;
  tournamentDate: string;
  playerId: number;
  playerName: string;
  rank: number;
  isTied: boolean;
  fieldSize: number;
  wins: number;
  losses: number;
  matchesPlayed: number;
  totalRounds: number;
  winPercentage: number;
  pointsFor: number;
  maxPoints: number;
  diffFromMax: number;
  pointsAgainst: number | null;
  pointDifferential: number | null;
  avgPointsFor: number;
  avgPointsAgainst: number | null;
  avgMargin: number | null;
  superstarWins: number;
  bestWin: PlayerTournamentRoundResult | null;
  worstLoss: PlayerTournamentRoundResult | null;
  rounds: PlayerTournamentRoundResult[];
}

export function ordinalPlace(place: number): string {
  const mod100 = place % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${place}th`;
  const mod10 = place % 10;
  if (mod10 === 1) return `${place}st`;
  if (mod10 === 2) return `${place}nd`;
  if (mod10 === 3) return `${place}rd`;
  return `${place}th`;
}

export function formatPlacementLabel(rank: number, isTied: boolean): string {
  const ord = ordinalPlace(rank);
  return isTied ? `Tied ${ord} Place` : `${ord} Place`;
}

function buildRoundFromMatch(
  match: Match,
  playerId: number,
  nameOf: (id: number) => string
): PlayerTournamentRoundResult {
  const onTeamA =
    match.teamA.player1 === playerId || match.teamA.player2 === playerId;

  const partnerId = onTeamA
    ? match.teamA.player1 === playerId
      ? match.teamA.player2
      : match.teamA.player1
    : match.teamB.player1 === playerId
      ? match.teamB.player2
      : match.teamB.player1;

  const opponentIds: [number, number] = onTeamA
    ? [match.teamB.player1, match.teamB.player2]
    : [match.teamA.player1, match.teamA.player2];

  const rawPlayerScore = onTeamA ? match.scoreA : match.scoreB;
  const rawOpponentScore = onTeamA ? match.scoreB : match.scoreA;

  const hasBothScores =
    typeof rawPlayerScore === 'number' && typeof rawOpponentScore === 'number';
  const isScored =
    hasBothScores &&
    (Boolean(match.completed) || rawPlayerScore > 0 || rawOpponentScore > 0);

  let outcome: 'win' | 'loss' | 'pending' = 'pending';
  if (isScored && rawPlayerScore !== null && rawOpponentScore !== null) {
    const playerTeam = onTeamA ? 'A' : 'B';
    if (match.winnerTeam === 'A' || match.winnerTeam === 'B') {
      outcome = match.winnerTeam === playerTeam ? 'win' : 'loss';
    } else if (rawPlayerScore !== rawOpponentScore) {
      outcome = rawPlayerScore > rawOpponentScore ? 'win' : 'loss';
    }
  }

  const playerScore = isScored ? rawPlayerScore : null;
  const opponentScore = isScored ? rawOpponentScore : null;
  const margin =
    playerScore !== null && opponentScore !== null
      ? playerScore - opponentScore
      : null;
  const isSuperstar =
    outcome === 'win' && opponentScore !== null && opponentScore < 10;

  return {
    round: match.round,
    matchId: match.id,
    partnerName: nameOf(partnerId),
    opponentNames: [nameOf(opponentIds[0]), nameOf(opponentIds[1])],
    playerScore,
    opponentScore,
    margin,
    outcome,
    isSuperstar,
  };
}

export function buildPlayerTournamentSummary(
  tournament: Tournament,
  playerId: number
): PlayerTournamentSummary | null {
  const rankedPlayers = getRankedPlayers(tournament);
  const player = rankedPlayers.find((p) => p.id === playerId);
  if (!player) return null;

  const rank = player.rank ?? 1;
  const isTied = rankedPlayers.filter((p) => p.rank === rank).length > 1;
  const fieldSize = rankedPlayers.length;

  const nameById = new Map<number, string>();
  for (const p of tournament.players) {
    nameById.set(p.id, p.name);
  }
  const nameOf = (id: number) => nameById.get(id) || `P${id}`;

  const playerMatches = (tournament.matches || [])
    .filter(
      (m) =>
        m.teamA.player1 === playerId ||
        m.teamA.player2 === playerId ||
        m.teamB.player1 === playerId ||
        m.teamB.player2 === playerId
    )
    .sort((a, b) => a.round - b.round || a.id - b.id);

  let rounds: PlayerTournamentRoundResult[];
  let hasOpponentData = false;

  if (playerMatches.length > 0) {
    rounds = playerMatches.map((m) => buildRoundFromMatch(m, playerId, nameOf));
    hasOpponentData = rounds.some((r) => r.opponentScore !== null);
  } else {
    const scores = Array.isArray(player.scores) ? player.scores : [];
    rounds = scores.map((score, index) => {
      const hasScore = typeof score === 'number' && score > 0;
      const outcome: 'win' | 'loss' | 'pending' = !hasScore
        ? 'pending'
        : score >= 21
          ? 'win'
          : 'loss';
      return {
        round: index + 1,
        matchId: null,
        partnerName: null,
        opponentNames: null,
        playerScore: hasScore ? score : null,
        opponentScore: null,
        margin: null,
        outcome,
        isSuperstar: false,
      };
    });
  }

  let wins = 0;
  let losses = 0;
  let pointsAgainstSum = 0;
  let pointsForInOpponentMatches = 0;
  let opponentMatchCount = 0;
  let superstarWins = 0;
  let bestWin: PlayerTournamentRoundResult | null = null;
  let worstLoss: PlayerTournamentRoundResult | null = null;

  for (const r of rounds) {
    if (r.outcome === 'win') {
      wins += 1;
      if (r.isSuperstar) superstarWins += 1;
      if (
        r.margin !== null &&
        (bestWin === null || (bestWin.margin ?? -Infinity) < r.margin)
      ) {
        bestWin = r;
      }
    } else if (r.outcome === 'loss') {
      losses += 1;
      if (
        r.margin !== null &&
        (worstLoss === null || (worstLoss.margin ?? Infinity) > r.margin)
      ) {
        worstLoss = r;
      }
    }

    if (r.playerScore !== null && r.opponentScore !== null) {
      pointsForInOpponentMatches += r.playerScore;
      pointsAgainstSum += r.opponentScore;
      opponentMatchCount += 1;
    }
  }

  const matchesPlayed = wins + losses;
  const totalRounds = rounds.length > 0 ? rounds.length : 7;
  const winPercentage =
    matchesPlayed > 0 ? Math.round((wins / matchesPlayed) * 100) : 0;

  const pointsFor = player.totalScore;
  const maxPoints = totalRounds * 21;
  const diffFromMax = pointsFor - maxPoints;

  const pointsAgainst =
    hasOpponentData && opponentMatchCount > 0 ? pointsAgainstSum : null;
  const pointDifferential =
    hasOpponentData && opponentMatchCount > 0
      ? pointsForInOpponentMatches - pointsAgainstSum
      : null;

  const avgPointsFor =
    matchesPlayed > 0 ? Number((pointsFor / matchesPlayed).toFixed(1)) : 0;
  const avgPointsAgainst =
    pointsAgainst !== null && opponentMatchCount > 0
      ? Number((pointsAgainst / opponentMatchCount).toFixed(1))
      : null;
  const avgMargin =
    pointDifferential !== null && opponentMatchCount > 0
      ? Number((pointDifferential / opponentMatchCount).toFixed(1))
      : null;

  return {
    tournamentId: tournament.id,
    tournamentDate: tournament.date,
    playerId: player.id,
    playerName: player.name,
    rank,
    isTied,
    fieldSize,
    wins,
    losses,
    matchesPlayed,
    totalRounds,
    winPercentage,
    pointsFor,
    maxPoints,
    diffFromMax,
    pointsAgainst,
    pointDifferential,
    avgPointsFor,
    avgPointsAgainst,
    avgMargin,
    superstarWins,
    bestWin,
    worstLoss,
    rounds,
  };
}
