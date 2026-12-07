import "server-only";

import { Connection, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { z } from "zod";

import { rawToDecimal } from "@/lib/decimal";

export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";

const parsedMintSchema = z.object({
  mint: z.string(),
  tokenAmount: z.object({
    amount: z.string(),
    decimals: z.number().int().nonnegative(),
  }),
});

export type RpcToken = {
  mint: string;
  programId: string;
  amountRaw: string;
  decimals: number;
  amount: string;
};

export type RpcBalances = {
  host: string;
  nativeLamports: string | null;
  nativeAmount: string | null;
  nativeReason: string | null;
  tokens: RpcToken[];
  unreadableAccounts: number;
  notes: string[];
};

export function readSolanaAddress(value: string): string | null {
  try {
    return new PublicKey(value).toBase58();
  } catch {
    return null;
  }
}

function rpcEndpoint(): string {
  const configured = process.env.SOLANA_RPC_URL?.trim();
  return configured ? configured : PUBLIC_RPC;
}

function rpcHost(endpoint: string): string {
  try {
    return new URL(endpoint).host;
  } catch {
    return "Solana RPC";
  }
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Solana RPC request failed.";
  if (/api[-_]?key|token=|secret/i.test(message)) {
    return "Solana RPC request failed.";
  }
  return message.slice(0, 240);
}

export async function readRpcBalances(address: string): Promise<RpcBalances> {
  const endpoint = rpcEndpoint();
  const connection = new Connection(endpoint, "confirmed");
  const owner = new PublicKey(address);
  const notes: string[] = [];
  let nativeLamports: string | null = null;
  let nativeAmount: string | null = null;
  let nativeReason: string | null = null;

  try {
    const lamports = await connection.getBalance(owner, "confirmed");
    if (!Number.isSafeInteger(lamports)) {
      nativeReason =
        "The SOL balance is too large to read exactly from this RPC response.";
    } else {
      nativeLamports = String(lamports);
      nativeAmount = rawToDecimal(nativeLamports, 9);
      if (nativeAmount === null) {
        nativeReason = "The SOL balance could not be converted from lamports.";
      }
    }
  } catch (error) {
    nativeReason = safeError(error);
  }

  const tokens: RpcToken[] = [];
  let unreadableAccounts = 0;
  const programs = [
    ["SPL Token", TOKEN_PROGRAM_ID],
    ["Token-2022", TOKEN_2022_PROGRAM_ID],
  ] as const;

  for (const [label, programId] of programs) {
    try {
      const response = await connection.getParsedTokenAccountsByOwner(
        owner,
        { programId: new PublicKey(programId) },
        "confirmed",
      );
      for (const row of response.value) {
        const parsed = parsedMintSchema.safeParse(row.account.data.parsed?.info);
        if (!parsed.success) {
          unreadableAccounts += 1;
          continue;
        }
        if (parsed.data.tokenAmount.amount === "0") {
          continue;
        }
        const amount = rawToDecimal(
          parsed.data.tokenAmount.amount,
          parsed.data.tokenAmount.decimals,
        );
        if (amount === null || amount === "0") {
          unreadableAccounts += 1;
          continue;
        }
        tokens.push({
          mint: parsed.data.mint,
          programId,
          amountRaw: parsed.data.tokenAmount.amount,
          decimals: parsed.data.tokenAmount.decimals,
          amount,
        });
      }
    } catch (error) {
      notes.push(`${label} balances are not available. ${safeError(error)}`);
    }
  }

  if (LAMPORTS_PER_SOL !== 1_000_000_000) {
    notes.push("This Solana client reported an unexpected lamports-per-SOL constant.");
  }

  return {
    host: rpcHost(endpoint),
    nativeLamports,
    nativeAmount,
    nativeReason,
    tokens,
    unreadableAccounts,
    notes,
  };
}
