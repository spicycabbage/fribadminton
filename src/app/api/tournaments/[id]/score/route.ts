import { NextResponse } from 'next/server';
import { ensureSchema, sql } from '@/lib/db';
import { assembleTournament } from '@/lib/tournamentRepo';
import { validateScore } from '@/lib/gameLogic';
import { analyticsCache } from '@/lib/cache';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await ensureSchema();
    const { matchId, scoreA, scoreB } = await req.json();
    if (!validateScore(Number(scoreA), Number(scoreB))) {
      return NextResponse.json({ error: 'Invalid score' }, { status: 400 });
    }

    const [match] = await sql<{ id: number; round: number }[]>`
      select id, round from matches where tournament_id=${id} and id=${matchId} limit 1
    `;
    if (!match) return NextResponse.json({ error: 'Match not found' }, { status: 404 });

    const winner = Number(scoreA) === 21 ? 'A' : 'B';
    const round = match.round;

    await sql`
      update matches
      set score_a=${scoreA}, score_b=${scoreB}, completed=true, winner_team=${winner}
      where tournament_id=${id} and id=${matchId}
    `;

    // Recompute all player totals in one statement (was 16 round-trips)
    await sql`
      update players p
      set total_score = coalesce((
        select sum(
          case
            when m.team_a_p1 = p.id or m.team_a_p2 = p.id then coalesce(m.score_a, 0)
            when m.team_b_p1 = p.id or m.team_b_p2 = p.id then coalesce(m.score_b, 0)
            else 0
          end
        )
        from matches m
        where m.tournament_id = p.tournament_id
      ), 0)
      where p.tournament_id = ${id}
    `;

    // Advance round if this round is complete
    const [{ incomplete }] = await sql<{ incomplete: number }[]>`
      select count(*)::int as incomplete
      from matches
      where tournament_id=${id} and round=${round} and completed=false
    `;
    const [{ max_round }] = await sql<{ max_round: number }[]>`
      select coalesce(max(round), 7)::int as max_round
      from matches
      where tournament_id=${id}
    `;
    if (incomplete === 0 && round < max_round) {
      await sql`
        update tournaments
        set current_round = ${round + 1}
        where id=${id} and current_round=${round}
      `;
    }

    const [meta] = await sql<{ type: string | null; is_finalized: boolean }[]>`
      select type, is_finalized from tournaments where id=${id} limit 1
    `;
    const [{ remaining }] = await sql<{ remaining: number }[]>`
      select count(*)::int as remaining
      from matches
      where tournament_id=${id} and completed=false
    `;
    if (meta?.type === 'team' && remaining === 0 && !meta.is_finalized) {
      await sql`update tournaments set is_finalized=true where id=${id}`;
      analyticsCache.clear();
    } else if (meta?.type === 'team' && meta.is_finalized) {
      analyticsCache.clear();
    }

    const updated = await assembleTournament(id);
    return NextResponse.json(updated);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 });
  }
}
