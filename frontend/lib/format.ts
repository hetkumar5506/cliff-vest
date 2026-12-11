import { BaseError, ContractFunctionRevertedError, formatUnits } from "viem";

export function shortenAddress(address: string): string {
  if (address.length < 10) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function formatTokenAmount(value: bigint, decimals = 18, maxFraction = 2): string {
  const formatted = formatUnits(value, decimals);
  const [intPart, fracPart = ""] = formatted.split(".");
  const intFormatted = Number(intPart).toLocaleString("en-US");
  if (maxFraction === 0 || !fracPart) return intFormatted;
  const trimmed = fracPart.slice(0, maxFraction).replace(/0+$/, "");
  return trimmed ? `${intFormatted}.${trimmed}` : intFormatted;
}

const ERROR_MESSAGES: Record<string, string> = {
  NotOwner: "Only the contract owner can perform this action.",
  Unauthorized: "Only the schedule beneficiary can claim these tokens.",
  NothingToClaim: "No vested tokens are currently available to claim.",
  NotRevocable: "This schedule is not revocable.",
  AlreadyRevoked: "This schedule has already been revoked.",
  ScheduleNotFound: "Vesting schedule not found.",
  ZeroAmount: "Amount must be greater than zero.",
  ZeroAddress: "Address cannot be the zero address.",
  InvalidDuration: "Vesting duration must be greater than zero.",
  CliffExceedsDuration: "Cliff duration cannot exceed vesting duration.",
};

export function parseContractError(err: unknown): string {
  if (err instanceof BaseError) {
    const revertError = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revertError instanceof ContractFunctionRevertedError) {
      const errorName = revertError.data?.errorName;
      if (errorName && ERROR_MESSAGES[errorName]) {
        return ERROR_MESSAGES[errorName];
      }
      if (errorName) return `Contract reverted: ${errorName}`;
    }
    return err.shortMessage || err.message;
  }
  if (err instanceof Error) return err.message;
  return "Transaction failed. Please try again.";
}
