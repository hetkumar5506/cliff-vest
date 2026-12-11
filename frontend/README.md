# CliffVest Frontend

Next.js 14 (App Router) + TypeScript + `wagmi` (v3) + `viem` + Tailwind CSS + `framer-motion` + `reicon-react` dashboard for **CliffVest** on Ethereum Sepolia (and local Anvil `31337`).

## Setup

```bash
npm install
cp .env.example .env.local
```

Set `NEXT_PUBLIC_VESTING_ADDRESS`, `NEXT_PUBLIC_TOKEN_ADDRESS`, `NEXT_PUBLIC_SEPOLIA_RPC_URL`, and `NEXT_PUBLIC_VESTING_DEPLOY_BLOCK` in `.env.local` (or `NEXT_PUBLIC_CHAIN_ID=31337` for local Anvil).

## Development & Build

```bash
npm run dev
npm run lint
npm run build
```
