import { parseAbiItem, type Address, type PublicClient } from "viem";
import { VESTING_DEPLOY_BLOCK } from "@/lib/contracts";

export const CHUNK_SIZE = 10_000n;

export const SCHEDULE_CREATED = parseAbiItem(
  "event ScheduleCreated(bytes32 indexed scheduleId, address indexed beneficiary, uint256 totalAmount, uint256 start, uint256 cliffDuration, uint256 vestingDuration, bool revocable)"
);
export const TOKENS_CLAIMED = parseAbiItem(
  "event TokensClaimed(bytes32 indexed scheduleId, address indexed beneficiary, uint256 amount)"
);
export const SCHEDULE_REVOKED = parseAbiItem(
  "event ScheduleRevoked(bytes32 indexed scheduleId, address indexed beneficiary, uint256 unvestedReturned)"
);

export interface ActivityEvent {
  type: "ScheduleCreated" | "TokensClaimed" | "ScheduleRevoked";
  scheduleId: string;
  beneficiary: string;
  amount: bigint;
  blockNumber: bigint;
  logIndex: number;
  txHash: string;
}

export async function fetchVestingLogs(
  publicClient: PublicClient,
  vestingAddress: Address
): Promise<ActivityEvent[]> {
  const latest = await publicClient.getBlockNumber();
  const startBlock =
    VESTING_DEPLOY_BLOCK > 0n
      ? VESTING_DEPLOY_BLOCK
      : latest > 50_000n
        ? latest - 50_000n
        : 0n;

  const collected: ActivityEvent[] = [];

  for (let from = startBlock; from <= latest; from += CHUNK_SIZE) {
    const to = from + CHUNK_SIZE - 1n > latest ? latest : from + CHUNK_SIZE - 1n;
    const [created, claimed, revoked] = await Promise.all([
      publicClient.getLogs({
        address: vestingAddress,
        event: SCHEDULE_CREATED,
        fromBlock: from,
        toBlock: to,
      }),
      publicClient.getLogs({
        address: vestingAddress,
        event: TOKENS_CLAIMED,
        fromBlock: from,
        toBlock: to,
      }),
      publicClient.getLogs({
        address: vestingAddress,
        event: SCHEDULE_REVOKED,
        fromBlock: from,
        toBlock: to,
      }),
    ]);

    for (const log of created) {
      collected.push({
        type: "ScheduleCreated",
        scheduleId: log.args.scheduleId ?? "",
        beneficiary: log.args.beneficiary ?? "",
        amount: log.args.totalAmount ?? 0n,
        blockNumber: log.blockNumber,
        logIndex: log.logIndex,
        txHash: log.transactionHash,
      });
    }
    for (const log of claimed) {
      collected.push({
        type: "TokensClaimed",
        scheduleId: log.args.scheduleId ?? "",
        beneficiary: log.args.beneficiary ?? "",
        amount: log.args.amount ?? 0n,
        blockNumber: log.blockNumber,
        logIndex: log.logIndex,
        txHash: log.transactionHash,
      });
    }
    for (const log of revoked) {
      collected.push({
        type: "ScheduleRevoked",
        scheduleId: log.args.scheduleId ?? "",
        beneficiary: log.args.beneficiary ?? "",
        amount: log.args.unvestedReturned ?? 0n,
        blockNumber: log.blockNumber,
        logIndex: log.logIndex,
        txHash: log.transactionHash,
      });
    }
  }

  collected.sort((a, b) => {
    if (b.blockNumber !== a.blockNumber) return b.blockNumber > a.blockNumber ? 1 : -1;
    return b.logIndex - a.logIndex;
  });

  return collected;
}

export async function fetchScheduleCreatedIds(
  publicClient: PublicClient,
  vestingAddress: Address
): Promise<`0x${string}`[]> {
  const latest = await publicClient.getBlockNumber();
  const startBlock =
    VESTING_DEPLOY_BLOCK > 0n
      ? VESTING_DEPLOY_BLOCK
      : latest > 50_000n
        ? latest - 50_000n
        : 0n;

  const ids: `0x${string}`[] = [];
  for (let from = startBlock; from <= latest; from += CHUNK_SIZE) {
    const to = from + CHUNK_SIZE - 1n > latest ? latest : from + CHUNK_SIZE - 1n;
    const logs = await publicClient.getLogs({
      address: vestingAddress,
      event: SCHEDULE_CREATED,
      fromBlock: from,
      toBlock: to,
    });
    for (const l of logs) {
      if (l.args.revocable && l.args.scheduleId) {
        ids.push(l.args.scheduleId as `0x${string}`);
      }
    }
  }
  return ids;
}
