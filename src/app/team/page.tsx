'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TrophyIcon } from '@heroicons/react/24/solid';
import { Match, Tournament, updateMatchScore, validateScore } from '@/lib/gameLogic';
import {
  CURRENT_TEAM_EVENT_ID,
  getPlayerMatchSummary,
  getSittingOut,
  getTeamEventConfig,
  getTeamEventTitle,
  getTeamRoundNote,
  getTeamStandings,
  getTotalTeamRounds,
  teamDisplayName,
  type PlayerMatchRow,
  type PlayerRoundResult,
  type TeamEventSummary,
} from '@/lib/teamTournament';

type TeamApiResponse = Tournament & {
  title?: string;
  events?: TeamEventSummary[];
};

export default function TeamPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [events, setEvents] = useState<TeamEventSummary[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>(CURRENT_TEAM_EVENT_ID);
  const [loading, setLoading] = useState(true);
  const [switchingEvent, setSwitchingEvent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedRound, setSelectedRound] = useState(1);
  const [showSummary, setShowSummary] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(null);
  const pendingSavesRef = useRef(0);

  const fetchEvent = useCallback(
    async (eventId: string, mode: 'initial' | 'switch' | 'poll') => {
      if (mode === 'poll' && pendingSavesRef.current > 0) return;
      if (mode === 'initial') setLoading(true);
      if (mode === 'switch') setSwitchingEvent(true);

      try {
        const query = eventId ? `?id=${encodeURIComponent(eventId)}` : '';
        const res = await fetch(`/api/team${query}`, { cache: 'no-store' });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Failed to load team tournament');
        }
        const data: TeamApiResponse = await res.json();
        if (mode === 'poll' && pendingSavesRef.current > 0) return;

        setTournament(data);
        if (Array.isArray(data.events)) {
          setEvents(data.events);
        }
        if (mode !== 'poll') {
          setSelectedRound(data.currentRound || 1);
          setError(null);
        }
      } catch (e: any) {
        if (mode !== 'poll') {
          setError(e.message || 'Failed to load');
        }
      } finally {
        if (mode === 'initial') setLoading(false);
        if (mode === 'switch') setSwitchingEvent(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchEvent(CURRENT_TEAM_EVENT_ID, 'initial');
  }, [fetchEvent]);

  // Keep phones and iPads in sync during active play
  useEffect(() => {
    if (!tournament || tournament.isFinalized) return;

    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') {
        fetchEvent(selectedEventId, 'poll');
      }
    };

    const interval = window.setInterval(refreshIfVisible, 12000);
    document.addEventListener('visibilitychange', refreshIfVisible);
    window.addEventListener('focus', refreshIfVisible);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshIfVisible);
      window.removeEventListener('focus', refreshIfVisible);
    };
  }, [tournament?.id, tournament?.isFinalized, selectedEventId, fetchEvent]);

  const handleEventChange = (nextEventId: string) => {
    if (nextEventId === selectedEventId) return;
    setSelectedEventId(nextEventId);
    setSelectedPlayerId(null);
    setShowSummary(false);
    fetchEvent(nextEventId, 'switch');
  };

  const totalRounds = useMemo(
    () => (tournament ? getTotalTeamRounds(tournament) : 9),
    [tournament]
  );

  const standings = useMemo(
    () =>
      tournament
        ? getTeamStandings(tournament)
        : { winsA: 0, winsB: 0, pointsA: 0, pointsB: 0 },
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

  const roundNote = useMemo(
    () => (tournament ? getTeamRoundNote(tournament, selectedRound) : null),
    [tournament, selectedRound]
  );

  const getRoundStatus = useCallback(
    (round: number) => {
      if (!tournament) return 'pending';
      const matches = tournament.matches.filter((m) => m.round === round);
      const allCompleted = matches.length > 0 && matches.every((m) => m.completed);
      if (round === tournament.currentRound && !allCompleted) return 'current';
      if (allCompleted) return 'completed';
      return 'pending';
    },
    [tournament]
  );

  const handleScoreUpdate = async (matchId: number, scoreA: number, scoreB: number) => {
    if (!tournament) return;
    const optimistic = updateMatchScore(
      {
        ...tournament,
        players: tournament.players.map((p) => ({ ...p, scores: [...p.scores] })),
        matches: tournament.matches.map((m) => ({ ...m })),
      },
      matchId,
      scoreA,
      scoreB,
      true
    );
    setTournament(optimistic);

    pendingSavesRef.current += 1;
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
    } finally {
      pendingSavesRef.current = Math.max(0, pendingSavesRef.current - 1);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center px-4">
        <p className="text-white text-lg sm:text-xl">Loading team tournament...</p>
      </div>
    );
  }

  if (error || !tournament) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center px-4">
        <div className="text-center text-white">
          <p className="text-lg sm:text-xl mb-4">{error || 'Tournament not found'}</p>
          <Link href="/" className="underline text-blue-300">
            Back home
          </Link>
        </div>
      </div>
    );
  }

  const eventConfig = getTeamEventConfig(tournament.id);
  const useThreeColumns = eventConfig.courts >= 5;
  const eventTitle = getTeamEventTitle(tournament.id, tournament.date);
  const allMatchesComplete =
    tournament.matches.length > 0 && tournament.matches.every((m) => m.completed);
  const liveRoundReady =
    !showSummary &&
    !allMatchesComplete &&
    selectedRound !== tournament.currentRound &&
    getRoundStatus(tournament.currentRound) === 'current';

  return (
    <div className="min-h-screen bg-slate-950 text-white safe-area-inset-top safe-area-inset-bottom">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 lg:px-6 py-3 sm:py-4">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
          <Link
            href="/"
            className="text-xs sm:text-sm font-medium text-slate-300 hover:text-white shrink-0 py-1"
          >
            ← Friday Badminton
          </Link>

          <div className="flex items-center gap-2 min-w-0">
            {switchingEvent && (
              <span className="text-xs text-slate-400 hidden sm:inline">Loading...</span>
            )}
            {events.length > 1 ? (
              <select
                aria-label="Select team tournament event"
                value={selectedEventId}
                onChange={(e) => handleEventChange(e.target.value)}
                disabled={switchingEvent}
                className="max-w-[205px] sm:max-w-xs truncate rounded-lg border border-white/15 bg-slate-900 px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-400"
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
            ) : (
              <div className="text-xs sm:text-sm font-medium text-slate-400 truncate">
                {eventTitle}
              </div>
            )}
          </div>
        </div>

        {/* Team Standings */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 mb-3.5 sm:mb-4">
          <TeamScoreBox
            label="Team A"
            wins={standings.winsA}
            points={standings.pointsA}
            accent="blue"
            isWinner={
              allMatchesComplete &&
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
              allMatchesComplete &&
              (standings.winsB > standings.winsA ||
                (standings.winsA === standings.winsB && standings.pointsB > standings.pointsA))
            }
          />
        </div>

        {/* Round Selector + Summary Toggle */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-2 mb-3.5 sm:mb-4">
          <div className="flex flex-wrap items-center justify-center gap-1 min-[400px]:gap-1.5 sm:gap-2">
            {Array.from({ length: totalRounds }, (_, i) => i + 1).map((round) => {
              const status = getRoundStatus(round);
              const isSelected = !showSummary && round === selectedRound;
              const canSelect = status !== 'pending';
              return (
                <button
                  key={round}
                  type="button"
                  onClick={() => {
                    if (!canSelect) return;
                    setShowSummary(false);
                    setSelectedRound(round);
                  }}
                  disabled={!canSelect}
                  aria-label={`Round ${round}`}
                  className={`relative overflow-hidden w-8 h-8 min-[400px]:w-9 min-[400px]:h-9 sm:w-10 sm:h-10 rounded-full text-xs sm:text-sm font-bold transition-colors ${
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
                      className="pointer-events-none absolute left-1/2 top-1/2 h-[2px] sm:h-[2.5px] w-[140%] -translate-x-1/2 -translate-y-1/2 rotate-[-45deg] bg-red-500"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowSummary((prev) => !prev)}
            className={`h-8 min-[400px]:h-9 sm:h-10 px-5 sm:px-6 rounded-full text-xs sm:text-sm font-bold transition-colors ${
              showSummary
                ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-950 bg-white text-slate-900'
                : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            Summary
          </button>
        </div>

        {/* Prompt to jump to newly unlocked round */}
        {liveRoundReady && (
          <div className="mb-3 flex justify-center">
            <button
              type="button"
              onClick={() => setSelectedRound(tournament.currentRound)}
              className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-4 py-1.5 text-xs sm:text-sm font-semibold text-emerald-200 hover:bg-emerald-500/30 transition-colors"
            >
              Round {tournament.currentRound} is ready →
            </button>
          </div>
        )}

        {showSummary ? (
          <div className="grid grid-cols-2 gap-2 sm:gap-4">
            <div className="space-y-1.5 sm:space-y-2">
              {playerSummaries.teamA.map((player) => (
                <button
                  key={player.playerId}
                  type="button"
                  onClick={() => setSelectedPlayerId(player.playerId)}
                  className="w-full flex items-center justify-between gap-1.5 rounded-xl border border-blue-400/30 bg-blue-500/15 px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-blue-500/25 transition-colors"
                >
                  <span className="text-sm sm:text-lg lg:text-xl font-bold truncate">
                    {player.displayName}
                  </span>
                  <span className="text-sm sm:text-lg lg:text-xl font-black tabular-nums shrink-0">
                    {player.wins}-{player.losses}
                  </span>
                </button>
              ))}
            </div>
            <div className="space-y-1.5 sm:space-y-2">
              {playerSummaries.teamB.map((player) => (
                <button
                  key={player.playerId}
                  type="button"
                  onClick={() => setSelectedPlayerId(player.playerId)}
                  className="w-full flex items-center justify-between gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/15 px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-rose-500/25 transition-colors"
                >
                  <span className="text-sm sm:text-lg lg:text-xl font-bold truncate">
                    {player.displayName}
                  </span>
                  <span className="text-sm sm:text-lg lg:text-xl font-black tabular-nums shrink-0">
                    {player.wins}-{player.losses}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {roundNote && (
              <div className="mb-3 sm:mb-4 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2 text-center text-xs sm:text-sm font-medium text-amber-200">
                {roundNote}
              </div>
            )}

            <div
              className={`grid grid-cols-1 ${
                useThreeColumns ? 'md:grid-cols-3' : 'md:grid-cols-2'
              } gap-3`}
            >
              {roundMatches.map((match, index) => (
                <TeamMatchCard
                  key={`${tournament.id}-${match.id}`}
                  court={index + 1}
                  match={match}
                  tournament={tournament}
                  compact={useThreeColumns}
                  onScoreUpdate={handleScoreUpdate}
                  onPlayerClick={setSelectedPlayerId}
                />
              ))}
            </div>

            <div className="mt-3.5 sm:mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-4 text-xs sm:text-sm text-slate-400">
              <div className="rounded-xl border border-blue-400/20 bg-blue-500/5 px-3.5 py-2.5 flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold text-slate-300 mr-0.5">Sitting A:</span>
                {sitting.teamA.length === 0
                  ? '—'
                  : sitting.teamA.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPlayerId(p.id)}
                        className="rounded-md bg-blue-500/15 px-2 py-0.5 font-medium text-blue-200 hover:bg-blue-500/30 hover:text-white transition-colors"
                      >
                        {p.name}
                      </button>
                    ))}
              </div>
              <div className="rounded-xl border border-rose-400/20 bg-rose-500/5 px-3.5 py-2.5 flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold text-slate-300 mr-0.5">Sitting B:</span>
                {sitting.teamB.length === 0
                  ? '—'
                  : sitting.teamB.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPlayerId(p.id)}
                        className="rounded-md bg-rose-500/15 px-2 py-0.5 font-medium text-rose-200 hover:bg-rose-500/30 hover:text-white transition-colors"
                      >
                        {p.name}
                      </button>
                    ))}
              </div>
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
  const box =
    accent === 'blue'
      ? 'bg-blue-500/15 border-blue-400/40'
      : 'bg-rose-500/15 border-rose-400/40';
  const winBox = accent === 'blue' ? 'bg-blue-500' : 'bg-rose-500';

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border px-3.5 py-2.5 sm:px-5 sm:py-3.5 ${box} ${
        isWinner ? 'ring-2 ring-amber-300' : ''
      }`}
    >
      {isWinner && (
        <TrophyIcon className="hidden sm:block pointer-events-none absolute left-3 top-1/2 h-[85%] aspect-square -translate-y-1/2 text-amber-300 drop-shadow" />
      )}
      <div className={`relative ${isWinner ? 'sm:pl-24 md:pl-28' : ''}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {isWinner && (
              <TrophyIcon className="sm:hidden w-5 h-5 text-amber-300 shrink-0 drop-shadow" />
            )}
            <h2 className="text-lg sm:text-2xl font-bold tracking-tight truncate">{label}</h2>
          </div>
          <div
            className={`${winBox} min-w-[52px] sm:min-w-[64px] rounded-xl px-2.5 py-1.5 sm:px-4 sm:py-1.5 text-center shadow-lg shrink-0`}
          >
            <div className="text-[9px] sm:text-[10px] uppercase tracking-widest opacity-80">
              Wins
            </div>
            <div className="text-2xl sm:text-3xl font-black leading-none tabular-nums">
              {wins}
            </div>
          </div>
        </div>
        <div className="mt-1.5 sm:mt-2 text-slate-300 flex items-baseline justify-between sm:justify-start">
          <span className="text-[11px] sm:text-xs uppercase tracking-wider sm:mr-2">Points</span>
          <span className="text-base sm:text-xl font-semibold text-white tabular-nums">
            {points}
          </span>
        </div>
      </div>
    </div>
  );
}

function TeamMatchCard({
  court,
  match,
  tournament,
  compact = false,
  onScoreUpdate,
  onPlayerClick,
}: {
  court: number;
  match: Match;
  tournament: Tournament;
  compact?: boolean;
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
    teamDisplayName(
      tournament.players.find((p) => p.id === id)?.name || `P${id}`,
      tournament.id
    );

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

  const inputSizeClass = compact
    ? 'w-14 h-11 md:w-12 md:h-10 lg:w-14 lg:h-11 text-xl'
    : 'w-14 h-11 sm:w-16 sm:h-12 text-xl sm:text-2xl';

  return (
    <div
      className={`flex flex-col h-full rounded-2xl border p-3 sm:p-3.5 ${
        match.completed
          ? 'bg-emerald-500/10 border-emerald-400/40'
          : 'bg-white/5 border-white/10'
      }`}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="text-xs uppercase tracking-widest text-slate-400 font-semibold">
          Court {court}
        </div>
        {match.completed && (
          <span className="text-xs font-semibold text-emerald-300">✓ Completed</span>
        )}
      </div>

      <TeamRow
        players={[
          { id: match.teamA.player1, name: getName(match.teamA.player1) },
          { id: match.teamA.player2, name: getName(match.teamA.player2) },
        ]}
        compact={compact}
        onPlayerClick={onPlayerClick}
        score={
          <input
            type="number"
            aria-label={`Court ${court} Team A score`}
            value={scoreA}
            onChange={(e) => setScoreA(e.target.value)}
            min={0}
            max={21}
            inputMode="numeric"
            className={`${inputSizeClass} shrink-0 text-center font-bold rounded-lg bg-slate-900 border border-white/20 focus:outline-none focus:border-blue-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`}
          />
        }
        accent="blue"
      />

      <TeamRow
        players={[
          { id: match.teamB.player1, name: getName(match.teamB.player1) },
          { id: match.teamB.player2, name: getName(match.teamB.player2) },
        ]}
        compact={compact}
        onPlayerClick={onPlayerClick}
        score={
          <input
            type="number"
            aria-label={`Court ${court} Team B score`}
            value={scoreB}
            onChange={(e) => setScoreB(e.target.value)}
            min={0}
            max={21}
            inputMode="numeric"
            className={`${inputSizeClass} shrink-0 text-center font-bold rounded-lg bg-slate-900 border border-white/20 focus:outline-none focus:border-rose-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`}
          />
        }
        accent="red"
      />

      {showValidation && (
        <p className="mt-2 text-xs text-rose-300">
          One side must be exactly 21, the other under 21.
        </p>
      )}

      <div className="mt-auto pt-2.5">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!isValid}
          className={`w-full h-10 rounded-lg text-sm sm:text-base font-semibold transition-colors ${
            isValid
              ? match.completed
                ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                : 'bg-emerald-500 text-white hover:bg-emerald-400'
              : 'bg-white/10 text-slate-500 cursor-not-allowed'
          }`}
        >
          {match.completed ? 'Edit' : 'Submit'}
        </button>
      </div>
    </div>
  );
}

function TeamRow({
  players,
  score,
  accent,
  compact = false,
  onPlayerClick,
}: {
  players: { id: number; name: string }[];
  score: ReactNode;
  accent: 'blue' | 'red';
  compact?: boolean;
  onPlayerClick: (playerId: number) => void;
}) {
  const chip =
    accent === 'blue' ? 'bg-blue-600 hover:bg-blue-500' : 'bg-rose-600 hover:bg-rose-500';
  const row = accent === 'blue' ? 'bg-blue-500/15' : 'bg-rose-500/15';
  const pillClass = compact
    ? 'px-2.5 py-1.5 xl:px-3 rounded-lg text-sm min-[390px]:text-base md:text-sm lg:text-base xl:text-lg font-bold leading-snug'
    : 'px-2.5 py-1.5 sm:px-3.5 sm:py-2 lg:px-4 lg:py-2 rounded-lg text-sm sm:text-base lg:text-xl font-bold leading-snug';

  return (
    <div
      className={`flex items-center justify-between rounded-xl px-2.5 py-2 sm:px-3 sm:py-2.5 ${row} ${
        accent === 'red' ? 'mt-2' : ''
      }`}
    >
      <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0 mr-2">
        {players.map((player) => (
          <button
            key={player.id}
            type="button"
            onClick={() => onPlayerClick(player.id)}
            className={`${chip} ${pillClass} transition-colors`}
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
        <span className="leading-snug">
          w/ <span className="font-semibold text-white">{row.partner}</span>{' '}
          <span className="text-slate-400">vs</span> {row.opponents?.[0]} / {row.opponents?.[1]}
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
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] sm:max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-white/10 bg-slate-900 p-4 pb-6 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 mb-4 sm:mb-5">
          <div className="min-w-0">
            <h2 className="text-2xl sm:text-3xl font-black truncate">{summary.displayName}</h2>
            <p className={`text-xs sm:text-sm font-semibold ${accent}`}>Team {summary.squad}</p>
          </div>
          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-widest text-slate-400">Record</div>
              <div className="text-xl sm:text-2xl font-black tabular-nums">
                {summary.wins}-{summary.losses}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-widest text-slate-400">Points</div>
              <div className="text-xl sm:text-2xl font-black tabular-nums">{summary.points}</div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close player summary"
              className="ml-1 w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 font-bold text-lg"
            >
              ×
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {summary.rows.map((row) => (
            <div
              key={row.round}
              className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto_2rem] sm:grid-cols-[3rem_minmax(0,1fr)_5.5rem_2.5rem] items-center gap-2 sm:gap-3 rounded-xl bg-white/5 px-3 py-2.5 sm:px-4 sm:py-3 text-xs sm:text-base md:text-lg"
            >
              <span className="font-bold text-slate-400">R{row.round}</span>
              <MatchLine row={row} />
              <span className="text-right font-mono font-bold tabular-nums">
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
