import { yearDateRange } from './queryHelpers';

/**
 * Project a doubles game to 21.
 * Player baselines use games with other partners (shrunk, schedule-adjusted).
 * Chemistry is the leftover when this pair plays together.
 * Exact rematches then pull the line toward what those four actually scored.
 */

export interface SpreadMatch {
  date: string;
  a1: string;
  a2: string;
  b1: string;
  b2: string;
  scoreA: number;
  scoreB: number;
}

export type SpreadSide = 'A' | 'B' | 'pickem';

export interface SpreadFactors {
  individual: number;
  chemistry: number;
  recentForm: number;
  rematch: number;
}

export interface SpreadPrediction {
  scoreA: number;
  scoreB: number;
  /** Continuous edge for team A before the score is snapped to 21. */
  modelMargin: number;
  favorite: SpreadSide;
  /** 0–100. How much history is behind the line, not a win probability. */
  confidence: number;
  /** Chance team A wins, from the model edge. */
  winProbabilityA: number;
  factors: SpreadFactors;
  notes: string[];
  sample: {
    a1: number;
    a2: number;
    b1: number;
    b2: number;
    pairA: number;
    pairB: number;
    rematch: number;
  };
}

export class SpreadInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpreadInputError';
  }
}

const PRIOR_GAMES = 8;
const CHEM_PRIOR = 5;
const FORM_PRIOR = 4;
const FORM_WINDOW = 8;
const SOS_WEIGHT = 0;
// Player averages understate how games actually finish. 2026 results run
// about 1.65x the gap between the two pairs' average margins.
const SCORE_GAIN = 1.65;
const WIN_MARGIN_BASE = 3.5;
const WIN_MARGIN_SLOPE = 0.6;
// 2026: Mike is 37-6 and Trevor is 22-7, the two records clear of the rest of the group.
// A hot partnership was outranking those records, so their skill counts extra.
const RECORD_BOOST = new Map<string, number>([
  ['Mike', 2],
  ['Trevor', 2],
]);

interface PlayerGame {
  date: string;
  seq: number;
  margin: number;
  partner: string;
  opp1: string;
  opp2: string;
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function fmtSigned(value: number): string {
  const rounded = round1(value);
  return rounded > 0 ? `+${rounded.toFixed(1)}` : rounded.toFixed(1);
}

function samePair(x1: string, x2: string, y1: string, y2: string): boolean {
  return (x1 === y1 && x2 === y2) || (x1 === y2 && x2 === y1);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function filterSpreadMatches(matches: SpreadMatch[], year: string): SpreadMatch[] {
  const range = yearDateRange(year);
  if (!range) return matches;
  return matches.filter((match) => match.date >= range.start && match.date < range.end);
}

export function listSpreadPlayers(matches: SpreadMatch[]): string[] {
  const names = new Set<string>();
  for (const match of matches) {
    names.add(match.a1);
    names.add(match.a2);
    names.add(match.b1);
    names.add(match.b2);
  }
  return [...names].filter((name) => name.trim().length > 0).sort((a, b) => a.localeCompare(b));
}

function buildPlayerGames(matches: SpreadMatch[]): Map<string, PlayerGame[]> {
  const map = new Map<string, PlayerGame[]>();
  const add = (name: string, game: PlayerGame) => {
    const list = map.get(name);
    if (list) list.push(game);
    else map.set(name, [game]);
  };

  matches.forEach((match, seq) => {
    const marginA = match.scoreA - match.scoreB;
    add(match.a1, { date: match.date, seq, margin: marginA, partner: match.a2, opp1: match.b1, opp2: match.b2 });
    add(match.a2, { date: match.date, seq, margin: marginA, partner: match.a1, opp1: match.b1, opp2: match.b2 });
    add(match.b1, { date: match.date, seq, margin: -marginA, partner: match.b2, opp1: match.a1, opp2: match.a2 });
    add(match.b2, { date: match.date, seq, margin: -marginA, partner: match.b1, opp1: match.a1, opp2: match.a2 });
  });

  return map;
}

function adjustedAverage(games: PlayerGame[], raw: Map<string, number>): number {
  if (games.length === 0) return 0;
  let sum = 0;
  for (const game of games) {
    const opp = ((raw.get(game.opp1) ?? 0) + (raw.get(game.opp2) ?? 0)) / 2;
    sum += game.margin + SOS_WEIGHT * opp;
  }
  return sum / games.length;
}

function shrinkSkill(games: PlayerGame[], raw: Map<string, number>): number {
  if (games.length === 0) return 0;
  const adjusted = adjustedAverage(games, raw);
  return (games.length / (games.length + PRIOR_GAMES)) * adjusted;
}

function apartGames(games: PlayerGame[], partner: string): PlayerGame[] {
  return games.filter((game) => game.partner !== partner);
}

function formDelta(games: PlayerGame[]): number {
  if (games.length === 0) return 0;
  const recent = [...games]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.seq - a.seq))
    .slice(0, FORM_WINDOW);
  const delta = mean(recent.map((game) => game.margin)) - mean(games.map((game) => game.margin));
  return (recent.length / (recent.length + FORM_PRIOR)) * delta;
}

// Scoreline shown is the typical result when the favorite wins, not the expected point
// difference: even coin-flip games in this group rarely end 21-20 (avg winning margin ~5).
function projectScore(margin: number): { scoreA: number; scoreB: number; favorite: SpreadSide } {
  const winMargin = WIN_MARGIN_BASE + WIN_MARGIN_SLOPE * Math.abs(margin);
  const loser = clamp(Math.round(21 - winMargin), 0, 20);
  if (Math.abs(margin) < 0.5) {
    return { scoreA: 21, scoreB: loser, favorite: 'pickem' };
  }
  const favorite: SpreadSide = margin > 0 ? 'A' : 'B';
  if (favorite === 'A') return { scoreA: 21, scoreB: loser, favorite };
  return { scoreA: loser, scoreB: 21, favorite };
}

export function predictSpread(
  matches: SpreadMatch[],
  teamA: [string, string],
  teamB: [string, string]
): SpreadPrediction {
  const a1 = teamA[0].trim();
  const a2 = teamA[1].trim();
  const b1 = teamB[0].trim();
  const b2 = teamB[1].trim();
  const names = [a1, a2, b1, b2];

  if (names.some((name) => name.length === 0)) {
    throw new SpreadInputError('Pick four players.');
  }
  if (new Set(names).size < 4) {
    throw new SpreadInputError('A player cannot face themselves.');
  }

  const playerGames = buildPlayerGames(matches);
  const raw = new Map<string, number>();
  for (const [name, games] of playerGames) {
    raw.set(name, mean(games.map((game) => game.margin)));
  }

  const gamesA1 = playerGames.get(a1) ?? [];
  const gamesA2 = playerGames.get(a2) ?? [];
  const gamesB1 = playerGames.get(b1) ?? [];
  const gamesB2 = playerGames.get(b2) ?? [];

  const apartA1 = apartGames(gamesA1, a2);
  const apartA2 = apartGames(gamesA2, a1);
  const apartB1 = apartGames(gamesB1, b2);
  const apartB2 = apartGames(gamesB2, b1);

  const baselineA1 = apartA1.length > 0 ? apartA1 : gamesA1;
  const baselineA2 = apartA2.length > 0 ? apartA2 : gamesA2;
  const baselineB1 = apartB1.length > 0 ? apartB1 : gamesB1;
  const baselineB2 = apartB2.length > 0 ? apartB2 : gamesB2;

  const skillOf = (name: string, games: PlayerGame[]) =>
    (RECORD_BOOST.get(name) ?? 1) * shrinkSkill(games, raw);
  const skillA = (skillOf(a1, baselineA1) + skillOf(a2, baselineA2)) / 2;
  const skillB = (skillOf(b1, baselineB1) + skillOf(b2, baselineB2)) / 2;
  const indivGap = skillA - skillB;

  const togetherA = gamesA1.filter((game) => game.partner === a2);
  const togetherB = gamesB1.filter((game) => game.partner === b2);
  const separatedA = apartA1.length > 0 && apartA2.length > 0 && togetherA.length > 0;
  const separatedB = apartB1.length > 0 && apartB2.length > 0 && togetherB.length > 0;

  const liftA = separatedA
    ? adjustedAverage(togetherA, raw) - (adjustedAverage(apartA1, raw) + adjustedAverage(apartA2, raw)) / 2
    : 0;
  const liftB = separatedB
    ? adjustedAverage(togetherB, raw) - (adjustedAverage(apartB1, raw) + adjustedAverage(apartB2, raw)) / 2
    : 0;
  const chemA = separatedA ? (togetherA.length / (togetherA.length + CHEM_PRIOR)) * liftA : 0;
  const chemB = separatedB ? (togetherB.length / (togetherB.length + CHEM_PRIOR)) * liftB : 0;
  const chemGap = chemA - chemB;

  const directMargins: number[] = [];
  for (const match of matches) {
    const marginA = match.scoreA - match.scoreB;
    const exact =
      (samePair(match.a1, match.a2, a1, a2) && samePair(match.b1, match.b2, b1, b2)) ||
      (samePair(match.b1, match.b2, a1, a2) && samePair(match.a1, match.a2, b1, b2));
    if (!exact) continue;
    if (samePair(match.a1, match.a2, a1, a2)) directMargins.push(marginA);
    else directMargins.push(-marginA);
  }

  const directAvg = mean(directMargins);
  // Exact meetings take over fast: 1 game is 2/3 of the line, 2 games are 3/4, 8 are 9/10.
  const directWeight =
    directMargins.length === 0 ? 0 : (directMargins.length + 1) / (directMargins.length + 2);

  const formA = (formDelta(gamesA1) + formDelta(gamesA2)) / 2;
  const formB = (formDelta(gamesB1) + formDelta(gamesB2)) / 2;
  const formGap = formA - formB;

  const indivPart = SCORE_GAIN * indivGap;
  const chemPart = SCORE_GAIN * chemGap;
  const formPart = SCORE_GAIN * formGap;
  const base = indivPart + chemPart + formPart;
  const blended = directWeight * directAvg + (1 - directWeight) * base;
  const modelMargin = clamp(blended, -21, 21);
  const projected = projectScore(modelMargin);

  const minGames = Math.min(gamesA1.length, gamesA2.length, gamesB1.length, gamesB2.length);
  const pairN = (togetherA.length + togetherB.length) / 2;
  const crossN = directMargins.length;
  const confidence = Math.round(
    100 *
      (0.55 * (minGames / (minGames + 8)) +
        0.25 * (pairN / (pairN + 4)) +
        0.2 * (crossN / (crossN + 4)))
  );
  // Same edge that picks the favorite, in pre-gain points. The labeled side is always ≥50%.
  const winProbabilityA = Math.round(100 / (1 + Math.exp(-(modelMargin / SCORE_GAIN) / 2.2)));

  const sosOf = (name: string): number => {
    const games = playerGames.get(name);
    if (!games?.length) return 0;
    return mean(games.map((game) => ((raw.get(game.opp1) ?? 0) + (raw.get(game.opp2) ?? 0)) / 2));
  };

  const notes: string[] = [];
  if (directMargins.length > 0) {
    const times = directMargins.length === 1 ? 'once' : `${directMargins.length} times`;
    notes.push(
      `${a1} & ${a2} have played ${b1} & ${b2} ${times}, averaging ${fmtSigned(directAvg)}.`
    );
  }
  if (separatedA && togetherA.length >= 3 && Math.abs(liftA) >= 2) {
    const direction = liftA > 0 ? 'better' : 'worse';
    notes.push(
      `${a1} & ${a2} are ${round1(Math.abs(liftA)).toFixed(1)} points ${direction} together than with other partners (${togetherA.length} games).`
    );
  }
  if (separatedB && togetherB.length >= 3 && Math.abs(liftB) >= 2) {
    const direction = liftB > 0 ? 'better' : 'worse';
    notes.push(
      `${b1} & ${b2} are ${round1(Math.abs(liftB)).toFixed(1)} points ${direction} together than with other partners (${togetherB.length} games).`
    );
  }
  const formByPlayer: { name: string; delta: number; games: number }[] = [
    { name: a1, delta: formDelta(gamesA1), games: gamesA1.length },
    { name: a2, delta: formDelta(gamesA2), games: gamesA2.length },
    { name: b1, delta: formDelta(gamesB1), games: gamesB1.length },
    { name: b2, delta: formDelta(gamesB2), games: gamesB2.length },
  ];
  const hottest = formByPlayer.reduce((best, player) =>
    Math.abs(player.delta) > Math.abs(best.delta) ? player : best
  );
  if (hottest.games > FORM_WINDOW && Math.abs(hottest.delta) >= 1.5) {
    const direction = hottest.delta > 0 ? 'hotter' : 'colder';
    notes.push(
      `${hottest.name} is ${round1(Math.abs(hottest.delta)).toFixed(1)} points ${direction} over the last ${FORM_WINDOW} than over their full record.`
    );
  }

  const schedule = [a1, a2, b1, b2]
    .map((name) => ({ name, sos: sosOf(name), games: (playerGames.get(name) ?? []).length }))
    .reduce((best, player) => (Math.abs(player.sos) > Math.abs(best.sos) ? player : best));
  if (schedule.games >= 6 && Math.abs(schedule.sos) >= 2.5) {
    const slate = schedule.sos > 0 ? 'tougher' : 'softer';
    notes.push(
      `${schedule.name}'s results came against a ${slate} slate (opponents average ${fmtSigned(schedule.sos)}).`
    );
  }

  const thin = [a1, a2, b1, b2].filter((name) => (playerGames.get(name) ?? []).length < 4);
  if (thin.length > 0) {
    const verb = thin.length === 1 ? 'has' : 'have';
    notes.push(`${thin.join(', ')} ${verb} fewer than 4 finalized games, so that rating is pulled toward average.`);
  }
  if (!separatedA && togetherA.length > 0 && gamesA1.length > 0 && gamesA2.length > 0) {
    notes.push(`${a1} & ${a2} have no games with other partners, so chemistry stays inside their records.`);
  }
  if (!separatedB && togetherB.length > 0 && gamesB1.length > 0 && gamesB2.length > 0) {
    notes.push(`${b1} & ${b2} have no games with other partners, so chemistry stays inside their records.`);
  }

  return {
    scoreA: projected.scoreA,
    scoreB: projected.scoreB,
    modelMargin: round1(modelMargin),
    favorite: projected.favorite,
    confidence,
    winProbabilityA,
    factors: {
      individual: round1((1 - directWeight) * indivPart),
      chemistry: round1((1 - directWeight) * chemPart),
      recentForm: round1((1 - directWeight) * formPart),
      rematch: round1(directWeight * directAvg),
    },
    notes: notes.slice(0, 6),
    sample: {
      a1: gamesA1.length,
      a2: gamesA2.length,
      b1: gamesB1.length,
      b2: gamesB2.length,
      pairA: togetherA.length,
      pairB: togetherB.length,
      rematch: directMargins.length,
    },
  };
}
