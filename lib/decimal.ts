const DECIMAL = /^-?\d+(\.\d+)?$/;

type Parts = {
  sign: 1 | -1;
  digits: bigint;
  scale: number;
};

function split(value: string): Parts | null {
  if (!DECIMAL.test(value)) {
    return null;
  }
  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [whole, fraction = ""] = unsigned.split(".");
  const digits = BigInt(whole + fraction);
  return {
    sign: negative ? -1 : 1,
    digits,
    scale: fraction.length,
  };
}

const ZERO = BigInt(0);
const TEN = BigInt(10);
const TWO = BigInt(2);
const TEN_THOUSAND = BigInt(10000);

function formatDigits(signed: bigint, scale: number): string {
  const negative = signed < ZERO;
  const absolute = negative ? -signed : signed;
  const text = absolute.toString().padStart(scale + 1, "0");
  const cut = text.length - scale;
  const whole = text.slice(0, cut);
  const fraction = scale > 0 ? text.slice(cut).replace(/0+$/, "") : "";
  const body = fraction.length > 0 ? `${whole}.${fraction}` : whole;
  if (body === "0") {
    return "0";
  }
  return negative ? `-${body}` : body;
}

export function uiToRaw(amount: string, decimals: number): string | null {
  if (decimals < 0 || decimals > 18) {
    return null;
  }
  const factor = TEN ** BigInt(decimals);
  const product = multiplyDecimal(amount, factor.toString());
  if (product === null) {
    return null;
  }
  const raw = divideRound(product, "1", 0);
  if (raw === null || raw.includes(".")) {
    return null;
  }
  return raw;
}

export function rawToDecimal(raw: string, decimals: number): string | null {
  if (!/^\d+$/.test(raw) || decimals < 0 || decimals > 30) {
    return null;
  }
  return formatDigits(BigInt(raw), decimals);
}

export function addDecimal(left: string, right: string): string | null {
  const a = split(left);
  const b = split(right);
  if (!a || !b) {
    return null;
  }
  const scale = Math.max(a.scale, b.scale);
  const aDigits = a.digits * TEN ** BigInt(scale - a.scale) * BigInt(a.sign);
  const bDigits = b.digits * TEN ** BigInt(scale - b.scale) * BigInt(b.sign);
  return formatDigits(aDigits + bDigits, scale);
}

export function sumDecimals(values: string[]): string | null {
  return values.reduce<string | null>((total, value) => {
    if (total === null) {
      return null;
    }
    return addDecimal(total, value);
  }, "0");
}

export function multiplyDecimal(left: string, right: string): string | null {
  const a = split(left);
  const b = split(right);
  if (!a || !b) {
    return null;
  }
  const sign = a.sign * b.sign;
  return formatDigits(a.digits * b.digits * BigInt(sign), a.scale + b.scale);
}

export function compareDecimal(left: string, right: string): -1 | 0 | 1 | null {
  const a = split(left);
  const b = split(right);
  if (!a || !b) {
    return null;
  }
  const scale = Math.max(a.scale, b.scale);
  const aDigits = a.digits * TEN ** BigInt(scale - a.scale) * BigInt(a.sign);
  const bDigits = b.digits * TEN ** BigInt(scale - b.scale) * BigInt(b.sign);
  if (aDigits < bDigits) {
    return -1;
  }
  if (aDigits > bDigits) {
    return 1;
  }
  return 0;
}

export function subtractDecimal(left: string, right: string): string | null {
  if (right === "0") {
    return left;
  }
  const negated = right.startsWith("-") ? right.slice(1) : `-${right}`;
  return addDecimal(left, negated);
}

export function divideRound(
  numerator: string,
  denominator: string,
  places: number,
): string | null {
  const n = split(numerator);
  const d = split(denominator);
  if (!n || !d || d.digits === ZERO || places < 0 || places > 18) {
    return null;
  }
  const scale = Math.max(n.scale, d.scale);
  const nDigits = n.digits * TEN ** BigInt(scale - n.scale);
  const dDigits = d.digits * TEN ** BigInt(scale - d.scale);
  if (dDigits === ZERO) {
    return null;
  }
  const factor = TEN ** BigInt(places);
  const negative = n.sign !== d.sign;
  const rounded = (nDigits * factor + dDigits / TWO) / dDigits;
  return formatDigits(negative ? -rounded : rounded, places);
}

export function percentOf(part: string, whole: string): string | null {
  const p = split(part);
  const w = split(whole);
  if (!p || !w || w.digits === ZERO) {
    return null;
  }
  const scale = Math.max(p.scale, w.scale);
  const partDigits = p.digits * TEN ** BigInt(scale - p.scale);
  const wholeDigits = w.digits * TEN ** BigInt(scale - w.scale);
  if (wholeDigits === ZERO) {
    return null;
  }
  const numerator = partDigits * TEN_THOUSAND;
  const rounded = (numerator + wholeDigits / TWO) / wholeDigits;
  const text = rounded.toString().padStart(3, "0");
  const wholePart = text.slice(0, -2);
  const fraction = text.slice(-2).replace(/0+$/, "");
  const body = fraction.length > 0 ? `${wholePart}.${fraction}` : wholePart;
  return body === "0" ? "0" : body;
}
