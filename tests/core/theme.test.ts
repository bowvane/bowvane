import { describe, expect, it } from "vitest";
import { contrast, mix, spaceTheme } from "../../src/core/theme";

describe("thème des Spaces", () => {
  it("mélange deux couleurs", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mix("#ff0000", "#0000ff", 0)).toBe("#ff0000");
  });
  it("sans couleur, suit le mode du système", () => {
    expect(spaceTheme({ color: null, appearance: "system" }, true).dark).toBe(true);
    expect(spaceTheme({ color: null, appearance: "system" }, false).dark).toBe(false);
  });
  it("un thème clair reste clair même si le système est sombre, avec un texte foncé", () => {
    const t = spaceTheme({ color: "#ff6b6b", appearance: "light" }, true);
    expect(t).toMatchObject({ dark: false, accent: "#ff6b6b", foreground: "#1d1b22" });
    expect(t.background).toBe(mix("#ff6b6b", "#ffffff", 0.5));
  });
  it("mesure le contraste comme les WCAG", () => {
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21);
    expect(contrast("#767676", "#ffffff")).toBeCloseTo(4.54, 1);
  });
  const PALETTE = ["#7c6cf2", "#f27c6c", "#3fb68b", "#f2b84b", "#4ba3f2", "#d36cf2", "#8a8f98", "#1f2937", "#ff5fa2", "#00b3a4", "#000000", "#ffffff"];
  const SURFACE = { light: "#fbfafc", dark: "#26242b" };
  it.each(PALETTE.flatMap((c) => [[c, "light"], [c, "dark"]] as const))("la couleur %s reste visible en %s", (color, appearance) => {
    const t = spaceTheme({ color, appearance }, false);
    for (const on of [t.background, t.backgroundDeep]) expect(contrast(t.foreground, on)).toBeGreaterThanOrEqual(4.5);
    for (const on of [t.background, t.backgroundDeep, SURFACE[appearance]]) expect(contrast(t.accentInk, on)).toBeGreaterThanOrEqual(3);
    expect(contrast(t.accent, SURFACE[appearance])).toBeGreaterThanOrEqual(1.5);
    expect(contrast(t.onAccent, t.accent)).toBeGreaterThanOrEqual(4);
  });
  it("un thème sombre assombrit la couleur et éclaircit le texte", () => {
    const t = spaceTheme({ color: "#32ae33", appearance: "dark" }, false);
    expect(t.dark).toBe(true);
    expect(t.foreground).toBe("#f4f2f7");
    expect(parseInt(t.background.slice(1, 3), 16)).toBeLessThan(0x32);
  });
});
