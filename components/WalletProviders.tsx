"use client";

import { WalletProvider, useWallet } from "@solana/wallet-adapter-react";
import { useMemo } from "react";

export function WalletProviders({ children }: { children: React.ReactNode }) {
  const wallets = useMemo(() => [], []);
  return (
    <WalletProvider wallets={wallets} autoConnect>
      {children}
    </WalletProvider>
  );
}

export function WalletConnect() {
  const { wallets, select, connected, connecting, publicKey, disconnect } = useWallet();

  if (connected && publicKey) {
    return (
      <div className="actions">
        <p className="note break">{publicKey.toBase58()}</p>
        <button type="button" className="btn-quiet" onClick={() => void disconnect()}>
          Disconnect
        </button>
      </div>
    );
  }

  if (wallets.length === 0) {
    return (
      <p className="note">
        No wallet extension was detected. Install Phantom or Solflare, then reload this page.
      </p>
    );
  }

  return (
    <div className="actions">
      {wallets.map((wallet) => (
        <button
          key={wallet.adapter.name}
          type="button"
          className="btn-quiet"
          disabled={connecting}
          onClick={() => {
            select(wallet.adapter.name);
            void wallet.adapter.connect();
          }}
        >
          Connect {wallet.adapter.name}
        </button>
      ))}
    </div>
  );
}
