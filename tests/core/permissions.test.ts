import { describe, expect, it } from "vitest";
import { classifyPermission, originOf, permissionFor, permissionQuestion, setPermission, type PermissionRule } from "../../src/core/permissions";

const site = "https://meet.google.com";

describe("autorisations des sites", () => {
  it("demande avant la caméra, le micro, la position, les notifications et le presse-papiers", () => {
    expect(classifyPermission("media", site, { mediaTypes: ["video"] })).toEqual(["camera"]);
    expect(classifyPermission("media", site, { mediaTypes: ["video", "audio"] })).toEqual(["camera", "microphone"]);
    expect(classifyPermission("geolocation-approximate", site)).toEqual(["geolocation"]);
    expect(classifyPermission("notifications", site)).toEqual(["notifications"]);
    expect(classifyPermission("clipboard-read", site)).toEqual(["clipboard-read"]);
  });

  it("traite un type de média inconnu comme la caméra et le micro", () => {
    expect(classifyPermission("media", site, { mediaTypes: ["unknown"] })).toEqual(["camera", "microphone"]);
    expect(classifyPermission("speaker-selection", site)).toEqual(["camera", "microphone"]);
  });

  it("demande par application externe, pas une fois pour toutes", () => {
    expect(classifyPermission("openExternal", site, { externalURL: "zoommtg://x" })).toEqual(["app:zoommtg"]);
    expect(classifyPermission("openExternal", site)).toBe("deny");
  });

  it("laisse passer le plein écran, refuse l’inconnu et les origines opaques", () => {
    expect(classifyPermission("fullscreen", site)).toBe("allow");
    expect(classifyPermission("une-nouvelle-api", site)).toBe("deny");
    expect(classifyPermission("hid", site)).toBe("deny");
    expect(classifyPermission("display-capture", site)).toBe("deny");
    expect(classifyPermission("media", "null", { mediaTypes: ["video"] })).toBe("deny");
  });

  it("garde aux extensions les droits de leur manifeste, sauf la caméra et le micro", () => {
    const ext = originOf("chrome-extension://abcdef/popup.html");
    expect(classifyPermission("notifications", ext)).toBe("allow");
    expect(classifyPermission("media", ext, { mediaTypes: ["audio"] })).toEqual(["microphone"]);
  });

  it("formule la question en nommant le site, et le protocole s’il n’est pas chiffré", () => {
    expect(permissionQuestion(site, ["camera", "microphone"])).toBe("meet.google.com veut utiliser ta caméra et ton micro");
    expect(permissionQuestion("http://exemple.fr", ["geolocation"])).toBe("http://exemple.fr veut connaître ta position");
    expect(permissionQuestion(site, ["app:zoommtg"])).toBe("meet.google.com veut ouvrir une autre application (zoommtg:)");
  });

  it("retient une réponse par profil et par site, et la remplace", () => {
    let rules: PermissionRule[] = [];
    rules = setPermission(rules, { profile: "default", origin: site, permission: "camera", allow: true });
    expect(permissionFor(rules, "default", site, "camera")).toBe(true);
    expect(permissionFor(rules, "client", site, "camera")).toBeNull();
    expect(permissionFor(rules, "default", "https://evil.example", "camera")).toBeNull();
    rules = setPermission(rules, { profile: "default", origin: site, permission: "camera", allow: false });
    expect(rules).toHaveLength(1);
    expect(permissionFor(rules, "default", site, "camera")).toBe(false);
  });
});
