import "server-only";

import * as multisig from "@sqds/multisig";
import {
  AddressLookupTableAccount,
  Connection,
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";

import { quoteWithinImpact } from "@/lib/jupiter";

const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";

export type SquadsDetection =
  | {
      ok: true;
      kind: "multisig";
      multisig: string;
      vault: string;
      vaultIndex: number;
      threshold: number;
      members: string[];
      transactionIndex: string;
    }
  | {
      ok: true;
      kind: "not-multisig";
      reason: string;
    }
  | { ok: false; reason: string };

function rpcEndpoint(): string {
  const configured = process.env.SOLANA_RPC_URL?.trim();
  return configured ? configured : PUBLIC_RPC;
}

function connection(): Connection {
  return new Connection(rpcEndpoint(), "confirmed");
}

export async function detectSquads(address: string): Promise<SquadsDetection> {
  let pubkey: PublicKey;
  try {
    pubkey = new PublicKey(address);
  } catch {
    return { ok: false, reason: "That is not a Solana address." };
  }

  const info = await connection().getAccountInfo(pubkey);
  if (!info || !info.owner.equals(multisig.PROGRAM_ID)) {
    return {
      ok: true,
      kind: "not-multisig",
      reason:
        "This address is not a Squads v4 multisig account. The documented vault-check endpoint returned HTTP 403, so a vault address cannot be confirmed from here. Paste the multisig account address from the Squad settings page. Wallet signing and JSON export still work.",
    };
  }

  try {
    const account = await multisig.accounts.Multisig.fromAccountAddress(
      connection(),
      pubkey,
    );
    const vaultIndex = 0;
    const [vault] = multisig.getVaultPda({
      multisigPda: pubkey,
      index: vaultIndex,
    });
    return {
      ok: true,
      kind: "multisig",
      multisig: pubkey.toBase58(),
      vault: vault.toBase58(),
      vaultIndex,
      threshold: account.threshold,
      members: account.members.map((member) => member.key.toBase58()),
      transactionIndex: account.transactionIndex.toString(),
    };
  } catch {
    return {
      ok: true,
      kind: "not-multisig",
      reason:
        "This account is owned by the Squads v4 program, but it did not match the multisig account shape.",
    };
  }
}

export async function buildSquadsProposal(input: {
  multisig: string;
  member: string;
  inputMint: string;
  outputMint: string;
  amountRaw: string;
  maxPriceImpactPct: string;
  vaultIndex?: number;
}): Promise<
  | {
      ok: true;
      transaction: string;
      transactionIndex: string;
      vault: string;
      multisig: string;
    }
  | { ok: false; reason: string }
> {
  const detected = await detectSquads(input.multisig);
  if (!detected.ok || detected.kind !== "multisig") {
    return {
      ok: false,
      reason:
        detected.ok && detected.kind === "not-multisig"
          ? detected.reason
          : "This address is not a Squads v4 multisig account.",
    };
  }
  if (!detected.members.includes(input.member)) {
    return {
      ok: false,
      reason: "The connected wallet is not a member of this multisig.",
    };
  }

  const vaultIndex = input.vaultIndex ?? detected.vaultIndex;
  const multisigPda = new PublicKey(detected.multisig);
  const [vault] = multisig.getVaultPda({
    multisigPda,
    index: vaultIndex,
  });
  const member = new PublicKey(input.member);
  const quote = await quoteWithinImpact({
    inputMint: input.inputMint,
    outputMint: input.outputMint,
    amount: input.amountRaw,
    maxPriceImpactPct: input.maxPriceImpactPct,
    taker: vault.toBase58(),
  });
  if (!quote.ok || !quote.order.transaction) {
    return {
      ok: false,
      reason: quote.ok
        ? "Jupiter did not return a transaction for the vault."
        : quote.reason,
    };
  }

  const jupiterTx = VersionedTransaction.deserialize(
    Buffer.from(quote.order.transaction, "base64"),
  );
  const lookupKeys =
    "addressTableLookups" in jupiterTx.message
      ? jupiterTx.message.addressTableLookups.map((lookup) => lookup.accountKey)
      : [];
  const lookupAccounts: AddressLookupTableAccount[] = [];
  for (const key of lookupKeys) {
    const loaded = await connection().getAddressLookupTable(key);
    if (!loaded.value) {
      return {
        ok: false,
        reason:
          "Jupiter used an address lookup table that could not be loaded. Wallet signing and JSON export still work.",
      };
    }
    lookupAccounts.push(loaded.value);
  }

  let innerMessage: TransactionMessage;
  try {
    innerMessage = TransactionMessage.decompile(jupiterTx.message, {
      addressLookupTableAccounts: lookupAccounts,
    });
  } catch {
    return {
      ok: false,
      reason:
        "The Jupiter transaction could not be turned into a Squads vault message. Wallet signing and JSON export still work.",
    };
  }

  const account = await multisig.accounts.Multisig.fromAccountAddress(
    connection(),
    multisigPda,
  );
  const transactionIndex = BigInt(account.transactionIndex.toString()) + BigInt(1);
  const requiredSigners = jupiterTx.message.header.numRequiredSignatures;
  const ephemeralSigners = requiredSigners > 1 ? requiredSigners - 1 : 0;
  const vaultIx = multisig.instructions.vaultTransactionCreate({
    multisigPda,
    transactionIndex,
    creator: member,
    vaultIndex,
    ephemeralSigners,
    transactionMessage: innerMessage,
    addressLookupTableAccounts: lookupAccounts,
    memo: "Runway swap into USDC",
  });
  const proposalIx = multisig.instructions.proposalCreate({
    multisigPda,
    transactionIndex,
    creator: member,
  });
  const { blockhash } = await connection().getLatestBlockhash("confirmed");
  const outer = new TransactionMessage({
    payerKey: member,
    recentBlockhash: blockhash,
    instructions: [vaultIx, proposalIx],
  }).compileToV0Message();
  const tx = new VersionedTransaction(outer);
  return {
    ok: true,
    transaction: Buffer.from(tx.serialize()).toString("base64"),
    transactionIndex: transactionIndex.toString(),
    vault: vault.toBase58(),
    multisig: detected.multisig,
  };
}

export async function sendSignedTransaction(
  signedTransaction: string,
): Promise<{ ok: true; signature: string } | { ok: false; reason: string }> {
  try {
    const tx = VersionedTransaction.deserialize(
      Buffer.from(signedTransaction, "base64"),
    );
    const signature = await connection().sendRawTransaction(tx.serialize(), {
      skipPreflight: false,
    });
    return { ok: true, signature };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The transaction was not sent.";
    if (/api[-_]?key|token=/i.test(message)) {
      return { ok: false, reason: "The transaction was not sent." };
    }
    return { ok: false, reason: message.slice(0, 240) };
  }
}
