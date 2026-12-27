'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Match, Tournament, validateScore } from '@/lib/gameLogic';
import { teamDisplayName } from '@/lib/teamTournament';

export function parseScoreInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  return Number(trimmed);
}

export interface TeamMatchCardProps {
  court: number;
  match: Match;
  tournament: Tournament;
  compact?: boolean;
  onScoreUpdate: (matchId: number, scoreA: number, scoreB: number) => void;
  onPlayerClick: (playerId: number) => void;
}

export default function TeamMatchCard({
  court,
  match,
  tournament,
  compact = false,
  onScoreUpdate,
  onPlayerClick,
}: TeamMatchCardProps) {
  const [scoreA, setScoreA] = useState(match.scoreA?.toString() || '');
  const [scoreB, setScoreB] = useState(match.scoreB?.toString() || '');
  const [isEditing, setIsEditing] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [showValidation, setShowValidation] = useState(false);
  const scoreAInputRef = useRef<HTMLInputElement | null>(null);
  const validationTimerRef = useRef<number | null>(null);
  const savedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (validationTimerRef.current != null) window.clearTimeout(validationTimerRef.current);
      if (savedTimerRef.current != null) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isEditing) {
      setScoreA(match.scoreA?.toString() || '');
      setScoreB(match.scoreB?.toString() || '');
    }
  }, [match.id, match.scoreA, match.scoreB, isEditing]);

  const getName = (id: number) =>
    teamDisplayName(
      tournament.players.find((p) => p.id === id)?.name || `P${id}`,
      tournament.id
    );

  const parsedScores = useMemo(() => {
    const a = parseScoreInput(scoreA);
    const b = parseScoreInput(scoreB);
    return { a, b };
  }, [scoreA, scoreB]);

  const isValid = useMemo(() => {
    if (parsedScores.a == null || parsedScores.b == null) return false;
    return validateScore(parsedScores.a, parsedScores.b);
  }, [parsedScores]);

  useEffect(() => {
    if (isValid && showValidation) {
      setShowValidation(false);
    }
  }, [isValid, showValidation]);

  const triggerValidation = () => {
    setShowValidation(true);
    if (validationTimerRef.current != null) {
      window.clearTimeout(validationTimerRef.current);
    }
    validationTimerRef.current = window.setTimeout(() => {
      setShowValidation(false);
    }, 3000);
  };

  const handleStartEdit = () => {
    setScoreA(match.scoreA?.toString() || '');
    setScoreB(match.scoreB?.toString() || '');
    setShowValidation(false);
    setJustSaved(false);
    setIsEditing(true);
    window.requestAnimationFrame(() => {
      scoreAInputRef.current?.focus();
      scoreAInputRef.current?.select();
    });
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setScoreA(match.scoreA?.toString() || '');
    setScoreB(match.scoreB?.toString() || '');
    setShowValidation(false);
  };

  const handleSubmit = () => {
    if (
      parsedScores.a == null ||
      parsedScores.b == null ||
      !validateScore(parsedScores.a, parsedScores.b)
    ) {
      triggerValidation();
      return;
    }
    const wasEditing = isEditing || match.completed;
    setShowValidation(false);
    setIsEditing(false);
    onScoreUpdate(match.id, parsedScores.a, parsedScores.b);

    if (wasEditing) {
      setJustSaved(true);
      if (savedTimerRef.current != null) {
        window.clearTimeout(savedTimerRef.current);
      }
      savedTimerRef.current = window.setTimeout(() => {
        setJustSaved(false);
      }, 2000);
    }
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    } else if (e.key === 'Escape' && isEditing) {
      e.preventDefault();
      handleCancelEdit();
    }
  };

  const showInputs = !match.completed || isEditing;
  const inputSizeClass = compact
    ? 'w-14 h-11 md:w-12 md:h-10 lg:w-14 lg:h-11 text-xl'
    : 'w-14 h-11 sm:w-16 sm:h-12 text-xl sm:text-2xl';

  return (
    <div
      className={`flex flex-col h-full rounded-2xl border p-3 sm:p-3.5 transition-colors ${
        isEditing
          ? 'bg-amber-500/10 border-amber-400/50 ring-1 ring-amber-400/30'
          : match.completed
            ? 'bg-emerald-500/10 border-emerald-400/40'
            : 'bg-white/5 border-white/10'
      }`}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="text-xs uppercase tracking-widest text-slate-400 font-semibold">
          Court {court}
        </div>
        {isEditing ? (
          <span className="text-xs font-semibold text-amber-300">Editing score</span>
        ) : match.completed ? (
          <span className="text-xs font-semibold text-emerald-300">
            {justSaved ? '✓ Saved' : '✓ Completed'}
          </span>
        ) : null}
      </div>

      <TeamRow
        players={[
          { id: match.teamA.player1, name: getName(match.teamA.player1) },
          { id: match.teamA.player2, name: getName(match.teamA.player2) },
        ]}
        compact={compact}
        onPlayerClick={onPlayerClick}
        score={
          showInputs ? (
            <input
              ref={scoreAInputRef}
              type="number"
              aria-label={`Court ${court} Team A score`}
              value={scoreA}
              onChange={(e) => setScoreA(e.target.value)}
              onKeyDown={handleInputKeyDown}
              min={0}
              max={21}
              inputMode="numeric"
              className={`${inputSizeClass} shrink-0 text-center font-bold rounded-lg bg-slate-900 border ${
                isEditing
                  ? 'border-amber-400/60 focus:border-amber-300'
                  : 'border-white/20 focus:border-blue-400'
              } focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`}
            />
          ) : (
            <div
              aria-label={`Court ${court} Team A score`}
              className={`${inputSizeClass} shrink-0 flex items-center justify-center font-bold rounded-lg tabular-nums ${
                match.scoreA === 21
                  ? 'bg-slate-900/70 border border-emerald-400/40 text-white'
                  : 'bg-slate-900/45 border border-white/10 text-slate-300'
              }`}
            >
              {match.scoreA ?? '—'}
            </div>
          )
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
          showInputs ? (
            <input
              type="number"
              aria-label={`Court ${court} Team B score`}
              value={scoreB}
              onChange={(e) => setScoreB(e.target.value)}
              onKeyDown={handleInputKeyDown}
              min={0}
              max={21}
              inputMode="numeric"
              className={`${inputSizeClass} shrink-0 text-center font-bold rounded-lg bg-slate-900 border ${
                isEditing
                  ? 'border-amber-400/60 focus:border-amber-300'
                  : 'border-white/20 focus:border-rose-400'
              } focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`}
            />
          ) : (
            <div
              aria-label={`Court ${court} Team B score`}
              className={`${inputSizeClass} shrink-0 flex items-center justify-center font-bold rounded-lg tabular-nums ${
                match.scoreB === 21
                  ? 'bg-slate-900/70 border border-emerald-400/40 text-white'
                  : 'bg-slate-900/45 border border-white/10 text-slate-300'
              }`}
            >
              {match.scoreB ?? '—'}
            </div>
          )
        }
        accent="red"
      />

      {showValidation && (
        <p role="alert" className="mt-2 text-xs text-rose-300">
          One side must be 21, the other 0–20.
        </p>
      )}

      <div className="mt-auto pt-2.5">
        {match.completed && !isEditing ? (
          <button
            type="button"
            onClick={handleStartEdit}
            className="w-full h-10 rounded-lg text-sm sm:text-base font-semibold bg-amber-400/15 text-amber-200 border border-amber-400/35 hover:bg-amber-400/25 transition-colors"
          >
            Edit Score
          </button>
        ) : isEditing ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleCancelEdit}
              className="h-10 rounded-lg text-sm sm:text-base font-semibold bg-white/10 text-slate-200 hover:bg-white/20 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              aria-disabled={!isValid}
              className={`h-10 rounded-lg text-sm sm:text-base font-semibold transition-colors ${
                isValid
                  ? 'bg-emerald-500 text-white hover:bg-emerald-400'
                  : 'bg-white/10 text-slate-500'
              }`}
            >
              Save
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            aria-disabled={!isValid}
            className={`w-full h-10 rounded-lg text-sm sm:text-base font-semibold transition-colors ${
              isValid
                ? 'bg-emerald-500 text-white hover:bg-emerald-400'
                : 'bg-white/10 text-slate-500'
            }`}
          >
            Submit
          </button>
        )}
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
