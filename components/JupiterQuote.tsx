"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { useState } from "react";

import { uiToRaw } from "@/lib/decimal";
import { STABLE_MINTS } from "@/lib/stables";

type Quote = {
  inAmount: string;
  outAmount: string;
  priceImpact: number;
  capped: boolean;
  requestId: string;
  transaction: string | null;
  fetchedAt: string;
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index] ?? 0);
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function JupiterQuote({
  sellMint,
  sellAmount,
  decimals,
  maxPriceImpactPct,
}: {
  sellMint: string;
  sellAmount: string | null;
  decimals: number | null;
  maxPriceImpactPct: string;
}) {
  const { publicKey, signTransaction, connected } = useWallet();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [explorer, setExplorer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const amountRaw =
    sellAmount !== null && decimals !== null ? uiToRaw(sellAmount, decimals) : null;

  async function loadQuote(taker?: string): Promise<Quote | null> {
    if (amountRaw === null) {
      setStatus("Not available. This step has no token amount or decimals.");
      return null;
    }
    const response = await fetch("/api/jupiter/order", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        inputMint: sellMint,
        outputMint: STABLE_MINTS.USDC,
        amountRaw,
        maxPriceImpactPct,
        taker,
      }),
    });
    const body = (await response.json()) as {
      ok: boolean;
      reason?: string;
      order?: Quote;
    };
    if (!body.ok || !body.order) {
      setQuote(null);
      setStatus(body.reason ?? "Jupiter quote is not available.");
      return null;
    }
    setQuote(body.order);
    setStatus(null);
    return body.order;
  }

  async function signSwap() {
    if (!publicKey || !signTransaction) {
      setStatus("Connect a wallet first. This signs a mainnet swap.");
      return;
    }
    setBusy(true);
    setExplorer(null);
    try {
      const order = await loadQuote(publicKey.toBase58());
      if (!order?.transaction) {
        return;
      }
      const transaction = VersionedTransaction.deserialize(base64ToBytes(order.transaction));
      const signed = await signTransaction(transaction);
      const execute = await fetch("/api/jupiter/execute", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          signedTransaction: bytesToBase64(signed.serialize()),
          requestId: order.requestId,
        }),
      });
      const result = (await execute.json()) as {
        ok: boolean;
        reason?: string;
        explorer?: string;
        signature?: string;
      };
      if (!result.ok || !result.explorer) {
        setStatus(result.reason ?? "The swap was not confirmed.");
        return;
      }
      setExplorer(result.explorer);
      setStatus(`Signed. ${result.signature ?? ""}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "The wallet did not sign.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <p className="help">
        Jupiter <span className="mono">GET /swap/v2/order</span>. Price impact is Jupiter's
        percentage points. -0.1 means -0.1%.
      </p>
      <div className="actions">
        <button
          type="button"
          className="btn-quiet"
          disabled={busy || amountRaw === null}
          onClick={() => {
            setBusy(true);
            void loadQuote().finally(() => setBusy(false));
          }}
        >
          Check Jupiter price impact
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy || !connected || amountRaw === null}
          onClick={() => void signSwap()}
        >
          Sign swap with wallet
        </button>
      </div>
      {quote ? (
        <dl className="source">
          <div>
            <dt>Jupiter inAmount</dt>
            <dd className="num">{quote.inAmount}</dd>
          </div>
          <div>
            <dt>Jupiter outAmount</dt>
            <dd className="num">{quote.outAmount}</dd>
          </div>
          <div>
            <dt>Jupiter priceImpact</dt>
            <dd className="num">{quote.priceImpact}</dd>
          </div>
          <div>
            <dt>Capped to stay inside the impact limit</dt>
            <dd>{quote.capped ? "Yes" : "No"}</dd>
          </div>
          <div>
            <dt>Fetched at</dt>
            <dd className="num">{quote.fetchedAt}</dd>
          </div>
        </dl>
      ) : null}
      {status ? <p className="note">{status}</p> : null}
      {explorer ? (
        <a href={explorer}>Open the transaction on Solana Explorer</a>
      ) : null}
    </div>
  );
}
