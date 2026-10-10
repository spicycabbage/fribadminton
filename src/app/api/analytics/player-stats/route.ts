import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, sql } from '@/lib/db';
import { analyticsCache, CACHE_KEYS, CACHE_TTL } from '@/lib/cache';
import { yearDateRange } from '@/lib/queryHelpers';

interface PlayerStats {
  name: string;
  wins: number;
  losses: number;
  totalMatches: number;
  winPercentage: number;
}

type PlayerStatsRow = {
  name: string;
  wins: number;
  losses: number;
  total_matches: number;
  win_percentage: number;
};

export async function GET(request: NextRequest) {
  try {
    await ensureSchema();

    const year = request.nextUrl.searchParams.get('year') || 'all';
    const cacheKey = `${CACHE_KEYS.PLAYER_STATS}:${year}:v2`;
    const cachedStats = analyticsCache.get<PlayerStats[]>(cacheKey);
    if (cachedStats) {
      return NextResponse.json(cachedStats);
    }

    const range = yearDateRange(year);
    let playerStats: PlayerStatsRow[];

    if (!range) {
      playerStats = await sql<PlayerStatsRow[]>`
        WITH match_players AS (
          SELECT
            m.tournament_id,
            m.winner_team,
            x.player_id,
            x.team
          FROM matches m
          JOIN tournaments t ON t.id = m.tournament_id
          CROSS JOIN LATERAL (VALUES
            (m.team_a_p1, 'A'),
            (m.team_a_p2, 'A'),
            (m.team_b_p1, 'B'),
            (m.team_b_p2, 'B')
          ) AS x(player_id, team)
          WHERE t.is_finalized = true
            AND m.completed = true
            AND m.winner_team IN ('A', 'B')
        )
        SELECT
          p.name,
          COUNT(*) FILTER (WHERE mp.team = mp.winner_team)::integer AS wins,
          COUNT(*) FILTER (WHERE mp.team <> mp.winner_team)::integer AS losses,
          COUNT(*)::integer AS total_matches,
          CASE
            WHEN COUNT(*) > 0 THEN ROUND(
              (COUNT(*) FILTER (WHERE mp.team = mp.winner_team)::float / COUNT(*)) * 100
            )::integer
            ELSE 0
          END AS win_percentage
        FROM match_players mp
        JOIN players p ON p.tournament_id = mp.tournament_id AND p.id = mp.player_id
        GROUP BY p.name
        ORDER BY win_percentage DESC, total_matches DESC
      `;
    } else {
      playerStats = await sql<PlayerStatsRow[]>`
        WITH match_players AS (
          SELECT
            m.tournament_id,
            m.winner_team,
            x.player_id,
            x.team
          FROM matches m
          JOIN tournaments t ON t.id = m.tournament_id
          CROSS JOIN LATERAL (VALUES
            (m.team_a_p1, 'A'),
            (m.team_a_p2, 'A'),
            (m.team_b_p1, 'B'),
            (m.team_b_p2, 'B')
          ) AS x(player_id, team)
          WHERE t.is_finalized = true
            AND m.completed = true
            AND m.winner_team IN ('A', 'B')
            AND t.date >= ${range.start}
            AND t.date < ${range.end}
        )
        SELECT
          p.name,
          COUNT(*) FILTER (WHERE mp.team = mp.winner_team)::integer AS wins,
          COUNT(*) FILTER (WHERE mp.team <> mp.winner_team)::integer AS losses,
          COUNT(*)::integer AS total_matches,
          CASE
            WHEN COUNT(*) > 0 THEN ROUND(
              (COUNT(*) FILTER (WHERE mp.team = mp.winner_team)::float / COUNT(*)) * 100
            )::integer
            ELSE 0
          END AS win_percentage
        FROM match_players mp
        JOIN players p ON p.tournament_id = mp.tournament_id AND p.id = mp.player_id
        GROUP BY p.name
        ORDER BY win_percentage DESC, total_matches DESC
      `;
    }

    const formattedStats: PlayerStats[] = playerStats.map((stat) => ({
      name: stat.name,
      wins: stat.wins,
      losses: stat.losses,
      totalMatches: stat.total_matches,
      winPercentage: stat.win_percentage,
    }));

    analyticsCache.set(cacheKey, formattedStats, CACHE_TTL);
    return NextResponse.json(formattedStats);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 });
  }
}
