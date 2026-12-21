import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, sql } from '@/lib/db';
import { assembleTournament } from '@/lib/tournamentRepo';
import {
  createTeamTournament,
  CURRENT_TEAM_EVENT_ID,
  getTeamEventTitle,
  type TeamEventSummary,
} from '@/lib/teamTournament';

async function ensureCurrentTeamTournament() {
  const existing = await assembleTournament(CURRENT_TEAM_EVENT_ID);
  if (existing) return existing;

  const t = createTeamTournament(CURRENT_TEAM_EVENT_ID);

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
    const raced = await assembleTournament(CURRENT_TEAM_EVENT_ID);
    if (raced) return raced;
    throw new Error('Failed to create team tournament');
  }

  const created = await assembleTournament(t.id);
  if (!created) throw new Error('Failed to load created team tournament');
  return created;
}

export async function GET(request: NextRequest) {
  try {
    await ensureSchema();
    const current = await ensureCurrentTeamTournament();

    const requestedId = request.nextUrl.searchParams.get('id');
    const targetId = requestedId || CURRENT_TEAM_EVENT_ID;

    const tournament =
      targetId === CURRENT_TEAM_EVENT_ID ? current : await assembleTournament(targetId);

    if (!tournament || tournament.type !== 'team') {
      return NextResponse.json({ error: 'Team tournament not found' }, { status: 404 });
    }

    type TeamDbRow = { id: string; date: string; is_finalized: boolean };
    const rows: TeamDbRow[] = await sql`
      SELECT id, date, is_finalized
      FROM tournaments
      WHERE type = 'team'
      ORDER BY date DESC, created_at DESC
    `;

    const events: TeamEventSummary[] = rows
      .map((row: TeamDbRow) => {
        const date = String(row.date).slice(0, 10);
        return {
          id: row.id,
          title: getTeamEventTitle(row.id, date),
          date,
          isFinalized: Boolean(row.is_finalized),
        };
      })
      .sort((a: TeamEventSummary, b: TeamEventSummary) => {
        if (a.id === CURRENT_TEAM_EVENT_ID) return -1;
        if (b.id === CURRENT_TEAM_EVENT_ID) return 1;
        return b.date.localeCompare(a.date);
      });

    return NextResponse.json({
      ...tournament,
      title: getTeamEventTitle(tournament.id, tournament.date),
      events,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 });
  }
}
