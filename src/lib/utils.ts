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
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+/u, ""))
    .filter(Boolean);
  const main = words.filter((w, i) => i === 0 || !MINOR_WORDS.has(w.toLowerCase()));
  const parts = main.length >= 2 ? main : words;
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

/** Escolhe texto claro/escuro conforme a luminância do fundo */
export function readableOn(hex: string): "#0B0B0B" | "#F5F5F5" {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return "#F5F5F5";
  const r = (n >> 16) & 255,
    g = (n >> 8) & 255,
    b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? "#0B0B0B" : "#F5F5F5";
}

export function onlyDigits(s: string | null | undefined) {
  return (s ?? "").replace(/\D/g, "");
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
