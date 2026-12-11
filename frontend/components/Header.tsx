"use client";

import { useEffect, useRef, useState } from "react";
import { BaseError } from "viem";
import { useAccount, useChainId, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { Moon, Sun, Wallet } from "reicon-react";
import { useTheme } from "@/components/Providers";
import { shortenAddress } from "@/lib/format";
import { TARGET_CHAIN } from "@/lib/wagmi";
import type { ToastVariant } from "@/components/Toast";

function WalletAvatar({ address }: { address: string }) {
  const hue = parseInt(address.slice(2, 6), 16) % 360;
  const hue2 = (hue + 60) % 360;
  return (
    <span
      aria-hidden="true"
      className="inline-block h-6 w-6 shrink-0 rounded-full border border-[var(--border)]"
      style={{
        background: `linear-gradient(135deg, oklch(0.68 0.17 ${hue}), oklch(0.55 0.19 ${hue2}))`,
      }}
    />
  );
}

export function Header({
  onToast,
}: {
  onToast?: (t: {
    title: string;
    description?: string;
    variant: ToastVariant;
  }) => void;
}) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { switchChainAsync, isPending: isSwitching } = useSwitchChain();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  const isWrongNetwork = isConnected && chainId !== TARGET_CHAIN.id;

  const handleSwitchNetwork = async () => {
    try {
      await switchChainAsync({ chainId: TARGET_CHAIN.id });
    } catch (err: unknown) {
      const is4902 =
        err instanceof BaseError
          ? Boolean(err.walk((e) => (e as { code?: number })?.code === 4902))
          : (err as { code?: number })?.code === 4902;

      const eth = (window as { ethereum?: { request: (args: unknown) => Promise<unknown> } })
        .ethereum;
      if (is4902 && eth) {
        try {
          await eth.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: `0x${TARGET_CHAIN.id.toString(16)}`,
                chainName: TARGET_CHAIN.name,
                nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
                rpcUrls:
                  TARGET_CHAIN.id === 31337
                    ? ["http://127.0.0.1:8545"]
                    : ["https://ethereum-sepolia-rpc.publicnode.com"],
              },
            ],
          });
          await switchChainAsync({ chainId: TARGET_CHAIN.id });
        } catch (addErr) {
          onToast?.({
            title: "Failed to add or switch network",
            description: addErr instanceof Error ? addErr.message : "Rejected by wallet",
            variant: "error",
          });
        }
      } else {
        onToast?.({
          title: "Network switch failed",
          description: err instanceof BaseError ? err.shortMessage : "Please switch network in your wallet",
          variant: "error",
        });
      }
    }
  };

  useEffect(() => {
    if (!menuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg-translucent)] backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="text-lg font-semibold tracking-tight text-[var(--text)]">
            CliffVest
          </span>
          <span className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-muted)]">
            {TARGET_CHAIN.name}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {!isConnected ? (
            connectors.length === 0 ? (
              <span className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--text-muted)]">
                Install MetaMask or an injected wallet
              </span>
            ) : (
              <button
                type="button"
                disabled={isPending}
                onClick={() => connect({ connector: connectors[0] })}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-[var(--accent)] px-3.5 text-sm font-medium text-[var(--accent-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Wallet className="h-4 w-4" />
                <span>{isPending ? "Connecting…" : "Connect Wallet"}</span>
              </button>
            )
          ) : isWrongNetwork ? (
            <button
              type="button"
              disabled={isSwitching}
              onClick={handleSwitchNetwork}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--danger-line)] bg-[var(--danger-soft)] px-3.5 text-xs font-medium text-[var(--danger)] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {isSwitching ? "Switching…" : `Switch to ${TARGET_CHAIN.name}`}
            </button>
          ) : (
            <div className="relative" ref={popoverRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                {address && <WalletAvatar address={address} />}
                <span className="font-mono text-xs">{address ? shortenAddress(address) : ""}</span>
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-xl">
                  <p className="text-xs text-[var(--text-muted)]">
                    Connected on {TARGET_CHAIN.name}
                  </p>
                  <p className="mt-1 truncate font-mono text-xs text-[var(--text)]">{address}</p>
                  <button
                    type="button"
                    onClick={() => {
                      disconnect();
                      setMenuOpen(false);
                    }}
                    className="mt-3 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--danger)] transition-colors hover:opacity-80"
                  >
                    Disconnect
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
