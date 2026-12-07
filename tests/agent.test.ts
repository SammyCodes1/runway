import { describe, expect, it } from "vitest";

import { bearerAuthorized } from "@/lib/cron-auth";
import {
  appendCapped,
  newBreachMessages,
  telegramText,
  upsertByAddress,
} from "@/lib/timeline";

describe("cron authorization", () => {
  it("rejects a missing secret, a missing header, and a mismatched bearer", () => {
    expect(bearerAuthorized("Bearer secret-value-1234", undefined)).toBe(false);
    expect(bearerAuthorized("Bearer secret-value-1234", "")).toBe(false);
    expect(bearerAuthorized(null, "secret-value-1234")).toBe(false);
    expect(bearerAuthorized("Bearer other-value-12345", "secret-value-1234")).toBe(false);
    expect(bearerAuthorized("secret-value-1234", "secret-value-1234")).toBe(false);
  });

  it("accepts the exact bearer Vercel sends", () => {
    expect(bearerAuthorized("Bearer secret-value-1234", "secret-value-1234")).toBe(true);
  });
});

describe("breach alerts", () => {
  it("treats the first breach messages as new and repeats as already seen", () => {
    const message = "RAY is 43.52% of the treasury, above your 40% maximum for a single asset.";
    expect(newBreachMessages([], [message])).toEqual([message]);
    expect(newBreachMessages([message], [message])).toEqual([]);
    expect(newBreachMessages([message], [message, "Runway is 0 months."])).toEqual([
      "Runway is 0 months.",
    ]);
  });

  it("builds Telegram text only from the supplied lines and caps it at 4096 characters", () => {
    const text = telegramText({
      address: "Addr",
      runwayLabel: "0 months",
      messages: ["Runway is 0 months."],
    });
    expect(text).toBe("Runway check\nAddr\nRunway: 0 months\nRunway is 0 months.");

    const long = telegramText({
      address: "Addr",
      runwayLabel: "0 months",
      messages: ["x".repeat(5000)],
    });
    expect(long).toHaveLength(4096);
    expect(long.endsWith("...")).toBe(true);
  });
});

describe("agent lists", () => {
  it("keeps the newest item first and drops past the cap", () => {
    expect(appendCapped(["b", "c"], "a", 2)).toEqual(["a", "b"]);
  });

  it("replaces a watch for the same address", () => {
    const saved = upsertByAddress(
      [
        { address: "A", monthlyBurnUsd: "1" },
        { address: "B", monthlyBurnUsd: "2" },
      ],
      { address: "B", monthlyBurnUsd: "9" },
      8,
    );
    expect(saved).toEqual([
      { address: "B", monthlyBurnUsd: "9" },
      { address: "A", monthlyBurnUsd: "1" },
    ]);
  });
});
