/** @type {import('next').NextConfig} */
const nextConfig = {
  webpack: (config) => {
    // Optional @wagmi/connectors & viem/tempo peers not installed in this app
    config.resolve.alias = {
      ...config.resolve.alias,
      "@safe-global/safe-apps-sdk": false,
      "@safe-global/safe-apps-provider": false,
      "@walletconnect/ethereum-provider": false,
      "@base-org/account": false,
      "@coinbase/wallet-sdk": false,
      "@metamask/connect-evm": false,
      "mppx/client": false,
      "porto": false,
      "porto/internal": false,
      "accounts": false,
    };
    return config;
  },
};

export default nextConfig;
