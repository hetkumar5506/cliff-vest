"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useAccount, usePublicClient, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { tokenVestingAbi } from "@/lib/abi/tokenVesting";
import { VESTING_ADDRESS } from "@/lib/contracts";
import { formatTokenAmount, parseContractError, shortenAddress } from "@/lib/format";
import type { ToastVariant } from "@/components/Toast";

export interface ScheduleItem {
  id: `0x${string}`;
  beneficiary: `0x${string}`;
  totalAmount: bigint;
  claimedAmount: bigint;
  start: bigint;
  cliffDuration: bigint;
  vestingDuration: bigint;
  revokedAt: bigint;
  revocable: boolean;
  revoked: boolean;
  vested: bigint;
  claimable: bigint;
}

export function VestingDashboard({
  refreshKey,
  onToast,
  onSuccess,
}: {
  refreshKey: number;
  onToast: (t: { title: string; description?: string; variant: ToastVariant; txHash?: `0x${string}` }) => void;
  onSuccess: () => void;
}) {
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient();
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [chainNow, setChainNow] = useState<bigint>(0n);
  const [claimingId, setClaimingId] = useState<`0x${string}` | null>(null);

  const { writeContractAsync, data: txHash } = useWriteContract();
  const { isLoading: isConfirming, isSuccess: isConfirmed } = useWaitForTransactionReceipt({
    hash: txHash,
  });

  const fetchChainTime = useCallback(async () => {
    if (!publicClient) return;
    try {
      const block = await publicClient.getBlock();
      setChainNow(block.timestamp);
    } catch {
      // Keep previous chainNow if RPC transiently fails
    }
  }, [publicClient]);

  useEffect(() => {
    fetchChainTime();
    const poll = setInterval(fetchChainTime, 30_000);
    const tick = setInterval(() => {
      setChainNow((prev) => (prev > 0n ? prev + 1n : prev));
    }, 1_000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [fetchChainTime]);

  const loadSchedules = useCallback(async () => {
    if (!publicClient || !address || !VESTING_ADDRESS) {
      setSchedules([]);
      return;
    }
    setLoading(true);
    try {
      const ids = await publicClient.readContract({
        address: VESTING_ADDRESS,
        abi: tokenVestingAbi,
        functionName: "getBeneficiarySchedulesPaginated",
        args: [address, 0n, 50n],
      });

      if (!ids || ids.length === 0) {
        setSchedules([]);
        return;
      }

      const calls = ids.flatMap((id) => [
        {
          address: VESTING_ADDRESS!,
          abi: tokenVestingAbi,
          functionName: "getSchedule" as const,
          args: [id] as const,
        },
        {
          address: VESTING_ADDRESS!,
          abi: tokenVestingAbi,
          functionName: "vestedAmount" as const,
          args: [id] as const,
        },
        {
          address: VESTING_ADDRESS!,
          abi: tokenVestingAbi,
          functionName: "claimableAmount" as const,
          args: [id] as const,
        },
      ]);

      const results = await publicClient.multicall({ contracts: calls });
      const items: ScheduleItem[] = [];

      for (let i = 0; i < ids.length; i++) {
        const schedRes = results[i * 3];
        const vestedRes = results[i * 3 + 1];
        const claimableRes = results[i * 3 + 2];

        if (
          schedRes.status === "success" &&
          vestedRes.status === "success" &&
          claimableRes.status === "success"
        ) {
          const s = schedRes.result as {
            beneficiary: `0x${string}`;
            totalAmount: bigint;
            claimedAmount: bigint;
            start: bigint;
            cliffDuration: bigint;
            vestingDuration: bigint;
            revokedAt: bigint;
            revocable: boolean;
            revoked: boolean;
          };
          items.push({
            id: ids[i],
            beneficiary: s.beneficiary,
            totalAmount: s.totalAmount,
            claimedAmount: s.claimedAmount,
            start: s.start,
            cliffDuration: s.cliffDuration,
            vestingDuration: s.vestingDuration,
            revokedAt: s.revokedAt,
            revocable: s.revocable,
            revoked: s.revoked,
            vested: vestedRes.result as bigint,
            claimable: claimableRes.result as bigint,
          });
        }
      }
      setSchedules(items);
    } catch (err) {
      onToast({
        title: "Failed to load vesting schedules",
        description: parseContractError(err),
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [publicClient, address, onToast]);

  useEffect(() => {
    loadSchedules();
  }, [loadSchedules, refreshKey]);

  useEffect(() => {
    if (isConfirmed && txHash) {
      onToast({
        title: "Tokens claimed",
        description: "Your vested VEST tokens have been transferred.",
        variant: "success",
        txHash,
      });
      setClaimingId(null);
      loadSchedules();
      onSuccess();
    }
  }, [isConfirmed, txHash, loadSchedules, onSuccess, onToast]);

  const handleClaim = async (scheduleId: `0x${string}`) => {
    if (!VESTING_ADDRESS) return;
    setClaimingId(scheduleId);
    try {
      const hash = await writeContractAsync({
        address: VESTING_ADDRESS,
        abi: tokenVestingAbi,
        functionName: "claim",
        args: [scheduleId],
      });
      onToast({
        title: "Claim submitted",
        description: "Waiting for Sepolia confirmation…",
        variant: "pending",
        txHash: hash,
      });
    } catch (err) {
      setClaimingId(null);
      onToast({
        title: "Claim failed",
        description: parseContractError(err),
        variant: "error",
      });
    }
  };

  if (!isConnected) {
    return (
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
        <h2 className="text-lg font-semibold text-[var(--text)]">Connect your wallet</h2>
        <p className="mt-1.5 text-sm text-[var(--text-muted)]">
          Connect an Ethereum Sepolia wallet to view your vesting schedules and claim unlocked VEST
          tokens.
        </p>
      </section>
    );
  }

  const totals = schedules.reduce(
    (acc, s) => ({
      allocated: acc.allocated + s.totalAmount,
      vested: acc.vested + s.vested,
      claimed: acc.claimed + s.claimedAmount,
      claimable: acc.claimable + s.claimable,
    }),
    { allocated: 0n, vested: 0n, claimed: 0n, claimable: 0n }
  );

  return (
    <section className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {[
          { label: "Total Allocated", value: totals.allocated },
          { label: "Vested (Unlocked)", value: totals.vested },
          { label: "Already Claimed", value: totals.claimed },
          { label: "Available to Claim", value: totals.claimable, highlight: true },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
          >
            <p className="text-xs font-medium text-[var(--text-muted)]">{stat.label}</p>
            <p
              className={`mt-1.5 text-xl font-semibold tracking-tight tabular-nums sm:text-2xl ${
                stat.highlight ? "text-[var(--accent)]" : "text-[var(--text)]"
              }`}
            >
              {formatTokenAmount(stat.value)}{" "}
              <span className="text-xs font-normal text-[var(--text-muted)]">VEST</span>
            </p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--text-muted)]">
          Loading on-chain schedules…
        </div>
      ) : schedules.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
          <p className="text-sm font-medium text-[var(--text)]">No vesting schedules found</p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            No schedules are currently assigned to{" "}
            <span className="font-mono">{address ? shortenAddress(address) : ""}</span>.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {schedules.map((s) => {
            const isRevoked = s.revokedAt !== 0n || s.revoked;
            const effectiveTime = isRevoked
              ? s.revokedAt
              : chainNow > 0n
                ? chainNow
                : s.start;
            const elapsed = effectiveTime > s.start ? effectiveTime - s.start : 0n;
            const pct =
              s.vestingDuration > 0n
                ? Number(
                    elapsed >= s.vestingDuration
                      ? 100n
                      : (elapsed * 100n) / s.vestingDuration
                  )
                : 0;
            const isThisClaiming = claimingId === s.id && isConfirming;

            return (
              <motion.div
                key={s.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-[var(--text-muted)]">
                        {shortenAddress(s.id)}
                      </span>
                      {isRevoked ? (
                        <span className="rounded-full bg-[var(--danger)]/15 px-2.5 py-0.5 text-xs font-medium text-[var(--danger)]">
                          Revoked
                        </span>
                      ) : (
                        <span className="rounded-full bg-[var(--success)]/15 px-2.5 py-0.5 text-xs font-medium text-[var(--success)]">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--text)]">
                      {formatTokenAmount(s.totalAmount)} VEST allocated
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={s.claimable === 0n || isThisClaiming}
                    onClick={() => handleClaim(s.id)}
                    className="inline-flex h-9 items-center rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isThisClaiming
                      ? "Claiming…"
                      : `Claim ${formatTokenAmount(s.claimable)} VEST`}
                  </button>
                </div>

                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span>{isRevoked ? "Vested before revocation" : "Vesting progress"}</span>
                    <span className="tabular-nums font-medium text-[var(--text)]">{pct}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-3 border-t border-[var(--border)] pt-3 text-xs">
                  <div>
                    <span className="text-[var(--text-muted)]">Vested</span>
                    <p className="mt-0.5 font-medium tabular-nums text-[var(--text)]">
                      {formatTokenAmount(s.vested)} VEST
                    </p>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">Claimed</span>
                    <p className="mt-0.5 font-medium tabular-nums text-[var(--text)]">
                      {formatTokenAmount(s.claimedAmount)} VEST
                    </p>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">
                      {isRevoked ? "Status" : "Remaining"}
                    </span>
                    <p className="mt-0.5 font-medium tabular-nums text-[var(--text)]">
                      {isRevoked
                        ? "Unvested returned"
                        : `${formatTokenAmount(s.totalAmount - s.vested)} VEST`}
                    </p>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </section>
  );
}
