import { yearDateRange } from './queryHelpers';

/** Steven, Eddie, and Stevie. Best finish takes a toonie ($2) from each of the others. */
export const TOONIE_NAMES = ['Steven', 'Eddie', 'Stevie'] as const;
export const TOONIE_STAKE = 2;

export type ToonieName = (typeof TOONIE_NAMES)[number];

export interface ToonieFieldPlayer {
  name: string;
  totalScore: number;
}

export interface ToonieTournament {
  id: string;
  date: string;
  players: ToonieFieldPlayer[];
}

export interface ToonieSeat {
  name: ToonieName;
  place: number;
  totalScore: number;
  amount: number;
}

export type ToonieNightStatus = 'won' | 'push';

export interface ToonieNight {
  id: string;
  date: string;
  status: ToonieNightStatus;
  winner: ToonieName | null;
  satOut: ToonieName | null;
  seats: ToonieSeat[];
}

export interface ToonieStanding {
  name: ToonieName;
  net: number;
  wins: number;
  losses: number;
  pushes: number;
  nights: number;
}

export interface ToonieLedger {
  stake: number;
  standings: ToonieStanding[];
  nights: ToonieNight[];
}

const NAME_ORDER = new Map<string, number>(TOONIE_NAMES.map((name, index) => [name, index]));

export function canonicalToonieName(name: string): ToonieName | null {
  const key = name.trim().toLowerCase();
  for (const candidate of TOONIE_NAMES) {
    if (candidate.toLowerCase() === key) return candidate;
  }
  return null;
}

function inYear(date: string, year: string): boolean {
  const range = yearDateRange(year);
  if (!range) return true;
  return date >= range.start && date < range.end;
}

function byNameOrder(a: ToonieName, b: ToonieName): number {
  return (NAME_ORDER.get(a) ?? 0) - (NAME_ORDER.get(b) ?? 0);
}

/**
 * Competition place on the full field (1, 1, 3), matching tournament results.
 * A repeated name keeps its higher total so a duplicate row cannot invent a place.
 */
function fieldPlaces(
  players: ToonieFieldPlayer[]
): Map<ToonieName, { place: number; totalScore: number }> {
  const bestScore = new Map<string, number>();
  for (const player of players) {
    const key = player.name.trim().toLowerCase();
    if (!key || !Number.isFinite(player.totalScore)) continue;
    const previous = bestScore.get(key);
    if (previous === undefined || player.totalScore > previous) {
      bestScore.set(key, player.totalScore);
    }
  }

  const field = [...bestScore.entries()]
    .map(([key, totalScore]) => ({ key, totalScore }))
    .sort((a, b) => b.totalScore - a.totalScore || a.key.localeCompare(b.key));

  const places = new Map<ToonieName, { place: number; totalScore: number }>();
  for (let i = 0; i < field.length; i++) {
    const row = field[i];
    const toonie = canonicalToonieName(row.key);
    if (!toonie) continue;
    let place = i + 1;
    while (place > 1 && field[place - 2].totalScore === row.totalScore) {
      place -= 1;
    }
    places.set(toonie, { place, totalScore: row.totalScore });
  }
  return places;
}

function settleNight(tournament: ToonieTournament): ToonieNight | null {
  const places = fieldPlaces(tournament.players);
  const present = TOONIE_NAMES.filter((name) => places.has(name));
  if (present.length < 2) return null;

  const best = Math.min(...present.map((name) => places.get(name)!.place));
  const winners = present.filter((name) => places.get(name)!.place === best);
  const unique = winners.length === 1;
  const winner = unique ? winners[0] : null;
  const losers = present.length - winners.length;

  const seats: ToonieSeat[] = present
    .map((name) => {
      const row = places.get(name)!;
      let amount = 0;
      if (unique) {
        amount = name === winner ? TOONIE_STAKE * losers : -TOONIE_STAKE;
      }
      return { name, place: row.place, totalScore: row.totalScore, amount };
    })
    .sort((a, b) => a.place - b.place || byNameOrder(a.name, b.name));

  const satOut = TOONIE_NAMES.filter((name) => !places.has(name));

  return {
    id: tournament.id,
    date: tournament.date,
    status: unique ? 'won' : 'push',
    winner,
    satOut: satOut.length === 1 ? satOut[0] : null,
    seats,
  };
}

export function buildToonieLedger(tournaments: ToonieTournament[], year = 'all'): ToonieLedger {
  const nights = tournaments
    .filter((tournament) => inYear(tournament.date, year))
    .map(settleNight)
    .filter((night): night is ToonieNight => night !== null)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : a.id > b.id ? -1 : 0));

  const standings: ToonieStanding[] = TOONIE_NAMES.map((name) => ({
    name,
    net: 0,
    wins: 0,
    losses: 0,
    pushes: 0,
    nights: 0,
  }));
  const byName = new Map(standings.map((row) => [row.name, row]));

  for (const night of nights) {
    for (const seat of night.seats) {
      const row = byName.get(seat.name);
      if (!row) continue;
      row.net += seat.amount;
      row.nights += 1;
      if (night.status === 'push') {
        row.pushes += 1;
      } else if (seat.amount > 0) {
        row.wins += 1;
      } else if (seat.amount < 0) {
        row.losses += 1;
      }
    }
  }

  standings.sort((a, b) => b.net - a.net || byNameOrder(a.name, b.name));

  return { stake: TOONIE_STAKE, standings, nights };
}
