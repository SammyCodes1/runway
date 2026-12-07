export type TimelineBreach = {
  kind: string;
  message: string;
  current: string;
  limit: string;
};

export type TelegramStatus = "not-configured" | "sent" | "failed" | "not-needed";

export type TimelineEntry = {
  checkedAt: string;
  address: string;
  source: "manual" | "cron";
  ok: boolean;
  reason: string | null;
  runwayLabel: string | null;
  totalValueUsd: string | null;
  breaches: TimelineBreach[];
  telegram: TelegramStatus | null;
  telegramReason: string | null;
};

export function newBreachMessages(previous: string[], next: string[]): string[] {
  const seen = new Set(previous);
  return next.filter((message) => !seen.has(message));
}

export function telegramText(input: {
  address: string;
  runwayLabel: string;
  messages: string[];
}): string {
  const lines = ["Runway check", input.address, `Runway: ${input.runwayLabel}`, ...input.messages];
  const text = lines.join("\n");
  if (text.length <= 4096) {
    return text;
  }
  return `${text.slice(0, 4093)}...`;
}

export function appendCapped<T>(items: T[], next: T, max: number): T[] {
  return [next, ...items].slice(0, max);
}

export function upsertByAddress<T extends { address: string }>(
  items: T[],
  next: T,
  max: number,
): T[] {
  const rest = items.filter((item) => item.address !== next.address);
  return [next, ...rest].slice(0, max);
}
