import type { DownloadEntry } from "../shared/ipc";

function size(bytes: number): string {
  const [value, unit] = bytes < 1e6 ? [bytes / 1e3, "ko"] : bytes < 1e9 ? [bytes / 1e6, "Mo"] : [bytes / 1e9, "Go"];
  return `${value.toLocaleString("fr-FR", { maximumFractionDigits: unit === "ko" ? 0 : 1 })} ${unit}`;
}

/** État affiché dans la liste. Beaucoup de serveurs ne donnent pas la taille : le volume reçu remplace alors le pourcentage. */
export function downloadStatus(d: Pick<DownloadEntry, "state" | "receivedBytes" | "totalBytes">): string {
  switch (d.state) {
    case "progressing": return d.totalBytes > 0 ? `${Math.floor((100 * d.receivedBytes) / d.totalBytes)} % de ${size(d.totalBytes)}` : `${size(d.receivedBytes)} reçus`;
    case "completed": return "Afficher dans le Finder";
    case "cancelled": return "Annulé";
    case "interrupted": return "Interrompu";
  }
}

/** Premier nom libre : « rapport.pdf », puis « rapport (1).pdf »… */
export function freeName(filename: string, taken: (name: string) => boolean): string {
  const dot = filename.lastIndexOf(".");
  const [name, ext] = dot > 0 ? [filename.slice(0, dot), filename.slice(dot)] : [filename, ""];
  let free = filename;
  for (let i = 1; taken(free); i++) free = `${name} (${i})${ext}`;
  return free;
}
