// Aplica as migrations versionadas (prisma/migrations) no deploy. Nunca usa `db push`
// e nunca aceita perda de dados: só roda o SQL revisado de cada migration.
//
// Banco criado antes das migrations (pelo antigo `db push`) já tem as tabelas da
// migration 0_init: nesse caso ela é marcada como aplicada uma única vez (baseline),
// sem rodar nada, e as seguintes são aplicadas normalmente.
//
// Preview (Vercel ou Render) não mexe no banco: só produção aplica migrations
// (regra em migrate-guard.mjs, com testes).
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { migrationGuard } from "./migrate-guard.mjs";

const guard = migrationGuard(process.env);
if (!guard.ok) {
  console.log(`[migrate] ${guard.reason}: migrations não são aplicadas fora de produção.`);
  process.exit(0);
}

const prisma = (args) => {
  const r = spawnSync("npx", ["prisma", ...args], { stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

const db = new PrismaClient();
let state;
try {
  const [row] = await db.$queryRawUnsafe(
    `select to_regclass('public._prisma_migrations') is not null as tracked, to_regclass('public."User"') is not null as populated`,
  );
  state = row;
} finally {
  await db.$disconnect();
}

if (!state.tracked && state.populated) {
  console.log("[migrate] banco existente sem histórico de migrations: marcando 0_init como aplicada (baseline).");
  prisma(["migrate", "resolve", "--applied", "0_init"]);
}
prisma(["migrate", "deploy"]);
