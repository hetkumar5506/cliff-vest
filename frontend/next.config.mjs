/** @type {import('next').NextConfig} */
const nextConfig = {
  webpack: (config, { webpack }) => {
    // Optional @wagmi/connectors peers not installed in this app
    config.resolve.alias = {
      ...config.resolve.alias,
      "@safe-global/safe-apps-sdk": false,
      "@safe-global/safe-apps-provider": false,
      "@walletconnect/ethereum-provider": false,
    };
    config.plugins.push(
      new webpack.IgnorePlugin({
        resourceRegExp:
          /^(mppx\/client|@base-org\/account|@coinbase\/wallet-sdk|@metamask\/connect-evm|porto(\/internal)?|accounts)$/,
      })
    );
    return config;
  },
};

export default nextConfig;
