import { mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSpace, emptyState, migrate } from "../../src/core/store";
import type { State } from "../../src/core/model";

let dir = "";
vi.mock("electron", () => ({ app: { getPath: () => dir } }));
const { debounce, loadState, saveState } = await import("../../src/main/persist");

let n = 0;
const ids = () => `id${++n}`;
const titles = (s: State | null) => s?.spaces.map((x) => x.title);
const path = (name: string) => join(dir, name);
const aside = () => readdirSync(dir).filter((f) => f.startsWith("state.illisible-"));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "bowvane-persist-"));
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

describe("état sur disque", () => {
  const precious = createSpace(emptyState(ids), ids, "Précieux");

  it("relit ce qui a été écrit, sans message", () => {
    saveState(precious);
    expect(loadState()).toEqual({ state: precious, notice: null });
  });

  it("premier lancement : rien à relire, rien à signaler", () => {
    expect(loadState()).toEqual({ state: null, notice: null });
  });

  it("fichier tronqué : reprend la copie de secours et garde l’original", () => {
    saveState(precious);
    saveState(precious); // la première écriture valide devient la copie de secours
    const broken = readFileSync(path("state.json"), "utf8").slice(0, 80);
    writeFileSync(path("state.json"), broken);
    const { state, notice } = loadState();
    expect(titles(state)).toEqual(["Perso", "Précieux"]);
    expect(notice).toContain("dernière sauvegarde reprise");
    expect(aside()).toHaveLength(1);
    expect(readFileSync(path(aside()[0]!), "utf8")).toBe(broken);
  });

  it("fichier d’une version plus récente : ne l’écrase jamais", () => {
    const newer = JSON.stringify({ ...precious, version: 2 });
    writeFileSync(path("state.json"), newer);
    const { state, notice } = loadState();
    expect(state).toBeNull();
    expect(notice).toContain("est gardé");
    saveState(emptyState(ids));
    expect(readFileSync(path(aside()[0]!), "utf8")).toBe(newer);
  });

  it("renouvelle la copie de secours au plus une fois par heure", () => {
    saveState(emptyState(ids));
    saveState(precious); // copie de secours = premier état
    saveState(precious);
    const backup = () => titles(JSON.parse(readFileSync(path("state.backup.json"), "utf8")) as State);
    expect(backup()).toEqual(["Perso"]);
    const old = new Date(Date.now() - 2 * 3_600_000);
    utimesSync(path("state.backup.json"), old, old);
    saveState(precious);
    expect(backup()).toEqual(["Perso", "Précieux"]);
  });

  it("complète un état auquel il manque des champs", () => {
    const { archive: _a, closed: _c, ...partial } = precious;
    expect(migrate(partial as State)).toMatchObject({ archive: [], closed: [], spaces: precious.spaces });
  });
});

describe("écriture différée", () => {
  it("n’attend pas indéfiniment quand les changements ne s’arrêtent jamais", () => {
    vi.useFakeTimers();
    const write = vi.fn();
    const save = debounce(write, 400, 5000);
    // Une page qui change de titre toutes les 200 ms repoussait l’écriture jusqu’à la fermeture de l’app.
    for (let t = 0; t < 12_000; t += 200) {
      save();
      vi.advanceTimersByTime(200);
    }
    expect(write).toHaveBeenCalledTimes(2);
  });
});
