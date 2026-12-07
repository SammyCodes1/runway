"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { useEffect, useState } from "react";

import { uiToRaw } from "@/lib/decimal";
import { STABLE_MINTS } from "@/lib/stables";

type Detection =
  | {
      ok: true;
      kind: "multisig";
      multisig: string;
      vault: string;
      threshold: number;
      members: string[];
      transactionIndex: string;
    }
  | { ok: true; kind: "not-multisig"; reason: string }
  | { ok: false; reason: string };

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

export function SquadsStatus({ address }: { address: string }) {
  const [status, setStatus] = useState<Detection | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/squads?address=${encodeURIComponent(address)}`)
      .then((response) => response.json() as Promise<Detection>)
      .then((body) => {
        if (!cancelled) {
          setStatus(body);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatus({ ok: false, reason: "The Squads check could not be loaded." });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [address]);

  if (!status) {
    return <p className="note">Checking whether this address is a Squads multisig…</p>;
  }
  if (!status.ok || status.kind === "not-multisig") {
    return <p className="note">{status.reason}</p>;
  }
  return (
    <p className="note">
      Squads v4 multisig. Vault 0 is <span className="break">{status.vault}</span>. Threshold{" "}
      {status.threshold}. Next transaction index would be{" "}
      {String(BigInt(status.transactionIndex) + BigInt(1))}. Do not send assets to the multisig
      account itself.
    </p>
  );
}

export function SquadsProposalButton({
  address,
  sellMint,
  sellAmount,
  decimals,
  maxPriceImpactPct,
}: {
  address: string;
  sellMint: string;
  sellAmount: string | null;
  decimals: number | null;
  maxPriceImpactPct: string;
}) {
  const { publicKey, signTransaction, connected } = useWallet();
  const [message, setMessage] = useState<string | null>(null);
  const [explorer, setExplorer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const amountRaw =
    sellAmount !== null && decimals !== null ? uiToRaw(sellAmount, decimals) : null;

  async function createProposal() {
    if (!publicKey || !signTransaction) {
      setMessage("Connect a wallet that is a member of this multisig.");
      return;
    }
    if (amountRaw === null) {
      setMessage("Not available. This step has no token amount or decimals.");
      return;
    }
    setBusy(true);
    setExplorer(null);
    try {
      const built = await fetch("/api/squads/proposal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          multisig: address,
          member: publicKey.toBase58(),
          inputMint: sellMint,
          outputMint: STABLE_MINTS.USDC,
          amountRaw,
          maxPriceImpactPct,
        }),
      });
      const proposal = (await built.json()) as {
        ok: boolean;
        reason?: string;
        transaction?: string;
      };
      if (!proposal.ok || !proposal.transaction) {
        setMessage(proposal.reason ?? "The Squads proposal was not built.");
        return;
      }
      const transaction = VersionedTransaction.deserialize(
        base64ToBytes(proposal.transaction),
      );
      const signed = await signTransaction(transaction);
      const sent = await fetch("/api/squads/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          signedTransaction: bytesToBase64(signed.serialize()),
        }),
      });
      const result = (await sent.json()) as {
        ok: boolean;
        reason?: string;
        explorer?: string;
      };
      if (!result.ok || !result.explorer) {
        setMessage(result.reason ?? "The proposal was not sent.");
        return;
      }
      setExplorer(result.explorer);
      setMessage("Proposal created. Members still have to approve it in Squads.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The wallet did not sign.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <button
        type="button"
        className="btn-quiet"
        disabled={busy || !connected || amountRaw === null}
        onClick={() => void createProposal()}
      >
        Create Squads proposal
      </button>
      {message ? <p className="note">{message}</p> : null}
      {explorer ? <a href={explorer}>Open the proposal transaction</a> : null}
    </div>
  );
}
