import { firstName } from "@/lib/first-name";

/** Textos do relatório que também vão para o navegador: sem zod, para a página do paciente ficar leve. Puro */
export const NOTE_MAX = 4000;

/** "15/12/26" */
export const shortDay = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(2, 4)}`;

/** Nada além disto vai para o WhatsApp */
export function reportMessage(name: string, url: string): string {
  const first = firstName(name);
  return `Olá${first ? `, ${first}` : ""}! Seu relatório está pronto: ${url}`;
}
