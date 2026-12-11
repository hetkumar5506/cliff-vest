"use client";

import { useCallback, useState } from "react";
import { Header } from "@/components/Header";
import { VestingDashboard } from "@/components/VestingDashboard";
import { AdminPanel } from "@/components/AdminPanel";
import { ActivityFeed } from "@/components/ActivityFeed";
import { ToastContainer, type ToastItem, type ToastVariant } from "@/components/Toast";
import { isContractsConfigured } from "@/lib/contracts";

export default function HomePage() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const handleToast = useCallback(
    (toast: {
      title: string;
      description?: string;
      variant: ToastVariant;
      txHash?: `0x${string}`;
    }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => {
        const filtered =
          toast.txHash && toast.variant !== "pending"
            ? prev.filter((t) => !(t.variant === "pending" && t.txHash === toast.txHash))
            : prev;
        return [...filtered.slice(-3), { id, ...toast }];
      });
      if (toast.variant !== "pending") {
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, 6000);
      }
    },
    []
  );

  const handleDismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const triggerRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Header onToast={handleToast} />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        {!isContractsConfigured ? (
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
            <h1 className="text-lg font-semibold text-[var(--text)]">Contract not configured</h1>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              Set <code className="font-mono">NEXT_PUBLIC_VESTING_ADDRESS</code> and{" "}
              <code className="font-mono">NEXT_PUBLIC_TOKEN_ADDRESS</code> in{" "}
              <code className="font-mono">frontend/.env.local</code> to connect to Ethereum Sepolia.
            </p>
          </section>
        ) : (
          <>
            <VestingDashboard
              refreshKey={refreshKey}
              onToast={handleToast}
              onSuccess={triggerRefresh}
            />
            <AdminPanel
              refreshKey={refreshKey}
              onToast={handleToast}
              onSuccess={triggerRefresh}
            />
            <ActivityFeed refreshKey={refreshKey} />
          </>
        )}
      </main>
      <ToastContainer toasts={toasts} onDismiss={handleDismiss} />
    </div>
  );
}
