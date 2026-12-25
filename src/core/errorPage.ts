/** Causes fréquentes, par code d’erreur réseau de Chromium ; sinon le message technique suffit. */
const CAUSES: [codes: number[], text: string][] = [
  [[-105, -137], "Cette adresse n’existe pas, ou la connexion à Internet est coupée."],
  [[-106], "La connexion à Internet est coupée."],
  [[-102, -104], "Le site refuse la connexion."],
  [[-7, -118], "Le site met trop de temps à répondre."],
  [[-100, -101, -103, -324], "Le site a coupé la connexion."],
  [[-21], "Le réseau a changé pendant le chargement."],
];

const isCertificateError = (code: number) => code <= -200 && code > -300;

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export interface LoadError {
  url: string;
  code: number;
  /** Nom technique, par exemple ERR_NAME_NOT_RESOLVED. */
  name: string;
}

/** Contenu affiché à la place de la page blanche que Chromium laisse après un échec. */
export function errorPage({ url, code, name }: LoadError): { title: string; html: string } {
  const host = URL.canParse(url) ? new URL(url).host || url : url;
  const cause = isCertificateError(code)
    ? "Son certificat n’est pas valide : la connexion n’est pas sûre, et quelqu’un pourrait se faire passer pour ce site."
    : (CAUSES.find(([codes]) => codes.includes(code))?.[1] ?? "Le chargement a échoué.");
  return {
    title: host,
    html: `<head><meta name="viewport" content="width=device-width"><title>${escapeHtml(host)}</title><style>
      :root { color-scheme: light dark; }
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 15px/1.5 -apple-system, system-ui, sans-serif; background: light-dark(#fff, #1d1d22); color: light-dark(#1d1d22, #f2f2f5); }
      main { max-width: 440px; padding: 32px; overflow-wrap: anywhere; }
      h1 { font-size: 21px; line-height: 1.3; margin: 0 0 8px; }
      p { margin: 0 0 20px; opacity: 0.8; }
      a { display: inline-block; padding: 8px 16px; border-radius: 9px; background: light-dark(#1d1d22, #f2f2f5); color: light-dark(#fff, #1d1d22); text-decoration: none; }
      small { display: block; margin-top: 24px; opacity: 0.6; }
    </style></head><body><main>
      <h1>Impossible d’ouvrir ${escapeHtml(host)}</h1>
      <p>${cause}</p>
      <a href="${escapeHtml(url)}">Réessayer</a>
      <small>${escapeHtml(name)}</small>
    </main></body>`,
  };
}
