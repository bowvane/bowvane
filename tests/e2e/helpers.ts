import { expect, type ElectronApplication, type Page } from "@playwright/test";

export async function view(app: ElectronApplication, hash: string): Promise<Page> {
  for (let i = 0; i < 100; i++) {
    const p = app.windows().find((w) => w.url().endsWith(`#${hash}`));
    if (p) return p;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`vue #${hash} introuvable`);
}

export async function page(app: ElectronApplication, prefix: string): Promise<Page> {
  for (let i = 0; i < 100; i++) {
    const p = app.windows().find((w) => w.url().startsWith(prefix));
    if (p) return p;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`page ${prefix} introuvable`);
}

/** Clique un élément du menu de l’application par son libellé (raccourcis clavier inclus). */
export async function menu(app: ElectronApplication, label: string): Promise<void> {
  const found = await app.evaluate(({ Menu }, l) => {
    const walk = (items: Electron.MenuItem[]): Electron.MenuItem | undefined => {
      for (const it of items) {
        if (it.label === l) return it;
        const sub = it.submenu ? walk(it.submenu.items) : undefined;
        if (sub) return sub;
      }
      return undefined;
    };
    const item = walk(Menu.getApplicationMenu()?.items ?? []);
    item?.click();
    return !!item;
  }, label);
  expect(found, `menu « ${label} »`).toBe(true);
}

/** Répond à la place de l’utilisateur aux boîtes de dialogue natives ; renvoie les questions posées. */
export async function answerDialogs(app: ElectronApplication, response: number): Promise<() => Promise<string[]>> {
  await app.evaluate(({ dialog }, r) => {
    const asked: string[] = [];
    Object.assign(globalThis, { asked });
    const note = (args: unknown[]) => asked.push((args.at(-1) as Electron.MessageBoxOptions).message);
    dialog.showMessageBox = (async (...args: unknown[]) => (note(args), { response: r, checkboxChecked: false })) as typeof dialog.showMessageBox;
    dialog.showMessageBoxSync = ((...args: unknown[]) => (note(args), r)) as typeof dialog.showMessageBoxSync;
  }, response);
  return () => app.evaluate(() => (globalThis as unknown as { asked: string[] }).asked);
}

/**
 * Quitte comme le ferait le menu. app.close() exécute app.quit() par le débogueur, qui peut interrompre
 * l’app au milieu d’une fonction : la fenêtre disparaît alors sous ses pieds, ce qui n’arrive jamais en vrai.
 */
export async function quit(app: ElectronApplication): Promise<void> {
  const closed = app.waitForEvent("close");
  // L’app peut disparaître avant d’avoir répondu.
  await app.evaluate(({ app: a }) => void setImmediate(() => a.quit())).catch(() => undefined);
  await closed;
}
