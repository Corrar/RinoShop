/**
 * Cria (ou promove) um administrador direto no banco e imprime um link de uso único
 * para ele criar a própria senha. Rode à mão, de uma máquina com acesso ao banco:
 *
 *   DATABASE_URL=... NEXT_PUBLIC_SITE_URL=https://pederino.onrender.com \
 *     npx tsx scripts/create-admin.ts email@dominio.com "Nome Sobrenome"
 *
 * Alternativa sem terminal: a página /ativar-admin com o código ADMIN_SETUP_TOKEN.
 */
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const [emailArg, ...nameParts] = process.argv.slice(2);
const email = emailArg?.trim().toLowerCase();
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Uso: npx tsx scripts/create-admin.ts email@dominio.com "Nome"');
  process.exit(1);
}
const name = nameParts.join(" ").trim() || email.split("@")[0];
const site = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "");

const db = new PrismaClient();

async function main() {
  const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
  const user = existing
    ? await db.user.update({
        where: { id: existing.id },
        data: { role: "ADMIN", active: true, sessionVersion: { increment: 1 } },
        select: { id: true },
      })
    : await db.user.create({
        // senha aleatória que ninguém conhece: o acesso começa pelo link abaixo
        data: { email, name, role: "ADMIN", passwordHash: await bcrypt.hash(randomBytes(24).toString("base64url"), 10) },
        select: { id: true },
      });

  const raw = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(raw).digest("hex");
  await db.$transaction([
    db.authToken.updateMany({ where: { userId: user.id, type: "INVITE", usedAt: null }, data: { usedAt: new Date() } }),
    db.authToken.create({ data: { userId: user.id, type: "INVITE", tokenHash, expiresAt: new Date(Date.now() + 7 * 24 * 3_600_000) } }),
  ]);
  console.log(`${existing ? "Conta promovida" : "Conta criada"} como administrador: ${email}`);
  console.log(`Link para criar a senha (vale 7 dias, uso único):\n${site}/redefinir-senha/${raw}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
