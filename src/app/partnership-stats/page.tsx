'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ChevronLeftIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  UserGroupIcon,
  StarIcon,
} from '@heroicons/react/24/outline';

interface PartnershipStats {
  totalGames: number;
  wins: number;
  losses: number;
  winPercentage: number;
  avgMarginVictory: number;
}

interface PartnershipMatch {
  tournamentId: string;
  date: string;
  round: number;
  partnerScore: number;
  opponentScore: number;
  opponents: string;
  won: boolean;
}

interface PartnershipData {
  exists: boolean;
  message?: string;
  player1?: string;
  player2?: string;
  stats?: PartnershipStats;
  matches?: PartnershipMatch[];
}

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

type ViewMode = 'partnership' | 'superstars';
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

function SuperstarsPanel({ year }: { year: string }) {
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

  if (loading) {
    return <div className="text-center py-8 text-gray-500">Loading Superstars...</div>;
  }

  if (error) {
    return (
      <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded">
        {error}
      </div>
    );
  }

  return (
    <div>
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

      {tab === 'games' && (
        <div>
          {games.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              No sub-10 shutouts found.
            </div>
          ) : (
            <div className="space-y-2 max-h-[28rem] overflow-y-auto">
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

      {tab === 'leaderboard' && (
        <div>
          {leaderboard.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              No superstars yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-[28rem] overflow-y-auto">
              {leaderboard.map((player, index) => {
                const isOpen = expanded === player.name;
                return (
                  <div
                    key={player.name}
                    className="rounded-lg border border-gray-200 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpanded(isOpen ? null : player.name)
                      }
                      className="w-full flex items-center justify-between p-3 bg-white hover:bg-gray-50 text-left"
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
  );
}

function PartnershipStatsContent() {
  const searchParams = useSearchParams();
  const yearParam = searchParams.get('year');

  const [viewMode, setViewMode] = useState<ViewMode>('partnership');
  const [players, setPlayers] = useState<string[]>([]);
  const [player1, setPlayer1] = useState<string>('');
  const [player2, setPlayer2] = useState<string>('');
  const [partnershipData, setPartnershipData] = useState<PartnershipData | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [selectedYear] = useState<string>(yearParam || 'all');

  useEffect(() => {
    const fetchPlayers = async () => {
      try {
        const response = await fetch('/api/analytics/partnership-stats');
        if (response.ok) {
          const data = await response.json();
          setPlayers(data.players || []);
        }
      } catch (err) {
        console.error('Failed to fetch players:', err);
      }
    };

    fetchPlayers();
  }, []);

  const handleSearch = async () => {
    if (!player1 || !player2) {
      setError('Please select both players');
      return;
    }

    if (player1 === player2) {
      setError('Players cannot be the same person');
      return;
    }

    setLoading(true);
    setError('');
    setPartnershipData(null);

    try {
      const response = await fetch(
        `/api/analytics/partnership-stats?player1=${encodeURIComponent(player1)}&player2=${encodeURIComponent(player2)}&year=${selectedYear}`
      );

      if (response.ok) {
        const data = await response.json();
        setPartnershipData(data);
      } else {
        setError('Failed to fetch partnership statistics');
      }
    } catch {
      setError('An error occurred while fetching data');
    } finally {
      setLoading(false);
    }
  };

  const availablePlayer2Options = players.filter((p) => p !== player1);

  return (
    <div className="mobile-container bg-blue-600 min-h-screen safe-area-inset-top safe-area-inset-bottom">
      <div className="bg-white mx-[4%] mt-[4%] rounded-t-xl px-4 py-3 flex items-center">
        <Link href="/" className="flex items-center text-gray-600 hover:text-gray-800">
          <ChevronLeftIcon className="w-5 h-5 mr-1" />
          <UserGroupIcon className="w-5 h-5 mr-2" />
          <span className="font-semibold">Partnership Statistics</span>
        </Link>
      </div>

      <div className="bg-white mx-[4%] mb-[4%] rounded-b-xl flex-1">
        <div className="p-4">
          <div className="grid grid-cols-2 gap-2 mb-4">
            <button
              type="button"
              onClick={() => setViewMode('partnership')}
              className={`py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                viewMode === 'partnership'
                  ? 'bg-blue-500 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              Partnerships
            </button>
            <button
              type="button"
              onClick={() => setViewMode('superstars')}
              className={`py-2.5 rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                viewMode === 'superstars'
                  ? 'bg-amber-500 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              <StarIcon className="w-4 h-4" />
              Superstars
            </button>
          </div>

          {viewMode === 'superstars' ? (
            <SuperstarsPanel year={selectedYear} />
          ) : (
            <>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Select First Player
                  </label>
                  <select
                    value={player1}
                    onChange={(e) => {
                      setPlayer1(e.target.value);
                      if (e.target.value === player2) {
                        setPlayer2('');
                      }
                    }}
                    className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">Choose a player...</option>
                    {players.map((player) => (
                      <option key={player} value={player}>
                        {player}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Select Second Player
                  </label>
                  <select
                    value={player2}
                    onChange={(e) => setPlayer2(e.target.value)}
                    className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    disabled={!player1}
                  >
                    <option value="">Choose a partner...</option>
                    {availablePlayer2Options.map((player) => (
                      <option key={player} value={player}>
                        {player}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={handleSearch}
                  disabled={!player1 || !player2 || loading}
                  className="w-full bg-blue-500 text-white py-3 rounded-lg font-semibold hover:bg-blue-600 transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed"
                >
                  {loading ? 'Searching...' : 'Get Partnership Stats'}
                </button>

                {error && (
                  <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded">
                    {error}
                  </div>
                )}
              </div>

              {partnershipData && (
                <div className="mt-6">
                  {!partnershipData.exists ? (
                    <div className="text-center py-8">
                      <div className="text-gray-600 text-lg">
                        {partnershipData.message || 'No such partnership'}
                      </div>
                      <div className="text-sm text-gray-500 mt-2">
                        {player1} and {player2} have never played together as partners.
                      </div>
                    </div>
                  ) : (
                    <div>
                      <h2 className="text-lg font-bold text-gray-800 mb-2 text-center">
                        {partnershipData.player1} & {partnershipData.player2}
                      </h2>
                      <p className="text-sm text-gray-600 text-center mb-4">
                        Partnership stats for {selectedYear === 'all' ? 'all years' : selectedYear}
                      </p>

                      {partnershipData.stats && (
                        <div className="grid grid-cols-2 gap-4 mb-6">
                          <div className="bg-gray-50 p-4 rounded-lg text-center">
                            <div className="text-2xl font-bold text-green-600">
                              {partnershipData.stats.wins}
                            </div>
                            <div className="text-sm text-gray-600">Wins</div>
                          </div>

                          <div className="bg-gray-50 p-4 rounded-lg text-center">
                            <div className="text-2xl font-bold text-red-600">
                              {partnershipData.stats.losses}
                            </div>
                            <div className="text-sm text-gray-600">Losses</div>
                          </div>

                          <div className="bg-gray-50 p-4 rounded-lg text-center">
                            <div className="text-2xl font-bold text-blue-600">
                              {partnershipData.stats.winPercentage}%
                            </div>
                            <div className="text-sm text-gray-600">Win Rate</div>
                          </div>

                          <div className="bg-gray-50 p-4 rounded-lg text-center">
                            <div className="text-2xl font-bold text-purple-600">
                              {partnershipData.stats.avgMarginVictory > 0
                                ? `+${partnershipData.stats.avgMarginVictory}`
                                : partnershipData.stats.avgMarginVictory}
                            </div>
                            <div className="text-sm text-gray-600">Avg Margin</div>
                          </div>
                        </div>
                      )}

                      {partnershipData.matches && partnershipData.matches.length > 0 && (
                        <div>
                          <h3 className="font-semibold text-gray-800 mb-3">Match History</h3>
                          <div className="space-y-2 max-h-64 overflow-y-auto">
                            {partnershipData.matches.map((match, index) => (
                              <div
                                key={index}
                                className={`p-3 rounded-lg border ${
                                  match.won
                                    ? 'bg-green-50 border-green-200'
                                    : 'bg-red-50 border-red-200'
                                }`}
                              >
                                <div className="flex justify-between items-center gap-3">
                                  <div className="text-sm min-w-0">
                                    <div className="font-medium">
                                      vs {match.opponents}
                                    </div>
                                    <div className="text-gray-600">
                                      Round {match.round} · {match.date} · {match.partnerScore}-{match.opponentScore}
                                    </div>
                                  </div>
                                  <div
                                    className={`text-sm font-bold shrink-0 ${
                                      match.won ? 'text-green-600' : 'text-red-600'
                                    }`}
                                  >
                                    {match.won ? 'WIN' : 'LOSS'}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PartnershipStatsPage() {
  return (
    <Suspense
      fallback={
        <div className="mobile-container bg-blue-600 min-h-screen flex items-center justify-center">
          <div className="text-white text-xl">Loading...</div>
        </div>
      }
    >
      <PartnershipStatsContent />
    </Suspense>
  );
}
