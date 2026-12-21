import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildToonieLedger } from '../toonies';

function night(id: string, date: string, scores: Record<string, number>) {
  return {
    id,
    date,
    players: Object.entries(scores).map(([name, totalScore]) => ({ name, totalScore })),
  };
}

describe('toonies', () => {
  it('stays off when fewer than two of them play', () => {
    const ledger = buildToonieLedger([
      night('solo', '2026-01-03', { Steven: 120, Mike: 140, Kim: 100 }),
    ]);

    assert.equal(ledger.nights.length, 0);
    assert.equal(ledger.stake, 2);
    assert.deepEqual(
      ledger.standings.map((row) => row.net),
      [0, 0, 0]
    );
    assert.ok(ledger.standings.every((row) => row.nights === 0));
  });

  it('pays the better of two a toonie and uses full-field place', () => {
    const ledger = buildToonieLedger([
      night('pair', '2026-01-03', { Mike: 140, Steven: 130, Eddie: 110, Kim: 90 }),
    ]);

    assert.equal(ledger.nights.length, 1);
    const settled = ledger.nights[0];
    assert.equal(settled.status, 'won');
    assert.equal(settled.winner, 'Steven');
    assert.equal(settled.satOut, 'Stevie');
    assert.deepEqual(settled.seats, [
      { name: 'Steven', place: 2, totalScore: 130, amount: 2 },
      { name: 'Eddie', place: 3, totalScore: 110, amount: -2 },
    ]);

    const steven = ledger.standings.find((row) => row.name === 'Steven');
    const eddie = ledger.standings.find((row) => row.name === 'Eddie');
    const stevie = ledger.standings.find((row) => row.name === 'Stevie');
    assert.equal(steven?.net, 2);
    assert.equal(steven?.wins, 1);
    assert.equal(steven?.losses, 0);
    assert.equal(steven?.nights, 1);
    assert.equal(eddie?.net, -2);
    assert.equal(eddie?.wins, 0);
    assert.equal(eddie?.losses, 1);
    assert.equal(eddie?.nights, 1);
    assert.equal(stevie?.nights, 0);
  });

  it('pays the top of three two toonies', () => {
    const ledger = buildToonieLedger([
      night('trio', '2026-02-07', {
        Steven: 150,
        Mike: 140,
        Eddie: 120,
        Kim: 110,
        Stevie: 100,
      }),
    ]);

    assert.equal(ledger.nights[0].satOut, null);
    assert.deepEqual(ledger.nights[0].seats, [
      { name: 'Steven', place: 1, totalScore: 150, amount: 4 },
      { name: 'Eddie', place: 3, totalScore: 120, amount: -2 },
      { name: 'Stevie', place: 5, totalScore: 100, amount: -2 },
    ]);
    assert.equal(
      ledger.nights[0].seats.reduce((sum, row) => sum + row.amount, 0),
      0
    );
  });

  it('pushes when the best finish among them is shared', () => {
    const ledger = buildToonieLedger([
      night('tie', '2026-03-06', { Mike: 150, Steven: 130, Eddie: 130, Stevie: 100 }),
    ]);

    assert.equal(ledger.nights[0].status, 'push');
    assert.equal(ledger.nights[0].winner, null);
    assert.deepEqual(
      ledger.nights[0].seats.map((row) => row.amount),
      [0, 0, 0]
    );
    assert.deepEqual(
      ledger.nights[0].seats.map((row) => [row.name, row.place]),
      [
        ['Steven', 2],
        ['Eddie', 2],
        ['Stevie', 4],
      ]
    );
    assert.ok(ledger.standings.every((row) => row.net === 0 && row.pushes === 1 && row.wins === 0));
  });

  it('still collects from both losers when they tie each other', () => {
    const ledger = buildToonieLedger([
      night('losers-tie', '2026-03-13', { Steven: 140, Eddie: 110, Stevie: 110 }),
    ]);

    assert.equal(ledger.nights[0].status, 'won');
    assert.deepEqual(ledger.nights[0].seats, [
      { name: 'Steven', place: 1, totalScore: 140, amount: 4 },
      { name: 'Eddie', place: 2, totalScore: 110, amount: -2 },
      { name: 'Stevie', place: 2, totalScore: 110, amount: -2 },
    ]);
  });

  it('matches names ignoring case and does not confuse Stevie with Steven', () => {
    const hit = buildToonieLedger([
      night('case', '2026-04-03', { ' steven ': 100, EDDIE: 90, Mike: 80 }),
    ]);
    assert.equal(hit.nights[0].winner, 'Steven');
    assert.deepEqual(
      hit.nights[0].seats.map((row) => row.name),
      ['Steven', 'Eddie']
    );

    const miss = buildToonieLedger([
      night('stevie-only', '2026-04-10', { Stevie: 130, Mike: 120, Steve: 110 }),
    ]);
    assert.equal(miss.nights.length, 0);
  });

  it('keeps the higher total when a name is entered twice', () => {
    const ledger = buildToonieLedger([
      {
        id: 'dup',
        date: '2026-04-17',
        players: [
          { name: 'Steven', totalScore: 90 },
          { name: 'steven', totalScore: 140 },
          { name: 'Eddie', totalScore: 100 },
        ],
      },
    ]);

    assert.equal(ledger.nights[0].seats[0].name, 'Steven');
    assert.equal(ledger.nights[0].seats[0].place, 1);
    assert.equal(ledger.nights[0].seats[0].totalScore, 140);
    assert.equal(ledger.nights[0].seats[0].amount, 2);
  });

  it('filters by year, sums the book, and lists newer nights first', () => {
    const tournaments = [
      night('old', '2025-11-07', { Steven: 130, Eddie: 100 }),
      night('new', '2026-05-01', { Eddie: 140, Steven: 120, Stevie: 110, Mike: 100 }),
      night('mid', '2026-01-09', { Stevie: 130, Eddie: 120 }),
    ];

    const year = buildToonieLedger(tournaments, '2026');
    assert.deepEqual(
      year.nights.map((row) => row.id),
      ['new', 'mid']
    );
    const eddie = year.standings.find((row) => row.name === 'Eddie');
    const steven = year.standings.find((row) => row.name === 'Steven');
    const stevie = year.standings.find((row) => row.name === 'Stevie');
    assert.equal(eddie?.net, 2);
    assert.equal(eddie?.wins, 1);
    assert.equal(eddie?.losses, 1);
    assert.equal(steven?.net, -2);
    assert.equal(steven?.losses, 1);
    assert.equal(steven?.nights, 1);
    assert.equal(stevie?.net, 0);
    assert.equal(stevie?.wins, 1);
    assert.equal(stevie?.losses, 1);

    const all = buildToonieLedger(tournaments, 'all');
    assert.deepEqual(
      all.nights.map((row) => row.id),
      ['new', 'mid', 'old']
    );
    assert.equal(all.standings.find((row) => row.name === 'Steven')?.net, 0);
    assert.equal(all.standings.find((row) => row.name === 'Eddie')?.net, 0);
    assert.equal(all.standings.find((row) => row.name === 'Stevie')?.net, 0);
    assert.deepEqual(
      all.standings.map((row) => row.name),
      ['Steven', 'Eddie', 'Stevie']
    );
  });
});
