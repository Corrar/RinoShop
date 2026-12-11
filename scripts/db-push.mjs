// Sincroniza o schema no build (`prisma db push`) sem nunca aceitar perda de dados.
// O Prisma bloqueia qualquer índice único novo com o mesmo aviso de "data loss",
// mas criar um índice único não apaga nada: se houver duplicata, o próprio Postgres
// recusa. Então: se TODOS os avisos forem desse tipo, repete com --accept-data-loss;
// qualquer outro aviso (coluna/tabela removida, tipo alterado…) derruba o build.
import { spawnSync } from "node:child_process";

const base = ["prisma", "db", "push", "--skip-generate"];
const run = (extra = []) => spawnSync("npx", [...base, ...extra], { encoding: "utf8", shell: process.platform === "win32" });

const first = run();
process.stdout.write(first.stdout ?? "");
process.stderr.write(first.stderr ?? "");
if (first.status === 0) process.exit(0);

const out = `${first.stdout ?? ""}\n${first.stderr ?? ""}`;
const warnings = out
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l.startsWith("•"));
const safe = /^• A unique constraint covering the columns `\[[^\]]+\]` on the table `\w+` will be added\./;

if (out.includes("--accept-data-loss") && warnings.length > 0 && warnings.every((w) => safe.test(w))) {
  console.log(`\n[db-push] ${warnings.length} aviso(s), todos de índice único novo (sem perda de dados). Aplicando…`);
  const second = run(["--accept-data-loss"]);
  process.stdout.write(second.stdout ?? "");
  process.stderr.write(second.stderr ?? "");
  process.exit(second.status ?? 1);
}
console.error("\n[db-push] mudança de schema com risco de perda de dados: revise antes de publicar.");
process.exit(first.status ?? 1);
