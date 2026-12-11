"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle, CloseCircle, Refresh } from "reicon-react";

export type ToastVariant = "pending" | "success" | "error";

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  txHash?: `0x${string}`;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-6 sm:items-end"
    >
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-lg"
          >
            <div className="mt-0.5 shrink-0">
              {toast.variant === "pending" && (
                <Refresh className="h-5 w-5 animate-spin text-[var(--accent)]" />
              )}
              {toast.variant === "success" && (
                <CheckCircle className="h-5 w-5 text-[var(--success)]" />
              )}
              {toast.variant === "error" && (
                <CloseCircle className="h-5 w-5 text-[var(--danger)]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[var(--text)]">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">{toast.description}</p>
              )}
              {toast.txHash && (
                <a
                  href={`https://sepolia.etherscan.io/tx/${toast.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-block font-mono text-xs text-[var(--accent)] hover:underline"
                >
                  View on Sepolia Etherscan
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
              aria-label="Dismiss notification"
            >
              ✕
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
