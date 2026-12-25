import { describe, expect, it } from "vitest";
import { routeUrl } from "../../src/core/atc";
import { hostMatches, looksLikeAddress, newWindowTarget, shouldPeek, toNavigableUrl } from "../../src/core/url";
import type { Rule } from "../../src/core/model";

const rules: Rule[] = [
  { id: "r1", match: "meet.google.com", target: { kind: "little" } },
  { id: "r2", match: "github.com/acme", target: { kind: "space", spaceId: "work" } },
  { id: "r3", match: "notion.so", target: { kind: "space", spaceId: "perso" } },
];

describe("Air Traffic Control", () => {
  it("route par domaine, sous-domaine compris", () => {
    expect(routeUrl("https://meet.google.com/abc", rules)).toEqual({ kind: "little" });
    expect(routeUrl("https://www.notion.so/page", rules)).toEqual({ kind: "space", spaceId: "perso" });
  });
  it("route par préfixe de chemin, sans confondre un domaine voisin", () => {
    expect(routeUrl("https://github.com/acme/repo", rules)).toEqual({ kind: "space", spaceId: "work" });
    expect(routeUrl("https://github.com/autre/repo", rules)).toBeNull();
    expect(routeUrl("https://evilnotion.so/", rules)).toBeNull();
  });
  it("ignore une URL invalide", () => {
    expect(routeUrl("pas une url", rules)).toBeNull();
  });
});

describe("saisie de la barre d’adresse", () => {
  const engine = "https://www.google.com/search?q=%s";
  it("garde une URL complète", () => expect(toNavigableUrl("https://a.b/c?d=1", engine)).toBe("https://a.b/c?d=1"));
  it("complète un domaine", () => expect(toNavigableUrl("arc.net", engine)).toBe("https://arc.net"));
  it("passe localhost en http", () => expect(toNavigableUrl("localhost:3000/x", engine)).toBe("http://localhost:3000/x"));
  it("cherche une phrase", () => expect(toNavigableUrl("prix du cacao", engine)).toBe("https://www.google.com/search?q=prix%20du%20cacao"));
  it("cherche un mot sans point", () => expect(toNavigableUrl("electron", engine)).toBe("https://www.google.com/search?q=electron"));
  it.each([
    ["été.fr", "https://été.fr"],
    ["xn--t-9ja9b.fr", "https://xn--t-9ja9b.fr"],
    ["exemple.fr?q=1", "https://exemple.fr?q=1"],
    ["exemple.fr#partie", "https://exemple.fr#partie"],
    ["192.168.1.1", "http://192.168.1.1"],
    ["10.0.0.4:8080/admin", "http://10.0.0.4:8080/admin"],
    ["[::1]:3000", "http://[::1]:3000"],
    ["nas.local", "http://nas.local"],
    ["app.localhost:5173", "http://app.localhost:5173"],
    ["docs.rs/index.html", "https://docs.rs/index.html"],
    ["node.js/docs", "https://node.js/docs"],
  ])("ouvre %s", (input, url) => expect(toNavigableUrl(input, engine)).toBe(url));
  it.each(["node.js", "package.json", "3.14", "1.2.3", "999.1.1.1", "12:30", "nom@exemple.fr", "ex. fr", "e.g.", "file:truc"])("cherche %s", (input) => {
    expect(looksLikeAddress(input)).toBe(false);
    expect(toNavigableUrl(input, engine)).toContain("google.com/search");
  });
  it("refuse les schémas dangereux en les cherchant", () => expect(toNavigableUrl("javascript:alert(1)", engine)).toBe("https://www.google.com/search?q=javascript%3Aalert(1)"));
});

describe("Peek depuis un favori", () => {
  const gmail = "https://mail.google.com/";
  it("ouvre en aperçu un lien vers un autre site", () => expect(shouldPeek(gmail, "https://www.lemonde.fr/article")).toBe(true));
  it("reste dans l’onglet pour le même site", () => expect(shouldPeek(gmail, "https://calendar.google.com/")).toBe(false));
  it("ne détourne pas une page de connexion", () => {
    expect(shouldPeek("https://notion.so/", "https://accounts.google.com/o/oauth2/auth")).toBe(false);
    expect(shouldPeek("https://notion.so/", "https://example.okta.com/login")).toBe(false);
  });
});

describe("fenêtre demandée par une page", () => {
  it("ouvre une page web, un document de la page ou une page vide", () => {
    for (const url of ["https://a.b/", "http://localhost:3000/", "blob:https://a.b/1", "about:blank", ""]) expect(newWindowTarget(url)).toBe("page");
  });
  it("passe la main à une autre application", () => {
    for (const url of ["mailto:a@b.c", "zoommtg://reunion", "tel:+33"]) expect(newWindowTarget(url)).toBe("app");
  });
  it("refuse ce qu’un lien de page ne peut pas ouvrir dans Chrome", () => {
    for (const url of ["data:text/html,x", "javascript:alert(1)", "FILE:///etc/passwd", "chrome://settings", "chrome-extension://abc/x", "about:srcdoc", "relatif"]) expect(newWindowTarget(url)).toBe("blocked");
  });
});

describe("règle posée sur un site", () => {
  it("vaut pour ses sous-domaines, pas pour un voisin qui finit pareil", () => {
    expect(["google.com", "www.google.com", "notgoogle.com", "google.com.evil.fr"].map((h) => hostMatches(h, "google.com"))).toEqual([true, true, false, false]);
  });
});
