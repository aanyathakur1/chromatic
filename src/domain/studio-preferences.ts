import { COMPONENTS, DEFAULT_WEIGHTS, type ComponentValues } from "./matching.ts";

export const MATCH_PRESETS = {
  Balanced: DEFAULT_WEIGHTS,
  "Color first": { color: 50, distribution: 30, brightness: 5, saturation: 5, contrast: 5, warmth: 5 },
  "Light & mood": { color: 10, distribution: 10, brightness: 30, saturation: 10, contrast: 30, warmth: 10 },
  Vibrancy: { color: 20, distribution: 10, brightness: 10, saturation: 45, contrast: 10, warmth: 5 },
} satisfies Record<string, ComponentValues>;

export type MatchPreset = keyof typeof MATCH_PRESETS;
export type MatchPreference = MatchPreset | "Custom";
export const PRESET_NAMES = Object.keys(MATCH_PRESETS) as MatchPreset[];

export function restoreMatchPreset(weights: ComponentValues, saved?: MatchPreference): MatchPreference {
  if (saved === "Custom") return saved;
  return PRESET_NAMES.find((name) => COMPONENTS.every((key) => weights[key] === MATCH_PRESETS[name][key])) ?? "Custom";
}

export const COMPOSITION_VIEWS = ["Edit", "Preview", "Compare"] as const;
export const ASPECT_RATIOS = { "1:1": [1, 1], "3:4": [3, 4], "4:3": [4, 3] } as const;
export type ComposeDisplay = {
  view: typeof COMPOSITION_VIEWS[number];
  aspect: keyof typeof ASPECT_RATIOS;
  fit: boolean;
};
export const DEFAULT_COMPOSE_DISPLAY: ComposeDisplay = { view: "Edit", aspect: "4:3", fit: false };

export function restoreComposeDisplay(saved?: Partial<ComposeDisplay>): ComposeDisplay {
  return {
    view: saved?.view && COMPOSITION_VIEWS.includes(saved.view) ? saved.view : DEFAULT_COMPOSE_DISPLAY.view,
    aspect: saved?.aspect && Object.hasOwn(ASPECT_RATIOS, saved.aspect) ? saved.aspect : DEFAULT_COMPOSE_DISPLAY.aspect,
    fit: saved?.fit === true,
  };
}

export function collectionPngName(name: string, subject: string) {
  const slug = name.normalize("NFC").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  return `chromatic-${slug ? `${slug}-` : ""}${subject}.png`;
}
