import { dialog, type BaseWindow, type Certificate, type MediaAccessPermissionRequest, type OpenExternalPermissionRequest, type Session, type WebContents } from "electron";
import { classifyPermission, originOf, permissionFor, permissionName, permissionQuestion, setPermission, type PermissionRule } from "../core/permissions";
import type { SitePermission } from "../shared/ipc";

/** Au-delà de ce nombre de « Pas maintenant », un site n’est plus écouté jusqu’au redémarrage. */
const MAX_DISMISSED = 3;

interface Host {
  rules(): PermissionRule[];
  save(rules: PermissionRule[]): void;
  /** Fenêtre à laquelle attacher la question. */
  window(): BaseWindow;
}

/** Pose les questions d’autorisation, une à la fois, et retient les réponses par profil et par site. */
export class PermissionDesk {
  private queue: Promise<unknown> = Promise.resolve();
  private dismissed = new Map<string, number>();
  /** Réponses des fenêtres privées : jamais écrites sur le disque. */
  private privateRules = new Map<string, PermissionRule[]>();
  /** Autorisations consultées par un site sans qu’il pose la question : le menu du site permet de les accorder. */
  private consulted = new Map<string, Set<string>>();

  private certificates = new Map<string, Promise<Certificate | undefined>>();

  constructor(private host: Host) {}

  /**
   * Remplace l’accord automatique d’Electron. Le contrôle (`check`) ne sait répondre que oui ou non :
   * tant que rien n’est décidé il répond non, et la page déclenche alors une demande (`request`).
   */
  guard(ses: Session, profile: string, isPrivate = false): void {
    if (isPrivate) this.privateRules.set(profile, []);
    ses.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) => {
      const origin = originOf(requestingOrigin);
      const verdict = classifyPermission(permission, origin, { mediaTypes: details.mediaType ? [details.mediaType] : [] });
      if (typeof verdict === "string") return verdict === "allow";
      if (details.mediaType !== "unknown") verdict.forEach((p) => this.consult(profile, origin, p));
      return verdict.some((p) => this.allows(profile, origin, p));
    });
    ses.setPermissionRequestHandler((wc, permission, callback, details) => {
      const origin = originOf(details.requestingUrl);
      const { mediaTypes, externalURL } = details as MediaAccessPermissionRequest & OpenExternalPermissionRequest;
      const verdict = classifyPermission(permission, origin, { mediaTypes, externalURL });
      if (typeof verdict === "string") return callback(verdict === "allow");
      const answer = this.queue.then(() => this.ask(wc, profile, origin, verdict));
      this.queue = answer.catch(() => undefined);
      answer.then(callback, () => callback(false));
    });
  }

  allows(profile: string, origin: string, permission: string): boolean {
    return permissionFor(this.rules(profile), profile, origin, permission) === true;
  }

  /** Fait apparaître l’autorisation dans le menu du site, sans poser de question. */
  consult(profile: string, origin: string, permission: string): void {
    const key = `${profile} ${origin}`;
    this.consulted.set(key, (this.consulted.get(key) ?? new Set()).add(permission));
  }

  private rules(profile: string): PermissionRule[] {
    return this.privateRules.get(profile) ?? this.host.rules();
  }

  set(rule: PermissionRule): void {
    if (this.privateRules.has(rule.profile)) this.privateRules.set(rule.profile, setPermission(this.rules(rule.profile), rule));
    else this.host.save(setPermission(this.host.rules(), rule));
  }

  private async ask(wc: WebContents, profile: string, origin: string, wanted: string[]): Promise<boolean> {
    const known = wanted.map((p) => permissionFor(this.rules(profile), profile, origin, p));
    if (known.includes(false)) return false;
    const missing = wanted.filter((_, i) => known[i] === null);
    if (missing.length === 0) return true;
    // La page a pu disparaître pendant qu’une autre question était affichée.
    const key = `${profile} ${origin} ${missing.join()}`;
    if (wc.isDestroyed() || (this.dismissed.get(key) ?? 0) >= MAX_DISMISSED) return false;
    const { response } = await dialog.showMessageBox(this.host.window(), {
      type: "question",
      message: permissionQuestion(origin, missing),
      detail: "Ta réponse est retenue pour ce site. Tu peux la changer dans le menu de contrôle du site, au bout de la barre d’adresse.",
      buttons: ["Autoriser", "Toujours bloquer", "Pas maintenant"],
      // Entrée ne doit rien accorder : la question peut surgir en pleine frappe.
      defaultId: 2,
      cancelId: 2,
    });
    if (response === 2) {
      this.dismissed.set(key, (this.dismissed.get(key) ?? 0) + 1);
      return false;
    }
    for (const permission of missing) this.set({ profile, origin, permission, allow: response === 0 });
    return response === 0;
  }

  /**
   * Choix du certificat qui identifie l’utilisateur auprès d’un site ; undefined : rester anonyme.
   * Une page ouvre plusieurs connexions : la réponse vaut pour toutes, jusqu’au redémarrage.
   */
  chooseCertificate(wc: WebContents | null, host: string, list: Certificate[]): Promise<Certificate | undefined> {
    const key = `${wc?.session.storagePath ?? ""} ${host}`;
    const pending = this.certificates.get(key);
    if (pending) return pending;
    const answer = dialog
      .showMessageBox(this.host.window(), {
        type: "question",
        message: `${host.replace(/:443$/, "")} demande un certificat pour t’identifier`,
        detail: "Le site recevra le nom inscrit dans le certificat choisi.",
        buttons: [...list.map((c) => `${c.subjectName} (${c.issuerName})`), "Ne pas m’identifier"],
        defaultId: list.length,
        cancelId: list.length,
      })
      .then(({ response }) => list[response]);
    this.certificates.set(key, answer);
    return answer;
  }

  /** Autorisations à montrer dans le menu du site : décidées, ou consultées par la page. */
  forSite(profile: string, url: string): SitePermission[] {
    const origin = originOf(url);
    const decided = this.rules(profile).filter((r) => r.profile === profile && r.origin === origin);
    const pending = [...(this.consulted.get(`${profile} ${origin}`) ?? [])].filter((p) => !decided.some((r) => r.permission === p));
    return [...decided, ...pending.map((permission) => ({ permission, allow: null }))]
      .map(({ permission, allow }) => ({ permission, name: permissionName(permission), allow }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }
}
