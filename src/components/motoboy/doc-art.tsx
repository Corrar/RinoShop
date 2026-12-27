import type { ReactNode } from "react";
import type { FileKind } from "./file-field";

/** Desenhos pequenos do que mandar: a pessoa entende a foto antes de ler. Cores do tema, sem imitar documento de verdade */
const ART: Partial<Record<FileKind, ReactNode>> = {
  CNH: (
    <>
      <rect x="4" y="11" width="40" height="27" rx="4" fill="var(--color-card)" stroke="currentColor" strokeWidth="2" />
      <circle cx="14.5" cy="21" r="3.6" fill="currentColor" />
      <path d="M8.5 31.5c.6-4 3-6 6-6s5.4 2 6 6z" fill="currentColor" />
      <path d="M26 19h13M26 25h13M26 31h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity=".45" />
    </>
  ),
  PHOTO: (
    <>
      <circle cx="24" cy="24" r="18" fill="var(--color-card)" stroke="currentColor" strokeWidth="2" />
      <circle cx="24" cy="20.5" r="6.5" fill="currentColor" />
      <path d="M12.5 37.500c1.5-6 6-8.5 11.5-8.500s10 2.5 11.5 8.500A18 18 0 0 1 24 42a18 18 0 0 1-11.5-4.500z" fill="currentColor" />
    </>
  ),
  SELFIE: (
    <>
      <circle cx="17" cy="16" r="7" fill="currentColor" />
      <path d="M4 41c.8-9.5 6-14 13-14 4.5 0 8 1.8 10.3 5.500V41z" fill="currentColor" />
      <rect x="25" y="20" width="19" height="17" rx="2.5" fill="var(--color-card)" stroke="currentColor" strokeWidth="2" />
      <path d="M29.5 26h10M29.5 31h10" stroke="var(--color-brand)" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
};

export const docArt = (kind: FileKind) =>
  ART[kind] && (
    <svg viewBox="0 0 48 48" className="size-9" fill="none" aria-hidden>
      {ART[kind]}
    </svg>
  );

/** A selfie de exemplo: rosto e o papel com o código desta pessoa */
export function SelfieGuide({ code }: { code: string }) {
  return (
    <div className="flex items-center gap-3.5 rounded-[16px] bg-sunken p-3">
      <svg viewBox="0 0 132 116" className="h-[104px] w-[118px] shrink-0 text-fg-2" fill="none" aria-hidden>
        <rect width="132" height="116" rx="14" fill="var(--color-raised)" />
        <clipPath id="selfie-moldura">
          <rect width="132" height="116" rx="14" />
        </clipPath>
        <g clipPath="url(#selfie-moldura)">
          <path d="M8 116c1-27 15-40 38-40s37 13 38 40z" fill="currentColor" opacity=".55" />
          <circle cx="46" cy="44" r="21" fill="currentColor" opacity=".8" />
          {/* papel é branco nos dois temas */}
          <g className="theme-light" transform="rotate(5 92 82)">
            <rect x="58" y="58" width="68" height="48" rx="5" fill="var(--color-card)" stroke="var(--color-line-2)" />
            <text x="92" y="77" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--color-ink)">
              Vitraa
            </text>
            <text x="92" y="98" textAnchor="middle" fontSize="19" fontWeight="800" letterSpacing="1.5" fill="var(--color-ink)">
              {code}
            </text>
          </g>
          <path d="M74 116v-7c0-4 3-7 7-7h9c4 0 7 3 7 7v7z" fill="currentColor" />
        </g>
      </svg>
      <div className="min-w-0">
        <p className="text-[13.5px] leading-snug text-fg">
          Escreva num papel, com letra grande, <b className="font-semibold text-ink">Vitraa</b> e este código:
        </p>
        <b className="mt-1.5 inline-block rounded-[12px] bg-card px-3 py-1 text-[24px] font-bold tabular-nums tracking-[0.1em] text-ink shadow-float">{code}</b>
        <p className="mt-1.5 text-[12.5px] leading-snug text-fg-2">Rosto e papel bem visíveis.</p>
      </div>
    </div>
  );
}
