import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import postgres from 'postgres';

function loadEnv(path) {
  const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
loadEnv(join(root, '.env.local'));

const sql = postgres(process.env.DATABASE_URL, { max: 1, ssl: 'require' });
const ID = 'special-2026-10-09';

const players = [
  [1, 'Eddie'],
  [2, 'Steven'],
  [3, 'Jason'],
  [4, 'Alex L'],
  [5, 'Dan'],
  [6, 'Ray'],
  [7, 'Andrew'],
  [8, 'Stevie'],
  [9, 'Ian'],
  [10, 'Tonny'],
  [11, 'Victor'],
  [12, 'Wilson'],
];

// Left side of the sheet is team A. Round 7, Eddie & Stevie scored 18.
const matches = [
  [1, 1, 6, 10, 2, 8, 13, 21],
  [2, 1, 5, 12, 4, 11, 20, 21],
  [3, 1, 1, 9, 3, 7, 21, 15],
  [4, 2, 3, 10, 6, 12, 17, 21],
  [5, 2, 4, 9, 1, 2, 9, 21],
  [6, 2, 7, 8, 5, 11, 18, 21],
  [7, 3, 7, 10, 3, 4, 16, 21],
  [8, 3, 9, 11, 1, 6, 20, 21],
  [9, 3, 2, 12, 5, 8, 5, 21],
  [10, 4, 8, 10, 1, 11, 19, 21],
  [11, 4, 9, 12, 3, 6, 11, 21],
  [12, 4, 4, 7, 2, 5, 19, 21],
  [13, 5, 1, 10, 3, 5, 21, 15],
  [14, 5, 2, 6, 7, 11, 10, 21],
  [15, 5, 8, 9, 4, 12, 21, 10],
  [16, 6, 3, 8, 5, 7, 19, 21],
  [17, 6, 2, 10, 6, 9, 21, 9],
  [18, 6, 1, 4, 11, 12, 21, 19],
  [19, 7, 6, 7, 1, 8, 21, 18],
  [20, 7, 2, 11, 10, 12, 21, 14],
  [21, 7, 3, 9, 4, 5, 21, 19],
];

const sheet = {
  1: [21, 21, 21, 21, 21, 21, 18],
  2: [21, 21, 5, 21, 10, 21, 21],
  3: [15, 17, 21, 21, 15, 19, 21],
  4: [21, 9, 21, 19, 10, 21, 19],
  5: [20, 21, 21, 21, 15, 21, 19],
  6: [13, 21, 21, 21, 10, 9, 21],
  7: [15, 18, 16, 19, 21, 21, 21],
  8: [21, 18, 21, 19, 21, 19, 18],
  9: [21, 9, 20, 11, 21, 9, 21],
  10: [13, 17, 16, 19, 21, 21, 14],
  11: [21, 21, 20, 21, 21, 19, 21],
  12: [20, 21, 5, 11, 10, 19, 14],
};

function scoresFrom(matchRows) {
  const byPlayer = {};
  for (const [id] of players) byPlayer[id] = [0, 0, 0, 0, 0, 0, 0];
  for (const row of matchRows) {
    const round = row[1];
    const a1 = row[2];
    const a2 = row[3];
    const b1 = row[4];
    const b2 = row[5];
    const scoreA = row[6];
    const scoreB = row[7];
    const slot = round - 1;
    byPlayer[a1][slot] = Number(scoreA);
    byPlayer[a2][slot] = Number(scoreA);
    byPlayer[b1][slot] = Number(scoreB);
    byPlayer[b2][slot] = Number(scoreB);
  }
  return byPlayer;
}

function assertSheet(matchRows) {
  if (matchRows.length !== 21) throw new Error(`expected 21 matches, got ${matchRows.length}`);
  const played = new Set();
  for (const row of matchRows) {
    const scoreA = Number(row[6]);
    const scoreB = Number(row[7]);
    if (!((scoreA === 21 && scoreB < 21) || (scoreB === 21 && scoreA < 21))) {
      throw new Error(`bad score ${scoreA}-${scoreB}`);
    }
    for (const id of [row[2], row[3], row[4], row[5]]) {
      const key = `${row[1]}:${id}`;
      if (played.has(key)) throw new Error(`player ${id} twice in round ${row[1]}`);
      played.add(key);
    }
  }
  const built = scoresFrom(matchRows);
  for (const [id] of players) {
    const got = built[id].join(',');
    const want = sheet[id].join(',');
    if (got !== want) throw new Error(`player ${id} scores ${got} != sheet ${want}`);
  }
}

assertSheet(matches);

const nearby = await sql`
  select id, date, coalesce(type, 'weekly') as type, is_finalized
  from tournaments
  where date >= '2026-10-01' and date < '2026-10-15'
  order by date
`;
console.log('nearby', JSON.stringify(nearby));

const existing = await sql`select id, type, date, is_finalized from tournaments where id = ${ID}`;
if (existing.length > 0) {
  console.log('already imported', JSON.stringify(existing));
  await sql.end({ timeout: 2 });
  process.exit(0);
}

const totals = {};
for (const [id] of players) totals[id] = sheet[id].reduce((sum, n) => sum + n, 0);

try {
  await sql`
    insert into tournaments (id, access_code, date, current_round, is_finalized, type)
    values (${ID}, ${'SP1009'}, ${'2026-10-09'}, ${7}, ${true}, ${'special'})
  `;
  for (const [id, name] of players) {
    await sql`
      insert into players (tournament_id, id, name, total_score)
      values (${ID}, ${id}, ${name}, ${totals[id]})
    `;
  }
  for (const [id, round, a1, a2, b1, b2, scoreA, scoreB] of matches) {
    const winner = scoreA === 21 ? 'A' : 'B';
    await sql`
      insert into matches (
        tournament_id, id, round, team_a_p1, team_a_p2, team_b_p1, team_b_p2,
        score_a, score_b, completed, winner_team
      ) values (
        ${ID}, ${id}, ${round}, ${a1}, ${a2}, ${b1}, ${b2},
        ${scoreA}, ${scoreB}, ${true}, ${winner}
      )
    `;
  }
} catch (error) {
  await sql`delete from tournaments where id = ${ID}`;
  throw error;
}

const saved = await sql`
  select m.id, m.round, m.team_a_p1, m.team_a_p2, m.team_b_p1, m.team_b_p2, m.score_a, m.score_b, m.winner_team
  from matches m
  where m.tournament_id = ${ID}
  order by m.id
`;
assertSheet(saved.map((row) => [
  row.id,
  row.round,
  row.team_a_p1,
  row.team_a_p2,
  row.team_b_p1,
  row.team_b_p2,
  row.score_a,
  row.score_b,
]));

const names = await sql`
  select id, name, total_score from players where tournament_id = ${ID} order by id
`;
console.log('imported', ID, JSON.stringify(names));
await sql.end({ timeout: 2 });
