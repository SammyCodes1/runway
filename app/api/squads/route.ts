import { detectSquads } from "@/lib/squads";

export async function GET(request: Request) {
  const address = new URL(request.url).searchParams.get("address") ?? "";
  const result = await detectSquads(address);
  return Response.json(result);
}
