import { cookieStorage, createConfig, createStorage, fallback, http } from "wagmi";
import { anvil, sepolia } from "wagmi/chains";
import { injected } from "wagmi/connectors";

const chainIdEnv = process.env.NEXT_PUBLIC_CHAIN_ID;
export const isAnvil = chainIdEnv === "31337";
export const TARGET_CHAIN = isAnvil ? anvil : sepolia;

const sepoliaRpcUrl =
  process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
const anvilRpcUrl = process.env.NEXT_PUBLIC_ANVIL_RPC_URL || "http://127.0.0.1:8545";

export function getConfig() {
  return createConfig({
    chains: [TARGET_CHAIN],
    connectors: [injected()],
    ssr: true,
    storage: createStorage({
      storage: cookieStorage,
    }),
    transports: {
      [anvil.id]: http(anvilRpcUrl),
      [sepolia.id]: fallback([
        http(sepoliaRpcUrl),
        http("https://rpc.sepolia.org"),
        http(),
      ]),
    },
  });
}

declare module "wagmi" {
  interface Register {
    config: ReturnType<typeof getConfig>;
  }
}
