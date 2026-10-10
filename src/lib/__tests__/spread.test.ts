import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { predictSpread, SpreadInputError } from '../spread';

function game(
  date: string,
  a1: string,
  a2: string,
  b1: string,
  b2: string,
  scoreA: number,
  scoreB: number
) {
  return { date, a1, a2, b1, b2, scoreA, scoreB };
}

function series(
  count: number,
  a1: string,
  a2: string,
  b1: string,
  b2: string,
  scoreA: number,
  scoreB: number
) {
  return Array.from({ length: count }, (_, index) =>
    game(`2024-06-${String(index + 1).padStart(2, '0')}`, a1, a2, b1, b2, scoreA, scoreB)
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

  it('is a toss-up with a typical 21-17/18 scoreline and no history', () => {
    const line = predictSpread([], ['Ace', 'Bo'], ['Cy', 'Dee']);
    assert.equal(line.favorite, 'pickem');
    assert.equal(line.scoreA, 21);
    assert.ok(line.scoreB >= 16 && line.scoreB <= 18, `scoreB was ${line.scoreB}`);
    assert.equal(line.confidence, 0);
  });

  it('projects a score near a repeated rematch', () => {
    const matches = series(8, 'Ace', 'Bo', 'Cy', 'Dee', 21, 8);
    const line = predictSpread(matches, ['Ace', 'Bo'], ['Cy', 'Dee']);
    assert.equal(line.favorite, 'A');
    assert.ok(line.winProbabilityA > 50, `win% ${line.winProbabilityA}`);
    assert.equal(line.scoreA, 21);
    assert.ok(line.scoreB >= 6 && line.scoreB <= 14, `scoreB was ${line.scoreB}`);
    assert.equal(line.sample.rematch, 8);

    const flipped = predictSpread(matches, ['Cy', 'Dee'], ['Ace', 'Bo']);
    assert.equal(flipped.favorite, 'B');
    assert.equal(flipped.scoreB, 21);
    assert.equal(flipped.scoreA, line.scoreB);
  });

  it('gives a hot partnership a bigger edge than the same players with other partners', () => {
    const matches = [
      ...series(8, 'Bob', 'Dan', 'Eve', 'Frank', 21, 19),
      ...series(8, 'Cal', 'Dan', 'Eve', 'Frank', 21, 19),
      ...series(8, 'Bob', 'Cal', 'Eve', 'Frank', 21, 7),
      ...series(8, 'Gina', 'Hank', 'Eve', 'Frank', 21, 19),
    ];

    const hot = predictSpread(matches, ['Bob', 'Cal'], ['Gina', 'Hank']);
    const cold = predictSpread(matches, ['Bob', 'Dan'], ['Gina', 'Hank']);

    assert.equal(hot.favorite, 'A');
    assert.equal(hot.scoreA, 21);
    assert.ok(hot.factors.chemistry > 0, `chemistry ${hot.factors.chemistry}`);
    assert.ok(hot.modelMargin > cold.modelMargin, `${hot.modelMargin} vs ${cold.modelMargin}`);
    assert.ok(hot.notes.some((note) => note.includes('better together')));
  });

  it('lets one exact meeting outweigh the rest of the model', () => {
    const matches = [
      ...series(6, 'Ace', 'Bo', 'Eve', 'Frank', 21, 14),
      ...series(6, 'Cy', 'Dee', 'Gina', 'Hank', 21, 18),
      game('2024-09-01', 'Cy', 'Dee', 'Ace', 'Bo', 21, 8),
    ];
    const line = predictSpread(matches, ['Ace', 'Bo'], ['Cy', 'Dee']);
    assert.ok(line.factors.rematch < -6, `rematch ${line.factors.rematch}`);
    assert.equal(line.favorite, 'B');
    const parts =
      line.factors.individual +
      line.factors.chemistry +
      line.factors.recentForm +
      line.factors.rematch;
    assert.ok(Math.abs(parts - line.modelMargin) < 0.25, `${parts} vs ${line.modelMargin}`);
  });

  it('rates Mike and Trevor higher than a player with the same results', () => {
    const matches = [
      ...series(8, 'Mike', 'Dan', 'Eve', 'Frank', 21, 12),
      ...series(8, 'Pat', 'Dan', 'Eve', 'Frank', 21, 12),
    ];
    const line = predictSpread(matches, ['Mike', 'Bo'], ['Pat', 'Cy']);
    assert.equal(line.favorite, 'A');
    assert.ok(line.factors.individual > 1, `records ${line.factors.individual}`);
  });

  it('washes out when the same teams split even', () => {
    const matches = [];
    for (let i = 0; i < 6; i += 1) {
      const winDay = String(i * 2 + 1).padStart(2, '0');
      const lossDay = String(i * 2 + 2).padStart(2, '0');
      matches.push(game(`2024-07-${winDay}`, 'Ace', 'Bo', 'Cy', 'Dee', 21, 15));
      matches.push(game(`2024-07-${lossDay}`, 'Cy', 'Dee', 'Ace', 'Bo', 21, 15));
    }
    const line = predictSpread(matches, ['Ace', 'Bo'], ['Cy', 'Dee']);
    assert.ok(Math.abs(line.modelMargin) < 0.5, `margin ${line.modelMargin}`);
    assert.equal(line.favorite, 'pickem');
    assert.ok(Math.abs(line.winProbabilityA - 50) <= 3, `win% ${line.winProbabilityA}`);
  });
});
