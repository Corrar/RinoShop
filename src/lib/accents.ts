import { Prisma } from "@prisma/client";

/** Sem acento e em minúsculas ("José" = "jose"). Diferente de `normalize`, mantém apóstrofo e hífen */
export const plainText = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// o banco não tem a extensão unaccent: troca letra por letra. As marcas soltas do fim não têm par em PLAIN, e o translate apaga
const ACCENTED = "áàâãäåéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ\u0300\u0301\u0302\u0303\u0308\u0327";
const PLAIN = plainText(ACCENTED);

/**
 * Condição de SQL: a coluna contém o texto, sem ligar para acento nem maiúscula. `contains` do Prisma vira
 * ILIKE, que separa "Jose" de "José". Uso: $queryRaw`select id from "Order" where ${containsPlain(Prisma.sql`"customerName"`, q)}`.
 */
export const containsPlain = (column: Prisma.Sql, text: string) =>
  Prisma.sql`strpos(lower(translate(${column}, ${ACCENTED}, ${PLAIN})), ${plainText(text)}) > 0`;
