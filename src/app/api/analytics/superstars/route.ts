import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, sql } from '@/lib/db';
import { analyticsCache, CACHE_TTL } from '@/lib/cache';
import { yearDateRange } from '@/lib/queryHelpers';

type SuperstarGameRow = {
  tournament_id: string;
  match_id: number;
  round: number;
  date: string;
  winner_score: number;
  loser_score: number;
  winner1: string;
  winner2: string;
  loser1: string;
  loser2: string;
};

export type SuperstarGame = {
  tournamentId: string;
  matchId: number;
  date: string;
  round: number;
  winners: string;
  losers: string;
  winnerScore: number;
  loserScore: number;
};

export type SuperstarPlayer = {
  name: string;
  count: number;
  games: SuperstarGame[];
};

export async function GET(request: NextRequest) {
  try {
    await ensureSchema();

    const year = new URL(request.url).searchParams.get('year') || 'all';
    const cacheKey = `superstars:${year}:v2`;
    const cached = analyticsCache.get(cacheKey);
    if (cached) {
      return NextResponse.json(cached);
    }

    const range = yearDateRange(year);
    let rows: SuperstarGameRow[];

    // Filter blowouts first, then resolve player names (much smaller join set)
    if (!range) {
      rows = await sql<SuperstarGameRow[]>`
        SELECT
          m.tournament_id,
          m.id AS match_id,
          m.round,
          t.date,
          CASE WHEN m.winner_team = 'A' THEN m.score_a ELSE m.score_b END AS winner_score,
          CASE WHEN m.winner_team = 'A' THEN m.score_b ELSE m.score_a END AS loser_score,
          CASE WHEN m.winner_team = 'A' THEN p1.name ELSE p3.name END AS winner1,
          CASE WHEN m.winner_team = 'A' THEN p2.name ELSE p4.name END AS winner2,
          CASE WHEN m.winner_team = 'A' THEN p3.name ELSE p1.name END AS loser1,
          CASE WHEN m.winner_team = 'A' THEN p4.name ELSE p2.name END AS loser2
        FROM matches m
        JOIN tournaments t ON t.id = m.tournament_id
        JOIN players p1 ON p1.tournament_id = m.tournament_id AND p1.id = m.team_a_p1
        JOIN players p2 ON p2.tournament_id = m.tournament_id AND p2.id = m.team_a_p2
        JOIN players p3 ON p3.tournament_id = m.tournament_id AND p3.id = m.team_b_p1
        JOIN players p4 ON p4.tournament_id = m.tournament_id AND p4.id = m.team_b_p2
        WHERE m.completed = true
          AND m.winner_team IN ('A', 'B')
          AND t.is_finalized = true
          AND (
            (m.winner_team = 'A' AND m.score_b < 10) OR
            (m.winner_team = 'B' AND m.score_a < 10)
          )
        ORDER BY t.date DESC, m.round ASC
      `;
    } else {
      rows = await sql<SuperstarGameRow[]>`
        SELECT
          m.tournament_id,
          m.id AS match_id,
          m.round,
          t.date,
          CASE WHEN m.winner_team = 'A' THEN m.score_a ELSE m.score_b END AS winner_score,
          CASE WHEN m.winner_team = 'A' THEN m.score_b ELSE m.score_a END AS loser_score,
          CASE WHEN m.winner_team = 'A' THEN p1.name ELSE p3.name END AS winner1,
          CASE WHEN m.winner_team = 'A' THEN p2.name ELSE p4.name END AS winner2,
          CASE WHEN m.winner_team = 'A' THEN p3.name ELSE p1.name END AS loser1,
          CASE WHEN m.winner_team = 'A' THEN p4.name ELSE p2.name END AS loser2
        FROM matches m
        JOIN tournaments t ON t.id = m.tournament_id
        JOIN players p1 ON p1.tournament_id = m.tournament_id AND p1.id = m.team_a_p1
        JOIN players p2 ON p2.tournament_id = m.tournament_id AND p2.id = m.team_a_p2
        JOIN players p3 ON p3.tournament_id = m.tournament_id AND p3.id = m.team_b_p1
        JOIN players p4 ON p4.tournament_id = m.tournament_id AND p4.id = m.team_b_p2
        WHERE m.completed = true
          AND m.winner_team IN ('A', 'B')
          AND t.is_finalized = true
          AND t.date >= ${range.start}
          AND t.date < ${range.end}
          AND (
            (m.winner_team = 'A' AND m.score_b < 10) OR
            (m.winner_team = 'B' AND m.score_a < 10)
          )
        ORDER BY t.date DESC, m.round ASC
      `;
    }

    const games: SuperstarGame[] = rows.map((row) => ({
      tournamentId: row.tournament_id,
      matchId: row.match_id,
      date: row.date,
      round: row.round,
      winners: `${row.winner1} & ${row.winner2}`,
      losers: `${row.loser1} & ${row.loser2}`,
      winnerScore: Number(row.winner_score),
      loserScore: Number(row.loser_score),
    }));

    const byPlayer = new Map<string, SuperstarGame[]>();
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const game = games[i];
      for (const name of [row.winner1, row.winner2]) {
        const existing = byPlayer.get(name) || [];
        existing.push(game);
        byPlayer.set(name, existing);
      }
    }

    const leaderboard: SuperstarPlayer[] = Array.from(byPlayer.entries())
      .map(([name, playerGames]) => ({
        name,
        count: playerGames.length,
        games: playerGames,
      }))
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        return a.name.localeCompare(b.name);
      });

    const result = { games, leaderboard };
    analyticsCache.set(cacheKey, result, CACHE_TTL);
    return NextResponse.json(result);
  } catch (error) {
    console.error('Superstars error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch superstar statistics' },
      { status: 500 }
    );
  }
}
