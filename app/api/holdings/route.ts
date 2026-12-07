import { getHoldings } from "@/lib/holdings";

export async function GET(request: Request) {
  const address = new URL(request.url).searchParams.get("address") ?? "";
  const result = await getHoldings(address);
  return Response.json(result);
}
