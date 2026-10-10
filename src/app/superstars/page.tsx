'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ChevronLeftIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  StarIcon,
} from '@heroicons/react/24/outline';

interface SuperstarGame {
  tournamentId: string;
  matchId: number;
  date: string;
  round: number;
  winners: string;
  losers: string;
  winnerScore: number;
  loserScore: number;
}

interface SuperstarPlayer {
  name: string;
  count: number;
  games: SuperstarGame[];
}

type SuperstarsTab = 'games' | 'leaderboard';

function SuperstarGameCard({ game }: { game: SuperstarGame }) {
  return (
    <div className="p-3 rounded-lg border bg-amber-50 border-amber-200">
      <div className="text-sm font-medium text-gray-800">
        {game.winners}
      </div>
      <div className="text-sm text-gray-600 mt-0.5">
        beat {game.losers}
      </div>
      <div className="text-xs text-gray-500 mt-1">
        Round {game.round} · {game.date} · {game.winnerScore}-{game.loserScore}
      </div>
    </div>
  );
}

function SuperstarsContent() {
  const searchParams = useSearchParams();
  const year = searchParams.get('year') || 'all';

  const [tab, setTab] = useState<SuperstarsTab>('games');
  const [games, setGames] = useState<SuperstarGame[]>([]);
  const [leaderboard, setLeaderboard] = useState<SuperstarPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;

    const fetchSuperstars = async () => {
      setLoading(true);
      setError('');
      try {
        const response = await fetch(
          `/api/analytics/superstars?year=${encodeURIComponent(year)}`
        );
        if (!response.ok) {
          throw new Error('Failed to fetch');
        }
        const data = await response.json();
        if (!ignore) {
          setGames(data.games || []);
          setLeaderboard(data.leaderboard || []);
        }
      } catch {
        if (!ignore) {
          setError('Failed to load Superstars');
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    };

    fetchSuperstars();
    return () => {
      ignore = true;
    };
  }, [year]);

  return (
    <div className="mobile-container bg-blue-600 min-h-screen safe-area-inset-top safe-area-inset-bottom">
      <div className="bg-white mx-[4%] mt-[4%] rounded-t-xl px-4 py-3 flex items-center">
        <Link href="/" className="flex items-center text-gray-600 hover:text-gray-800">
          <ChevronLeftIcon className="w-5 h-5 mr-1" />
          <StarIcon className="w-5 h-5 mr-2" />
          <span className="font-semibold">Superstars</span>
        </Link>
      </div>

      <div className="bg-white mx-[4%] mb-[4%] rounded-b-xl flex-1">
        <div className="p-4">
          <p className="text-sm text-gray-600 text-center mb-4">
            Wins that held opponents under 10 points
            {year !== 'all' ? ` · ${year}` : ''}
          </p>

          <div className="grid grid-cols-2 gap-2 mb-4">
            <button
              type="button"
              onClick={() => setTab('games')}
              className={`py-2 rounded-lg text-sm font-semibold transition-colors ${
                tab === 'games'
                  ? 'bg-amber-500 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              All Games
            </button>
            <button
              type="button"
              onClick={() => setTab('leaderboard')}
              className={`py-2 rounded-lg text-sm font-semibold transition-colors ${
                tab === 'leaderboard'
                  ? 'bg-amber-500 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              Leaderboard
            </button>
          </div>

          {loading && (
            <div className="text-center py-8 text-gray-500">Loading Superstars...</div>
          )}

          {error && (
            <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded">
              {error}
            </div>
          )}

          {!loading && !error && tab === 'games' && (
            <div>
              {games.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  No sub-10 shutouts found.
                </div>
              ) : (
                <div className="space-y-2 pb-4">
                  {games.map((game) => (
                    <SuperstarGameCard
                      key={`${game.tournamentId}-${game.matchId}`}
                      game={game}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {!loading && !error && tab === 'leaderboard' && (
            <div>
              {leaderboard.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  No superstars yet.
                </div>
              ) : (
                <div className="space-y-2 pb-4">
                  {leaderboard.map((player, index) => {
                    const isOpen = expanded === player.name;
                    return (
                      <div
                        key={player.name}
                        className="rounded-lg border border-gray-200"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpanded(isOpen ? null : player.name)
                          }
                          className="w-full flex items-center justify-between p-3 bg-white hover:bg-gray-50 text-left touch-manipulation"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="text-sm font-bold text-amber-600 w-6 shrink-0">
                              #{index + 1}
                            </span>
                            <span className="font-medium text-gray-800 truncate">
                              {player.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-sm font-bold text-gray-800">
                              {player.count}x
                            </span>
                            {isOpen ? (
                              <ChevronDownIcon className="w-4 h-4 text-gray-500" />
                            ) : (
                              <ChevronRightIcon className="w-4 h-4 text-gray-500" />
                            )}
                          </div>
                        </button>
                        {isOpen && (
                          <div className="border-t border-gray-100 p-2 space-y-2 bg-gray-50">
                            {player.games.map((game) => (
                              <SuperstarGameCard
                                key={`${player.name}-${game.tournamentId}-${game.matchId}`}
                                game={game}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SuperstarsPage() {
  return (
    <Suspense
      fallback={
        <div className="mobile-container bg-blue-600 min-h-screen flex items-center justify-center">
          <div className="text-white text-xl">Loading...</div>
        </div>
      }
    >
      <SuperstarsContent />
    </Suspense>
  );
}
