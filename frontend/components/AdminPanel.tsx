"use client";

import { useState, type FormEvent } from "react";
import { isAddress, parseUnits, type Address } from "viem";
import { useAccount, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { mockTokenAbi } from "@/lib/abi/mockToken";
import { tokenVestingAbi } from "@/lib/abi/tokenVesting";
import { TOKEN_ADDRESS, VESTING_ADDRESS } from "@/lib/contracts";
import { parseContractError } from "@/lib/format";
import type { ToastVariant } from "@/components/Toast";

export function AdminPanel({
  onToast,
  onSuccess,
}: {
  onToast: (t: { title: string; description?: string; variant: ToastVariant; txHash?: `0x${string}` }) => void;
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

  const [revokeId, setRevokeId] = useState("");
  const [revoking, setRevoking] = useState(false);

  const isOwner =
    Boolean(address) &&
    Boolean(owner) &&
    address!.toLowerCase() === (owner as Address).toLowerCase();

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
      await publicClient.waitForTransactionReceipt({ hash: approveHash });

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
      await publicClient.waitForTransactionReceipt({ hash: createHash });

      onToast({
        title: "Schedule created",
        description: `Allocated ${amount} VEST to ${beneficiary.slice(0, 6)}…`,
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

  const handleRevoke = async (e: FormEvent) => {
    e.preventDefault();
    if (!publicClient || !VESTING_ADDRESS || !revokeId.startsWith("0x") || revokeId.length !== 66) {
      onToast({ title: "Enter a valid 32-byte schedule ID (0x…)", variant: "error" });
      return;
    }
    setRevoking(true);
    try {
      const hash = await writeContractAsync({
        address: VESTING_ADDRESS,
        abi: tokenVestingAbi,
        functionName: "revoke",
        args: [revokeId as `0x${string}`],
      });
      onToast({
        title: "Revoking schedule",
        description: "Waiting for confirmation…",
        variant: "pending",
        txHash: hash,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      onToast({
        title: "Schedule revoked",
        description: "Unvested tokens returned to owner.",
        variant: "success",
        txHash: hash,
      });
      setRevokeId("");
      onSuccess();
    } catch (err) {
      onToast({
        title: "Revoke failed",
        description: parseContractError(err),
        variant: "error",
      });
    } finally {
      setRevoking(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-base font-semibold text-[var(--text)]">Owner Admin Panel</h2>
        <span className="rounded-full bg-[var(--accent)]/15 px-2.5 py-0.5 text-xs font-medium text-[var(--accent)]">
          Owner Connected
        </span>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <form onSubmit={handleCreate} className="space-y-3">
          <h3 className="text-sm font-medium text-[var(--text)]">Create Vesting Schedule</h3>
          <div>
            <label className="mb-1 block text-xs text-[var(--text-muted)]">Beneficiary</label>
            <input
              type="text"
              required
              placeholder="0x…"
              value={beneficiary}
              onChange={(e) => setBeneficiary(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--text-muted)]">Amount (VEST)</label>
            <input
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
              <label className="mb-1 block text-xs text-[var(--text-muted)]">Cliff (days)</label>
              <input
                type="number"
                min="0"
                required
                value={cliffDays}
                onChange={(e) => setCliffDays(e.target.value)}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums text-[var(--text)] outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-muted)]">
                Duration (days)
              </label>
              <input
                type="number"
                min="1"
                required
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums text-[var(--text)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <input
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

        <form onSubmit={handleRevoke} className="space-y-3">
          <h3 className="text-sm font-medium text-[var(--text)]">Revoke Schedule</h3>
          <div>
            <label className="mb-1 block text-xs text-[var(--text-muted)]">Schedule ID</label>
            <input
              type="text"
              required
              placeholder="0x…"
              value={revokeId}
              onChange={(e) => setRevokeId(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent)]"
            />
          </div>
          <button
            type="submit"
            disabled={revoking}
            className="h-9 w-full rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-4 text-sm font-medium text-[var(--danger)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {revoking ? "Revoking…" : "Revoke Schedule"}
          </button>
        </form>
      </div>
    </section>
  );
}
