import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, sql } from '@/lib/db';
import { analyticsCache, CACHE_KEYS, CACHE_TTL } from '@/lib/cache';
import { yearDateRange } from '@/lib/queryHelpers';

type PartnershipMatchRow = {
  tournament_id: string;
  match_id: number;
  round: number;
  score_a: number;
  score_b: number;
  winner_team: string;
  team_position: string;
  date: string;
  opponent1: string;
  opponent2: string;
};

export async function GET(request: NextRequest) {
  try {
    await ensureSchema();

    const { searchParams } = new URL(request.url);
    const player1Name = searchParams.get('player1');
    const player2Name = searchParams.get('player2');
    const year = searchParams.get('year') || 'all';

    if (!player1Name || !player2Name) {
      const cachedPlayers = analyticsCache.get<string[]>(CACHE_KEYS.ALL_PLAYERS);
      if (cachedPlayers) {
        return NextResponse.json({ players: cachedPlayers });
      }

      const players = await sql<{ name: string }[]>`
        SELECT DISTINCT name
        FROM players
        ORDER BY name ASC
      `;
      const playerNames = players.map((p: { name: string }) => p.name);
      analyticsCache.set(CACHE_KEYS.ALL_PLAYERS, playerNames, CACHE_TTL);
      return NextResponse.json({ players: playerNames });
    }

    const cacheKey = `${CACHE_KEYS.PARTNERSHIP_STATS(player1Name, player2Name)}:${year}:v3`;
    const cachedStats = analyticsCache.get(cacheKey);
    if (cachedStats) {
      return NextResponse.json(cachedStats);
    }

    const range = yearDateRange(year);
    let partnershipMatches: PartnershipMatchRow[];

    if (!range) {
      partnershipMatches = await sql<PartnershipMatchRow[]>`
        WITH pair_tournaments AS (
          SELECT
            tournament_id,
            MAX(CASE WHEN name = ${player1Name} THEN id END) AS id1,
            MAX(CASE WHEN name = ${player2Name} THEN id END) AS id2
          FROM players
          WHERE name IN (${player1Name}, ${player2Name})
          GROUP BY tournament_id
          HAVING COUNT(DISTINCT name) = 2
        )
        SELECT
          m.tournament_id,
          m.id AS match_id,
          m.round,
          m.score_a,
          m.score_b,
          m.winner_team,
          CASE
            WHEN (m.team_a_p1 = pt.id1 AND m.team_a_p2 = pt.id2)
              OR (m.team_a_p1 = pt.id2 AND m.team_a_p2 = pt.id1) THEN 'A'
            ELSE 'B'
          END AS team_position,
          t.date,
          CASE
            WHEN (m.team_a_p1 = pt.id1 AND m.team_a_p2 = pt.id2)
              OR (m.team_a_p1 = pt.id2 AND m.team_a_p2 = pt.id1) THEN p3.name
            ELSE p1.name
          END AS opponent1,
          CASE
            WHEN (m.team_a_p1 = pt.id1 AND m.team_a_p2 = pt.id2)
              OR (m.team_a_p1 = pt.id2 AND m.team_a_p2 = pt.id1) THEN p4.name
            ELSE p2.name
          END AS opponent2
        FROM matches m
        JOIN pair_tournaments pt ON pt.tournament_id = m.tournament_id
        JOIN tournaments t ON t.id = m.tournament_id
        JOIN players p1 ON p1.tournament_id = m.tournament_id AND p1.id = m.team_a_p1
        JOIN players p2 ON p2.tournament_id = m.tournament_id AND p2.id = m.team_a_p2
        JOIN players p3 ON p3.tournament_id = m.tournament_id AND p3.id = m.team_b_p1
        JOIN players p4 ON p4.tournament_id = m.tournament_id AND p4.id = m.team_b_p2
        WHERE m.completed = true
          AND t.is_finalized = true
          AND (
            (m.team_a_p1 = pt.id1 AND m.team_a_p2 = pt.id2) OR
            (m.team_a_p1 = pt.id2 AND m.team_a_p2 = pt.id1) OR
            (m.team_b_p1 = pt.id1 AND m.team_b_p2 = pt.id2) OR
            (m.team_b_p1 = pt.id2 AND m.team_b_p2 = pt.id1)
          )
        ORDER BY t.date DESC, m.round ASC
      `;
    } else {
      partnershipMatches = await sql<PartnershipMatchRow[]>`
        WITH pair_tournaments AS (
          SELECT
            p.tournament_id,
            MAX(CASE WHEN p.name = ${player1Name} THEN p.id END) AS id1,
            MAX(CASE WHEN p.name = ${player2Name} THEN p.id END) AS id2
          FROM players p
          JOIN tournaments t ON t.id = p.tournament_id
          WHERE p.name IN (${player1Name}, ${player2Name})
            AND t.is_finalized = true
            AND t.date >= ${range.start}
            AND t.date < ${range.end}
          GROUP BY p.tournament_id
          HAVING COUNT(DISTINCT p.name) = 2
        )
        SELECT
          m.tournament_id,
          m.id AS match_id,
          m.round,
          m.score_a,
          m.score_b,
          m.winner_team,
          CASE
            WHEN (m.team_a_p1 = pt.id1 AND m.team_a_p2 = pt.id2)
              OR (m.team_a_p1 = pt.id2 AND m.team_a_p2 = pt.id1) THEN 'A'
            ELSE 'B'
          END AS team_position,
          t.date,
          CASE
            WHEN (m.team_a_p1 = pt.id1 AND m.team_a_p2 = pt.id2)
              OR (m.team_a_p1 = pt.id2 AND m.team_a_p2 = pt.id1) THEN p3.name
            ELSE p1.name
          END AS opponent1,
          CASE
            WHEN (m.team_a_p1 = pt.id1 AND m.team_a_p2 = pt.id2)
              OR (m.team_a_p1 = pt.id2 AND m.team_a_p2 = pt.id1) THEN p4.name
            ELSE p2.name
          END AS opponent2
        FROM matches m
        JOIN pair_tournaments pt ON pt.tournament_id = m.tournament_id
        JOIN tournaments t ON t.id = m.tournament_id
        JOIN players p1 ON p1.tournament_id = m.tournament_id AND p1.id = m.team_a_p1
        JOIN players p2 ON p2.tournament_id = m.tournament_id AND p2.id = m.team_a_p2
        JOIN players p3 ON p3.tournament_id = m.tournament_id AND p3.id = m.team_b_p1
        JOIN players p4 ON p4.tournament_id = m.tournament_id AND p4.id = m.team_b_p2
        WHERE m.completed = true
          AND (
            (m.team_a_p1 = pt.id1 AND m.team_a_p2 = pt.id2) OR
            (m.team_a_p1 = pt.id2 AND m.team_a_p2 = pt.id1) OR
            (m.team_b_p1 = pt.id1 AND m.team_b_p2 = pt.id2) OR
            (m.team_b_p1 = pt.id2 AND m.team_b_p2 = pt.id1)
          )
        ORDER BY t.date DESC, m.round ASC
      `;
    }

    if (partnershipMatches.length === 0) {
      const noPartnershipResult = {
        exists: false,
        message: 'No such partnership',
      };
      analyticsCache.set(cacheKey, noPartnershipResult, CACHE_TTL);
      return NextResponse.json(noPartnershipResult);
    }

    let wins = 0;
    let losses = 0;
    let totalMargin = 0;

    for (const match of partnershipMatches) {
      const isWin = match.winner_team === match.team_position;
      const partnerScore = match.team_position === 'A' ? match.score_a : match.score_b;
      const opponentScore = match.team_position === 'A' ? match.score_b : match.score_a;
      totalMargin += partnerScore - opponentScore;
      if (isWin) wins++;
      else losses++;
    }

    const totalGames = wins + losses;
    const result = {
      exists: true,
      player1: player1Name,
      player2: player2Name,
      stats: {
        totalGames,
        wins,
        losses,
        winPercentage: parseFloat(totalGames > 0 ? ((wins / totalGames) * 100).toFixed(1) : '0.0'),
        avgMarginVictory: parseFloat(totalGames > 0 ? (totalMargin / totalGames).toFixed(1) : '0.0'),
      },
      matches: partnershipMatches.map((match) => ({
        tournamentId: match.tournament_id,
        date: match.date,
        round: match.round,
        partnerScore: match.team_position === 'A' ? match.score_a : match.score_b,
        opponentScore: match.team_position === 'A' ? match.score_b : match.score_a,
        opponents: `${match.opponent1} & ${match.opponent2}`,
        won: match.winner_team === match.team_position,
      })),
    };

    analyticsCache.set(cacheKey, result, CACHE_TTL);
    return NextResponse.json(result);
  } catch (error) {
    console.error('Partnership stats error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch partnership statistics' },
      { status: 500 }
    );
  }
}
