import { timingSafeEqual } from "node:crypto";

export function bearerAuthorized(
  authorization: string | null,
  secret: string | undefined,
): boolean {
  if (!secret) {
    return false;
  }
  const expected = Buffer.from(`Bearer ${secret}`);
  const provided = Buffer.from(authorization ?? "");
  if (expected.length !== provided.length) {
    return false;
  }
  return timingSafeEqual(expected, provided);
}
