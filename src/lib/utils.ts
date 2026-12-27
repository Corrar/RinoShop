import clsx, { type ClassValue } from "clsx";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

/** remove acentos, caixa baixa, espaços normalizados */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function slugify(text: string): string {
  return normalize(text).replace(/\s/g, "-").slice(0, 60) || "loja";
}

/**
 * Divide o nome para o selo de verificada não cair sozinho na linha de baixo: a última
 * palavra vai junto com o selo, num trecho que não quebra. Palavra final muito comprida
 * (mais de 16 letras) não é presa, para não estourar a largura do celular.
 */
export function splitForBadge(name: string): [head: string, tail: string] {
  const text = name.trim();
  const i = text.lastIndexOf(" ");
  const tail = text.slice(i + 1);
  if (tail.length > 16) return [text, ""];
  return [text.slice(0, i + 1), tail];
}

export function splitTags(tags: string | null | undefined): string[] {
  return (tags ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

/** palavras que não entram nas iniciais ("Burguer do Zé" → BZ, "Casa & Construção" → CC) */
const MINOR_WORDS = new Set(["da", "das", "de", "do", "dos", "e", "a", "o", "as", "os", "em", "na", "no", "&"]);

export function initials(name: string): string {
  const words = name
    .normalize("NFKC")
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+/u, ""))
    .filter(Boolean);
  const main = words.filter((w, i) => i === 0 || !MINOR_WORDS.has(w.toLowerCase()));
  const parts = main.length >= 2 ? main : words;
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

/** Escolhe o texto claro ou escuro que tiver mais contraste (WCAG) com o fundo */
export function readableOn(hex: string): "#0B0B0B" | "#F5F5F5" {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return "#F5F5F5";
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const lum = (v: number) => 0.2126 * lin((v >> 16) & 255) + 0.7152 * lin((v >> 8) & 255) + 0.0722 * lin(v & 255);
  const bg = lum(n);
  const ratio = (fg: number) => (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
  return ratio(lum(0x0b0b0b)) >= ratio(lum(0xf5f5f5)) ? "#0B0B0B" : "#F5F5F5";
}

export function onlyDigits(s: string | null | undefined) {
  return (s ?? "").replace(/\D/g, "");
}

/** DDD + número, como fica gravado: sem o 55 do Brasil e sem o zero antes do DDD ("018 99876-5432") */
export function phoneDigits(raw: string | null | undefined) {
  const d = onlyDigits(raw).replace(/^0+/, "");
  // 55 também é DDD (RS): só sai quando sobra número
  return (d.length > 11 ? d.replace(/^55/, "") : d).replace(/^0+/, "");
}

/** O mesmo celular sem e com o nono dígito, nesta ordem. Fixo (2 a 5 depois do DDD) só tem um jeito */
export function mobileForms(digits: string): string[] {
  const m = /^(\d{2})9?([6-9]\d{7})$/.exec(digits);
  return m ? [m[1] + m[2], `${m[1]}9${m[2]}`] : [digits];
}

export function whatsappLink(phone: string | null | undefined, text?: string) {
  const digits = onlyDigits(phone);
  if (!digits) return null;
  // 10–11 dígitos = DDD + número (inclusive DDD 55, do RS): sempre põe o 55 do Brasil
  const full = digits.length <= 11 ? `55${digits}` : digits.startsWith("55") ? digits : `55${digits}`;
  return `https://wa.me/${full}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function mapsLink(address: string, city = "Rinópolis", state = "SP") {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${address}, ${city} - ${state}`)}`;
}

export function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  try {
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
