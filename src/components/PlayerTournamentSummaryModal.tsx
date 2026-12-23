'use client';

import React, { useEffect } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { StarIcon, TrophyIcon } from '@heroicons/react/24/solid';
import {
  PlayerTournamentSummary,
  formatPlacementLabel,
} from '../lib/playerTournamentSummary';

interface PlayerTournamentSummaryModalProps {
  summary: PlayerTournamentSummary;
  formattedDate: string;
  onClose: () => void;
}

export default function PlayerTournamentSummaryModal({
  summary,
  formattedDate,
  onClose,
}: PlayerTournamentSummaryModalProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const headerTheme =
    summary.rank === 1
      ? 'bg-yellow-50 border-yellow-200'
      : summary.rank === 2
        ? 'bg-gray-100 border-gray-200'
        : summary.rank === 3
          ? 'bg-orange-50 border-orange-200'
          : 'bg-blue-50 border-blue-100';

  const badgeTheme =
    summary.rank === 1
      ? 'bg-yellow-200/80 text-yellow-900'
      : summary.rank === 2
        ? 'bg-gray-200 text-gray-800'
        : summary.rank === 3
          ? 'bg-orange-200/80 text-orange-900'
          : 'bg-blue-100 text-blue-800';

  const trophyColor =
    summary.rank === 1
      ? 'text-yellow-500'
      : summary.rank === 2
        ? 'text-gray-400'
        : summary.rank === 3
          ? 'text-amber-600'
          : null;

  const isUndefeated = summary.matchesPlayed > 0 && summary.losses === 0;
  const hasHighlights =
    isUndefeated ||
    summary.bestWin !== null ||
    summary.worstLoss !== null ||
    summary.superstarWins > 0;

  const fmtSigned = (value: number) => (value > 0 ? `+${value}` : `${value}`);

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-tournament-summary-title"
    >
      <div
        className="bg-white rounded-xl max-w-md w-full max-h-[85vh] flex flex-col overflow-hidden shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div className={`p-4 border-b ${headerTheme}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center flex-wrap gap-2">
                {trophyColor && (
                  <TrophyIcon className={`w-5 h-5 shrink-0 ${trophyColor}`} />
                )}
                <h3
                  id="player-tournament-summary-title"
                  className="text-lg font-bold text-gray-900 truncate"
                >
                  {summary.playerName}
                </h3>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeTheme}`}
                >
                  {formatPlacementLabel(summary.rank, summary.isTied)}
                </span>
              </div>
              <p className="text-xs text-gray-600 mt-1">
                {formattedDate} · {summary.fieldSize} players
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close player summary"
              className="w-8 h-8 rounded-full flex items-center justify-center text-gray-500 hover:text-gray-800 hover:bg-black/5 transition-colors shrink-0"
            >
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 overflow-y-auto space-y-4">
          {/* Stat Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-center">
              <div
                className={`text-xl font-bold tabular-nums ${
                  summary.wins > summary.losses
                    ? 'text-green-600'
                    : summary.losses > summary.wins
                      ? 'text-red-600'
                      : 'text-gray-800'
                }`}
              >
                {summary.wins}W – {summary.losses}L
              </div>
              <div className="text-xs text-gray-500 mt-0.5">
                {summary.winPercentage}% win rate
              </div>
            </div>

            <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-center">
              <div className="text-xl font-bold tabular-nums text-gray-900">
                {fmtSigned(summary.diffFromMax)}
              </div>
              <div className="text-xs text-gray-500 mt-0.5">
                {summary.pointsFor}/{summary.maxPoints} pts ({summary.avgPointsFor}/rd)
              </div>
            </div>

            {summary.pointDifferential !== null && (
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-center">
                <div
                  className={`text-xl font-bold tabular-nums ${
                    summary.pointDifferential > 0
                      ? 'text-green-600'
                      : summary.pointDifferential < 0
                        ? 'text-red-600'
                        : 'text-gray-800'
                  }`}
                >
                  {fmtSigned(summary.pointDifferential)}
                </div>
                <div className="text-xs text-gray-500 mt-0.5">
                  Net diff ({summary.avgMargin !== null ? fmtSigned(summary.avgMargin) : '0'}/gm)
                </div>
              </div>
            )}

            {summary.pointsAgainst !== null && (
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-center">
                <div className="text-xl font-bold tabular-nums text-gray-800">
                  {summary.pointsAgainst}
                </div>
                <div className="text-xs text-gray-500 mt-0.5">
                  Pts allowed ({summary.avgPointsAgainst}/rd)
                </div>
              </div>
            )}
          </div>

          {/* Highlights */}
          {hasHighlights && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2.5 text-xs text-gray-700 space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                Highlights
              </div>
              {isUndefeated && (
                <div>
                  <span className="font-semibold text-yellow-700">Undefeated Night:</span>{' '}
                  Swept all {summary.wins} rounds!
                </div>
              )}
              {summary.bestWin && (
                <div>
                  <span className="font-semibold text-green-700">Best Win:</span>{' '}
                  R{summary.bestWin.round}
                  {summary.bestWin.partnerName ? ` w/ ${summary.bestWin.partnerName}` : ''} ·{' '}
                  {summary.bestWin.playerScore}–{summary.bestWin.opponentScore} (
                  {summary.bestWin.margin !== null ? fmtSigned(summary.bestWin.margin) : ''})
                </div>
              )}
              {summary.worstLoss && (
                <div>
                  <span className="font-semibold text-red-700">
                    {summary.losses === 1 ? 'Only Loss' : 'Biggest Deficit'}:
                  </span>{' '}
                  R{summary.worstLoss.round}
                  {summary.worstLoss.partnerName ? ` w/ ${summary.worstLoss.partnerName}` : ''} ·{' '}
                  {summary.worstLoss.playerScore}–{summary.worstLoss.opponentScore} (
                  {summary.worstLoss.margin})
                </div>
              )}
              {summary.superstarWins > 0 && (
                <div className="flex items-center gap-1">
                  <StarIcon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>
                    <span className="font-semibold text-amber-700">
                      Superstar {summary.superstarWins === 1 ? 'Win' : 'Wins'}:
                    </span>{' '}
                    Held opponents under 10 pts {summary.superstarWins}×
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Round-by-Round Match Breakdown */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-semibold text-gray-800">Round-by-Round</h4>
              <span className="text-xs text-gray-500">
                {summary.matchesPlayed}/{summary.totalRounds} completed
              </span>
            </div>

            <div className="space-y-2">
              {summary.rounds.map((round) => {
                const cardStyle =
                  round.outcome === 'win'
                    ? 'bg-green-50 border-green-200'
                    : round.outcome === 'loss'
                      ? 'bg-red-50 border-red-200'
                      : 'bg-gray-50 border-gray-200';

                return (
                  <div
                    key={round.matchId ?? `round-${round.round}`}
                    className={`rounded-lg border px-3 py-2.5 flex items-center justify-between gap-2 ${cardStyle}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center text-sm">
                        <span className="inline-flex items-center justify-center rounded bg-white/80 border border-black/10 px-1.5 py-0.5 text-[11px] font-bold text-gray-700 mr-2 shrink-0">
                          R{round.round}
                        </span>
                        {round.partnerName ? (
                          <span className="truncate text-gray-700">
                            w/{' '}
                            <span className="font-semibold text-gray-900">
                              {round.partnerName}
                            </span>
                          </span>
                        ) : (
                          <span className="font-semibold text-gray-800">
                            Round {round.round}
                          </span>
                        )}
                        {round.isSuperstar && (
                          <StarIcon
                            className="w-3.5 h-3.5 text-amber-500 ml-1 shrink-0"
                            title="Superstar (<10 pts allowed)"
                          />
                        )}
                      </div>
                      {round.opponentNames && (
                        <div className="text-xs text-gray-600 mt-0.5 truncate">
                          vs {round.opponentNames[0]} &amp; {round.opponentNames[1]}
                        </div>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold tabular-nums text-gray-900">
                        {round.playerScore !== null
                          ? round.opponentScore !== null
                            ? `${round.playerScore}–${round.opponentScore}`
                            : `${round.playerScore} pts`
                          : '—'}
                      </div>
                      {round.outcome === 'win' && (
                        <div className="text-[11px] font-bold text-green-700 tabular-nums">
                          WIN{round.margin !== null ? ` (+${round.margin})` : ''}
                        </div>
                      )}
                      {round.outcome === 'loss' && (
                        <div className="text-[11px] font-bold text-red-600 tabular-nums">
                          LOSS{round.margin !== null ? ` (${round.margin})` : ''}
                        </div>
                      )}
                      {round.outcome === 'pending' && (
                        <div className="text-[11px] text-gray-400">Pending</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
