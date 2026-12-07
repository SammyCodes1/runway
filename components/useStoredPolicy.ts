"use client";

import { useSyncExternalStore } from "react";

import type { Policy } from "@/lib/policy";
import { STABLE_MINTS } from "@/lib/stables";

export const DEFAULT_POLICY: Policy = {
  minRunwayMonths: "6",
  monthlyBurnUsd: "",
  maxSingleAssetPct: "40",
  minLiquidityUsd: "50000",
  maxPriceImpactPct: "1",
  stableMints: [STABLE_MINTS.USDC, STABLE_MINTS.USDT],
};

const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function storageKey(address: string): string {
  return `runway-policy:${address}`;
}

function parsePolicy(raw: string | null): Policy {
  if (!raw) {
    return DEFAULT_POLICY;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<Policy>;
    if (!parsed || typeof parsed !== "object") {
      return DEFAULT_POLICY;
    }
    return {
      minRunwayMonths:
        typeof parsed.minRunwayMonths === "string"
          ? parsed.minRunwayMonths
          : DEFAULT_POLICY.minRunwayMonths,
      monthlyBurnUsd:
        typeof parsed.monthlyBurnUsd === "string" ? parsed.monthlyBurnUsd : "",
      maxSingleAssetPct:
        typeof parsed.maxSingleAssetPct === "string"
          ? parsed.maxSingleAssetPct
          : DEFAULT_POLICY.maxSingleAssetPct,
      minLiquidityUsd:
        typeof parsed.minLiquidityUsd === "string"
          ? parsed.minLiquidityUsd
          : DEFAULT_POLICY.minLiquidityUsd,
      maxPriceImpactPct:
        typeof parsed.maxPriceImpactPct === "string"
          ? parsed.maxPriceImpactPct
          : DEFAULT_POLICY.maxPriceImpactPct,
      stableMints:
        Array.isArray(parsed.stableMints) &&
        parsed.stableMints.length > 0 &&
        parsed.stableMints.every((mint) => typeof mint === "string")
          ? parsed.stableMints
          : DEFAULT_POLICY.stableMints,
    };
  } catch {
    return DEFAULT_POLICY;
  }
}

const cache = new Map<string, { raw: string | null; policy: Policy }>();

function readSnapshot(address: string): Policy {
  const raw = window.localStorage.getItem(storageKey(address));
  const hit = cache.get(address);
  if (hit && hit.raw === raw) {
    return hit.policy;
  }
  const policy = parsePolicy(raw);
  cache.set(address, { raw, policy });
  return policy;
}

export function writeStoredPolicy(address: string, policy: Policy): void {
  const raw = JSON.stringify(policy);
  window.localStorage.setItem(storageKey(address), raw);
  cache.set(address, { raw, policy });
  emit();
}

export function useStoredPolicy(address: string): Policy {
  return useSyncExternalStore(
    subscribe,
    () => readSnapshot(address),
    () => DEFAULT_POLICY,
  );
}
