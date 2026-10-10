import { NextResponse } from 'next/server';
import { ensureSchema, sql } from '@/lib/db';
import { assembleTournament } from '@/lib/tournamentRepo';
import { createTeamTournament, currentPstYear, teamTournamentId } from '@/lib/teamTournament';

export async function GET() {
  try {
    await ensureSchema();
    const year = currentPstYear();
    const id = teamTournamentId(year);

    const existing = await assembleTournament(id);
    if (existing) return NextResponse.json(existing);

    const t = createTeamTournament(year);

    try {
      await sql`insert into tournaments (id, access_code, date, current_round, is_finalized, type)
        values (${t.id}, ${t.accessCode}, ${t.date}, ${t.currentRound}, ${t.isFinalized}, 'team')`;

      await Promise.all([
        ...t.players.map((p) =>
          sql`insert into players (tournament_id, id, name, total_score)
            values (${t.id}, ${p.id}, ${p.name}, ${p.totalScore})`
        ),
        ...t.matches.map((m) =>
          sql`insert into matches (
            tournament_id, id, round, team_a_p1, team_a_p2, team_b_p1, team_b_p2,
            score_a, score_b, completed
          ) values (
            ${t.id}, ${m.id}, ${m.round}, ${m.teamA.player1}, ${m.teamA.player2}, ${m.teamB.player1}, ${m.teamB.player2},
            ${m.scoreA}, ${m.scoreB}, ${m.completed}
          )`
        ),
      ]);
    } catch {
      const raced = await assembleTournament(id);
      if (raced) return NextResponse.json(raced);
      throw new Error('Failed to create team tournament');
    }

    const created = await assembleTournament(t.id);
    return NextResponse.json(created);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 });
  }
}
