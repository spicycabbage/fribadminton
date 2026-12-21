import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  filterSpreadMatches,
  listSpreadPlayers,
  predictSpread,
  SpreadInputError,
  type SpreadMatch,
} from '../spread';

function game(
  date: string,
  a1: string,
  a2: string,
  b1: string,
  b2: string,
  scoreA: number,
  scoreB: number
): SpreadMatch {
  return { date, a1, a2, b1, b2, scoreA, scoreB };
}

function series(
  count: number,
  a1: string,
  a2: string,
  b1: string,
  b2: string,
  scoreA: number,
  scoreB: number,
  month = '2026-06'
): SpreadMatch[] {
  return Array.from({ length: count }, (_, index) =>
    game(`${month}-${String(index + 1).padStart(2, '0')}`, a1, a2, b1, b2, scoreA, scoreB)
  );
}

describe('predictSpread', () => {
  it('rejects a player facing themselves', () => {
    assert.throws(() => predictSpread([], ['Ace', 'Bo'], ['Ace', 'Cy']), SpreadInputError);
    assert.throws(() => predictSpread([], ['Ace', 'Ace'], ['Bo', 'Cy']), /cannot face themselves/);
    assert.throws(() => predictSpread([], [' Ace ', 'Bo'], ['Ace', 'Cy']), /cannot face themselves/);
  });

  it('rejects an empty slot', () => {
    assert.throws(() => predictSpread([], ['Ace', ' '], ['Bo', 'Cy']), /Pick four players/);
  });

  it('is a toss-up with a 21-19 typical close scoreline and 50% win probability when there is no history', () => {
    const line = predictSpread([], ['Ace', 'Bo'], ['Cy', 'Dee']);
    assert.equal(line.favorite, 'pickem');
    assert.equal(line.scoreA, 21);
    assert.equal(line.scoreB, 19);
    assert.equal(line.winProbabilityA, 50);
    assert.equal(line.confidence, 0);
  });

  it('projects a dominant scoreline and preserves exact mirror symmetry when sides swap', () => {
    const matches = series(8, 'Ace', 'Bo', 'Cy', 'Dee', 21, 8);
    const line = predictSpread(matches, ['Ace', 'Bo'], ['Cy', 'Dee']);
    assert.equal(line.favorite, 'A');
    assert.ok(line.winProbabilityA > 75, `win% ${line.winProbabilityA}`);
    assert.equal(line.scoreA, 21);
    assert.ok(line.scoreB >= 8 && line.scoreB <= 14, `scoreB was ${line.scoreB}`);
    assert.equal(line.sample.rematch, 8);

    const flipped = predictSpread(matches, ['Cy', 'Dee'], ['Ace', 'Bo']);
    assert.equal(flipped.favorite, 'B');
    assert.equal(flipped.scoreB, 21);
    assert.equal(flipped.scoreA, line.scoreB);
    assert.equal(flipped.modelMargin, -line.modelMargin);
    assert.equal(line.winProbabilityA + flipped.winProbabilityA, 100);
  });

  it('adjusts for strength of opponents and partners (RAPM) instead of using raw point margin', () => {
    // Elite pair (Pro1 & Pro2) crushes Average pair (Mid1 & Mid2) 21-9 (+12),
    // and Average pair crushes Beginners (Nov1 & Nov2) 21-9 (+12).
    // Tested player "Tough" loses close 19-21 (-2 raw!) vs Elite pair,
    // while "Soft" wins 21-18 (+3 raw!) vs Beginners.
    const matches = [
      ...series(10, 'Pro1', 'Pro2', 'Mid1', 'Mid2', 21, 9, '2026-03'),
      ...series(10, 'Mid1', 'Mid2', 'Nov1', 'Nov2', 21, 9, '2026-04'),
      ...series(8, 'Pro1', 'Pro2', 'Tough', 'Mid1', 21, 19, '2026-05'),
      ...series(8, 'Soft', 'Mid2', 'Nov1', 'Nov2', 21, 18, '2026-06'),
    ];

    const line = predictSpread(matches, ['Tough', 'Mid1'], ['Soft', 'Mid2']);
    assert.equal(line.favorite, 'A');
    assert.ok(
      line.playerRatings.a1 > line.playerRatings.b1,
      `Tough (${line.playerRatings.a1}) should outrate Soft (${line.playerRatings.b1})`
    );
  });

  it('rewards consistent clutch winning (Bradley-Terry) without hardcoded player boosts', () => {
    // Clutch goes 10-0 winning 21-19 (+2 avg margin) vs Mid1/Mid2.
    // Streaky goes 5-5 (+2 avg margin: five 21-13 wins and five 17-21 losses) vs Mid1/Mid2.
    const matches = [
      ...series(10, 'Clutch', 'Partner1', 'Mid1', 'Mid2', 21, 19, '2026-05'),
      ...series(5, 'Streaky', 'Partner1', 'Mid1', 'Mid2', 21, 13, '2026-06'),
      ...series(5, 'Mid1', 'Mid2', 'Streaky', 'Partner1', 21, 17, '2026-07'),
    ];

    const line = predictSpread(matches, ['Clutch', 'Mid1'], ['Streaky', 'Mid2']);
    assert.equal(line.favorite, 'A');
    assert.ok(line.playerRatings.a1 > line.playerRatings.b1);
  });

  it('applies doubles weak-link targeting so two balanced players edge out a polarized star+weak pair of equal sum', () => {
    const matches = [
      ...series(12, 'Star', 'Mid1', 'Mid2', 'Mid3', 21, 13, '2026-04'),
      ...series(12, 'Mid2', 'Mid3', 'Weak', 'Mid1', 21, 13, '2026-05'),
      ...series(8, 'Mid1', 'Mid2', 'Mid3', 'Mid4', 21, 20, '2026-06'),
      ...series(8, 'Mid3', 'Mid4', 'Mid1', 'Mid2', 21, 20, '2026-07'),
    ];

    const line = predictSpread(matches, ['Mid2', 'Mid3'], ['Star', 'Weak']);
    assert.equal(line.favorite, 'A');
    assert.ok(line.modelMargin > 0, `balanced pair should be favored, got ${line.modelMargin}`);
  });

  it('gives a hot partnership a bigger edge than the same players with other partners', () => {
    const matches = [
      ...series(8, 'Bob', 'Dan', 'Eve', 'Frank', 21, 19, '2026-04'),
      ...series(8, 'Cal', 'Dan', 'Eve', 'Frank', 21, 19, '2026-05'),
      ...series(8, 'Bob', 'Cal', 'Eve', 'Frank', 21, 7, '2026-06'),
      ...series(8, 'Gina', 'Hank', 'Eve', 'Frank', 21, 19, '2026-07'),
    ];

    const hot = predictSpread(matches, ['Bob', 'Cal'], ['Gina', 'Hank']);
    const cold = predictSpread(matches, ['Bob', 'Dan'], ['Gina', 'Hank']);

    assert.equal(hot.favorite, 'A');
    assert.equal(hot.scoreA, 21);
    assert.ok(hot.factors.chemistry > 0, `chemistry ${hot.factors.chemistry}`);
    assert.ok(hot.modelMargin > cold.modelMargin, `${hot.modelMargin} vs ${cold.modelMargin}`);
    assert.ok(hot.notes.some((note) => note.includes('better together')));
  });

  it('tempers a single fluke upset via Bayesian shrinkage while respecting repeated head-to-head results', () => {
    const base = [
      ...series(8, 'Ace', 'Bo', 'Eve', 'Frank', 21, 12, '2026-05'),
      ...series(5, 'Cy', 'Dee', 'Eve', 'Frank', 21, 19, '2026-06'),
      ...series(3, 'Eve', 'Frank', 'Cy', 'Dee', 21, 18, '2026-06'),
    ];

    const oneUpset = predictSpread(
      [...base, game('2026-07-01', 'Cy', 'Dee', 'Ace', 'Bo', 21, 14)],
      ['Ace', 'Bo'],
      ['Cy', 'Dee']
    );
    // One upset pulls rematch negative without discarding 16 games of clear skill advantage
    assert.ok(oneUpset.factors.rematch < 0, `rematch factor was ${oneUpset.factors.rematch}`);
    assert.equal(oneUpset.favorite, 'A');

    // Repeated head-to-head dominance by Cy & Dee legitimately flips the matchup
    const repeatedUpsets = predictSpread(
      [...base, ...series(6, 'Cy', 'Dee', 'Ace', 'Bo', 21, 12, '2026-07')],
      ['Ace', 'Bo'],
      ['Cy', 'Dee']
    );
    assert.equal(repeatedUpsets.favorite, 'B');
  });

  it('washes out when the same teams split even', () => {
    const matches: SpreadMatch[] = [];
    for (let i = 0; i < 6; i += 1) {
      const winDay = String(i * 2 + 1).padStart(2, '0');
      const lossDay = String(i * 2 + 2).padStart(2, '0');
      matches.push(game(`2026-07-${winDay}`, 'Ace', 'Bo', 'Cy', 'Dee', 21, 15));
      matches.push(game(`2026-07-${lossDay}`, 'Cy', 'Dee', 'Ace', 'Bo', 21, 15));
    }
    const line = predictSpread(matches, ['Ace', 'Bo'], ['Cy', 'Dee']);
    assert.ok(Math.abs(line.modelMargin) < 0.4, `margin ${line.modelMargin}`);
    assert.equal(line.favorite, 'pickem');
    assert.equal(line.winProbabilityA, 50);
  });

  it('retains prior-year matches up through the selected year and merges extra roster players', () => {
    const matches = [
      game('2025-11-01', 'Ace', 'Bo', 'Cy', 'Dee', 21, 17),
      game('2026-04-01', 'Ace', 'Cy', 'Bo', 'Dee', 21, 18),
    ];
    assert.equal(filterSpreadMatches(matches, '2025').length, 1);
    assert.equal(filterSpreadMatches(matches, '2026').length, 2);
    assert.equal(filterSpreadMatches(matches, '2027').length, 2);
    assert.ok(listSpreadPlayers(matches, ['Alexander']).includes('Alexander'));
  });
});
