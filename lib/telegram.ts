import "server-only";

import type { TelegramStatus } from "@/lib/timeline";

const ENDPOINT = "https://api.telegram.org";

export type TelegramResult = {
  status: TelegramStatus;
  reason: string | null;
};

export async function sendTelegramAlert(text: string): Promise<TelegramResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
  const chat = process.env.TELEGRAM_CHAT_ID?.trim() ?? "";
  if (!token || !chat) {
    return {
      status: "not-configured",
      reason: "TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is unset.",
    };
  }
  if (text.length < 1 || text.length > 4096) {
    return {
      status: "failed",
      reason: "Telegram text must be 1 to 4096 characters.",
    };
  }

  const chatId = /^-?\d+$/.test(chat) && Number.isSafeInteger(Number(chat)) ? Number(chat) : chat;
  let response: Response;
  try {
    response = await fetch(`${ENDPOINT}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return { status: "failed", reason: "Telegram sendMessage did not respond." };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  const description = telegramDescription(body);
  const accepted =
    response.ok &&
    typeof body === "object" &&
    body !== null &&
    "ok" in body &&
    body.ok === true;
  if (!accepted || isTelegramFailure(body)) {
    return {
      status: "failed",
      reason: publicReason(description ?? `Telegram returned HTTP ${response.status}.`, token),
    };
  }
  return { status: "sent", reason: null };
}

function isTelegramFailure(body: unknown): boolean {
  return typeof body === "object" && body !== null && "ok" in body && body.ok === false;
}

function telegramDescription(body: unknown): string | null {
  if (typeof body !== "object" || body === null || !("description" in body)) {
    return null;
  }
  const description = body.description;
  return typeof description === "string" ? description : null;
}

function publicReason(message: string, token: string): string {
  const redacted = token ? message.split(token).join("[redacted]") : message;
  return redacted.slice(0, 240);
}
