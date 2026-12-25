import { useState } from "react";

export function Favicon({ src, title, size = 16 }: { src: string | null; title: string; size?: number }) {
  // L’icône fautive est retenue, pas un simple « cassé » : la ligne sert ensuite à d’autres sites.
  const [broken, setBroken] = useState<string | null>(null);
  if (src && src !== broken) return <img className="favicon" src={src} width={size} height={size} alt="" onError={() => setBroken(src)} />;
  const letter = (title.replace(/^https?:\/\/(www\.)?/, "")[0] ?? "•").toUpperCase();
  return (
    <span className="favicon letter" style={{ width: size, height: size, fontSize: size * 0.62 }}>
      {letter}
    </span>
  );
}
