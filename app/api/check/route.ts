import { checkBodySchema, runPolicyCheck } from "@/lib/run-check";

function checkedAt(): string {
  return new Date().toISOString();
}

export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({
      ok: false,
      checkedAt: checkedAt(),
      reason: "The check body was not JSON.",
    });
  }

  const parsed = checkBodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({
      ok: false,
      checkedAt: checkedAt(),
      reason: "The check body is missing an address or uses an unexpected field type.",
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

  return Response.json({
    ...result,
    checkedAt: checkedAt(),
  });
}
