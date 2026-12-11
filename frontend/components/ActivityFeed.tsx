"use client";

import { useCallback, useEffect, useState } from "react";
import { usePublicClient } from "wagmi";
import { VESTING_ADDRESS } from "@/lib/contracts";
import { formatTokenAmount, shortenAddress } from "@/lib/format";
import { fetchVestingLogs, type ActivityEvent } from "@/lib/logs";

export function ActivityFeed({ refreshKey }: { refreshKey: number }) {
  const publicClient = usePublicClient();
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    if (!publicClient || !VESTING_ADDRESS) return;
    setLoading(true);
    setError(null);
    try {
      const collected = await fetchVestingLogs(publicClient, VESTING_ADDRESS);
      setEvents(collected);
    } catch {
      setError("Failed to load on-chain event logs. Check RPC connectivity.");
    } finally {
      setLoading(false);
    }
  }, [publicClient]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs, refreshKey]);

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
      <h2 className="text-base font-semibold text-[var(--text)]">On-Chain Activity</h2>
      {loading ? (
        <p className="mt-3 text-xs text-[var(--text-muted)]">Querying event logs…</p>
      ) : error ? (
        <p className="mt-3 text-xs text-[var(--danger)]">{error}</p>
      ) : events.length === 0 ? (
        <p className="mt-3 text-xs text-[var(--text-muted)]">No vesting events recorded yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--border)]">
          {events.map((ev) => (
            <li
              key={`${ev.txHash}-${ev.logIndex}`}
              className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
            >
              <div className="flex items-center gap-2.5">
                <span className="rounded-md bg-[var(--surface-muted)] px-2 py-0.5 font-medium text-[var(--text)]">
                  {ev.type}
                </span>
                <span className="font-mono text-[var(--text-muted)]">
                  {shortenAddress(ev.beneficiary)}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-medium tabular-nums text-[var(--text)]">
                  {formatTokenAmount(ev.amount)} VEST
                </span>
                <a
                  href={`https://sepolia.etherscan.io/tx/${ev.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[var(--accent)] hover:underline"
                >
                  {shortenAddress(ev.txHash)}
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
