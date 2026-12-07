import { describe, expect, it } from "vitest";

import { foreignNumbers } from "@/lib/explain-text";

const source = JSON.stringify({
  totalValueUsd: "33.0067020979368",
  runwayLabel: "Set a monthly burn",
  breaches: [
    {
      message: "RAY is 43.47% of the treasury, above your 40% maximum for a single asset.",
      current: "43.47",
      limit: "40",
    },
  ],
});

describe("explanation figures", () => {
  it("accepts prose that repeats only figures from the check", () => {
    const text =
      "RAY is 43.47% of the treasury, above the 40% maximum. The total is 33.0067020979368 USD.";
    expect(foreignNumbers(source, text)).toEqual([]);
  });

  it("accepts prose with no numerals", () => {
    expect(foreignNumbers(source, "Set a monthly burn before runway can be counted.")).toEqual(
      [],
    );
  });

  it("rejects a rounded or new figure", () => {
    expect(foreignNumbers(source, "RAY is about 43% of the treasury.")).toEqual(["43"]);
    expect(foreignNumbers(source, "The treasury is worth 100 USD.")).toContain("100");
  });
});
