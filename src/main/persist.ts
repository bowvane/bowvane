import { app } from "electron";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { State } from "../core/model";

export const ARC_SIDEBAR = join(homedir(), "Library", "Application Support", "Arc", "StorableSidebar.json");

const file = (name: string) => join(app.getPath("userData"), name);

export function readJson<T>(name: string): T | null {
  try {
    return JSON.parse(readFileSync(file(name), "utf8")) as T;
  } catch {
    return null;
  }
}

/** Écriture atomique : un crash pendant la sauvegarde ne corrompt pas l’état. */
export function writeJson(name: string, value: unknown): void {
  mkdirSync(app.getPath("userData"), { recursive: true });
  const tmp = file(`${name}.tmp`);
  writeFileSync(tmp, JSON.stringify(value));
  renameSync(tmp, file(name));
}

const STATE = "state.json";
const BACKUP = "state.backup.json";
const BACKUP_EVERY = 3_600_000;

function readState(name: string): State | null {
  const s = readJson<State>(name);
  return s && s.version === 1 && Array.isArray(s.spaces) && s.spaces.length > 0 && Array.isArray(s.items) ? s : null;
}

export interface LoadedState {
  /** null : premier lancement, ou rien de récupérable. */
  state: State | null;
  /** Message à montrer quand le fichier principal n’a pas pu être lu. */
  notice: string | null;
}

/**
 * Lit l’état. Un fichier illisible, ou écrit par une version plus récente, n’est jamais écrasé :
 * il est mis de côté sous un autre nom, et la dernière copie de secours prend sa place.
 */
export function loadState(): LoadedState {
  if (!existsSync(file(STATE))) return { state: null, notice: null };
  const state = readState(STATE);
  if (state) return { state, notice: null };
  const aside = `state.illisible-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  renameSync(file(STATE), file(aside));
  const backup = readState(BACKUP);
  return { state: backup, notice: `${backup ? "État illisible : dernière sauvegarde reprise" : "État illisible"}. L’ancien fichier est gardé (${aside})` };
}

/** Enregistre l’état et garde, au plus une fois par heure, une copie du dernier fichier valide. */
export function saveState(state: State): void {
  const age = existsSync(file(BACKUP)) ? Date.now() - statSync(file(BACKUP)).mtimeMs : Infinity;
  if (existsSync(file(STATE)) && age > BACKUP_EVERY) copyFileSync(file(STATE), file(BACKUP));
  writeJson(STATE, state);
}

export function arcSidebarPath(): string | null {
  const p = process.env.BOWVANE_ARC_SIDEBAR ?? ARC_SIDEBAR;
  return existsSync(p) ? p : null;
}

/** Regroupe des appels rapprochés ; `maxWait` borne l’attente quand ils ne s’arrêtent jamais (titre de page animé). */
export function debounce(fn: () => void, ms: number, maxWait = Infinity): () => void {
  let t: NodeJS.Timeout | null = null;
  let first = 0;
  return () => {
    const now = Date.now();
    if (t) clearTimeout(t);
    else first = now;
    t = setTimeout(() => {
      t = null;
      fn();
    }, Math.max(0, Math.min(ms, first + maxWait - now)));
  };
}
