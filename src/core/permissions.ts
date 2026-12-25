/** Autorisations des sites. Sans gestionnaire, Electron accorde tout (caméra, micro, position…) sans rien demander. */

/** Réponse de l’utilisateur pour un site, dans un profil. */
export interface PermissionRule {
  profile: string;
  origin: string;
  /** Une clé de PERMISSIONS, ou « app:schéma » pour l’ouverture d’une autre application. */
  permission: string;
  allow: boolean;
}

/**
 * Ce que l’on demande : `ask` complète « exemple.fr veut … », `name` sert dans le menu du site.
 * Le partage d’écran n’y est pas : sans sélecteur d’écran, Electron échoue même après un accord.
 */
const PERMISSIONS: Record<string, { ask: string; name: string }> = {
  camera: { ask: "utiliser ta caméra", name: "Caméra" },
  microphone: { ask: "utiliser ton micro", name: "Micro" },
  geolocation: { ask: "connaître ta position", name: "Position" },
  notifications: { ask: "t’envoyer des notifications", name: "Notifications" },
  "clipboard-read": { ask: "lire ton presse-papiers", name: "Presse-papiers" },
  popups: { ask: "ouvrir des fenêtres", name: "Fenêtres surgissantes" },
  midi: { ask: "utiliser tes appareils MIDI", name: "Appareils MIDI" },
  "local-network": { ask: "se connecter aux appareils de ton réseau local", name: "Réseau local" },
  "window-management": { ask: "placer des fenêtres sur tes écrans", name: "Écrans et fenêtres" },
  "local-fonts": { ask: "lire la liste de tes polices", name: "Polices installées" },
  "idle-detection": { ask: "savoir quand tu es inactif", name: "Inactivité" },
};

/** Noms Electron qui désignent la même question pour l’utilisateur. */
const ALIASES: Record<string, string> = {
  "geolocation-approximate": "geolocation",
  midiSysex: "midi",
  "local-network-access": "local-network",
  "loopback-network": "local-network",
};

/**
 * Accordé sans question : sans danger, ou déjà soumis à un geste de l’utilisateur.
 * `fileSystem` ne concerne qu’un fichier choisi ou déposé par l’utilisateur ; Electron ne sait que l’accorder
 * ou le refuser d’emblée, et un refus empêche même de lire le fichier choisi.
 */
const HARMLESS = new Set([
  "fullscreen", "pointerLock", "keyboardLock", "clipboard-sanitized-write", "mediaKeySystem", "screen-wake-lock",
  "background-sync", "background-fetch", "persistent-storage", "payment-handler", "sensors", "storage-access", "top-level-storage-access",
  "fileSystem",
]);

export interface PermissionDetails {
  mediaTypes?: readonly string[];
  externalURL?: string;
}

/** « allow » ou « deny » sans question, sinon la liste des clés à demander. Ce qui est inconnu est refusé. */
export function classifyPermission(permission: string, origin: string, details: PermissionDetails = {}): "allow" | "deny" | string[] {
  if (HARMLESS.has(permission)) return "allow";
  if (!/^(https?|file|chrome-extension):/.test(origin)) return "deny";
  // Choisir un haut-parleur révèle le nom des appareils audio : même question que pour les capturer.
  if (permission === "media" || permission === "speaker-selection") {
    const kinds = details.mediaTypes?.flatMap((t) => (t === "video" ? ["camera"] : t === "audio" ? ["microphone"] : [])) ?? [];
    return kinds.length ? kinds : ["camera", "microphone"];
  }
  // Les autres droits d’une extension sont ceux de son manifeste, acceptés à l’installation.
  if (origin.startsWith("chrome-extension:")) return "allow";
  if (permission === "openExternal") {
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(details.externalURL ?? "")?.[1]?.toLowerCase();
    return scheme ? [`app:${scheme}`] : "deny";
  }
  const key = ALIASES[permission] ?? permission;
  return key in PERMISSIONS ? [key] : "deny";
}

export function permissionName(permission: string): string {
  return PERMISSIONS[permission]?.name ?? `Liens ${permission.replace(/^app:/, "")}:`;
}

/** « meet.google.com veut utiliser ta caméra et ton micro » */
export function permissionQuestion(origin: string, permissions: string[]): string {
  const who = origin.replace(/^https:\/\//, "");
  const asks = permissions.map((p) => PERMISSIONS[p]?.ask ?? `ouvrir une autre application (${p.replace(/^app:/, "")}:)`);
  const [first = "", ...rest] = asks;
  return `${who} veut ${[first, ...rest.map((a) => a.replace(/^utiliser /, ""))].join(" et ")}`;
}

export function permissionFor(rules: PermissionRule[], profile: string, origin: string, permission: string): boolean | null {
  return rules.find((r) => r.profile === profile && r.origin === origin && r.permission === permission)?.allow ?? null;
}

export function setPermission(rules: PermissionRule[], rule: PermissionRule): PermissionRule[] {
  const others = rules.filter((r) => !(r.profile === rule.profile && r.origin === rule.origin && r.permission === rule.permission));
  return [...others, rule];
}

export function originOf(url: string): string {
  try {
    const u = new URL(url);
    // `origin` vaut « null » pour ces schémas ; l’hôte de l’extension est son identifiant.
    if (u.protocol === "chrome-extension:") return `chrome-extension://${u.host}`;
    return u.protocol === "file:" ? "file://" : u.origin;
  } catch {
    return "null";
  }
}
