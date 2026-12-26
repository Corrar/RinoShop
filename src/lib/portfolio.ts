/**
 * Trabalhos realizados (portfólio da loja): galeria de 1 a 10 fotos ou antes e depois (2 fotos).
 * Regras e validação puras, usadas no painel, nas ações do servidor, na vitrine e nos testes.
 */
import { z } from "zod";
import { multilineText } from "@/components/painel/schemas";
import { isOwnImage } from "./images";

export type PortfolioKind = "GALLERY" | "BEFORE_AFTER";
export const PORTFOLIO_KINDS: readonly PortfolioKind[] = ["GALLERY", "BEFORE_AFTER"];

export const PORTFOLIO_MAX_ITEMS = 30;
export const PORTFOLIO_MAX_PHOTOS = 10;

/**
 * Loja de saúde (ramo "health" ou categoria saude, principal ou extra): sem antes e depois.
 * Os conselhos profissionais (CFM, CFO e outros) limitam ou proíbem essas fotos na propaganda.
 */
export function isHealthStore(s: { serviceKind: string | null; categorySlug: string; extraCategorySlug?: string | null }): boolean {
  return s.serviceKind === "health" || s.categorySlug === "saude" || s.extraCategorySlug === "saude";
}

const text = (max: number, msg: string) => z.string().trim().max(max, msg);

/** Lista de fotos (JSON vindo do formulário): só imagens enviadas pelo próprio app */
const imageList = z.string().transform((raw, ctx) => {
  let v: unknown;
  try {
    v = JSON.parse(raw || "[]");
  } catch {
    v = null;
  }
  if (!Array.isArray(v) || !v.every((u) => typeof u === "string" && isOwnImage(u))) {
    ctx.addIssue({ code: "custom", message: "Envie as fotos pelo botão de foto." });
    return z.NEVER;
  }
  return v as string[];
});

export const portfolioInput = z
  .object({
    kind: z.enum(["GALLERY", "BEFORE_AFTER"], { message: "Escolha o tipo do trabalho." }),
    title: text(60, "Use até 60 caracteres.").min(1, "Dê um título ao trabalho."),
    details: text(60, "Use até 60 caracteres.").default(""),
    description: multilineText(400).default(""),
    images: imageList,
    productId: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : null)),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "BEFORE_AFTER" && v.images.length !== 2)
      ctx.addIssue({ code: "custom", path: ["images"], message: "Envie a foto de antes e a de depois." });
    if (v.kind === "GALLERY" && v.images.length < 1)
      ctx.addIssue({ code: "custom", path: ["images"], message: "Envie pelo menos uma foto." });
    if (v.kind === "GALLERY" && v.images.length > PORTFOLIO_MAX_PHOTOS)
      ctx.addIssue({ code: "custom", path: ["images"], message: `Use até ${PORTFOLIO_MAX_PHOTOS} fotos por trabalho.` });
  });

export type PortfolioInput = z.infer<typeof portfolioInput>;

export type PublicPortfolioItem = {
  id: string;
  kind: PortfolioKind;
  title: string;
  details: string;
  description: string;
  images: string[];
  product: { id: string; name: string } | null;
};

type Row = { id: string; kind: string; title: string; details: string; description: string; images: unknown; productId: string | null };

/**
 * O que a vitrine mostra: saúde sem antes e depois; serviço ligado só se disponível;
 * fotos que não são nossas descartadas (item sem foto válida, ou antes e depois sem as duas, some).
 */
export function visiblePortfolio(
  rows: readonly Row[],
  opts: { health: boolean; products: ReadonlyMap<string, { id: string; name: string }> },
): PublicPortfolioItem[] {
  const out: PublicPortfolioItem[] = [];
  for (const r of rows) {
    const kind = r.kind === "BEFORE_AFTER" ? "BEFORE_AFTER" : r.kind === "GALLERY" ? "GALLERY" : null;
    if (!kind || (kind === "BEFORE_AFTER" && opts.health)) continue;
    const list = Array.isArray(r.images) ? r.images : [];
    const images = list.filter((u): u is string => typeof u === "string" && isOwnImage(u)).slice(0, PORTFOLIO_MAX_PHOTOS);
    if (kind === "BEFORE_AFTER" ? images.length !== 2 || list.length !== 2 : images.length === 0) continue;
    const p = r.productId ? opts.products.get(r.productId) : undefined;
    out.push({
      id: r.id,
      kind,
      title: r.title,
      details: r.details,
      description: r.description,
      images,
      product: p ? { id: p.id, name: p.name } : null,
    });
  }
  return out;
}

export const portfolioSectionTitle = (isService: boolean, serviceKind?: string | null) =>
  isService ? (serviceKind === "project" ? "Projetos realizados" : "Trabalhos realizados") : "Galeria";
