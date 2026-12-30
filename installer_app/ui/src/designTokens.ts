/**
 * Shared design tokens for the compact (non-dashboard) Velo Installer UI.
 * Frozen by chief architect (6.3). Seats MUST import/use these values and MUST NOT modify.
 *
 * Sources:
 * - Sujay Raj (x.com/Sujay__Raj/status/2137911182065639748): strict 4/8pt scale 4/8/12/16/24/32/48, no arbitrary values
 * - Topinspo vocabulary (docs/design-notes/vocab-extract.md): card radius 12px, control radius 8px, concentric inner = outer - padding
 * - gkurttech unslop: no colored left borders, no extra text, no nested modals, plain copy, badges for exceptions only, no layout shift
 */

export const SPACE = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const RADIUS = {
  card: 12,
  control: 8,
  nested: 4,
} as const;

export const MOTION = {
  fast: 150,
  base: 200,
  slow: 300,
  easeOut: "cubic-bezier(0, 0, 0.58, 1)",
} as const;

/** Compact target native window size (not a 1400px dashboard). */
export const WINDOW_SIZE = {
  width: 860,
  height: 600,
  minWidth: 800,
  minHeight: 560,
} as const;

/** Tailwind-safe classes restricted to the 4/8pt scale and 12/8px radii. */
export const TAILWIND_SCALE = {
  card: "rounded-xl border border-border-button-default bg-background-primary-default",
  innerBlock: "rounded-lg bg-background-secondary-default",
  input: "rounded-lg border border-border-button-default bg-background-primary-default",
  label: "text-caption-1-medium text-text-secondary",
  body: "text-body-2-regular text-text-primary",
  muted: "text-body-2-regular text-text-secondary",
  caption: "text-caption-1-regular text-text-secondary",
  title: "text-headline-semibold text-text-primary",
  nums: "tabular-nums",
} as const;
