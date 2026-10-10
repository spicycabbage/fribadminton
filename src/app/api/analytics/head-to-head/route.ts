import { NextResponse } from 'next/server';
import { ensureSchema, sql } from '@/lib/db';
import { analyticsCache, CACHE_KEYS, CACHE_TTL } from '@/lib/cache';
import { yearDateRange } from '@/lib/queryHelpers';

interface HeadToHeadRecord {
  opponent: string;
  wins: number;
  losses: number;
  totalMatches: number;
  winPercentage: number;
  avgMargin: number;
}

type H2HRow = {
  opponent: string;
  wins: number;
  losses: number;
  total_matches: number;
  win_percentage: number;
  avg_margin: number;
};

export async function POST(req: Request) {
  try {
    await ensureSchema();
    const { playerName, year } = await req.json();

    if (!playerName) {
      return NextResponse.json({ error: 'Player name is required' }, { status: 400 });
    }

    const yearFilter = year || 'all';
    const cacheKey = `${CACHE_KEYS.HEAD_TO_HEAD(playerName)}:${yearFilter}:v2`;
    const cachedRecords = analyticsCache.get<HeadToHeadRecord[]>(cacheKey);
    if (cachedRecords) {
      return NextResponse.json(cachedRecords);
    }

    const range = yearDateRange(yearFilter);
    let rows: H2HRow[];

    if (!range) {
      rows = await sql<H2HRow[]>`
        WITH me AS (
          SELECT p.tournament_id, p.id AS player_id
          FROM players p
          JOIN tournaments t ON t.id = p.tournament_id
          WHERE p.name = ${playerName}
            AND t.is_finalized = true
        ),
        h2h AS (
          SELECT
            opp.name AS opponent,
            CASE
              WHEN (m.team_a_p1 = me.player_id OR m.team_a_p2 = me.player_id) AND m.winner_team = 'A' THEN 1
              WHEN (m.team_b_p1 = me.player_id OR m.team_b_p2 = me.player_id) AND m.winner_team = 'B' THEN 1
              ELSE 0
            END AS is_win,
            CASE
              WHEN m.team_a_p1 = me.player_id OR m.team_a_p2 = me.player_id THEN m.score_a - m.score_b
              ELSE m.score_b - m.score_a
            END AS margin
          FROM matches m
          JOIN me ON me.tournament_id = m.tournament_id
          JOIN players opp ON opp.tournament_id = m.tournament_id
          WHERE m.completed = true
            AND m.winner_team IN ('A', 'B')
            AND m.score_a IS NOT NULL
            AND m.score_b IS NOT NULL
            AND (
              ((m.team_a_p1 = me.player_id OR m.team_a_p2 = me.player_id)
                AND opp.id IN (m.team_b_p1, m.team_b_p2))
              OR
              ((m.team_b_p1 = me.player_id OR m.team_b_p2 = me.player_id)
                AND opp.id IN (m.team_a_p1, m.team_a_p2))
            )
        )
        SELECT
          opponent,
          SUM(is_win)::integer AS wins,
          (COUNT(*) - SUM(is_win))::integer AS losses,
          COUNT(*)::integer AS total_matches,
          ROUND((SUM(is_win)::float / COUNT(*)) * 100)::integer AS win_percentage,
          ROUND((AVG(margin))::numeric, 1)::float AS avg_margin
        FROM h2h
        GROUP BY opponent
        ORDER BY win_percentage DESC, total_matches DESC
      `;
    } else {
      rows = await sql<H2HRow[]>`
        WITH me AS (
          SELECT p.tournament_id, p.id AS player_id
          FROM players p
          JOIN tournaments t ON t.id = p.tournament_id
          WHERE p.name = ${playerName}
            AND t.is_finalized = true
            AND t.date >= ${range.start}
            AND t.date < ${range.end}
        ),
        h2h AS (
          SELECT
            opp.name AS opponent,
            CASE
              WHEN (m.team_a_p1 = me.player_id OR m.team_a_p2 = me.player_id) AND m.winner_team = 'A' THEN 1
              WHEN (m.team_b_p1 = me.player_id OR m.team_b_p2 = me.player_id) AND m.winner_team = 'B' THEN 1
              ELSE 0
            END AS is_win,
            CASE
              WHEN m.team_a_p1 = me.player_id OR m.team_a_p2 = me.player_id THEN m.score_a - m.score_b
              ELSE m.score_b - m.score_a
            END AS margin
          FROM matches m
          JOIN me ON me.tournament_id = m.tournament_id
          JOIN players opp ON opp.tournament_id = m.tournament_id
          WHERE m.completed = true
            AND m.winner_team IN ('A', 'B')
            AND m.score_a IS NOT NULL
            AND m.score_b IS NOT NULL
            AND (
              ((m.team_a_p1 = me.player_id OR m.team_a_p2 = me.player_id)
                AND opp.id IN (m.team_b_p1, m.team_b_p2))
              OR
              ((m.team_b_p1 = me.player_id OR m.team_b_p2 = me.player_id)
                AND opp.id IN (m.team_a_p1, m.team_a_p2))
            )
        )
        SELECT
          opponent,
          SUM(is_win)::integer AS wins,
          (COUNT(*) - SUM(is_win))::integer AS losses,
          COUNT(*)::integer AS total_matches,
          ROUND((SUM(is_win)::float / COUNT(*)) * 100)::integer AS win_percentage,
          ROUND((AVG(margin))::numeric, 1)::float AS avg_margin
        FROM h2h
        GROUP BY opponent
        ORDER BY win_percentage DESC, total_matches DESC
      `;
    }

    const headToHeadRecords: HeadToHeadRecord[] = rows.map((row) => ({
      opponent: row.opponent,
      wins: row.wins,
      losses: row.losses,
      totalMatches: row.total_matches,
      winPercentage: row.win_percentage,
      avgMargin: Number(row.avg_margin),
    }));

    analyticsCache.set(cacheKey, headToHeadRecords, CACHE_TTL);
    return NextResponse.json(headToHeadRecords);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 });
  }
}
