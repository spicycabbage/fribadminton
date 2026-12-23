import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PlayerTournamentSummaryModal from '../../components/PlayerTournamentSummaryModal';
import {
  Tournament,
  createTournament,
  updateMatchScore,
} from '../gameLogic';
import {
  buildPlayerTournamentSummary,
  formatPlacementLabel,
  ordinalPlace,
} from '../playerTournamentSummary';

const NAMES = [
  'Steven',
  'Eddie',
  'Stevie',
  'Mike',
  'Kim',
  'Alex',
  'Ray',
  'Josh',
];

function buildCompletedTournament(): Tournament {
  let tournament = createTournament('999', NAMES, '2026-12-18');

  // 14 matches across 7 rounds (2 per round)
  const scores: [number, number][] = [
    // R1: [8,1] vs [2,6], [7,5] vs [3,4]
    [21, 9],
    [18, 21],
    // R2: [8,2] vs [3,7], [1,6] vs [4,5]
    [21, 16],
    [21, 14],
    // R3: [8,3] vs [4,1], [2,7] vs [5,6]
    [21, 17],
    [15, 21],
    // R4: [8,4] vs [5,2], [3,1] vs [6,7]
    [19, 21],
    [21, 12],
    // R5: [8,5] vs [6,3], [4,2] vs [7,1]
    [21, 18],
    [21, 11],
    // R6: [8,6] vs [7,4], [5,3] vs [1,2]
    [14, 21],
    [13, 21],
    // R7: [8,7] vs [1,5], [6,4] vs [2,3]
    [16, 21],
    [21, 19],
  ];

  scores.forEach(([scoreA, scoreB], idx) => {
    const matchId = tournament.matches[idx].id;
    tournament = updateMatchScore(tournament, matchId, scoreA, scoreB);
  });

  return tournament;
}

describe('playerTournamentSummary', () => {
  it('computes complete performance stats, highlights, and round breakdown for a player', () => {
    const tournament = buildCompletedTournament();
    // Player 1 is Steven:
    // R1: Team A w/ Josh (8) vs Eddie (2) & Alex (6) -> 21-9 (WIN +12, superstar)
    // R2: Team A w/ Alex (6) vs Mike (4) & Kim (5)   -> 21-14 (WIN +7)
    // R3: Team B w/ Mike (4) vs Josh (8) & Stevie(3) -> 17-21 (LOSS -4)
    // R4: Team A w/ Stevie(3) vs Alex (6) & Ray (7)  -> 21-12 (WIN +9)
    // R5: Team B w/ Ray (7) vs Mike (4) & Eddie (2)  -> 11-21 (LOSS -10)
    // R6: Team B w/ Eddie (2) vs Kim (5) & Stevie(3) -> 21-13 (WIN +8)
    // R7: Team B w/ Kim (5) vs Josh (8) & Ray (7)    -> 21-16 (WIN +5)
    const summary = buildPlayerTournamentSummary(tournament, 1);
    assert.ok(summary);

    assert.equal(summary.playerName, 'Steven');
    assert.equal(summary.tournamentDate, '2026-12-18');
    assert.equal(summary.fieldSize, 8);
    assert.equal(summary.wins, 5);
    assert.equal(summary.losses, 2);
    assert.equal(summary.matchesPlayed, 7);
    assert.equal(summary.totalRounds, 7);
    assert.equal(summary.winPercentage, 71);

    // Points for: 21 + 21 + 17 + 21 + 11 + 21 + 21 = 133
    assert.equal(summary.pointsFor, 133);
    assert.equal(summary.maxPoints, 147);
    assert.equal(summary.diffFromMax, -14);

    // Points against: 9 + 14 + 21 + 12 + 21 + 13 + 16 = 106
    assert.equal(summary.pointsAgainst, 106);
    assert.equal(summary.pointDifferential, 27);
    assert.equal(summary.avgPointsFor, 19);
    assert.equal(summary.avgPointsAgainst, 15.1);
    assert.equal(summary.avgMargin, 3.9);

    assert.equal(summary.superstarWins, 1);
    assert.ok(summary.bestWin);
    assert.equal(summary.bestWin.round, 1);
    assert.equal(summary.bestWin.partnerName, 'Josh');
    assert.equal(summary.bestWin.margin, 12);
    assert.equal(summary.bestWin.isSuperstar, true);

    assert.ok(summary.worstLoss);
    assert.equal(summary.worstLoss.round, 5);
    assert.equal(summary.worstLoss.partnerName, 'Ray');
    assert.equal(summary.worstLoss.margin, -10);

    assert.equal(summary.rounds.length, 7);
    assert.deepEqual(summary.rounds[0].opponentNames, ['Eddie', 'Alex']);
    assert.equal(summary.rounds[5].partnerName, 'Eddie');
    assert.equal(summary.rounds[5].playerScore, 21);
    assert.equal(summary.rounds[5].opponentScore, 13);
    assert.equal(summary.rounds[5].outcome, 'win');
  });

  it('detects tied placements and formats ordinal labels properly', () => {
    const tournament = createTournament('111', NAMES, '2026-12-11');
    tournament.players[0].totalScore = 140;
    tournament.players[1].totalScore = 140;
    tournament.players[2].totalScore = 132;

    const firstA = buildPlayerTournamentSummary(tournament, 1);
    const firstB = buildPlayerTournamentSummary(tournament, 2);
    const third = buildPlayerTournamentSummary(tournament, 3);

    assert.ok(firstA && firstB && third);
    assert.equal(firstA.rank, 1);
    assert.equal(firstA.isTied, true);
    assert.equal(firstB.rank, 1);
    assert.equal(firstB.isTied, true);
    assert.equal(third.rank, 3);
    assert.equal(third.isTied, false);

    assert.equal(formatPlacementLabel(1, true), 'Tied 1st Place');
    assert.equal(formatPlacementLabel(2, false), '2nd Place');
    assert.equal(formatPlacementLabel(3, false), '3rd Place');
    assert.equal(ordinalPlace(11), '11th');
    assert.equal(ordinalPlace(12), '12th');
    assert.equal(ordinalPlace(13), '13th');
    assert.equal(ordinalPlace(21), '21st');
  });

  it('resolves legacy matches without winnerTeam including 21-0 shutouts', () => {
    const tournament = createTournament('222', NAMES, '2026-11-20');
    const firstMatch = tournament.matches[0]; // Team A: [8, 1], Team B: [2, 6]
    firstMatch.scoreA = 21;
    firstMatch.scoreB = 0;
    firstMatch.completed = true;
    firstMatch.winnerTeam = null;
    tournament.players[0].scores[0] = 21;
    tournament.players[0].totalScore = 21;
    tournament.players[1].scores[0] = 0;
    tournament.players[1].totalScore = 0;

    const winnerSummary = buildPlayerTournamentSummary(tournament, 1);
    const loserSummary = buildPlayerTournamentSummary(tournament, 2);

    assert.ok(winnerSummary && loserSummary);
    assert.equal(winnerSummary.wins, 1);
    assert.equal(winnerSummary.losses, 0);
    assert.equal(winnerSummary.superstarWins, 1);
    assert.equal(winnerSummary.rounds[0].margin, 21);

    assert.equal(loserSummary.wins, 0);
    assert.equal(loserSummary.losses, 1);
    assert.equal(loserSummary.rounds[0].outcome, 'loss');
    assert.equal(loserSummary.rounds[0].margin, -21);
  });

  it('falls back to player round scores when match records are absent', () => {
    const tournament: Tournament = {
      id: 'legacy-1',
      accessCode: '000',
      date: '2025-05-02',
      players: [
        {
          id: 1,
          name: 'Steven',
          scores: [21, 18, 21, 21, 15, 21, 21],
          totalScore: 138,
        },
        {
          id: 2,
          name: 'Eddie',
          scores: [19, 21, 17, 16, 21, 18, 19],
          totalScore: 131,
        },
      ],
      matches: [],
      currentRound: 7,
      isFinalized: true,
      createdAt: new Date('2025-05-02T00:00:00Z'),
    };

    const summary = buildPlayerTournamentSummary(tournament, 1);
    assert.ok(summary);
    assert.equal(summary.wins, 5);
    assert.equal(summary.losses, 2);
    assert.equal(summary.winPercentage, 71);
    assert.equal(summary.pointsFor, 138);
    assert.equal(summary.diffFromMax, -9);
    assert.equal(summary.pointsAgainst, null);
    assert.equal(summary.pointDifferential, null);
    assert.equal(summary.rounds.length, 7);
    assert.equal(summary.rounds[1].outcome, 'loss');
    assert.equal(summary.rounds[1].playerScore, 18);
  });

  it('returns null when playerId does not exist in tournament', () => {
    const tournament = createTournament('333', NAMES, '2026-12-01');
    assert.equal(buildPlayerTournamentSummary(tournament, 999), null);
  });

  it('renders the PlayerTournamentSummaryModal with placement, record, highlights, and all rounds', () => {
    const tournament = buildCompletedTournament();
    const summary = buildPlayerTournamentSummary(tournament, 1);
    assert.ok(summary);

    const html = renderToStaticMarkup(
      React.createElement(PlayerTournamentSummaryModal, {
        summary,
        formattedDate: 'Dec 18, 2026',
        onClose: () => {},
      })
    );

    assert.ok(html.includes('Steven'));
    assert.ok(html.includes('Dec 18, 2026'));
    assert.ok(html.includes('5W – 2L'));
    assert.ok(html.includes('71% win rate'));
    assert.ok(html.includes('133/147 pts'));
    assert.ok(html.includes('+27'));
    assert.ok(html.includes('Best Win:'));
    assert.ok(html.includes('Superstar Win:'));
    assert.ok(html.includes('vs Eddie &amp; Alex'));
    assert.ok(html.includes('WIN (+12)'));
    assert.ok(html.includes('LOSS (-10)'));
  });
});
