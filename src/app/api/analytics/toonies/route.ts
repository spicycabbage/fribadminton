import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, sql } from '@/lib/db';
import { analyticsCache, CACHE_KEYS, CACHE_TTL } from '@/lib/cache';
import { buildToonieLedger, type ToonieTournament } from '@/lib/toonies';

type FieldRow = {
  id: string;
  date: string;
  name: string;
  total_score: number | string;
};

function isoDate(value: string): string {
  return String(value).slice(0, 10);
}

async function loadField(): Promise<ToonieTournament[]> {
  const cached = analyticsCache.get<ToonieTournament[]>(CACHE_KEYS.TOONIE_FIELD);
  if (cached) return cached;

  // Same total the results page uses: sum of match points, not the stored column.
  const rows = await sql<FieldRow[]>`
    SELECT
      t.id,
      t.date,
      p.name,
      COALESCE(SUM(
        CASE
          WHEN m.team_a_p1 = p.id OR m.team_a_p2 = p.id THEN COALESCE(m.score_a, 0)
          WHEN m.team_b_p1 = p.id OR m.team_b_p2 = p.id THEN COALESCE(m.score_b, 0)
          ELSE 0
        END
      ), 0)::int AS total_score
    FROM tournaments t
    JOIN players p ON p.tournament_id = t.id
    LEFT JOIN matches m ON m.tournament_id = t.id
    WHERE t.is_finalized = true
      AND coalesce(t.type, 'weekly') NOT IN ('team', 'special')
    GROUP BY t.id, t.date, p.id, p.name
    ORDER BY t.date DESC, t.id
  `;

  const byId = new Map<string, ToonieTournament>();
  for (const row of rows) {
    const id = String(row.id);
    let tournament = byId.get(id);
    if (!tournament) {
      tournament = { id, date: isoDate(row.date), players: [] };
      byId.set(id, tournament);
    }
    const totalScore = Number(row.total_score);
    if (!row.name || !Number.isFinite(totalScore)) continue;
    tournament.players.push({ name: String(row.name), totalScore });
  }

  const field = [...byId.values()];
  analyticsCache.set(CACHE_KEYS.TOONIE_FIELD, field, CACHE_TTL);
  return field;
}

export async function GET(request: NextRequest) {
  try {
    await ensureSchema();
    const year = request.nextUrl.searchParams.get('year') || 'all';
    const ledger = buildToonieLedger(await loadField(), year);
    return NextResponse.json(ledger);
  } catch (error) {
    console.error('Toonies error:', error);
    return NextResponse.json({ error: 'Failed to load Toonies' }, { status: 500 });
  }
}
