import { isAddress, zeroAddress, type Address } from "viem";

const rawVesting = process.env.NEXT_PUBLIC_VESTING_ADDRESS ?? "";
const rawToken = process.env.NEXT_PUBLIC_TOKEN_ADDRESS ?? "";
const rawDeployBlock = process.env.NEXT_PUBLIC_VESTING_DEPLOY_BLOCK ?? "0";

export const VESTING_ADDRESS: Address | null =
  isAddress(rawVesting) && rawVesting !== zeroAddress ? rawVesting : null;

export const TOKEN_ADDRESS: Address | null =
  isAddress(rawToken) && rawToken !== zeroAddress ? rawToken : null;

export const VESTING_DEPLOY_BLOCK: bigint = /^\d+$/.test(rawDeployBlock)
  ? BigInt(rawDeployBlock)
  : 0n;

export const isContractsConfigured = Boolean(VESTING_ADDRESS && TOKEN_ADDRESS);
