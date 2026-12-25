import type { WebContents } from "electron";
import { originOf } from "../core/permissions";
import { hostOf, newWindowTarget } from "../core/url";
import type { PermissionDesk } from "./permissions";

/** Un geste autorise une fenêtre pendant cinq secondes, comme dans Chrome. */
const GESTURE_MS = 5000;

export interface PageRules {
  profile: string;
  permissions: PermissionDesk;
  /**
   * Ouvre l’adresse dans une nouvelle vue. `created` est la page déjà créée par Chromium : l’adopter garde
   * window.opener, un formulaire envoyé en POST, une adresse blob:, ou un document écrit par la page d’origine.
   */
  open(url: string, focus: boolean, created?: WebContents): void;
  /** Faux si la page créée ne peut pas être adoptée (autre profil) : l’adresse est alors simplement chargée. */
  adopts(): boolean;
  notify(text: string): void;
}

/** Règles communes à toute page web : qui peut ouvrir une fenêtre, vers quoi, et où elle s’affiche. */
export function governPage(wc: WebContents, rules: PageRules): void {
  let gestureAt = 0;
  let warned = "";
  // « before-mouse-event » plutôt que « input-event » : lui seul voit les clics dans un cadre d’un autre site.
  wc.on("before-mouse-event", (_e, input) => {
    if (input.type === "mouseDown" || input.type === "mouseUp") gestureAt = Date.now();
  });
  wc.on("before-input-event", (_e, input) => {
    if (input.type === "keyDown") gestureAt = Date.now();
  });

  wc.setWindowOpenHandler(({ url, disposition }) => {
    const target = newWindowTarget(url);
    if (target === "blocked") return { action: "deny" };
    const origin = originOf(wc.getURL());
    const byUser = Date.now() - gestureAt < GESTURE_MS;
    gestureAt = 0;
    // Electron n’a pas de bloqueur : sans ce contrôle une page ouvre autant d’onglets qu’elle veut.
    if (!byUser && !rules.permissions.allows(rules.profile, origin, "popups")) {
      rules.permissions.consult(rules.profile, origin, "popups");
      if (warned !== wc.getURL()) rules.notify(`Fenêtre surgissante bloquée : ${hostOf(wc.getURL())}`);
      warned = wc.getURL();
      return { action: "deny" };
    }
    // Lien vers une application (mailto:…) : Chromium demande l’accord depuis la page, sans laisser d’onglet vide.
    if (target === "app") {
      wc.loadURL(url).catch(() => undefined);
      return { action: "deny" };
    }
    // Fenêtre demandée avec des dimensions (connexion OAuth…) : vraie popup.
    if (disposition === "new-window") return { action: "allow" };
    const focus = disposition !== "background-tab";
    if (!rules.adopts()) {
      rules.open(url, focus);
      return { action: "deny" };
    }
    return {
      action: "allow",
      createWindow: (options) => {
        // Fourni par Electron pour toute fenêtre ouverte par une page, mais absent de ses types.
        const created = (options as { webContents: WebContents }).webContents;
        rules.open(url, focus, created);
        return created;
      },
    };
  });

  wc.on("did-create-window", (win) => {
    const child = win.webContents;
    governPage(child, rules);
    // Sans barre d’adresse, le titre dit au moins quel site est affiché : une popup peut demander un mot de passe.
    const title = () => win.setTitle([hostOf(child.getURL()), child.getTitle()].filter(Boolean).join(" — "));
    child.on("did-navigate", title);
    win.on("page-title-updated", (e) => (e.preventDefault(), title()));
  });
}
