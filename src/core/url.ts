const HOST = /^(\[[\da-f:.]+\]|[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*)(:\d{1,5})?([/?#]\S*)?$/iu;
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
/** Noms du réseau local : ni certificat, ni domaine public. */
const LOCAL_NAME = /(^|\.)localhost$|\.(local|lan|internal|home\.arpa)$/i;
/** Extensions de fichier qui ne sont pas des domaines de premier niveau : « node.js » est une recherche. */
const FILE_EXTENSION = /\.(js|jsx|mjs|ts|tsx|vue|json|txt|pdf|css|html?|xml|ya?ml|toml|php|java|cpp|csv|log|exe|dll|dmg|docx?|xlsx?|pptx?|png|jpe?g|gif|svg|mp3)$/i;

/** L’adresse désignée par la saisie, ou null si c’est une recherche. */
function addressOf(input: string): string | null {
  const text = input.trim();
  if (/^(https?|file|about|bowvane):\/\//i.test(text) || /^about:/i.test(text)) return text;
  const [, host, port = "", rest = ""] = HOST.exec(text) ?? [];
  if (!host) return null;
  const ip = IPV4.exec(host);
  if (ip ? ip.slice(1).every((n) => Number(n) < 256) : host.startsWith("[") || LOCAL_NAME.test(host)) return `http://${text}`;
  // Le dernier morceau d’un domaine a des lettres : « 3.14 » et « 1.2.3 » sont des nombres.
  if (!/\.(\p{L}{2,}|xn--[\w-]+)$/iu.test(host)) return null;
  return FILE_EXTENSION.test(host) && !port && !rest ? null : `https://${text}`;
}

export function searchUrl(query: string, engine: string): string {
  return engine.replace("%s", encodeURIComponent(query));
}

/** Transforme une saisie de barre d’adresse en URL ; tout le reste devient une recherche. */
export function toNavigableUrl(input: string, engine: string): string {
  return addressOf(input) ?? searchUrl(input.trim(), engine);
}

export const looksLikeAddress = (input: string): boolean => addressOf(input) !== null;

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

/** Une règle posée sur un site vaut aussi pour ses sous-domaines, jamais pour un domaine qui finit pareil. */
export const hostMatches = (host: string, rule: string): boolean => host === rule || host.endsWith(`.${rule}`);

const registrable = (host: string) => host.split(".").slice(-2).join(".");

/** Peek : un lien qui quitte le site d’un favori s’ouvre en aperçu, sauf les pages de connexion. */
export function shouldPeek(pinnedUrl: string, target: string): boolean {
  const from = hostOf(pinnedUrl);
  const to = hostOf(target);
  if (!from || !to || registrable(from) === registrable(to)) return false;
  return !/(^|\.|\/\/)(accounts|login|auth|sso|signin|id)\.|oauth|saml|\/login|\/signin|\/auth/i.test(target);
}

/**
 * Ce qu’une page a le droit d’ouvrir dans une nouvelle vue. Le contrôle est nécessaire : l’adresse est chargée
 * par le navigateur, sans les limites que Chromium impose aux liens d’une page (`data:`, `file:`…).
 */
export function newWindowTarget(url: string): "page" | "app" | "blocked" {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase() ?? "";
  if (scheme === "http" || scheme === "https" || scheme === "blob" || url === "" || /^about:blank\b/i.test(url)) return "page";
  if (/^(about|data|javascript|vbscript|file|filesystem|view-source|devtools|chrome.*)?$/.test(scheme)) return "blocked";
  return "app";
}
