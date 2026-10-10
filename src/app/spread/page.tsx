'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ChevronLeftIcon, ScaleIcon } from '@heroicons/react/24/outline';
import { CheckIcon } from '@heroicons/react/24/solid';
import { type SpreadFactors, type SpreadPrediction } from '@/lib/spread';

const FACTOR_ROWS: { key: keyof SpreadFactors; label: string }[] = [
  { key: 'individual', label: 'Records' },
  { key: 'chemistry', label: 'Chemistry' },
  { key: 'recentForm', label: 'Recent form' },
  { key: 'rematch', label: 'Prior meetings' },
];

function optionsFor(players: string[], current: string, taken: Set<string>): string[] {
  return players.filter((player) => player === current || !taken.has(player));
}

function SpreadContent() {
  const searchParams = useSearchParams();
  const year = searchParams.get('year') || 'all';

  const [players, setPlayers] = useState<string[]>([]);
  const [loadingPlayers, setLoadingPlayers] = useState(true);
  const [a1, setA1] = useState('');
  const [a2, setA2] = useState('');
  const [b1, setB1] = useState('');
  const [b2, setB2] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [line, setLine] = useState<SpreadPrediction | null>(null);

  useEffect(() => {
    let ignore = false;
    const load = async () => {
      setLoadingPlayers(true);
      try {
        const response = await fetch(
          `/api/analytics/spread?year=${encodeURIComponent(year)}`,
          { cache: 'no-store' }
        );
        if (!response.ok) throw new Error('Failed to load players');
        const data = await response.json();
        if (!ignore) {
          const names: string[] = data.players || [];
          const allowed = new Set(names);
          setPlayers(names);
          setA1((current) => (allowed.has(current) ? current : ''));
          setA2((current) => (allowed.has(current) ? current : ''));
          setB1((current) => (allowed.has(current) ? current : ''));
          setB2((current) => (allowed.has(current) ? current : ''));
        }
      } catch {
        if (!ignore) setError('Failed to load players');
      } finally {
        if (!ignore) setLoadingPlayers(false);
      }
    };
    load();
    return () => {
      ignore = true;
    };
  }, [year]);

  const taken = new Set([a1, a2, b1, b2].filter(Boolean));
  const ready = Boolean(a1 && a2 && b1 && b2);

  const clearLine = () => {
    setLine(null);
    setError('');
  };

  const project = async () => {
    if (!ready) return;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ year, a1, a2, b1, b2 });
      const response = await fetch(`/api/analytics/spread?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || 'Failed to project the spread');
        return;
      }
      setLine(data as SpreadPrediction);
    } catch {
      setError('Failed to project the spread');
    } finally {
      setLoading(false);
    }
  };

  const swap = () => {
    setA1(b1);
    setA2(b2);
    setB1(a1);
    setB2(a2);
    clearLine();
  };

  return (
    <div className="mobile-container bg-blue-600 min-h-screen safe-area-inset-top safe-area-inset-bottom">
      <div className="bg-white mx-[4%] mt-[4%] rounded-t-xl px-4 py-3 flex items-center">
        <Link href="/" className="flex items-center text-gray-600 hover:text-gray-800">
          <ChevronLeftIcon className="w-5 h-5 mr-1" />
          <ScaleIcon className="w-5 h-5 mr-2" />
          <span className="font-semibold">Spread</span>
        </Link>
      </div>

      <div className="bg-white mx-[4%] mb-[4%] rounded-b-xl flex-1">
        <div className="p-4">
          {loadingPlayers ? (
            <div className="text-center py-8 text-gray-500">Loading players...</div>
          ) : players.length < 4 ? (
            <div className="text-center py-8 text-gray-500">
              Need at least four players with finalized games.
            </div>
          ) : (
            <div className="space-y-4">
              <TeamSelects
                title="Team A"
                tone="a"
                firstLabel="Team A, player 1"
                secondLabel="Team A, player 2"
                first={a1}
                second={a2}
                firstOptions={optionsFor(players, a1, taken)}
                secondOptions={optionsFor(players, a2, taken)}
                onFirst={(value) => {
                  setA1(value);
                  clearLine();
                }}
                onSecond={(value) => {
                  setA2(value);
                  clearLine();
                }}
              />

              <button
                type="button"
                onClick={swap}
                className="w-full text-sm font-semibold text-teal-700 py-1"
              >
                Swap sides
              </button>

              <TeamSelects
                title="Team B"
                tone="b"
                firstLabel="Team B, player 1"
                secondLabel="Team B, player 2"
                first={b1}
                second={b2}
                firstOptions={optionsFor(players, b1, taken)}
                secondOptions={optionsFor(players, b2, taken)}
                onFirst={(value) => {
                  setB1(value);
                  clearLine();
                }}
                onSecond={(value) => {
                  setB2(value);
                  clearLine();
                }}
              />

              <button
                type="button"
                onClick={project}
                disabled={!ready || loading}
                className="w-full bg-teal-600 text-white py-3 rounded-lg font-semibold hover:bg-teal-700 transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed"
              >
                Project score
              </button>
            </div>
          )}

          {error && (
            <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mt-4">
              {error}
            </div>
          )}

          {line && (
            <div className="mt-6">
              <div className="grid grid-cols-2 gap-2 mb-4">
                <ResultSide
                  names={`${a1} & ${a2}`}
                  score={line.favorite === 'pickem' ? null : line.scoreA}
                  winPct={line.winProbabilityA}
                  wins={line.favorite === 'A'}
                  tone="a"
                />
                <ResultSide
                  names={`${b1} & ${b2}`}
                  score={line.favorite === 'pickem' ? null : line.scoreB}
                  winPct={100 - line.winProbabilityA}
                  wins={line.favorite === 'B'}
                  tone="b"
                />
              </div>

              <table className="w-full text-sm mb-4">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wide">
                    <th className="py-1" />
                    <th className="py-1 px-1 text-center font-semibold text-blue-700 w-[34%]">
                      {a1} & {a2}
                    </th>
                    <th className="py-1 px-1 text-center font-semibold text-red-700 w-[34%]">
                      {b1} & {b2}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {FACTOR_ROWS.map((row) => {
                    const value = line.factors[row.key];
                    const side = Math.abs(value) < 0.05 ? 'even' : value > 0 ? 'a' : 'b';
                    return (
                      <tr key={row.key} className="border-t border-gray-100">
                        <td className="py-2 text-gray-600">{row.label}</td>
                        <td className="py-2 text-center">
                          {side === 'a' ? <CategoryCheck /> : null}
                        </td>
                        <td className="py-2 text-center">
                          {side === 'b' ? <CategoryCheck /> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <p className="text-xs text-gray-500 leading-relaxed">
                {a1} {line.sample.a1} games, {a2} {line.sample.a2}. {b1} {line.sample.b1}, {b2} {line.sample.b2}.
                <br />
                As pairs: {line.sample.pairA} game{line.sample.pairA === 1 ? '' : 's'} vs {line.sample.pairB}.
                This matchup: {line.sample.rematch === 0 ? 'never' : `${line.sample.rematch} time${line.sample.rematch === 1 ? '' : 's'}`}.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CategoryCheck() {
  return <CheckIcon className="w-5 h-5 inline-block text-teal-600" aria-hidden="true" />;
}

function ResultSide({
  names,
  score,
  winPct,
  wins,
  tone,
}: {
  names: string;
  score: number | null;
  winPct: number;
  wins: boolean;
  tone: 'a' | 'b';
}) {
  const box = tone === 'a' ? 'bg-blue-50 border-blue-200' : 'bg-red-50 border-red-200';
  return (
    <div className={`rounded-lg border p-3 text-center ${box} ${wins ? 'ring-2 ring-teal-500' : ''}`}>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-teal-700 h-4">
        {wins ? 'Favored' : ''}
      </div>
      <div className="text-sm font-semibold text-gray-800 leading-tight">{names}</div>
      <div className="text-3xl font-bold text-gray-900 mt-1">{score ?? '–'}</div>
      <div className="text-xs text-gray-600 mt-1">{winPct}% to win</div>
    </div>
  );
}

function TeamSelects({
  title,
  tone,
  firstLabel,
  secondLabel,
  first,
  second,
  firstOptions,
  secondOptions,
  onFirst,
  onSecond,
}: {
  title: string;
  tone: 'a' | 'b';
  firstLabel: string;
  secondLabel: string;
  first: string;
  second: string;
  firstOptions: string[];
  secondOptions: string[];
  onFirst: (value: string) => void;
  onSecond: (value: string) => void;
}) {
  const box = tone === 'a' ? 'bg-blue-50 border-blue-200' : 'bg-red-50 border-red-200';
  return (
    <div className={`rounded-lg border p-3 space-y-3 ${box}`}>
      <div className="text-sm font-bold text-gray-800">{title}</div>
      <PlayerSelect label={firstLabel} value={first} options={firstOptions} onChange={onFirst} />
      <PlayerSelect label={secondLabel} value={second} options={secondOptions} onChange={onSecond} />
    </div>
  );
}

function PlayerSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-gray-600 mb-1">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full p-3 border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-teal-500 focus:border-transparent"
      >
        <option value="">Choose a player...</option>
        {options.map((player) => (
          <option key={player} value={player}>
            {player}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function SpreadPage() {
  return (
    <Suspense
      fallback={
        <div className="mobile-container bg-blue-600 min-h-screen flex items-center justify-center">
          <div className="text-white text-xl">Loading...</div>
        </div>
      }
    >
      <SpreadContent />
    </Suspense>
  );
}
