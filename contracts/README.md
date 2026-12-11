# CliffVest Smart Contracts

Foundry workspace for **CliffVest**, an on-chain linear token vesting protocol on Ethereum Sepolia.

## Contracts

- `src/MockToken.sol` — Mintable ERC-20 token (`VEST`, 18 decimals) for Sepolia testing.
- `src/TokenVesting.sol` — Linear token vesting with cliff duration, owner-revocable schedules (`revokedAt` timestamp cap preserving `totalAmount`), `ReentrancyGuard`, `SafeERC20`, and paginated schedule queries.

## Setup

```bash
forge install
cp .env.example .env
```

## Build & Test

```bash
forge build
forge test -vvv
forge snapshot
forge fmt --check
```

## Deploy to Sepolia

```bash
forge script script/Deploy.s.sol:Deploy --rpc-url sepolia --broadcast --verify
```

## Sync ABIs to Frontend

```bash
bash script/sync-abi.sh
```
