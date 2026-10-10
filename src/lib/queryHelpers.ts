/** ISO date strings are lexicographically sortable (YYYY-MM-DD). */
export function yearDateRange(year: string): { start: string; end: string } | null {
  if (!year || year === 'all') return null;
  const y = parseInt(year, 10);
  if (Number.isNaN(y)) return null;
  return { start: `${y}-01-01`, end: `${y + 1}-01-01` };
}
