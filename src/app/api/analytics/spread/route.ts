import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, sql } from '@/lib/db';
import { analyticsCache, CACHE_KEYS, CACHE_TTL } from '@/lib/cache';
import { TEAM_A_NAMES, TEAM_B_NAMES } from '@/lib/teamTournament';
import {
  filterSpreadMatches,
  listSpreadPlayers,
  predictSpread,
  SpreadInputError,
  type SpreadMatch,
} from '@/lib/spread';

type SpreadMatchRow = {
  date: string;
  score_a: number;
  score_b: number;
  a1: string;
  a2: string;
  b1: string;
  b2: string;
};

const ROSTER_PLAYERS_CACHE_KEY = 'spread-roster-players';

async function loadMatches(): Promise<SpreadMatch[]> {
  const cached = analyticsCache.get<SpreadMatch[]>(CACHE_KEYS.SPREAD_MATCHES);
  if (cached) return cached;

  const rows: SpreadMatchRow[] = await sql`
    SELECT
      t.date,
      m.score_a,
      m.score_b,
      p1.name AS a1,
      p2.name AS a2,
      p3.name AS b1,
      p4.name AS b2
    FROM matches m
    JOIN tournaments t ON t.id = m.tournament_id
    JOIN players p1 ON p1.tournament_id = m.tournament_id AND p1.id = m.team_a_p1
    JOIN players p2 ON p2.tournament_id = m.tournament_id AND p2.id = m.team_a_p2
    JOIN players p3 ON p3.tournament_id = m.tournament_id AND p3.id = m.team_b_p1
    JOIN players p4 ON p4.tournament_id = m.tournament_id AND p4.id = m.team_b_p2
    WHERE m.completed = true
      AND t.is_finalized = true
      AND m.winner_team IN ('A', 'B')
      AND m.score_a IS NOT NULL
      AND m.score_b IS NOT NULL
    ORDER BY t.date ASC, m.id ASC
  `;

  const matches = rows
    .map((row: SpreadMatchRow) => ({
      date: String(row.date).slice(0, 10),
      a1: String(row.a1).trim(),
      a2: String(row.a2).trim(),
      b1: String(row.b1).trim(),
      b2: String(row.b2).trim(),
      scoreA: Number(row.score_a),
      scoreB: Number(row.score_b),
    }))
    .filter(
      (match: SpreadMatch) =>
        Number.isFinite(match.scoreA) &&
        Number.isFinite(match.scoreB) &&
        match.scoreA !== match.scoreB
    );

  analyticsCache.set(CACHE_KEYS.SPREAD_MATCHES, matches, CACHE_TTL);
  return matches;
}

async function loadRosterPlayers(): Promise<string[]> {
  const cached = analyticsCache.get<string[]>(ROSTER_PLAYERS_CACHE_KEY);
  if (cached) return cached;

  type NameRow = { name: string };
  const rows: NameRow[] = await sql`
    SELECT DISTINCT name
    FROM players
    ORDER BY name ASC
  `;
  const names = [
    ...rows.map((r: NameRow) => String(r.name).trim()),
    ...TEAM_A_NAMES,
    ...TEAM_B_NAMES,
  ].filter(Boolean);

  analyticsCache.set(ROSTER_PLAYERS_CACHE_KEY, names, CACHE_TTL);
  return names;
}

export async function GET(request: NextRequest) {
  try {
    await ensureSchema();

    const { searchParams } = request.nextUrl;
    const year = searchParams.get('year') || 'all';
    const a1 = searchParams.get('a1');
    const a2 = searchParams.get('a2');
    const b1 = searchParams.get('b1');
    const b2 = searchParams.get('b2');
    const matches = filterSpreadMatches(await loadMatches(), year);

    const picked = [a1, a2, b1, b2];
    const anyPicked = picked.some((name) => name);
    if (!anyPicked) {
      const extraPlayers = year === 'all' || Number(year) >= 2026 ? await loadRosterPlayers() : [];
      return NextResponse.json({ players: listSpreadPlayers(matches, extraPlayers) });
    }
    if (picked.some((name) => !name)) {
      return NextResponse.json({ error: 'Pick four players.' }, { status: 400 });
    }

    const prediction = predictSpread(
      matches,
      [a1 as string, a2 as string],
      [b1 as string, b2 as string]
    );
    return NextResponse.json(prediction);
  } catch (error) {
    if (error instanceof SpreadInputError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Spread error:', error);
    return NextResponse.json({ error: 'Failed to project the spread' }, { status: 500 });
  }
}
