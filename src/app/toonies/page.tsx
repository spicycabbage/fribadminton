'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ChevronLeftIcon, CurrencyDollarIcon } from '@heroicons/react/24/outline';
import type { ToonieLedger, ToonieNight, ToonieStanding } from '@/lib/toonies';

function money(amount: number): string {
  if (amount > 0) return `+$${amount}`;
  if (amount < 0) return `−$${Math.abs(amount)}`;
  return '$0';
}

function moneyClass(amount: number): string {
  if (amount > 0) return 'text-green-600';
  if (amount < 0) return 'text-red-600';
  return 'text-gray-500';
}

function formatDate(dateString: string): string {
  const [y, m, d] = dateString.split('-').map(Number);
  const middayUtc = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  return middayUtc.toLocaleDateString('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function ordinal(place: number): string {
  const mod100 = place % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${place}th`;
  const mod10 = place % 10;
  if (mod10 === 1) return `${place}st`;
  if (mod10 === 2) return `${place}nd`;
  if (mod10 === 3) return `${place}rd`;
  return `${place}th`;
}

function record(row: ToonieStanding): string {
  return `${row.wins}W · ${row.losses}L · ${row.pushes}P`;
}

function tiedLabel(night: ToonieNight): string {
  const best = night.seats[0]?.place;
  const names = night.seats.filter((seat) => seat.place === best).map((seat) => seat.name);
  if (names.length < 2) return 'Push';
  if (names.length === 2) return `${names[0]} & ${names[1]} tied`;
  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]} tied`;
}

function NightCard({ night }: { night: ToonieNight }) {
  const headline =
    night.status === 'won' && night.winner ? `${night.winner} takes the toonies` : tiedLabel(night);

  return (
    <div className="rounded-lg border border-gray-200 p-3">
      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="text-sm font-semibold text-gray-800">{formatDate(night.date)}</div>
        <div className={`text-xs font-bold uppercase tracking-wide ${night.status === 'won' ? 'text-yellow-700' : 'text-gray-500'}`}>
          {headline}
        </div>
      </div>
      <div className="space-y-1">
        {night.seats.map((seat) => (
          <div key={seat.name} className="flex items-center justify-between text-sm">
            <div className="text-gray-800">
              <span className="font-medium">{seat.name}</span>
              <span className="text-gray-500"> · {ordinal(seat.place)} · {seat.totalScore}</span>
            </div>
            <div className={`font-semibold tabular-nums ${moneyClass(seat.amount)}`}>{money(seat.amount)}</div>
          </div>
        ))}
      </div>
      {night.satOut && (
        <div className="text-xs text-gray-400 mt-2">{night.satOut} sat this one out</div>
      )}
    </div>
  );
}

function TooniesContent() {
  const searchParams = useSearchParams();
  const year = searchParams.get('year') || 'all';

  const [ledger, setLedger] = useState<ToonieLedger | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const response = await fetch(`/api/analytics/toonies?year=${encodeURIComponent(year)}`, {
          cache: 'no-store',
        });
        if (!response.ok) throw new Error('Failed to fetch');
        const data = (await response.json()) as ToonieLedger;
        if (!ignore) setLedger(data);
      } catch {
        if (!ignore) setError('Failed to load Toonies');
      } finally {
        if (!ignore) setLoading(false);
      }
    };
    load();
    return () => {
      ignore = true;
    };
  }, [year]);

  return (
    <div className="mobile-container bg-blue-600 min-h-screen safe-area-inset-top safe-area-inset-bottom">
      <div className="bg-white mx-[4%] mt-[4%] rounded-t-xl px-4 py-3 flex items-center">
        <Link href="/" className="flex items-center text-gray-600 hover:text-gray-800">
          <ChevronLeftIcon className="w-5 h-5 mr-1" />
          <CurrencyDollarIcon className="w-5 h-5 mr-2" />
          <span className="font-semibold">Toonies</span>
        </Link>
      </div>

      <div className="bg-white mx-[4%] mb-[4%] rounded-b-xl flex-1">
        <div className="p-4">
          <p className="text-sm text-gray-600 text-center mb-4">
            Steven, Eddie, and Stevie. Best finish takes $2 from each of the others.
            On only when at least two of them play. Tie for best, nobody pays.
            {year !== 'all' ? ` · ${year}` : ''}
          </p>

          {loading && <div className="text-center py-8 text-gray-500">Loading Toonies...</div>}

          {error && (
            <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded">{error}</div>
          )}

          {!loading && !error && ledger && (
            <>
              <div className="space-y-2 mb-5">
                {ledger.standings.map((row, index) => (
                  <div
                    key={row.name}
                    className={`flex items-center justify-between rounded-lg border px-3 py-3 ${
                      index === 0 && row.net > 0 ? 'border-yellow-300 bg-yellow-50' : 'border-gray-200'
                    }`}
                  >
                    <div>
                      <div className="font-semibold text-gray-800">{row.name}</div>
                      <div className="text-xs text-gray-500">
                        {record(row)} · {row.nights} {row.nights === 1 ? 'night' : 'nights'}
                      </div>
                    </div>
                    <div className={`text-lg font-bold tabular-nums ${moneyClass(row.net)}`}>{money(row.net)}</div>
                  </div>
                ))}
              </div>

              {ledger.nights.length === 0 ? (
                <div className="text-center py-6 text-gray-500">No side bets in this stretch.</div>
              ) : (
                <div className="space-y-2 pb-4">
                  {ledger.nights.map((night) => (
                    <NightCard key={night.id} night={night} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function TooniesPage() {
  return (
    <Suspense
      fallback={
        <div className="mobile-container bg-blue-600 min-h-screen flex items-center justify-center">
          <div className="text-white text-xl">Loading...</div>
        </div>
      }
    >
      <TooniesContent />
    </Suspense>
  );
}
