import { describe, expect, it } from "vitest";
import { errorPage } from "../../src/core/errorPage";

describe("page d’erreur", () => {
  it("nomme le site, la cause et propose de réessayer", () => {
    const { title, html } = errorPage({ url: "https://exemple.fr:8443/a?b=1", code: -105, name: "ERR_NAME_NOT_RESOLVED" });
    expect(title).toBe("exemple.fr:8443");
    expect(html).toContain("Cette adresse n’existe pas");
    expect(html).toContain('href="https://exemple.fr:8443/a?b=1"');
    expect(html).toContain("ERR_NAME_NOT_RESOLVED");
  });
  it("ne laisse pas l’adresse injecter du code", () => {
    const { html } = errorPage({ url: `https://a.b/"><img src=x onerror=alert(1)>`, code: -999, name: "<script>" });
    expect(html).not.toMatch(/<img|<script>|"><img/);
    expect(html).toContain("Le chargement a échoué.");
  });
  it("prévient quand le certificat n’est pas valide", () => {
    expect(errorPage({ url: "https://a.b/", code: -201, name: "ERR_CERT_DATE_INVALID" }).html).toContain("certificat");
  });
});
