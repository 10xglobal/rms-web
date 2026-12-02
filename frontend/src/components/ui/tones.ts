/**
 * Shared colour tones used by icon tiles, badges, progress and pipelines.
 * Class names are written out in full so Tailwind can see them.
 */
export type Tone =
  "navy" | "blue" | "amber" | "green" | "orange" | "red" | "purple" | "teal" | "pink" | "slate";

export interface ToneClasses {
  /** Solid fill with white (or navy on amber) content. */
  solid: string;
  /** Pale tint background with a coloured foreground. */
  soft: string;
  /** Text colour only, for use on white. */
  text: string;
  /** Small dot or bar fill. */
  dot: string;
  /** Ring colour. */
  ring: string;
}

export const TONES: Record<Tone, ToneClasses> = {
  navy: {
    solid: "bg-navy-800 text-white",
    soft: "bg-navy-50 text-navy-800",
    text: "text-navy-800",
    dot: "bg-navy-800",
    ring: "ring-navy-800",
  },
  blue: {
    solid: "bg-info text-white",
    soft: "bg-info-soft text-info-strong",
    text: "text-info-strong",
    dot: "bg-info",
    ring: "ring-info",
  },
  amber: {
    solid: "bg-amber-500 text-navy-900",
    soft: "bg-amber-50 text-amber-600",
    text: "text-amber-600",
    dot: "bg-amber-500",
    ring: "ring-amber-500",
  },
  green: {
    solid: "bg-success text-white",
    soft: "bg-success-soft text-success-strong",
    text: "text-success-strong",
    dot: "bg-success",
    ring: "ring-success",
  },
  orange: {
    solid: "bg-warning text-white",
    soft: "bg-warning-soft text-warning-strong",
    text: "text-warning-strong",
    dot: "bg-warning",
    ring: "ring-warning",
  },
  red: {
    solid: "bg-danger text-white",
    soft: "bg-danger-soft text-danger-strong",
    text: "text-danger-strong",
    dot: "bg-danger",
    ring: "ring-danger",
  },
  purple: {
    solid: "bg-purple text-white",
    soft: "bg-purple-soft text-purple-strong",
    text: "text-purple-strong",
    dot: "bg-purple",
    ring: "ring-purple",
  },
  teal: {
    solid: "bg-teal text-white",
    soft: "bg-teal-soft text-teal-strong",
    text: "text-teal-strong",
    dot: "bg-teal",
    ring: "ring-teal",
  },
  pink: {
    solid: "bg-pink text-white",
    soft: "bg-pink-soft text-pink-strong",
    text: "text-pink-strong",
    dot: "bg-pink",
    ring: "ring-pink",
  },
  slate: {
    solid: "bg-slate text-white",
    soft: "bg-slate-soft text-slate-strong",
    text: "text-slate-strong",
    dot: "bg-slate",
    ring: "ring-slate",
  },
};
