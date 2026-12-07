const NUMBER = /\d+(?:\.\d+)?/g;

export function numberTokens(text: string): string[] {
  return text.match(NUMBER) ?? [];
}

export function foreignNumbers(source: string, explanation: string): string[] {
  const allowed = new Set(numberTokens(source));
  return numberTokens(explanation).filter((token) => !allowed.has(token));
}
