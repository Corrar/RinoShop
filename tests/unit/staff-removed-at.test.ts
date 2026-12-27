/**
 * Quem procura gente da equipe usa activeStaff ou workingStaff (lib/store-team.ts). Uma consulta só com
 * `removedAt: null` daria o endereço dos clientes ao motoboy contratado por dia depois de o acesso acabar.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const SRC = join(process.cwd(), "src");
/** arquivo → trechos permitidos: as duas regras, tirar alguém e escrever a linha de quem volta */
const ALLOWED: Record<string, string[]> = {
  "lib/store-team.ts": ["AND: [{ removedAt: null }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],", "{ removedAt: null },"],
  // `data:` = gravar, não procurar; `where:` = tirar quem já acabou o prazo também funciona
  "lib/staff.ts": ["where: { id, storeId, removedAt: null },", "data: { ...joined, role: inv.role, name: inv.name, endsAt: inv.endsAt, removedAt: null },"],
  "lib/courier/access.ts": [
    "await tx.storeStaff.update({ where: { id: staffId }, data: { removedAt: row.removedAt ?? at, endsAt: row.endsAt > at ? at : row.endsAt } });",
    "data: { role: \"COURIER\", removedAt: null, endsAt: end, joinedAt: row.joinedAt ?? new Date(), ...(working ? {} : { name: i.name }) },",
  ],
  // o quadro só conta à loja se quem leva ainda tem acesso; não libera nada
  "lib/orders.ts": ["if (c.removedAt || !c.userId || c.role !== \"COURIER\") return { access: \"gone\" };"],
  // cancelada: vale a tolerância, conferida ali mesmo com endsAt
  "lib/push.ts": ["if (!c?.userId || c.removedAt || !o?.acceptedAt || (kind === \"CANCELLED\") !== (o.status === \"CANCELLED\")) return;"],
};

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [join(dir, f.name)] : []));

it("nenhum removedAt: null fora da lista", () => {
  const found: string[] = [];
  const used = new Set<string>();
  for (const path of files(SRC)) {
    const name = relative(SRC, path).replaceAll("\\", "/");
    readFileSync(path, "utf8")
      .split("\n")
      .forEach((line, i) => {
        const text = line.trim();
        // comentário não é consulta; `.removedAt` pega a conferência feita em JavaScript
        if (/^(\*|\/\/|\/\*)/.test(text) || !/removedAt"?\s*:\s*(null|\{\s*equals:\s*null)|\.removedAt\b|"removedAt"\s+IS\s+NULL/i.test(text)) return;
        if (ALLOWED[name]?.includes(text)) used.add(`${name} ${text}`);
        else found.push(`src/${name}:${i + 1}  ${text}`);
      });
  }
  expect(found, "use activeStaff() ou workingStaff() de lib/store-team.ts").toEqual([]);
  // lista velha esconde erro novo: o que não existe mais sai dela
  expect([...used].sort()).toEqual(Object.entries(ALLOWED).flatMap(([f, lines]) => lines.map((l) => `${f} ${l}`)).sort());
});
