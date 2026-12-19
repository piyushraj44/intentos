export interface IntentosFlags {
  policies: boolean;
  detector: boolean;
  masking: boolean;
}

export const FULL: IntentosFlags = { policies: true, detector: true, masking: true };

export const VARIANTS = {
  full: FULL,
  "no-policies": { ...FULL, policies: false },
  "no-detector": { ...FULL, detector: false },
  "no-masking": { ...FULL, masking: false },
} as const satisfies Record<string, IntentosFlags>;

export type Variant = keyof typeof VARIANTS;
export const ABLATIONS: Variant[] = ["no-policies", "no-detector", "no-masking"];

export function flagDiff(a: IntentosFlags, b: IntentosFlags): (keyof IntentosFlags)[] {
  return (Object.keys(a) as (keyof IntentosFlags)[]).filter((k) => a[k] !== b[k]);
}
