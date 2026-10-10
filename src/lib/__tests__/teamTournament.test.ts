import { createTeamTournament, getTeamStandings, TEAM_ROUND_MATCHUPS } from '../teamTournament';
import { updateMatchScore, validateScore } from '../gameLogic';

describe('Team tournament', () => {
  it('seeds 20 players and 40 matches across 10 rounds', () => {
    const t = createTeamTournament(2026, '2026-08-21');
    expect(t.players).toHaveLength(20);
    expect(t.matches).toHaveLength(40);
    expect(t.type).toBe('team');
    expect(TEAM_ROUND_MATCHUPS).toHaveLength(10);
    TEAM_ROUND_MATCHUPS.forEach((round) => expect(round).toHaveLength(4));
  });

  it('uses the same 21-point no-deuce validation', () => {
    expect(validateScore(21, 18)).toBe(true);
    expect(validateScore(21, 21)).toBe(false);
    expect(validateScore(20, 19)).toBe(false);
  });

  it('counts team wins and cumulative points as a tie-breaker', () => {
    let t = createTeamTournament(2026, '2026-08-21');
    t = updateMatchScore(t, 1, 21, 14);
    t = updateMatchScore(t, 2, 16, 21);
    const standings = getTeamStandings(t);
    expect(standings.winsA).toBe(1);
    expect(standings.winsB).toBe(1);
    expect(standings.pointsA).toBe(37);
    expect(standings.pointsB).toBe(35);
  });
});
