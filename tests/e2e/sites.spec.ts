import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { answerDialogs, page, view } from "./helpers";

// Ce que Bowvane laisse faire aux sites : chaque test part d’un profil neuf et d’un serveur local.
let server: Server;
let base = "";
let dir = "";
let app: ElectronApplication;
let sidebar: Page;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const name = (req.url ?? "/").slice(1) || "home";
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end(`<!doctype html><title>Page ${name}</title><h1 id="h">${name}</h1>`);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
});
test.afterAll(() => server.close());

const launch = () =>
  electron.launch({
    args: [".", "--no-sandbox", "--use-fake-device-for-media-stream"],
    env: { ...process.env, BOWVANE_USER_DATA: join(dir, "profile"), BOWVANE_ARC_SIDEBAR: join(dir, "absent.json") },
  });

test.beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "bowvane-sites-"));
  app = await launch();
  sidebar = await view(app, "sidebar");
});
test.afterEach(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

async function open(path: string): Promise<Page> {
  await sidebar.evaluate((url) => window.bowvane.send({ type: "newTab", url }), base + path);
  return page(app, base + path);
}

const useCamera = (p: Page) => p.evaluate(() => navigator.mediaDevices.getUserMedia({ video: true }).then((s) => s.getTracks().length, (e: Error) => e.name));

test("autorisations : rien n’est accordé sans réponse, la réponse est retenue et révocable", async () => {
  const site = await open("/visio");
  expect(await site.evaluate(() => Notification.permission)).toBe("denied");

  // « Pas maintenant » refuse sans rien retenir : la question revient.
  let asked = await answerDialogs(app, 2);
  expect(await useCamera(site)).toBe("NotAllowedError");
  expect(await asked()).toEqual([`${base} veut utiliser ta caméra`]);

  asked = await answerDialogs(app, 0);
  expect(await useCamera(site)).toBe(1);
  expect(await useCamera(site)).toBe(1);
  expect(await asked()).toHaveLength(1);

  // Un autre site ne profite pas de l’accord.
  const other = await open("/autre");
  asked = await answerDialogs(app, 1);
  await other.goto(`${base.replace("127.0.0.1", "localhost")}/autre`);
  expect(await useCamera(other)).toBe("NotAllowedError");
  expect(await asked()).toHaveLength(1);

  // La réponse survit au redémarrage, et se change dans le menu du site.
  await app.close();
  app = await launch();
  sidebar = await view(app, "sidebar");
  const again = await open("/visio");
  asked = await answerDialogs(app, 2);
  expect(await useCamera(again)).toBe(1);
  await sidebar.getByTestId("site-controls-button").click();
  const row = (await view(app, "overlay")).getByTestId("permission-camera");
  await expect(row).toContainText("Autorisé");
  await row.locator("input").click();
  await expect(row).toContainText("Bloqué");
  expect(await useCamera(again)).toBe("NotAllowedError");
  expect(await asked()).toEqual([]);
});

test("autorisations : ouvrir une autre application demande l’accord", async () => {
  const site = await open("/lien-externe");
  const asked = await answerDialogs(app, 1);
  await site.evaluate(() => void (location.href = "zoommtg://reunion"));
  await expect.poll(asked).toEqual([`${base} veut ouvrir une autre application (zoommtg:)`]);
});
