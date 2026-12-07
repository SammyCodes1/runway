import "server-only";

import { z } from "zod";

import { foreignNumbers } from "@/lib/explain-text";
import type { CheckSuccess } from "@/lib/run-check";

const MODEL = "gpt-4o-mini";
const URL = "https://api.openai.com/v1/chat/completions";

const completionSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullable(),
        }),
      }),
    )
    .min(1),
});

export function explanationSource(result: CheckSuccess): string {
  return JSON.stringify({
    address: result.address,
    totalValueUsd: result.totalValueUsd,
    runwayLabel: result.runwayLabel,
    runwayNote: result.runwayNote,
    breaches: result.breaches.map((breach) => ({
      kind: breach.kind,
      message: breach.message,
      current: breach.current,
      limit: breach.limit,
    })),
    unchecked: result.unchecked,
  });
}

export async function explainCheck(
  result: CheckSuccess,
): Promise<{ ok: true; explanation: string } | { ok: false; reason: string }> {
  const key = process.env.OPENAI_API_KEY?.trim() ?? "";
  if (!key) {
    return { ok: false, reason: "OPENAI_API_KEY is unset." };
  }

  const source = explanationSource(result);
  let response: Response;
  try {
    response = await fetch(URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        max_tokens: 300,
        messages: [
          {
            role: "system",
            content:
              "Explain this treasury check in two or three sentences. Repeat figures exactly as written in the JSON, including every decimal. Do not round, estimate, convert, or write any numeral that is not in the JSON. Do not claim a partnership with CoinGecko.",
          },
          { role: "user", content: source },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    return { ok: false, reason: "The explanation request did not respond." };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return {
      ok: false,
      reason: `The explanation response was not JSON (HTTP ${response.status}).`,
    };
  }

  if (!response.ok) {
    return { ok: false, reason: publicOpenAiReason(body, response.status, key) };
  }

  const parsed = completionSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "The explanation response did not match the documented shape.",
    };
  }

  const text = parsed.data.choices[0]?.message.content?.trim() ?? "";
  if (!text) {
    return { ok: false, reason: "The explanation was empty." };
  }
  if (foreignNumbers(source, text).length > 0) {
    return {
      ok: false,
      reason: "Not available. The explanation included a figure that was not in the check result.",
    };
  }
  return { ok: true, explanation: text };
}

function publicOpenAiReason(body: unknown, status: number, key: string): string {
  let message = `The explanation request returned HTTP ${status}.`;
  if (typeof body === "object" && body !== null && "error" in body) {
    const error = body.error;
    if (
      typeof error === "object" &&
      error !== null &&
      "message" in error &&
      typeof error.message === "string"
    ) {
      message = error.message;
    }
  }
  const redacted = key ? message.split(key).join("[redacted]") : message;
  return redacted.slice(0, 240);
}
