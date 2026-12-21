import { yearDateRange } from './queryHelpers';

/**
 * Doubles Spread & Scoreline Engine
 *
 * Fits a time-decayed, partner- and opponent-adjusted doubles model across finalized games:
 * 1. Individual skill: combines Regularized Adjusted Plus-Minus (Ridge RAPM on capped point margin)
 *    with a regularized Bradley-Terry win/loss logistic model, plus a doubles weak-link term
 *    (reflecting that opponents target the weaker partner on court).
 * 2. Recent form: short-horizon (45-day half-life) opponent-adjusted RAPM vs baseline RAPM.
 * 3. Chemistry: Empirical-Bayes shrunk opponent-adjusted residual when this pair plays together.
 * 4. Matchup history: shrunk exact 4-player rematch residuals + cross-net 1v1 matchup residuals.
 */

export interface SpreadMatch {
  date: string;
  a1: string;
  a2: string;
  b1: string;
  b2: string;
  scoreA: number;
  scoreB: number;
}

export type SpreadSide = 'A' | 'B' | 'pickem';

export interface SpreadFactors {
  individual: number;
  chemistry: number;
  recentForm: number;
  rematch: number;
}

export interface SpreadPrediction {
  scoreA: number;
  scoreB: number;
  /** Expected net point spread for Team A (positive favors Team A, negative favors Team B). */
  modelMargin: number;
  favorite: SpreadSide;
  /** 0–100. Sample depth behind this projection (not win probability). */
  confidence: number;
  /** Calibrated win probability (0–100) for Team A. */
  winProbabilityA: number;
  factors: SpreadFactors;
  playerRatings: {
    a1: number;
    a2: number;
    b1: number;
    b2: number;
  };
  notes: string[];
  sample: {
    a1: number;
    a2: number;
    b1: number;
    b2: number;
    pairA: number;
    pairB: number;
    rematch: number;
  };
}

export class SpreadInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpreadInputError';
  }
}

// Calibrated via walk-forward cross-validation on 1,400+ Friday Badminton matches
const HALF_LIFE_DAYS = 330;
const RIDGE_MARGIN = 6.0;
const RIDGE_BT = 1.5;
const MARGIN_CAP = 15;
const WEAK_LINK_WEIGHT = 0.26;
const FORM_HALF_LIFE_DAYS = 45;
const FORM_PRIOR = 14.0;
const FORM_WEIGHT = 0.45;
const CHEM_PRIOR = 9.0;
const H2H_PRIOR = 18.0;
const REMATCH_PRIOR = 6.0;
const PROB_SCALE = 5.3;
const MARGIN_CALIBRATION = 0.86;
const PICKEM_THRESHOLD = 0.4;

interface ResidualStat {
  sum: number;
  w: number;
  n: number;
  rawSum: number;
}

interface FittedSpreadModel {
  refDate: string;
  idx: Map<string, number>;
  gameCounts: Map<string, number>;
  pairCounts: Map<string, number>;
  oppAvgSkill: Map<string, number>;
  rPts: number[];
  theta: number[];
  rIndiv: number[];
  rForm: number[];
  pairRes: Map<string, ResidualStat>;
  oppRes: Map<string, ResidualStat>;
  exactRes: Map<string, ResidualStat>;
}

const fittedCache = new WeakMap<SpreadMatch[], FittedSpreadModel>();

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Antisymmetric 1-decimal rounding (`round1(-x) === -round1(x)`, never `-0`). */
function round1(value: number): number {
  const sign = value < 0 ? -1 : 1;
  const rounded = Math.round(Math.abs(value) * 10) / 10;
  return rounded === 0 ? 0 : sign * rounded;
}

function fmtSigned(value: number): string {
  const rounded = round1(value);
  return rounded > 0 ? `+${rounded.toFixed(1)}` : rounded.toFixed(1);
}

function pairKey(x: string, y: string): string {
  return x < y ? `${x}\u0000${y}` : `${y}\u0000${x}`;
}

function daysBetween(earlier: string, later: string): number {
  const t1 = Date.parse(earlier);
  const t2 = Date.parse(later);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 0;
  return Math.max(0, (t2 - t1) / 86_400_000);
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  if (n === 0) return [];
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-12) continue;
    for (let j = col; j <= n; j++) M[col][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Keeps all historical matches up through the end of `year` so recency-weighted
 * ratings retain prior-season sample depth (and never go empty in January).
 */
export function filterSpreadMatches(matches: SpreadMatch[], year: string): SpreadMatch[] {
  const range = yearDateRange(year);
  if (!range) return matches;
  return matches.filter((match) => match.date < range.end);
}

export function listSpreadPlayers(matches: SpreadMatch[], extraPlayers: string[] = []): string[] {
  const names = new Set<string>();
  for (const match of matches) {
    names.add(match.a1);
    names.add(match.a2);
    names.add(match.b1);
    names.add(match.b2);
  }
  for (const extra of extraPlayers) {
    if (extra && extra.trim().length > 0) names.add(extra.trim());
  }
  return [...names].filter((name) => name.trim().length > 0).sort((a, b) => a.localeCompare(b));
}

function teamSkillFrom(rIndiv: number[], idx: Map<string, number>, p1: string, p2: string): number {
  const i1 = idx.get(p1);
  const i2 = idx.get(p2);
  const v1 = i1 !== undefined ? rIndiv[i1] : 0;
  const v2 = i2 !== undefined ? rIndiv[i2] : 0;
  return (v1 + v2 + WEAK_LINK_WEIGHT * Math.min(v1, v2)) / (1 + WEAK_LINK_WEIGHT / 2);
}

function fitModel(matches: SpreadMatch[]): FittedSpreadModel {
  const cached = fittedCache.get(matches);
  if (cached) return cached;

  let refDate = matches[0]?.date ?? '2026-01-01';
  for (const m of matches) {
    if (m.date > refDate) refDate = m.date;
  }

  const players: string[] = [];
  const idx = new Map<string, number>();
  const gameCounts = new Map<string, number>();
  const pairCounts = new Map<string, number>();

  const ensure = (rawName: string) => {
    const name = rawName.trim();
    let i = idx.get(name);
    if (i === undefined) {
      i = players.length;
      idx.set(name, i);
      players.push(name);
    }
    return i;
  };

  for (const m of matches) {
    const a1 = m.a1.trim();
    const a2 = m.a2.trim();
    const b1 = m.b1.trim();
    const b2 = m.b2.trim();
    ensure(a1);
    ensure(a2);
    ensure(b1);
    ensure(b2);
    for (const p of [a1, a2, b1, b2]) {
      gameCounts.set(p, (gameCounts.get(p) ?? 0) + 1);
    }
    const pkA = pairKey(a1, a2);
    const pkB = pairKey(b1, b2);
    pairCounts.set(pkA, (pairCounts.get(pkA) ?? 0) + 1);
    pairCounts.set(pkB, (pairCounts.get(pkB) ?? 0) + 1);
  }

  const P = players.length;
  if (P === 0 || matches.length === 0) {
    const empty: FittedSpreadModel = {
      refDate,
      idx,
      gameCounts,
      pairCounts,
      oppAvgSkill: new Map(),
      rPts: [],
      theta: [],
      rIndiv: [],
      rForm: [],
      pairRes: new Map(),
      oppRes: new Map(),
      exactRes: new Map(),
    };
    fittedCache.set(matches, empty);
    return empty;
  }

  const weights = matches.map((m) =>
    Math.pow(0.5, daysBetween(m.date, refDate) / HALF_LIFE_DAYS)
  );

  const fitRidge = (wArr: number[], lambda: number): number[] => {
    const XtWX = Array.from({ length: P }, () => new Array<number>(P).fill(0));
    const XtWy = new Array<number>(P).fill(0);
    for (let i = 0; i < P; i++) XtWX[i][i] = lambda;

    for (let k = 0; k < matches.length; k++) {
      const m = matches[k];
      const w = wArr[k];
      const y = clamp(m.scoreA - m.scoreB, -MARGIN_CAP, MARGIN_CAP);
      const ids = [
        idx.get(m.a1.trim())!,
        idx.get(m.a2.trim())!,
        idx.get(m.b1.trim())!,
        idx.get(m.b2.trim())!,
      ];
      const sgn = [1, 1, -1, -1];
      for (let u = 0; u < 4; u++) {
        XtWy[ids[u]] += w * sgn[u] * y;
        for (let v = 0; v < 4; v++) {
          XtWX[ids[u]][ids[v]] += w * sgn[u] * sgn[v];
        }
      }
    }
    return solveLinearSystem(XtWX, XtWy);
  };

  // 1. Ridge RAPM on capped point margin
  const rPts = fitRidge(weights, RIDGE_MARGIN);

  // 2. Regularized Bradley-Terry win/loss model via Newton-Raphson (IRLS)
  const theta = new Array<number>(P).fill(0);
  for (let iter = 0; iter < 6; iter++) {
    const H = Array.from({ length: P }, () => new Array<number>(P).fill(0));
    const g = new Array<number>(P).fill(0);
    for (let i = 0; i < P; i++) {
      H[i][i] = RIDGE_BT;
      g[i] = -RIDGE_BT * theta[i];
    }
    for (let k = 0; k < matches.length; k++) {
      const m = matches[k];
      const w = weights[k];
      const ids = [
        idx.get(m.a1.trim())!,
        idx.get(m.a2.trim())!,
        idx.get(m.b1.trim())!,
        idx.get(m.b2.trim())!,
      ];
      const sgn = [1, 1, -1, -1];
      const z = theta[ids[0]] + theta[ids[1]] - theta[ids[2]] - theta[ids[3]];
      const p = 1 / (1 + Math.exp(-z));
      const y = m.scoreA > m.scoreB ? 1 : 0;
      const err = y - p;
      const pq = Math.max(1e-4, p * (1 - p));
      for (let u = 0; u < 4; u++) {
        g[ids[u]] += w * sgn[u] * err;
        for (let v = 0; v < 4; v++) {
          H[ids[u]][ids[v]] += w * pq * sgn[u] * sgn[v];
        }
      }
    }
    const step = solveLinearSystem(H, g);
    for (let i = 0; i < P; i++) theta[i] += step[i];
  }

  // Unified individual skill (point-margin scale + win-closing skill)
  const rIndiv = rPts.map((rp, i) => 0.68 * rp + 0.32 * (theta[i] * PROB_SCALE));

  // 3. Opponent-adjusted recent form: shrunk recent residuals around each player's own baseline
  // (shrinking residuals toward 0 avoids penalizing strong players who played fewer recent dates)
  const formAcc = Array.from({ length: P }, () => ({ sum: 0, w: 0 }));
  for (let k = 0; k < matches.length; k++) {
    const m = matches[k];
    const age = daysBetween(m.date, refDate);
    // Only decay-weight recent deviations relative to baseline skill
    const wf = Math.pow(0.5, age / FORM_HALF_LIFE_DAYS);
    const a1 = m.a1.trim();
    const a2 = m.a2.trim();
    const b1 = m.b1.trim();
    const b2 = m.b2.trim();
    const baseExp =
      teamSkillFrom(rIndiv, idx, a1, a2) - teamSkillFrom(rIndiv, idx, b1, b2);
    const baseRes = clamp(m.scoreA - m.scoreB, -MARGIN_CAP, MARGIN_CAP) - baseExp;
    for (const p of [a1, a2]) {
      const i = idx.get(p)!;
      formAcc[i].sum += wf * baseRes;
      formAcc[i].w += wf;
    }
    for (const p of [b1, b2]) {
      const i = idx.get(p)!;
      formAcc[i].sum -= wf * baseRes;
      formAcc[i].w += wf;
    }
  }
  const rForm = formAcc.map((acc) =>
    acc.w > 0 ? FORM_WEIGHT * (acc.w / (acc.w + FORM_PRIOR)) * (acc.sum / acc.w) : 0
  );

  // Track opponent schedule difficulty using adjusted player skills
  const oppSkillAcc = new Map<string, { sum: number; n: number }>();
  const addOpp = (player: string, opp1: string, opp2: string) => {
    const o1 = rIndiv[idx.get(opp1)!] ?? 0;
    const o2 = rIndiv[idx.get(opp2)!] ?? 0;
    const cur = oppSkillAcc.get(player) ?? { sum: 0, n: 0 };
    cur.sum += o1 + o2;
    cur.n += 1;
    oppSkillAcc.set(player, cur);
  };

  // 4. Opponent-adjusted residuals for chemistry, 1v1 cross-net H2H, and exact 4-player rematches
  const pairRes = new Map<string, ResidualStat>();
  const oppRes = new Map<string, ResidualStat>();
  const exactRes = new Map<string, ResidualStat>();

  const addStat = (map: Map<string, ResidualStat>, key: string, res: number, raw: number, wt: number) => {
    const cur = map.get(key) ?? { sum: 0, w: 0, n: 0, rawSum: 0 };
    cur.sum += wt * res;
    cur.w += wt;
    cur.n += 1;
    cur.rawSum += raw;
    map.set(key, cur);
  };

  for (let k = 0; k < matches.length; k++) {
    const m = matches[k];
    const w = weights[k];
    const a1 = m.a1.trim();
    const a2 = m.a2.trim();
    const b1 = m.b1.trim();
    const b2 = m.b2.trim();

    addOpp(a1, b1, b2);
    addOpp(a2, b1, b2);
    addOpp(b1, a1, a2);
    addOpp(b2, a1, a2);

    const rawMargin = m.scoreA - m.scoreB;
    const expMargin =
      teamSkillFrom(rIndiv, idx, a1, a2) -
      teamSkillFrom(rIndiv, idx, b1, b2) +
      (rForm[idx.get(a1)!] + rForm[idx.get(a2)!] - rForm[idx.get(b1)!] - rForm[idx.get(b2)!]);
    const resA = rawMargin - expMargin;

    const pkA = pairKey(a1, a2);
    const pkB = pairKey(b1, b2);
    addStat(pairRes, pkA, resA, rawMargin, w);
    addStat(pairRes, pkB, -resA, -rawMargin, w);

    for (const pa of [a1, a2]) {
      for (const pb of [b1, b2]) {
        const ok = pairKey(pa, pb);
        const sgn = pa < pb ? 1 : -1;
        addStat(oppRes, ok, sgn * resA, sgn * rawMargin, w);
      }
    }

    const ek = pkA < pkB ? `${pkA}::${pkB}` : `${pkB}::${pkA}`;
    const esgn = pkA < pkB ? 1 : -1;
    addStat(exactRes, ek, esgn * resA, esgn * rawMargin, w);
  }

  const oppAvgSkill = new Map<string, number>();
  for (const [name, acc] of oppSkillAcc) {
    oppAvgSkill.set(name, acc.n > 0 ? acc.sum / acc.n : 0);
  }

  const fitted: FittedSpreadModel = {
    refDate,
    idx,
    gameCounts,
    pairCounts,
    oppAvgSkill,
    rPts,
    theta,
    rIndiv,
    rForm,
    pairRes,
    oppRes,
    exactRes,
  };
  fittedCache.set(matches, fitted);
  return fitted;
}

function projectScore(margin: number): { scoreA: number; scoreB: number; favorite: SpreadSide } {
  const absMargin = Math.abs(margin);
  const winGap = 1.6 + 0.82 * absMargin;
  const loser = clamp(Math.round(21 - winGap), 5, 19);

  if (absMargin < PICKEM_THRESHOLD) {
    return { scoreA: 21, scoreB: 19, favorite: 'pickem' };
  }
  const favorite: SpreadSide = margin > 0 ? 'A' : 'B';
  if (favorite === 'A') return { scoreA: 21, scoreB: loser, favorite };
  return { scoreA: loser, scoreB: 21, favorite };
}

export function predictSpread(
  matches: SpreadMatch[],
  teamA: [string, string],
  teamB: [string, string]
): SpreadPrediction {
  const a1 = teamA[0].trim();
  const a2 = teamA[1].trim();
  const b1 = teamB[0].trim();
  const b2 = teamB[1].trim();
  const names = [a1, a2, b1, b2];

  if (names.some((name) => name.length === 0)) {
    throw new SpreadInputError('Pick four players.');
  }
  if (new Set(names).size < 4) {
    throw new SpreadInputError('A player cannot face themselves.');
  }

  const model = fitModel(matches);
  const get = (arr: number[], name: string) => {
    const i = model.idx.get(name);
    return i !== undefined ? arr[i] : 0;
  };

  const countA1 = model.gameCounts.get(a1) ?? 0;
  const countA2 = model.gameCounts.get(a2) ?? 0;
  const countB1 = model.gameCounts.get(b1) ?? 0;
  const countB2 = model.gameCounts.get(b2) ?? 0;

  const pkA = pairKey(a1, a2);
  const pkB = pairKey(b1, b2);
  const pairCountA = model.pairCounts.get(pkA) ?? 0;
  const pairCountB = model.pairCounts.get(pkB) ?? 0;

  const separatedA = countA1 > pairCountA && countA2 > pairCountA && pairCountA > 0;
  const separatedB = countB1 > pairCountB && countB2 > pairCountB && pairCountB > 0;

  const indivRaw =
    teamSkillFrom(model.rIndiv, model.idx, a1, a2) -
    teamSkillFrom(model.rIndiv, model.idx, b1, b2);
  const formRaw = get(model.rForm, a1) + get(model.rForm, a2) - get(model.rForm, b1) - get(model.rForm, b2);

  const prA = model.pairRes.get(pkA);
  const prB = model.pairRes.get(pkB);
  const rawLiftA = prA && separatedA ? prA.sum / prA.w : 0;
  const rawLiftB = prB && separatedB ? prB.sum / prB.w : 0;
  const chemA = prA && separatedA ? (prA.w / (prA.w + CHEM_PRIOR)) * rawLiftA : 0;
  const chemB = prB && separatedB ? (prB.w / (prB.w + CHEM_PRIOR)) * rawLiftB : 0;
  const chemRaw = chemA - chemB;

  const ek = pkA < pkB ? `${pkA}::${pkB}` : `${pkB}::${pkA}`;
  const exactSign = pkA < pkB ? 1 : -1;
  const est = model.exactRes.get(ek);
  const rematchCount = est?.n ?? 0;
  const directAvg = est && est.n > 0 ? (exactSign * est.rawSum) / est.n : 0;
  const exactResidualMean = est ? (exactSign * est.sum) / est.w - chemRaw : 0;
  const remExact = est ? (est.w / (est.w + REMATCH_PRIOR)) * exactResidualMean : 0;

  let h2hCross = 0;
  let crossGames = 0;
  for (const pa of [a1, a2]) {
    for (const pb of [b1, b2]) {
      const ok = pairKey(pa, pb);
      const st = model.oppRes.get(ok);
      if (st) {
        const sgn = pa < pb ? 1 : -1;
        // Subtract exact 4-player rematch contribution so rematches aren't double-counted
        const exactW = est?.w ?? 0;
        const exactSignedSum = est ? exactSign * est.sum : 0;
        const nonExactW = Math.max(0, st.w - exactW);
        const nonExactN = Math.max(0, st.n - rematchCount);
        const nonExactSum = sgn * st.sum - exactSignedSum;
        crossGames += nonExactN;
        if (nonExactW > 1e-6) {
          h2hCross +=
            0.25 * (nonExactW / (nonExactW + H2H_PRIOR)) * (nonExactSum / nonExactW);
        }
      }
    }
  }
  const rematchRaw = remExact + h2hCross;

  const indivPart = MARGIN_CALIBRATION * indivRaw;
  const chemPart = MARGIN_CALIBRATION * chemRaw;
  const formPart = MARGIN_CALIBRATION * formRaw;
  const rematchPart = MARGIN_CALIBRATION * rematchRaw;

  const unroundedMargin = clamp(indivPart + chemPart + formPart + rematchPart, -18, 18);
  const modelMargin = round1(unroundedMargin);
  const projected = projectScore(unroundedMargin);

  // Combine Bradley-Terry win logit with point-spread logit for calibrated win probability
  const btBase = get(model.theta, a1) + get(model.theta, a2) - get(model.theta, b1) - get(model.theta, b2);
  const linearSum = get(model.rIndiv, a1) + get(model.rIndiv, a2) - get(model.rIndiv, b1) - get(model.rIndiv, b2);
  const extraLogit = (indivRaw - linearSum + chemRaw + formRaw + rematchRaw) / PROB_SCALE;
  const logit = 0.45 * (unroundedMargin / (MARGIN_CALIBRATION * PROB_SCALE)) + 0.55 * (btBase + extraLogit);

  let winProbabilityA: number;
  if (projected.favorite === 'pickem') {
    winProbabilityA = 50;
  } else {
    const favProb = clamp(Math.round(100 / (1 + Math.exp(-Math.abs(logit)))), 51, 98);
    winProbabilityA = projected.favorite === 'A' ? favProb : 100 - favProb;
  }

  const minGames = Math.min(countA1, countA2, countB1, countB2);
  const pairN = (pairCountA + pairCountB) / 2;
  const crossSignal = rematchCount + crossGames / 8;
  const confidence =
    matches.length === 0
      ? 0
      : Math.round(
          100 *
            (0.6 * (minGames / (minGames + 10)) +
              0.22 * (pairN / (pairN + 5)) +
              0.18 * (crossSignal / (crossSignal + 4)))
        );

  const notes: string[] = [];
  if (rematchCount > 0) {
    const times = rematchCount === 1 ? 'once' : `${rematchCount} times`;
    notes.push(
      `${a1} & ${a2} have faced ${b1} & ${b2} ${times}, averaging ${fmtSigned(directAvg)} pts.`
    );
  }
  if (separatedA && pairCountA >= 3 && Math.abs(rawLiftA) >= 1.8) {
    const direction = rawLiftA > 0 ? 'better' : 'worse';
    notes.push(
      `${a1} & ${a2} play ${round1(Math.abs(rawLiftA)).toFixed(1)} pts ${direction} together than expected from their individual ratings (${pairCountA} games).`
    );
  }
  if (separatedB && pairCountB >= 3 && Math.abs(rawLiftB) >= 1.8) {
    const direction = rawLiftB > 0 ? 'better' : 'worse';
    notes.push(
      `${b1} & ${b2} play ${round1(Math.abs(rawLiftB)).toFixed(1)} pts ${direction} together than expected from their individual ratings (${pairCountB} games).`
    );
  }

  const gapA = Math.abs(get(model.rIndiv, a1) - get(model.rIndiv, a2));
  const gapB = Math.abs(get(model.rIndiv, b1) - get(model.rIndiv, b2));
  if (Math.max(gapA, gapB) >= 5.0) {
    const [strong, target] =
      gapA >= gapB
        ? get(model.rIndiv, a1) >= get(model.rIndiv, a2)
          ? [a1, a2]
          : [a2, a1]
        : get(model.rIndiv, b1) >= get(model.rIndiv, b2)
          ? [b1, b2]
          : [b2, b1];
    notes.push(
      `Doubles targeting adjustment applied: opponents can pressure ${target} when paired with ${strong}.`
    );
  }

  const formByPlayer = [
    { name: a1, delta: get(model.rForm, a1) / FORM_WEIGHT, games: countA1 },
    { name: a2, delta: get(model.rForm, a2) / FORM_WEIGHT, games: countA2 },
    { name: b1, delta: get(model.rForm, b1) / FORM_WEIGHT, games: countB1 },
    { name: b2, delta: get(model.rForm, b2) / FORM_WEIGHT, games: countB2 },
  ];
  const hottest = formByPlayer.reduce((best, p) =>
    Math.abs(p.delta) > Math.abs(best.delta) ? p : best
  );
  if (hottest.games >= 12 && Math.abs(hottest.delta) >= 1.8) {
    const direction = hottest.delta > 0 ? 'above' : 'below';
    notes.push(
      `${hottest.name} is trending ${round1(Math.abs(hottest.delta)).toFixed(1)} pts ${direction} their baseline in recent opponent-adjusted form.`
    );
  }

  const schedule = [a1, a2, b1, b2]
    .map((name) => ({
      name,
      sos: model.oppAvgSkill.get(name) ?? 0,
      games: model.gameCounts.get(name) ?? 0,
    }))
    .reduce((best, p) => (Math.abs(p.sos) > Math.abs(best.sos) ? p : best));
  if (schedule.games >= 10 && Math.abs(schedule.sos) >= 1.8) {
    const slate = schedule.sos > 0 ? 'tougher' : 'softer';
    notes.push(
      `Schedule adjustment accounts for ${schedule.name}'s ${slate} historical opponent slate (${fmtSigned(schedule.sos)} avg pair rating).`
    );
  }

  const unseen = [a1, a2, b1, b2].filter((name) => (model.gameCounts.get(name) ?? 0) === 0);
  const thin = [a1, a2, b1, b2].filter((name) => {
    const g = model.gameCounts.get(name) ?? 0;
    return g > 0 && g < 8;
  });
  if (unseen.length > 0) {
    const verb = unseen.length === 1 ? 'has' : 'have';
    notes.push(`${unseen.join(', ')} ${verb} no finalized games yet and ${unseen.length === 1 ? 'is' : 'are'} rated at group average.`);
  }
  if (thin.length > 0) {
    const verb = thin.length === 1 ? 'has' : 'have';
    notes.push(`${thin.join(', ')} ${verb} fewer than 8 finalized games, so ${thin.length === 1 ? 'that rating is' : 'those ratings are'} shrunk toward average.`);
  }

  return {
    scoreA: projected.scoreA,
    scoreB: projected.scoreB,
    modelMargin,
    favorite: projected.favorite,
    confidence,
    winProbabilityA,
    factors: {
      individual: round1(indivPart),
      chemistry: round1(chemPart),
      recentForm: round1(formPart),
      rematch: round1(rematchPart),
    },
    playerRatings: {
      a1: round1(MARGIN_CALIBRATION * get(model.rIndiv, a1)),
      a2: round1(MARGIN_CALIBRATION * get(model.rIndiv, a2)),
      b1: round1(MARGIN_CALIBRATION * get(model.rIndiv, b1)),
      b2: round1(MARGIN_CALIBRATION * get(model.rIndiv, b2)),
    },
    notes: notes.slice(0, 5),
    sample: {
      a1: countA1,
      a2: countA2,
      b1: countB1,
      b2: countB2,
      pairA: pairCountA,
      pairB: pairCountB,
      rematch: rematchCount,
    },
  };
}
