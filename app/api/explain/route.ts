import { explainCheck } from "@/lib/explain";
import { checkBodySchema, runPolicyCheck } from "@/lib/run-check";

function checkedAt(): string {
  return new Date().toISOString();
}

export async function POST(request: Request) {
  if (!process.env.OPENAI_API_KEY?.trim()) {
    return Response.json({
      ok: false,
      checkedAt: checkedAt(),
      reason: "OPENAI_API_KEY is unset.",
    });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({
      ok: false,
      checkedAt: checkedAt(),
      reason: "The explanation body was not JSON.",
    });
  }

  const parsed = checkBodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({
      ok: false,
      checkedAt: checkedAt(),
      reason: "The explanation body is missing an address or uses an unexpected field type.",
    });
  }

  const result = await runPolicyCheck(parsed.data);
  if (!result.ok) {
    return Response.json({
      ok: false,
      checkedAt: checkedAt(),
      reason: result.reason,
    });
  }

  const explained = await explainCheck(result);
  return Response.json({
    ok: explained.ok,
    checkedAt: checkedAt(),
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
    explanation: explained.ok ? explained.explanation : null,
    reason: explained.ok ? null : explained.reason,
  });
}
