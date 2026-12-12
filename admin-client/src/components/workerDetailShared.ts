/** Shared helpers for WorkerDetailModal and its tabs (PORT-07). */

/** Class of the small action buttons in the worker detail. */
export const btn =
  'px-3 py-1.5 rounded-control text-xs font-medium flex items-center gap-1.5 transition disabled:opacity-40';

export function fmtDate(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString() : '—';
}
