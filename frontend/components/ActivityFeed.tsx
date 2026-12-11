"use client";

import { useCallback, useEffect, useState } from "react";
import { parseAbiItem } from "viem";
import { usePublicClient } from "wagmi";
import { VESTING_ADDRESS, VESTING_DEPLOY_BLOCK } from "@/lib/contracts";
import { formatTokenAmount, shortenAddress } from "@/lib/format";

interface ActivityEvent {
  type: "ScheduleCreated" | "TokensClaimed" | "ScheduleRevoked";
  scheduleId: string;
  beneficiary: string;
  amount: bigint;
  blockNumber: bigint;
  logIndex: number;
  txHash: string;
}

const CHUNK_SIZE = 10_000n;

const SCHEDULE_CREATED = parseAbiItem(
  "event ScheduleCreated(bytes32 indexed scheduleId, address indexed beneficiary, uint256 totalAmount, uint256 start, uint256 cliffDuration, uint256 vestingDuration, bool revocable)"
);
const TOKENS_CLAIMED = parseAbiItem(
  "event TokensClaimed(bytes32 indexed scheduleId, address indexed beneficiary, uint256 amount)"
);
const SCHEDULE_REVOKED = parseAbiItem(
  "event ScheduleRevoked(bytes32 indexed scheduleId, address indexed beneficiary, uint256 unvestedReturned)"
);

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
      const latest = await publicClient.getBlockNumber();
      const startBlock =
        VESTING_DEPLOY_BLOCK > 0n
          ? VESTING_DEPLOY_BLOCK
          : latest > 50_000n
            ? latest - 50_000n
            : 0n;
      const collected: ActivityEvent[] = [];

      for (let from = startBlock; from <= latest; from += CHUNK_SIZE) {
        const to = from + CHUNK_SIZE - 1n > latest ? latest : from + CHUNK_SIZE - 1n;
        const [created, claimed, revoked] = await Promise.all([
          publicClient.getLogs({
            address: VESTING_ADDRESS,
            event: SCHEDULE_CREATED,
            fromBlock: from,
            toBlock: to,
          }),
          publicClient.getLogs({
            address: VESTING_ADDRESS,
            event: TOKENS_CLAIMED,
            fromBlock: from,
            toBlock: to,
          }),
          publicClient.getLogs({
            address: VESTING_ADDRESS,
            event: SCHEDULE_REVOKED,
            fromBlock: from,
            toBlock: to,
          }),
        ]);

        for (const log of created) {
          collected.push({
            type: "ScheduleCreated",
            scheduleId: log.args.scheduleId ?? "",
            beneficiary: log.args.beneficiary ?? "",
            amount: log.args.totalAmount ?? 0n,
            blockNumber: log.blockNumber,
            logIndex: log.logIndex,
            txHash: log.transactionHash,
          });
        }
        for (const log of claimed) {
          collected.push({
            type: "TokensClaimed",
            scheduleId: log.args.scheduleId ?? "",
            beneficiary: log.args.beneficiary ?? "",
            amount: log.args.amount ?? 0n,
            blockNumber: log.blockNumber,
            logIndex: log.logIndex,
            txHash: log.transactionHash,
          });
        }
        for (const log of revoked) {
          collected.push({
            type: "ScheduleRevoked",
            scheduleId: log.args.scheduleId ?? "",
            beneficiary: log.args.beneficiary ?? "",
            amount: log.args.unvestedReturned ?? 0n,
            blockNumber: log.blockNumber,
            logIndex: log.logIndex,
            txHash: log.transactionHash,
          });
        }
      }

      collected.sort((a, b) => {
        if (b.blockNumber !== a.blockNumber) return b.blockNumber > a.blockNumber ? 1 : -1;
        return b.logIndex - a.logIndex;
      });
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
