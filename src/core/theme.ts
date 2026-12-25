import type { Space } from "./model";

export interface SpaceTheme {
  dark: boolean;
  /** Fond de la fenêtre autour de la page (sidebar comprise). */
  background: string;
  /** Même teinte, plus marquée, pour le dégradé. */
  backgroundDeep: string;
  /** Aplat à la couleur du Space (ligne choisie, bouton principal) et texte lisible posé dessus. */
  accent: string;
  onAccent: string;
  /** La même couleur, assez contrastée pour une icône, un lien ou un contour sur tous les fonds du thème. */
  accentInk: string;
  foreground: string;
}

/** Fond des panneaux (--surface dans styles.css). */
const SURFACE = { light: "#fbfafc", dark: "#26242b" };
const NEUTRAL = { light: "#e9e7ee", dark: "#1c1a21" };

function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (c: number[]) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;

/** Mélange linéaire : t = 0 donne a, t = 1 donne b. */
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return toHex(x.map((v, i) => v + (y[i]! - v) * t));
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Rapport de contraste WCAG, de 1 (identiques) à 21 (noir sur blanc). */
export function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

const WHITE = "#ffffff";
const BLACK = "#000000";
const INK = "#1d1b22";

/** Garde la couleur si elle se détache assez des autres, sinon la tire vers `toward` juste ce qu’il faut. */
function separate(color: string, others: string[], min: number, toward: string): string {
  for (let t = 0; t < 1; t += 0.05) {
    const c = mix(color, toward, t);
    if (others.every((o) => contrast(c, o) >= min)) return c;
  }
  return toward;
}

export const textOn = (background: string): string => (contrast(WHITE, background) >= contrast(INK, background) ? WHITE : INK);

function accents(color: string, backgrounds: string[], dark: boolean): Pick<SpaceTheme, "accent" | "onAccent" | "accentInk"> {
  const surface = dark ? SURFACE.dark : SURFACE.light;
  const accent = separate(color, [surface], 1.5, dark ? WHITE : BLACK);
  return { accent, onAccent: textOn(accent), accentInk: separate(color, [surface, ...backgrounds], 3, dark ? WHITE : BLACK) };
}

/** Thème d’un Space façon Arc : couleur atténuée vers le blanc (clair) ou le noir (sombre), texte contrasté. */
export function spaceTheme(space: Pick<Space, "color" | "appearance">, systemDark: boolean): SpaceTheme {
  const dark = space.appearance === "dark" || (space.appearance === "system" && systemDark);
  if (!space.color) {
    const background = dark ? NEUTRAL.dark : NEUTRAL.light;
    const backgroundDeep = mix(background, dark ? "#000000" : "#c9c5d3", 0.35);
    return { dark, background, backgroundDeep, ...accents(dark ? "#a598ff" : "#6f5df0", [background, backgroundDeep], dark), foreground: dark ? "#f2f0f6" : "#1d1b22" };
  }
  const foreground = dark ? "#f4f2f7" : INK;
  // Une couleur sombre en thème clair (ou l’inverse) donnerait un fond où le texte ne se lit plus.
  const readable = (c: string) => separate(c, [foreground], 4.5, dark ? BLACK : WHITE);
  const background = readable(dark ? mix(space.color, BLACK, 0.62) : mix(space.color, WHITE, 0.5));
  const backgroundDeep = readable(dark ? mix(space.color, BLACK, 0.78) : mix(space.color, WHITE, 0.28));
  return { dark, background, backgroundDeep, ...accents(space.color, [background, backgroundDeep], dark), foreground };
}

/** Luminance relative approchée (0 noir, 1 blanc) pour choisir un texte lisible. */
export function isDark(hex: string): boolean {
  const [r, g, b] = rgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 140;
}
