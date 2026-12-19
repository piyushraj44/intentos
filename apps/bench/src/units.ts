export const NS_PER_MS = 1_000_000;
export const NS_PER_S = 1_000_000_000;

export function nsToMs(ns: number | null): number | null {
  return ns === null ? null : ns / NS_PER_MS;
}

export function nsToS(ns: number | null): number | null {
  return ns === null ? null : ns / NS_PER_S;
}

export interface Sum {
  value: number;
  partial: boolean;
  missing: number;
}

export function sumNullable(values: (number | null)[]): Sum {
  let value = 0;
  let missing = 0;
  for (const v of values) {
    if (v === null) missing++;
    else value += v;
  }
  return { value, partial: missing > 0, missing };
}
