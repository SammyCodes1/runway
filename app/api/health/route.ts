import { getSolPriceUsd } from "@/lib/coingecko";

export async function GET() {
  const result = await getSolPriceUsd();
  return Response.json(result);
}
