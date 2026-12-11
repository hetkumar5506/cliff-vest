"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { isAddress, parseAbiItem, parseUnits, type Address } from "viem";
import { useAccount, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { mockTokenAbi } from "@/lib/abi/mockToken";
import { tokenVestingAbi } from "@/lib/abi/tokenVesting";
import { TOKEN_ADDRESS, VESTING_ADDRESS, VESTING_DEPLOY_BLOCK } from "@/lib/contracts";
import { formatTokenAmount, parseContractError, shortenAddress } from "@/lib/format";
import type { ToastVariant } from "@/components/Toast";

interface RevocableRow {
  id: `0x${string}`;
  beneficiary: Address;
  totalAmount: bigint;
  revoked: boolean;
}

const SCHEDULE_CREATED = parseAbiItem(
  "event ScheduleCreated(bytes32 indexed scheduleId, address indexed beneficiary, uint256 totalAmount, uint256 start, uint256 cliffDuration, uint256 vestingDuration, bool revocable)"
);

export function AdminPanel({
  refreshKey,
  onToast,
  onSuccess,
}: {
  refreshKey: number;
  onToast: (t: {
    title: string;
    description?: string;
    variant: ToastVariant;
    txHash?: `0x${string}`;
  }) => void;
  onSuccess: () => void;
}) {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  const { data: owner } = useReadContract({
    address: VESTING_ADDRESS ?? undefined,
    abi: tokenVestingAbi,
    functionName: "owner",
    query: { enabled: Boolean(VESTING_ADDRESS) },
  });

  const [beneficiary, setBeneficiary] = useState("");
  const [amount, setAmount] = useState("");
  const [cliffDays, setCliffDays] = useState("30");
  const [durationDays, setDurationDays] = useState("365");
  const [revocable, setRevocable] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [revocableRows, setRevocableRows] = useState<RevocableRow[]>([]);
  const [revokingId, setRevokingId] = useState<`0x${string}` | null>(null);

  const isOwner =
    Boolean(address) &&
    Boolean(owner) &&
    address!.toLowerCase() === (owner as Address).toLowerCase();

  const loadRevocableSchedules = useCallback(async () => {
    if (!publicClient || !VESTING_ADDRESS || !isOwner) return;
    try {
      const latest = await publicClient.getBlockNumber();
      const fromBlock =
        VESTING_DEPLOY_BLOCK > 0n
          ? VESTING_DEPLOY_BLOCK
          : latest > 50_000n
            ? latest - 50_000n
            : 0n;
      const logs = await publicClient.getLogs({
        address: VESTING_ADDRESS,
        event: SCHEDULE_CREATED,
        fromBlock,
        toBlock: latest,
      });
      const ids = logs
        .filter((l) => l.args.revocable && l.args.scheduleId)
        .map((l) => l.args.scheduleId as `0x${string}`);

      if (ids.length === 0) {
        setRevocableRows([]);
        return;
      }

      const results = await publicClient.multicall({
        contracts: ids.map((id) => ({
          address: VESTING_ADDRESS!,
          abi: tokenVestingAbi,
          functionName: "getSchedule" as const,
          args: [id] as const,
        })),
      });

      const rows: RevocableRow[] = [];
      for (let i = 0; i < ids.length; i++) {
        const res = results[i];
        if (res.status === "success") {
          const s = res.result as {
            beneficiary: Address;
            totalAmount: bigint;
            revoked: boolean;
            revokedAt: bigint;
          };
          rows.push({
            id: ids[i],
            beneficiary: s.beneficiary,
            totalAmount: s.totalAmount,
            revoked: s.revoked || s.revokedAt !== 0n,
          });
        }
      }
      setRevocableRows(rows);
    } catch {
      // Leave existing rows if RPC fails
    }
  }, [publicClient, isOwner]);

  useEffect(() => {
    loadRevocableSchedules();
  }, [loadRevocableSchedules, refreshKey]);

  if (!isOwner || !VESTING_ADDRESS || !TOKEN_ADDRESS) return null;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!publicClient || !VESTING_ADDRESS || !TOKEN_ADDRESS) return;
    if (!isAddress(beneficiary)) {
      onToast({ title: "Invalid beneficiary address", variant: "error" });
      return;
    }

    let parsedAmount: bigint;
    try {
      parsedAmount = parseUnits(amount, 18);
      if (parsedAmount <= 0n) throw new Error("Amount must be positive");
    } catch {
      onToast({ title: "Invalid token amount", variant: "error" });
      return;
    }

    const cliffSeconds = BigInt(Math.max(0, Math.floor(Number(cliffDays)))) * 86400n;
    const durationSeconds = BigInt(Math.max(1, Math.floor(Number(durationDays)))) * 86400n;

    setSubmitting(true);
    try {
      const approveHash = await writeContractAsync({
        address: TOKEN_ADDRESS,
        abi: mockTokenAbi,
        functionName: "approve",
        args: [VESTING_ADDRESS, parsedAmount],
      });
      onToast({
        title: "Step 1/2: Approving VEST",
        description: "Waiting for approval confirmation…",
        variant: "pending",
        txHash: approveHash,
      });
      const approveReceipt = await publicClient.waitForTransactionReceipt({
        hash: approveHash,
      });
      if (approveReceipt.status !== "success") {
        onToast({
          title: "Step 1/2 failed: Approval reverted",
          variant: "error",
          txHash: approveHash,
        });
        return;
      }

      const createHash = await writeContractAsync({
        address: VESTING_ADDRESS,
        abi: tokenVestingAbi,
        functionName: "createSchedule",
        args: [beneficiary, parsedAmount, cliffSeconds, durationSeconds, revocable],
      });
      onToast({
        title: "Step 2/2: Creating schedule",
        description: "Waiting for confirmation…",
        variant: "pending",
        txHash: createHash,
      });
      const createReceipt = await publicClient.waitForTransactionReceipt({
        hash: createHash,
      });
      if (createReceipt.status !== "success") {
        onToast({
          title: "Step 2/2 failed: Create schedule reverted",
          variant: "error",
          txHash: createHash,
        });
        return;
      }

      onToast({
        title: "Schedule created",
        description: `Allocated ${amount} VEST to ${shortenAddress(beneficiary)}`,
        variant: "success",
        txHash: createHash,
      });
      setBeneficiary("");
      setAmount("");
      onSuccess();
    } catch (err) {
      onToast({
        title: "Create schedule failed",
        description: parseContractError(err),
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (scheduleId: `0x${string}`) => {
    if (!publicClient || !VESTING_ADDRESS) return;
    setRevokingId(scheduleId);
    try {
      const hash = await writeContractAsync({
        address: VESTING_ADDRESS,
        abi: tokenVestingAbi,
        functionName: "revoke",
        args: [scheduleId],
      });
      onToast({
        title: "Revoking schedule",
        description: "Waiting for confirmation…",
        variant: "pending",
        txHash: hash,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") {
        onToast({
          title: "Revoke reverted on-chain",
          variant: "error",
          txHash: hash,
        });
        return;
      }
      onToast({
        title: "Schedule revoked",
        description: "Unvested tokens returned to owner.",
        variant: "success",
        txHash: hash,
      });
      onSuccess();
    } catch (err) {
      onToast({
        title: "Revoke failed",
        description: parseContractError(err),
        variant: "error",
      });
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-base font-semibold text-[var(--text)]">Owner Admin Panel</h2>
        <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--accent)]">
          Owner Connected
        </span>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <form onSubmit={handleCreate} className="space-y-3">
          <h3 className="text-sm font-medium text-[var(--text)]">Create Vesting Schedule</h3>
          <div>
            <label htmlFor="admin-beneficiary" className="mb-1 block text-xs text-[var(--text-muted)]">
              Beneficiary
            </label>
            <input
              id="admin-beneficiary"
              type="text"
              required
              placeholder="0x…"
              value={beneficiary}
              onChange={(e) => setBeneficiary(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label htmlFor="admin-amount" className="mb-1 block text-xs text-[var(--text-muted)]">
              Amount (VEST)
            </label>
            <input
              id="admin-amount"
              type="text"
              required
              placeholder="100000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums text-[var(--text)] outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="admin-cliff" className="mb-1 block text-xs text-[var(--text-muted)]">
                Cliff (days)
              </label>
              <input
                id="admin-cliff"
                type="number"
                min="0"
                required
                value={cliffDays}
                onChange={(e) => setCliffDays(e.target.value)}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums text-[var(--text)] outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label htmlFor="admin-duration" className="mb-1 block text-xs text-[var(--text-muted)]">
                Duration (days)
              </label>
              <input
                id="admin-duration"
                type="number"
                min="1"
                required
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums text-[var(--text)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
          <label htmlFor="admin-revocable" className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <input
              id="admin-revocable"
              type="checkbox"
              checked={revocable}
              onChange={(e) => setRevocable(e.target.checked)}
              className="rounded border-[var(--border)]"
            />
            Revocable by owner
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="h-9 w-full rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? "Processing…" : "Approve & Create Schedule"}
          </button>
        </form>

        <div className="space-y-3">
          <h3 className="text-sm font-medium text-[var(--text)]">Revocable Schedules</h3>
          {revocableRows.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No revocable schedules found.</p>
          ) : (
            <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--bg)]">
              {revocableRows.map((row) => (
                <li
                  key={row.id}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-[var(--text)]">
                      {shortenAddress(row.beneficiary)}
                    </p>
                    <p className="tabular-nums text-[var(--text-muted)]">
                      {formatTokenAmount(row.totalAmount)} VEST
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={row.revoked || revokingId === row.id}
                    onClick={() => handleRevoke(row.id)}
                    className="shrink-0 rounded-lg border border-[var(--danger-line)] bg-[var(--danger-soft)] px-3 py-1.5 text-xs font-medium text-[var(--danger)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {row.revoked
                      ? "Revoked"
                      : revokingId === row.id
                        ? "Revoking…"
                        : "Revoke"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
