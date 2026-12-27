import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createTeamTournament,
  CURRENT_TEAM_EVENT_ID,
  getPlayerMatchSummary,
  getSittingOut,
  getTeamStandings,
  LEGACY_TEAM_EVENT_ID,
  TEAM_ROUND_MATCHUPS,
  teamDisplayName,
} from '../teamTournament';
import TeamMatchCard, { parseScoreInput } from '../../components/TeamMatchCard';
import { updateMatchScore, validateScore } from '../gameLogic';

describe('Team tournament (12 vs 12 — team-matchup2.pdf)', () => {
  it('seeds 24 players and 42 matches across 9 rounds (5 courts R1-R8, 2 courts R9)', () => {
    const t = createTeamTournament(CURRENT_TEAM_EVENT_ID, '2026-12-20');
    expect(t.id).toBe('team-2026-2');
    expect(t.players).toHaveLength(24);
    expect(t.matches).toHaveLength(42);
    expect(t.type).toBe('team');
    expect(TEAM_ROUND_MATCHUPS).toHaveLength(9);

    for (let r = 0; r < 8; r++) {
      expect(TEAM_ROUND_MATCHUPS[r]).toHaveLength(5);
    }
    expect(TEAM_ROUND_MATCHUPS[8]).toHaveLength(2);
  });

  it('maps PDF names to canonical DB names while preserving PDF display labels', () => {
    const t = createTeamTournament(CURRENT_TEAM_EVENT_ID, '2026-12-20');
    const dbNames = t.players.map((p) => p.name);

    expect(dbNames).toContain('Alex L');
    expect(dbNames).toContain('Eddie');
    expect(dbNames).toContain('JasonNg');
    expect(dbNames).toContain('Alexander');
    expect(dbNames).not.toContain('Alex Luk');
    expect(dbNames).not.toContain('Heelor');
    expect(dbNames).not.toContain('Jason Ng');

    expect(teamDisplayName('Alex L', t.id)).toBe('Alex Luk');
    expect(teamDisplayName('Eddie', t.id)).toBe('Heelor');
    expect(teamDisplayName('JasonNg', t.id)).toBe('Jason Ng');
    expect(teamDisplayName('Alexander', t.id)).toBe('Alexander');
  });

  it('satisfies all schedule constraints: 7 games/player, unique partners, opponents <= 2x, R1 Court 2 matchup, Alex & Ray join R2', () => {
    const t = createTeamTournament(CURRENT_TEAM_EVENT_ID, '2026-12-20');
    const byId = new Map(t.players.map((p) => [p.id, p.name]));

    // Requested matchup: Round 1, Court 2 -> Mike + Justin vs. Trevor + Yves
    const r1Matches = t.matches.filter((m) => m.round === 1);
    const r1Court2 = r1Matches[1];
    expect([byId.get(r1Court2.teamA.player1), byId.get(r1Court2.teamA.player2)]).toEqual([
      'Mike',
      'Justin',
    ]);
    expect([byId.get(r1Court2.teamB.player1), byId.get(r1Court2.teamB.player2)]).toEqual([
      'Trevor',
      'Yves',
    ]);

    // Round 1 sitting out: Alex, Jason (Team A) and Ray, Steven (Team B)
    const r1Sitting = getSittingOut(t, 1);
    expect(r1Sitting.teamA.map((p) => p.name).sort()).toEqual(['Alex', 'Jason']);
    expect(r1Sitting.teamB.map((p) => p.name).sort()).toEqual(['Ray', 'Steven']);

    // Round 9 sitting out: 8 players per team
    const r9Sitting = getSittingOut(t, 9);
    expect(r9Sitting.teamA).toHaveLength(8);
    expect(r9Sitting.teamB).toHaveLength(8);

    // Per-round uniqueness
    for (let round = 1; round <= 9; round++) {
      const seen = new Set<number>();
      for (const m of t.matches.filter((match) => match.round === round)) {
        const ids = [m.teamA.player1, m.teamA.player2, m.teamB.player1, m.teamB.player2];
        expect(m.teamA.player1).toBeLessThanOrEqual(12);
        expect(m.teamA.player2).toBeLessThanOrEqual(12);
        expect(m.teamB.player1).toBeGreaterThan(12);
        expect(m.teamB.player2).toBeGreaterThan(12);
        for (const id of ids) {
          expect(seen.has(id)).toBe(false);
          seen.add(id);
        }
      }
    }

    // Every player plays 7 games, has 7 distinct partners, and faces each opponent at most twice
    for (const player of t.players) {
      const summary = getPlayerMatchSummary(t, player.id);
      expect(summary.rows).toHaveLength(9);
      const played = summary.rows.filter((r) => r.result !== 'sit');
      expect(played).toHaveLength(7);

      const partners = new Set(played.map((r) => r.partner));
      expect(partners.size).toBe(7);

      const oppCounts = new Map<string, number>();
      for (const row of played) {
        for (const opp of row.opponents || []) {
          oppCounts.set(opp, (oppCounts.get(opp) || 0) + 1);
        }
      }
      for (const count of oppCounts.values()) {
        expect(count).toBeLessThanOrEqual(2);
      }
    }
  });

  it('uses the same 21-point no-deuce validation', () => {
    expect(validateScore(21, 18)).toBe(true);
    expect(validateScore(21, 21)).toBe(false);
    expect(validateScore(20, 19)).toBe(false);
  });

  it('counts team wins and cumulative points as a tie-breaker', () => {
    let t = createTeamTournament(CURRENT_TEAM_EVENT_ID, '2026-12-20');
    t = updateMatchScore(t, 1, 21, 14);
    t = updateMatchScore(t, 2, 16, 21);
    const standings = getTeamStandings(t);
    expect(standings.winsA).toBe(1);
    expect(standings.winsB).toBe(1);
    expect(standings.pointsA).toBe(37);
    expect(standings.pointsB).toBe(35);
  });

  it('preserves full support for the legacy 10v10 team-2026 event', () => {
    const legacy = createTeamTournament(LEGACY_TEAM_EVENT_ID, '2026-08-21');
    expect(legacy.id).toBe('team-2026');
    expect(legacy.players).toHaveLength(20);
    expect(legacy.matches).toHaveLength(40);
    expect(teamDisplayName('Eddie', legacy.id)).toBe('Eddie');
    expect(teamDisplayName('Tonny', legacy.id)).toBe('Tony');

    const sittingR1 = getSittingOut(legacy, 1);
    expect(sittingR1.teamA).toHaveLength(2);
    expect(sittingR1.teamB).toHaveLength(2);

    const summaryB = getPlayerMatchSummary(legacy, 11);
    expect(summaryB.squad).toBe('B');
    expect(summaryB.rows).toHaveLength(10);
  });

  it('strictly parses score inputs so empty fields are not treated as 0 during edits', () => {
    expect(parseScoreInput('')).toBeNull();
    expect(parseScoreInput('   ')).toBeNull();
    expect(parseScoreInput('-1')).toBeNull();
    expect(parseScoreInput('19.5')).toBeNull();
    expect(parseScoreInput('0')).toBe(0);
    expect(parseScoreInput('21')).toBe(21);
  });

  it('updates team standings and player records cleanly when editing a completed match score', () => {
    let t = createTeamTournament(CURRENT_TEAM_EVENT_ID, '2026-12-20');
    // Complete all 5 matches in Round 1 so currentRound advances to 2
    for (let id = 1; id <= 5; id++) {
      t = updateMatchScore(t, id, 21, 15, false);
    }
    expect(t.currentRound).toBe(2);
    expect(getTeamStandings(t)).toEqual({
      winsA: 5,
      winsB: 0,
      pointsA: 105,
      pointsB: 75,
    });

    // Edit Match 1 from 21-15 (Team A win) to 18-21 (Team B win)
    t = updateMatchScore(t, 1, 18, 21, true);
    expect(t.currentRound).toBe(2);
    expect(getTeamStandings(t)).toEqual({
      winsA: 4,
      winsB: 1,
      pointsA: 102,
      pointsB: 81,
    });

    const match1 = t.matches.find((m) => m.id === 1)!;
    const playerASummary = getPlayerMatchSummary(t, match1.teamA.player1);
    const playerBSummary = getPlayerMatchSummary(t, match1.teamB.player1);
    expect(playerASummary.wins).toBe(0);
    expect(playerASummary.losses).toBe(1);
    expect(playerBSummary.wins).toBe(1);
    expect(playerBSummary.losses).toBe(0);
  });

  it('renders Submit with score inputs for pending matches and read-only scores with Edit Score for completed matches', () => {
    let t = createTeamTournament(CURRENT_TEAM_EVENT_ID, '2026-12-20');

    const pendingHtml = renderToStaticMarkup(
      React.createElement(TeamMatchCard, {
        court: 1,
        match: t.matches[0],
        tournament: t,
        onScoreUpdate: () => {},
        onPlayerClick: () => {},
      })
    );
    expect(pendingHtml).toContain('<input');
    expect(pendingHtml).toContain('>Submit</button>');
    expect(pendingHtml).not.toContain('Edit Score');

    t = updateMatchScore(t, t.matches[0].id, 21, 17, false);
    const completedHtml = renderToStaticMarkup(
      React.createElement(TeamMatchCard, {
        court: 1,
        match: t.matches[0],
        tournament: t,
        onScoreUpdate: () => {},
        onPlayerClick: () => {},
      })
    );
    expect(completedHtml).not.toContain('<input');
    expect(completedHtml).toContain('✓ Completed');
    expect(completedHtml).toContain('>21</div>');
    expect(completedHtml).toContain('>17</div>');
    expect(completedHtml).toContain('>Edit Score</button>');
  });
});
