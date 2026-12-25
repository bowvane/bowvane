import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FiltersEngine } from "@ghostery/adblocker";
import { answerDialogs, menu, page, quit, view } from "./helpers";

// Ce que Bowvane laisse faire aux sites : chaque test part d’un profil neuf et d’un serveur local.
let server: Server;
let base = "";
let dir = "";
let app: ElectronApplication;
let sidebar: Page;
let requests: string[] = [];

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const HTML: Record<string, string> = {
  "/icone-absente": `<title>Sans icône</title><link rel="icon" href="/404.png">`,
  "/liens": `<title>Liens</title>
    <button id="noopener" onclick="window.open('/noopener', '_blank', 'noopener,noreferrer')">x</button>
    <button id="deux" onclick="window.open('/un'); window.open('/deux')">x</button>
    <button id="ecrit" onclick="window.open().document.write('<title>Reçu imprimable</title>')">x</button>
    <button id="data" onclick="window.open('data:text/html,<title>hameçon</title>')">x</button>
    <button id="popup" onclick="window.open('/connexion', '', 'width=400,height=300')">x</button>
    <form method="post" target="_blank" action="/recu"><input name="total" value="42"><button id="post">x</button></form>
    <a id="blank" target="_blank" href="/lien">x</a>`,
  "/pub-default": `<title>Page propre</title><script src="/pub.js"></script>`,
  "/pub-separe": `<title>Page propre</title><script src="/pub.js"></script>`,
  "/formulaire": `<title>Formulaire</title><input id="i"><a href="/ailleurs">x</a><script>addEventListener("beforeunload", (e) => i.value && e.preventDefault())</script>`,
  "/fichiers": `<title>Fichiers</title><a id="ici" href="/export.csv">x</a><a id="onglet" target="_blank" href="/export.csv">x</a>`,
  "/bandeau": `<title>Bandeau</title><div id="cookies" style="height:80px">Acceptez tout</div><p id="texte">Article</p>`,
  "/figee": `<title>Figée</title><script>addEventListener("beforeunload", () => {})</script>`,
  "/ferme": `<title>Se ferme</title><button onclick="window.close()">x</button>`,
  "/icone": `<title>Avec icône</title><link rel="icon" href="/pixel.png">`,
};

test.beforeAll(async () => {
  server = createServer((req, res) => {
    requests.push(req.url ?? "");
    // Panne passagère : la première visite est coupée, la suivante répond.
    if (req.url === "/panne" && requests.filter((r) => r === "/panne").length === 1) return void req.socket.destroy();
    if (req.url === "/export.csv") {
      // Sans taille annoncée, et assez lent pour que deux téléchargements se chevauchent.
      res.writeHead(200, { "content-type": "text/csv", "content-disposition": "attachment" }).write("a;b\n");
      return void setTimeout(() => res.end(`${requests.length}`), 700);
    }
    if (req.url === "/404.png") return void res.writeHead(404).end();
    if (req.url === "/pixel.png") return void res.setHeader("content-type", "image/png").end(PIXEL);
    if (req.method === "POST") return void req.on("data", (body) => res.setHeader("content-type", "text/html").end(`<title>POST ${body}</title>`));
    if (req.url === "/pub.js") return void res.setHeader("content-type", "text/javascript").end("document.title = 'Page avec pub'");
    const name = (req.url ?? "/").slice(1) || "home";
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end(`<!doctype html>${HTML[(req.url ?? "").split("?")[0]!] ?? `<title>Page ${name}</title><h1 id="h">${name}</h1>`}`);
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
  requests = [];
  dir = mkdtempSync(join(tmpdir(), "bowvane-sites-"));
  app = await launch();
  sidebar = await view(app, "sidebar");
});
test.afterEach(async () => {
  await quit(app);
  rmSync(dir, { recursive: true, force: true });
});

async function open(path: string): Promise<Page> {
  await sidebar.evaluate((url) => window.bowvane.send({ type: "newTab", url }), base + path);
  return page(app, base + path);
}

const today = () => sidebar.getByTestId("tab-today").locator(".label");
const windows = () => app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows().map((w) => w.getTitle()));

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
  await quit(app);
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

test("icônes : copiées par l’onglet, jamais rechargées par l’interface", async () => {
  const site = await open("/icone-absente");
  const icon = sidebar.getByTestId("tab-today").locator(".favicon");
  await expect(icon).toHaveText("S");
  // Une icône introuvable ne condamne pas la ligne : la suivante s’affiche.
  await site.goto(`${base}/icone`);
  await expect(icon).toHaveAttribute("src", /^data:image\/png;base64,/);
  expect(requests.filter((r) => r === "/pixel.png")).toHaveLength(1);

  // Au démarrage, les sites des onglets non chargés ne reçoivent aucune requête.
  await sidebar.evaluate(() => window.bowvane.send({ type: "action", action: "pin" }));
  await open("/dernier");
  await quit(app);
  requests = [];
  app = await launch();
  sidebar = await view(app, "sidebar");
  await page(app, `${base}/dernier`);
  await expect(sidebar.getByTestId("tab-pinned").locator(".favicon")).toHaveAttribute("src", /^data:/);
  expect(requests.filter((r) => r !== "/dernier")).toEqual(["/favicon.ico"]);
});

test("fenêtres : une page n’en ouvre qu’après un geste, une seule à la fois", async () => {
  const site = await open("/liens");
  await site.evaluate(() => [1, 2, 3].map((n) => window.open(`/spam${n}`)));
  await expect(sidebar.getByTestId("toast")).toContainText("Fenêtre surgissante bloquée : 127.0.0.1");
  await site.locator("#deux").click();
  await expect(today()).toHaveText(["Page un", "Liens"]);

  // Le menu du site permet de lever le blocage.
  await sidebar.getByTestId("tab-today").getByText("Liens").click();
  await sidebar.getByTestId("site-controls-button").click();
  const overlay = await view(app, "overlay");
  await overlay.getByTestId("permission-popups").locator("input").click();
  await expect(overlay.getByTestId("permission-popups")).toContainText("Autorisé");
  await overlay.locator("body").press("Escape");
  await site.evaluate(() => void window.open("/voulue"));
  await expect(today()).toHaveText(["Page voulue", "Page un", "Liens"]);
});

test("fenêtres : un lien devient un onglet sans perdre ce que la page lui envoie", async () => {
  const site = await open("/liens");
  const back = () => sidebar.getByTestId("tab-today").getByText("Liens").click();

  // « noopener » n’est pas une popup : c’est un onglet.
  await site.locator("#noopener").click();
  await expect(today()).toHaveText(["Page noopener", "Liens"]);
  await back();
  await site.locator("#post").click();
  await expect(today().first()).toHaveText("POST total=42");
  await back();
  await site.locator("#ecrit").click();
  await expect(today().first()).toHaveText("Reçu imprimable");
  await back();
  await site.locator("#data").click();
  await expect(today()).toHaveCount(4);
  expect(await windows()).toHaveLength(1);

  // Une vraie popup garde sa fenêtre, et son titre nomme le site.
  await site.locator("#popup").click();
  await expect.poll(windows).toContain("127.0.0.1 — Page connexion");

  // Une page ouverte par un site peut se fermer elle-même : son onglet disparaît.
  await site.evaluate(() => Object.assign(document.getElementById("blank") as HTMLAnchorElement, { href: "/ferme", rel: "opener" }));
  await site.locator("#blank").click();
  await (await page(app, `${base}/ferme`)).locator("button").click();
  await expect(today()).toHaveCount(4);
  await expect(today().filter({ hasText: "Se ferme" })).toHaveCount(0);
});

test("fenêtre privée : ses liens n’arrivent ni dans les onglets ni dans l’historique", async () => {
  await menu(app, "Nouvelle fenêtre privée");
  const bar = await view(app, "little");
  await bar.locator(".little-url").fill(`${base}/liens`);
  await bar.locator(".little-url").press("Enter");
  const site = await page(app, `${base}/liens`);
  await site.evaluate(() => void (document.cookie = "secret=1"));
  await site.locator("#blank").click();
  const opened = await page(app, `${base}/lien`);
  expect(await opened.evaluate(() => document.cookie)).toBe("secret=1");
  expect(await windows()).toEqual(expect.arrayContaining(["Bowvane", "Fenêtre privée", "Fenêtre privée"]));
  await expect(today()).toHaveCount(0);
  expect((await sidebar.evaluate(() => window.bowvane.panelData())).history).toEqual([]);
});

test("bloqueur : protège tous les profils, y compris l’onglet restauré et les fenêtres privées", async () => {
  // Un moteur déjà en cache évite de télécharger les vraies listes.
  await quit(app);
  writeFileSync(join(dir, "profile", "adblock-engine.bin"), FiltersEngine.parse("/pub.js$script").serialize());
  app = await launch();
  sidebar = await view(app, "sidebar");
  await open("/pub-default");
  await expect(today()).toHaveText(["Page propre"]);
  await sidebar.evaluate(() => window.bowvane.send({ type: "saveSpace", spaceId: null, changes: { title: "Client", icon: "", color: null, appearance: "light", profile: "separate" } }));
  await expect(sidebar.getByTestId("space-title")).toHaveText("Client");
  await open("/pub-separe");
  await menu(app, "Nouvelle fenêtre privée");
  const bar = await view(app, "little");
  await bar.locator(".little-url").fill(`${base}/pub-default?prive`);
  await bar.locator(".little-url").press("Enter");
  await page(app, `${base}/pub-default?prive`);
  await quit(app);
  app = await launch();
  await page(app, `${base}/pub-separe`);
  await expect.poll(() => requests.filter((r) => r === "/pub-separe").length).toBe(2);
  expect(requests).not.toContain("/pub.js");
});

test("profils : un onglet déposé dans un Space séparé reste épinglé et n’emporte pas ses connexions", async () => {
  const site = await open("/compte");
  await site.evaluate(() => void (document.cookie = "compte=perso"));
  await sidebar.evaluate(() => window.bowvane.send({ type: "action", action: "pin" }));
  await sidebar.evaluate(() => window.bowvane.send({ type: "saveSpace", spaceId: null, changes: { title: "Client", icon: "", color: null, appearance: "light", profile: "separate" } }));
  await expect(sidebar.getByTestId("space-title")).toHaveText("Client");
  const dots = sidebar.getByTestId("space-dots").locator("button");
  await dots.nth(0).click();
  await expect(sidebar.getByTestId("space-title")).toHaveText("Perso");

  const pinned = sidebar.getByTestId("tab-pinned");
  await pinned.dragTo(dots.nth(1));
  await expect(pinned).toHaveCount(0);
  await dots.nth(1).click();
  await expect(pinned.locator(".label")).toHaveText("Page compte");
  await pinned.click();
  await expect.poll(async () => (await page(app, `${base}/compte`)).evaluate(() => document.cookie)).toBe("");
});

test("page en échec : dit pourquoi et propose de réessayer", async () => {
  await sidebar.evaluate((u) => window.bowvane.send({ type: "newTab", url: u }), `${base}/panne`);
  await expect(today()).toHaveText([new URL(base).host]);
  const failed = await page(app, "chrome-error:");
  await expect(failed.locator("h1")).toHaveText(`Impossible d’ouvrir ${new URL(base).host}`);
  await failed.getByText("Réessayer").click();
  await expect(today()).toHaveText(["Page panne"]);
  expect((await sidebar.evaluate(() => window.bowvane.panelData())).history.map((h) => h.title)).toEqual(["Page panne"]);
});

test("page qui plante : rechargée une fois, puis signalée", async () => {
  const site = await open("/fragile");
  const crash = () => app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u)?.forcefullyCrashRenderer(), site.url());
  const visits = () => requests.filter((r) => r === "/fragile").length;
  await crash();
  await expect(sidebar.getByTestId("toast")).toContainText("elle est rechargée");
  await expect.poll(visits).toBe(2);
  await crash();
  await expect(sidebar.getByTestId("toast")).toContainText("plante à chaque chargement");
  // ⌘R relance la page à la demande, et l’onglet se ferme normalement.
  await menu(app, "Recharger");
  await expect.poll(visits).toBe(3);
  await menu(app, "Fermer l’onglet");
  await expect(today()).toHaveCount(0);
});

test("page figée : son onglet se ferme quand même", async () => {
  const site = await open("/figee");
  await site.evaluate(() => void setTimeout(() => { for (;;); }, 50));
  await new Promise((r) => setTimeout(r, 300));
  await menu(app, "Fermer l’onglet");
  await expect(today()).toHaveCount(0);
});

test("travail non enregistré : la page le signale avant d’être quittée ou fermée", async () => {
  const site = await open("/formulaire");
  // Chromium n’écoute la page qu’après un vrai geste.
  await site.locator("#i").click();
  await site.keyboard.type("brouillon");
  let asked = await answerDialogs(app, 1);
  await site.locator("a").evaluate((a) => (a as HTMLElement).click());
  await expect.poll(asked).toEqual(["Quitter cette page ?"]);
  await menu(app, "Fermer l’onglet");
  await expect.poll(asked).toHaveLength(2);
  // Playwright attend la navigation annulée : la page est lue par Electron.
  expect(await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u)?.executeJavaScript("i.value"), site.url())).toBe("brouillon");
  // Plus que le délai laissé à une page figée : rester veut dire rester.
  await new Promise((r) => setTimeout(r, 2000));
  await expect(today()).toHaveText(["Formulaire"]);

  asked = await answerDialogs(app, 0);
  await menu(app, "Fermer l’onglet");
  await expect.poll(asked).toHaveLength(1);
  await expect(today()).toHaveCount(0);
});

test("téléchargements simultanés : aucun fichier écrasé, aucun onglet vide", async () => {
  const folder = join(dir, "downloads");
  mkdirSync(folder);
  await app.evaluate(({ app: a }, d) => a.setPath("downloads", d), folder);
  const site = await open("/fichiers");
  await site.locator("#ici").click();
  await site.locator("#ici").click();
  await site.locator("#onglet").click();
  await expect.poll(() => readdirSync(folder).sort()).toEqual(["export (1).csv", "export (2).csv", "export.csv"]);
  await expect(today()).toHaveText(["Fichiers"]);
  await sidebar.evaluate(() => window.bowvane.send({ type: "action", action: "downloads" }));
  await expect((await view(app, "overlay")).locator(".list-row")).toHaveCount(3);
});

test("raccourcis : ils visent la fenêtre au premier plan", async () => {
  await open("/onglet");
  await menu(app, "Nouvelle fenêtre Little Bowvane");
  const bar = await view(app, "little");
  await expect(bar.locator(".promote")).toBeDisabled();
  await bar.locator(".little-url").fill(`${base}/petite`);
  await bar.locator(".little-url").press("Enter");
  await expect(bar.locator(".promote")).toBeEnabled();
  await page(app, `${base}/petite`);
  const visits = (path: string) => requests.filter((r) => r === path).length;

  await menu(app, "Recharger");
  await expect.poll(() => visits("/petite")).toBe(2);
  await menu(app, "Copier l’URL");
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(`${base}/petite`);
  await menu(app, "Fermer l’onglet");
  await expect.poll(windows).toEqual(["Bowvane"]);
  await expect(today()).toHaveText(["Page onglet"]);
  expect(visits("/onglet")).toBe(1);
});

test("Command Bar : Entrée suit la saisie, même tapée d’un trait", async () => {
  await open("/un");
  await open("/deux");
  await menu(app, "Nouvel onglet…");
  const overlay = await view(app, "overlay");
  await expect(overlay.getByTestId("command-result").first()).toBeVisible();
  // Saisie et Entrée dans le même instant : les résultats affichés sont encore ceux d’avant.
  await overlay.locator(".command-input").evaluate((el, url) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, url);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  }, `${base}/trois`);
  await expect(today()).toHaveText(["Page trois", "Page deux", "Page un"]);
});

test("Zap depuis l’éditeur de Boost : la page est accessible, la saisie gardée, le menu du site le montre", async () => {
  const www = base.replace("127.0.0.1", "www.localhost");
  await sidebar.evaluate((u) => window.bowvane.send({ type: "newTab", url: u }), `${www}/bandeau`);
  const site = await page(app, `${www}/bandeau`);
  await sidebar.evaluate(() => window.bowvane.send({ type: "action", action: "boost" }));
  const overlay = await view(app, "overlay");
  await overlay.locator("textarea").first().fill("#texte { color: rgb(1, 2, 3); }");
  await overlay.getByText("Zap un élément").click();
  await expect(overlay.getByTestId("boost-editor")).toHaveCount(0);
  await site.locator("#cookies").click();
  await expect(site.locator("#cookies")).toBeHidden();

  await site.reload();
  await expect(site.locator("#cookies")).toBeHidden();
  await expect(site.locator("#texte")).toHaveCSS("color", "rgb(1, 2, 3)");
  await sidebar.getByTestId("site-controls-button").click();
  await expect(overlay.getByTestId("site-controls")).toContainText("Éléments masqués");
  await overlay.getByText("Réafficher").click();
  await expect(site.locator("#cookies")).toBeVisible();
});
