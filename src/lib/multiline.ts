/** Textos que a loja escreve em linhas (descrição da loja, do produto e do serviço). */
import { z } from "zod";

/** descrição do produto ou serviço (cabe a lista do que está incluso) */
export const PRODUCT_DESCRIPTION_MAX = 1000;

/** guarda as quebras de linha, sem espaço sobrando nem mais de uma linha em branco seguida */
export const cleanMultiline = (v: string) =>
  v
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** O navegador envia cada Enter como dois caracteres (\r\n): limpa antes de conferir o limite */
export const multilineText = (max: number) =>
  z
    .string()
    .transform(cleanMultiline)
    .pipe(z.string().max(max, `Use no máximo ${max} caracteres.`));

/** o mesmo texto em uma linha só (prévia do link, busca do Google) */
export const oneLine = (v: string) =>
  v
    .split(/\s*\n\s*/)
    .filter(Boolean)
    .join(" · ");
