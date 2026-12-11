import type { Metadata } from "next";
import { JetBrains_Mono, Space_Grotesk } from "next/font/google";
import { cookies } from "next/headers";
import { cookieToInitialState } from "wagmi";
import { Providers } from "@/components/Providers";
import { getConfig } from "@/lib/wagmi";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CliffVest — On-Chain Token Vesting",
  description:
    "Production-grade, 100% on-chain linear token vesting and claim dashboard on Ethereum Sepolia.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialState = cookieToInitialState(getConfig(), cookies().get("cookie")?.value);

  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${jetbrainsMono.variable} dark`}
      suppressHydrationWarning
    >
      <body className="min-h-screen antialiased">
        <Providers initialState={initialState}>{children}</Providers>
      </body>
    </html>
  );
}
