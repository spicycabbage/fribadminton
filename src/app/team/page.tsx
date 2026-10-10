'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { TrophyIcon } from '@heroicons/react/24/solid';
import { Match, Tournament, updateMatchScore, validateScore } from '@/lib/gameLogic';
import {
  getPlayerMatchSummary,
  getSittingOut,
  getTeamStandings,
  teamDisplayName,
  type PlayerMatchRow,
  type PlayerRoundResult,
} from '@/lib/teamTournament';

export default function TeamPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRound, setSelectedRound] = useState(1);
  const [showSummary, setShowSummary] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(null);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const res = await fetch('/api/team', { cache: 'no-store' });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Failed to load team tournament');
        }
        const data = await res.json();
        if (!ignore) {
          setTournament(data);
          setSelectedRound(data.currentRound || 1);
        }
      } catch (e: any) {
        if (!ignore) setError(e.message || 'Failed to load');
      } finally {
        if (!ignore) setLoading(false);
      }
    })();
    return () => { ignore = true; };
  }, []);

  const standings = useMemo(
    () => (tournament ? getTeamStandings(tournament) : { winsA: 0, winsB: 0, pointsA: 0, pointsB: 0 }),
    [tournament]
  );

  const sitting = useMemo(
    () => (tournament ? getSittingOut(tournament, selectedRound) : { teamA: [], teamB: [] }),
    [tournament, selectedRound]
  );

  const playerSummaries = useMemo(() => {
    if (!tournament) return { teamA: [], teamB: [] };
    const all = tournament.players
      .map((p) => getPlayerMatchSummary(tournament, p.id))
      .sort((a, b) => b.wins - a.wins || b.points - a.points);
    return {
      teamA: all.filter((p) => p.squad === 'A'),
      teamB: all.filter((p) => p.squad === 'B'),
    };
  }, [tournament]);

  const roundMatches = useMemo(
    () => (tournament ? tournament.matches.filter((m) => m.round === selectedRound) : []),
    [tournament, selectedRound]
  );

  const getRoundStatus = useCallback((round: number) => {
    if (!tournament) return 'pending';
    const matches = tournament.matches.filter((m) => m.round === round);
    const allCompleted = matches.length > 0 && matches.every((m) => m.completed);
    if (round === tournament.currentRound && !allCompleted) return 'current';
    if (allCompleted) return 'completed';
    return 'pending';
  }, [tournament]);

  const handleScoreUpdate = async (matchId: number, scoreA: number, scoreB: number) => {
    if (!tournament) return;
    const updated = updateMatchScore(tournament, matchId, scoreA, scoreB, true);
    setTournament(updated);

    try {
      const res = await fetch(`/api/tournaments/${tournament.id}/score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId, scoreA, scoreB }),
      });
      if (res.ok) {
        const saved = await res.json();
        setTournament(saved);
      }
    } catch (e) {
      console.error('Failed to save team score', e);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <p className="text-white text-xl">Loading team tournament...</p>
      </div>
    );
  }

  if (error || !tournament) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-center text-white">
          <p className="text-xl mb-4">{error || 'Tournament not found'}</p>
          <Link href="/" className="underline text-blue-300">Back home</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <div className="max-w-6xl mx-auto px-6 py-6">
        <div className="flex items-center justify-between mb-6">
          <Link href="/" className="text-sm text-slate-300 hover:text-white">
            ← Friday Badminton
          </Link>
          <div className="text-sm text-slate-400">
            Jim's 40th Bday Tournament
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 mb-4">
          <TeamScoreBox
            label="Team A"
            wins={standings.winsA}
            points={standings.pointsA}
            accent="blue"
            isWinner={
              tournament.matches.every((m) => m.completed) &&
              (standings.winsA > standings.winsB ||
                (standings.winsA === standings.winsB && standings.pointsA > standings.pointsB))
            }
          />
          <TeamScoreBox
            label="Team B"
            wins={standings.winsB}
            points={standings.pointsB}
            accent="red"
            isWinner={
              tournament.matches.every((m) => m.completed) &&
              (standings.winsB > standings.winsA ||
                (standings.winsA === standings.winsB && standings.pointsB > standings.pointsA))
            }
          />
        </div>

        <div className="flex items-center justify-center gap-2 mb-6">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((round) => {
            const status = getRoundStatus(round);
            const isSelected = !showSummary && round === selectedRound;
            const canSelect = status !== 'pending';
            return (
              <button
                key={round}
                onClick={() => {
                  if (!canSelect) return;
                  setShowSummary(false);
                  setSelectedRound(round);
                }}
                disabled={!canSelect}
                className={`relative overflow-hidden w-10 h-10 rounded-full text-sm font-bold transition-colors ${
                  isSelected ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-950' : ''
                } ${
                  status === 'current'
                    ? 'bg-emerald-500 text-white'
                    : status === 'completed'
                      ? 'bg-slate-500 text-white'
                      : 'bg-white text-slate-900 cursor-not-allowed'
                }`}
              >
                {round}
                {status === 'pending' && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute left-1/2 top-1/2 h-[2.5px] w-[140%] -translate-x-1/2 -translate-y-1/2 rotate-[-45deg] bg-red-500"
                  />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowSummary(true)}
            className={`h-10 px-6 rounded-full text-sm font-bold transition-colors ${
              showSummary
                ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-950 bg-white text-slate-900'
                : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            Summary
          </button>
        </div>

        {showSummary ? (
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              {playerSummaries.teamA.map((player) => (
                <button
                  key={player.playerId}
                  type="button"
                  onClick={() => setSelectedPlayerId(player.playerId)}
                  className="w-full flex items-center justify-between rounded-xl border border-blue-400/30 bg-blue-500/15 px-4 py-3 text-left hover:bg-blue-500/25"
                >
                  <span className="text-xl font-bold">{player.displayName}</span>
                  <span className="text-xl font-black tabular-nums">{player.wins}-{player.losses}</span>
                </button>
              ))}
            </div>
            <div className="space-y-2">
              {playerSummaries.teamB.map((player) => (
                <button
                  key={player.playerId}
                  type="button"
                  onClick={() => setSelectedPlayerId(player.playerId)}
                  className="w-full flex items-center justify-between rounded-xl border border-rose-400/30 bg-rose-500/15 px-4 py-3 text-left hover:bg-rose-500/25"
                >
                  <span className="text-xl font-bold">{player.displayName}</span>
                  <span className="text-xl font-black tabular-nums">{player.wins}-{player.losses}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4">
              {roundMatches.map((match, index) => (
                <TeamMatchCard
                  key={match.id}
                  court={index + 1}
                  match={match}
                  tournament={tournament}
                  onScoreUpdate={handleScoreUpdate}
                  onPlayerClick={setSelectedPlayerId}
                />
              ))}
            </div>

            <div className="mt-5 flex items-center justify-between text-sm text-slate-400">
              <p className="flex items-center gap-2 flex-wrap">
                Sitting A:
                {sitting.teamA.length === 0 ? ' —' : sitting.teamA.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setSelectedPlayerId(p.id)}
                    className="text-blue-200 hover:text-white underline-offset-2 hover:underline"
                  >
                    {p.name}
                  </button>
                ))}
              </p>
              <p className="flex items-center gap-2 flex-wrap">
                Sitting B:
                {sitting.teamB.length === 0 ? ' —' : sitting.teamB.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setSelectedPlayerId(p.id)}
                    className="text-rose-200 hover:text-white underline-offset-2 hover:underline"
                  >
                    {p.name}
                  </button>
                ))}
              </p>
            </div>
          </>
        )}
      </div>

      {selectedPlayerId != null && (
        <PlayerSummaryModal
          tournament={tournament}
          playerId={selectedPlayerId}
          onClose={() => setSelectedPlayerId(null)}
        />
      )}
    </div>
  );
}

function TeamScoreBox({
  label,
  wins,
  points,
  accent,
  isWinner,
}: {
  label: string;
  wins: number;
  points: number;
  accent: 'blue' | 'red';
  isWinner: boolean;
}) {
  const box = accent === 'blue'
    ? 'bg-blue-500/15 border-blue-400/40'
    : 'bg-rose-500/15 border-rose-400/40';
  const winBox = accent === 'blue' ? 'bg-blue-500' : 'bg-rose-500';

  return (
    <div className={`relative overflow-hidden rounded-2xl border px-5 py-4 ${box} ${
      isWinner ? 'ring-2 ring-amber-300' : ''
    }`}>
      {isWinner && (
        <TrophyIcon className="pointer-events-none absolute left-3 top-1/2 h-[90%] aspect-square -translate-y-1/2 text-amber-300 drop-shadow" />
      )}
      <div className={`relative ${isWinner ? 'pl-28' : ''}`}>
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-bold tracking-tight">{label}</h2>
          <div className={`${winBox} min-w-[64px] rounded-xl px-4 py-2 text-center shadow-lg`}>
            <div className="text-[10px] uppercase tracking-widest opacity-80">Wins</div>
            <div className="text-3xl font-black leading-none">{wins}</div>
          </div>
        </div>
        <div className="mt-3 text-slate-300">
          <span className="text-xs uppercase tracking-wider mr-2">Points</span>
          <span className="text-xl font-semibold text-white">{points}</span>
        </div>
      </div>
    </div>
  );
}

function TeamMatchCard({
  court,
  match,
  tournament,
  onScoreUpdate,
  onPlayerClick,
}: {
  court: number;
  match: Match;
  tournament: Tournament;
  onScoreUpdate: (matchId: number, scoreA: number, scoreB: number) => void;
  onPlayerClick: (playerId: number) => void;
}) {
  const [scoreA, setScoreA] = useState(match.scoreA?.toString() || '');
  const [scoreB, setScoreB] = useState(match.scoreB?.toString() || '');
  const [showValidation, setShowValidation] = useState(false);

  useEffect(() => {
    setScoreA(match.scoreA?.toString() || '');
    setScoreB(match.scoreB?.toString() || '');
  }, [match.scoreA, match.scoreB]);

  const getName = (id: number) =>
    teamDisplayName(tournament.players.find((p) => p.id === id)?.name || `P${id}`);

  const isValid = useMemo(() => {
    return validateScore(parseInt(scoreA) || 0, parseInt(scoreB) || 0);
  }, [scoreA, scoreB]);

  const handleSubmit = () => {
    const a = parseInt(scoreA) || 0;
    const b = parseInt(scoreB) || 0;
    if (!validateScore(a, b)) {
      setShowValidation(true);
      setTimeout(() => setShowValidation(false), 3000);
      return;
    }
    setShowValidation(false);
    onScoreUpdate(match.id, a, b);
  };

  return (
    <div className={`h-full rounded-2xl border p-4 ${
      match.completed ? 'bg-emerald-500/10 border-emerald-400/40' : 'bg-white/5 border-white/10'
    }`}>
      <div className="text-xs uppercase tracking-widest text-slate-400 mb-3">Court {court}</div>

      <TeamRow
        players={[
          { id: match.teamA.player1, name: getName(match.teamA.player1) },
          { id: match.teamA.player2, name: getName(match.teamA.player2) },
        ]}
        onPlayerClick={onPlayerClick}
        score={
          <input
            type="number"
            value={scoreA}
            onChange={(e) => setScoreA(e.target.value)}
            min={0}
            max={21}
            inputMode="numeric"
            className="w-16 h-12 text-center text-2xl font-bold rounded-lg bg-slate-900 border border-white/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
        }
        accent="blue"
      />

      <TeamRow
        players={[
          { id: match.teamB.player1, name: getName(match.teamB.player1) },
          { id: match.teamB.player2, name: getName(match.teamB.player2) },
        ]}
        onPlayerClick={onPlayerClick}
        score={
          <input
            type="number"
            value={scoreB}
            onChange={(e) => setScoreB(e.target.value)}
            min={0}
            max={21}
            inputMode="numeric"
            className="w-16 h-12 text-center text-2xl font-bold rounded-lg bg-slate-900 border border-white/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
        }
        accent="red"
      />

      <p className={`mt-3 text-sm h-5 ${showValidation ? 'text-rose-300' : 'invisible'}`}>
        One side must be exactly 21, the other under 21.
      </p>

      <button
        onClick={handleSubmit}
        disabled={!isValid}
        className={`mt-2 w-full h-11 rounded-lg font-semibold ${
          isValid
            ? match.completed
              ? 'bg-amber-400 text-slate-950'
              : 'bg-emerald-500 text-white'
            : 'bg-white/10 text-slate-500 cursor-not-allowed'
        }`}
      >
        {match.completed ? 'Edit' : 'Submit'}
      </button>
    </div>
  );
}

function TeamRow({
  players,
  score,
  accent,
  onPlayerClick,
}: {
  players: { id: number; name: string }[];
  score: ReactNode;
  accent: 'blue' | 'red';
  onPlayerClick: (playerId: number) => void;
}) {
  const chip = accent === 'blue' ? 'bg-blue-600 hover:bg-blue-500' : 'bg-rose-600 hover:bg-rose-500';
  const row = accent === 'blue' ? 'bg-blue-500/15' : 'bg-rose-500/15';

  return (
    <div className={`flex items-center justify-between rounded-xl px-4 py-3 ${row} ${accent === 'red' ? 'mt-3' : ''}`}>
      <div className="flex gap-3 min-w-0 mr-4">
        {players.map((player) => (
          <button
            key={player.id}
            type="button"
            onClick={() => onPlayerClick(player.id)}
            className={`${chip} px-4 py-2 rounded-lg text-2xl font-bold transition-colors`}
          >
            {player.name}
          </button>
        ))}
      </div>
      {score}
    </div>
  );
}

function resultLabel(result: PlayerRoundResult): string {
  switch (result) {
    case 'W':
      return 'W';
    case 'L':
      return 'L';
    case 'sit':
      return 'Sit';
    case 'pending':
      return '—';
    default: {
      const _exhaustive: never = result;
      return _exhaustive;
    }
  }
}

function resultClass(result: PlayerRoundResult): string {
  switch (result) {
    case 'W':
      return 'text-emerald-400';
    case 'L':
      return 'text-rose-400';
    case 'sit':
      return 'text-slate-500';
    case 'pending':
      return 'text-slate-500';
    default: {
      const _exhaustive: never = result;
      return _exhaustive;
    }
  }
}

function MatchLine({ row }: { row: PlayerMatchRow }) {
  switch (row.result) {
    case 'sit':
      return <span className="text-slate-500">Sitting out</span>;
    case 'pending':
    case 'W':
    case 'L':
      return (
        <span>
          w/ {row.partner} vs {row.opponents?.[0]} / {row.opponents?.[1]}
        </span>
      );
    default: {
      const _exhaustive: never = row.result;
      return _exhaustive;
    }
  }
}

function PlayerSummaryModal({
  tournament,
  playerId,
  onClose,
}: {
  tournament: Tournament;
  playerId: number;
  onClose: () => void;
}) {
  const summary = useMemo(
    () => getPlayerMatchSummary(tournament, playerId),
    [tournament, playerId]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const accent = summary.squad === 'A' ? 'text-blue-300' : 'text-rose-300';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6" onClick={onClose}>
      <div
        className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-5">
          <div>
            <h2 className="text-3xl font-black">{summary.displayName}</h2>
            <p className={`text-sm font-semibold ${accent}`}>Team {summary.squad}</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-widest text-slate-400">Record</div>
              <div className="text-2xl font-black">{summary.wins}-{summary.losses}</div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-widest text-slate-400">Points</div>
              <div className="text-2xl font-black">{summary.points}</div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="ml-2 w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 font-bold"
            >
              ×
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {summary.rows.map((row) => (
            <div
              key={row.round}
              className="grid grid-cols-[3rem_1fr_5.5rem_2.5rem] items-center gap-3 rounded-xl bg-white/5 px-4 py-3 text-lg"
            >
              <span className="font-bold text-slate-400">R{row.round}</span>
              <MatchLine row={row} />
              <span className="text-right font-mono font-bold">
                {row.scoreFor != null && row.scoreAgainst != null
                  ? `${row.scoreFor}-${row.scoreAgainst}`
                  : '—'}
              </span>
              <span className={`text-right font-black ${resultClass(row.result)}`}>
                {resultLabel(row.result)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
