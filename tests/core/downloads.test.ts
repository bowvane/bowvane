import { describe, expect, it } from "vitest";
import { downloadStatus, freeName } from "../../src/core/downloads";

describe("téléchargements", () => {
  it("numérote un nom déjà pris, avant l’extension", () => {
    const taken = new Set(["a.pdf", "a (1).pdf", ".env", "LISEZMOI"]);
    const free = (name: string) => freeName(name, (n) => taken.has(n));
    expect(free("b.pdf")).toBe("b.pdf");
    expect(free("a.pdf")).toBe("a (2).pdf");
    expect(free(".env")).toBe(".env (1)");
    expect(free("LISEZMOI")).toBe("LISEZMOI (1)");
  });
  it("affiche l’avancement, ou le volume reçu quand la taille est inconnue", () => {
    const status = (state: "progressing" | "interrupted" | "cancelled", receivedBytes: number, totalBytes: number) => downloadStatus({ state, receivedBytes, totalBytes }).replace(/\s/g, " ");
    expect(status("progressing", 5_000_000, 20_000_000)).toBe("25 % de 20 Mo");
    expect(status("progressing", 7_001_300, 0)).toBe("7 Mo reçus");
    expect(status("progressing", 0, 0)).toBe("0 ko reçus");
    expect(status("progressing", 1_530_000_000, 0)).toBe("1,5 Go reçus");
    expect(status("interrupted", 1, 2)).toBe("Interrompu");
    expect(status("cancelled", 1, 2)).toBe("Annulé");
  });
});
