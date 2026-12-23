/**
 * Cidades onde o Vitraa funciona (vitrine própria, lojas e entregas).
 * Para liberar uma cidade nova: acrescente aqui (código do IBGE e centro no OpenStreetMap).
 * Usado no servidor e no navegador (seletor de cidade).
 */

export type ServedCity = {
  /** código do IBGE */
  id: number;
  slug: string;
  name: string;
  uf: string;
  center: { lat: number; lng: number };
};

export const SERVED_CITIES: readonly ServedCity[] = [
  { id: 3543808, slug: "rinopolis", name: "Rinópolis", uf: "SP", center: { lat: -21.728308, lng: -50.7226134 } },
  { id: 3537701, slug: "piacatu", name: "Piacatu", uf: "SP", center: { lat: -21.5901744, lng: -50.5972241 } },
  { id: 3536000, slug: "parapua", name: "Parapuã", uf: "SP", center: { lat: -21.781309, lng: -50.7922396 } },
  { id: 3529203, slug: "martinopolis", name: "Martinópolis", uf: "SP", center: { lat: -22.146153, lng: -51.170949 } },
  { id: 3545100, slug: "salmourao", name: "Salmourão", uf: "SP", center: { lat: -21.625096, lng: -50.8605656 } },
];

/** cidade de quem ainda não escolheu (a primeira do app) */
export const DEFAULT_CITY = SERVED_CITIES[0];

/** cookie com o slug da cidade escolhida pelo cliente */
export const CITY_COOKIE = "vitraa_cidade";

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

export const servedCityBySlug = (slug: string | null | undefined) => SERVED_CITIES.find((c) => c.slug === slug) ?? null;

/** a loja guarda cidade e UF como texto ("Piacatu", "SP") */
export const servedCityByName = (name: string, uf: string) =>
  SERVED_CITIES.find((c) => c.uf === uf.trim().toUpperCase() && fold(c.name) === fold(name)) ?? null;

/** "Rinópolis, Piacatu, Parapuã, Martinópolis e Salmourão" */
export const SERVED_CITIES_TEXT = new Intl.ListFormat("pt-BR", { type: "conjunction" }).format(SERVED_CITIES.map((c) => c.name));
