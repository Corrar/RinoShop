/** O que criar e apagar a demonstração da rede de motoboys têm em comum. */
import Module from "node:module";
import { basename } from "node:path";
import type { Prisma, PrismaClient } from "@prisma/client";

/** tudo o que a demonstração cria começa assim; é só por isto que ela é apagada */
export const PREFIX = "demo-moto-";
export const mailOf = (who: string) => `${PREFIX}${who}@exemplo.invalid`;
export const MINE = {
  users: { email: { startsWith: PREFIX, endsWith: "@exemplo.invalid" } } satisfies Prisma.UserWhereInput,
  stores: { slug: { startsWith: PREFIX } } satisfies Prisma.StoreWhereInput,
};
/** CourierEvent que guarda como estava a rede em Settings, e se a criação foi até o fim */
export const DEMO_EVENT = "DEMO";
export type DemoMark = { done: boolean; settings: null | { courierNetwork: string; courierCities: string[]; courierSignupPaused: boolean; supportPhone: string } };

/** Um IP de documentação (RFC 5737) por motoboy: o limite de envios por aparelho continua valendo */
export const demoIp = (n: number) => `203.0.113.${n}`;
export const DEMO_IPS = 30;

/** Os serviços fora do Next: "server-only" vira nada e nenhum aviso sai (o que ficaria para depois da resposta é descartado) */
export function outsideNext() {
  type Loader = (request: string, parent: unknown, isMain: boolean) => unknown;
  const mod = Module as unknown as { _load: Loader };
  const load = mod._load;
  mod._load = function (request, parent, isMain) {
    if (request === "server-only") return {};
    const real = load.call(this, request, parent, isMain);
    if (request !== "next/server") return real;
    return new Proxy(real as object, { get: (o, k) => (k === "after" ? () => {} : Reflect.get(o, k)) });
  };
  // segunda proteção: sem as chaves, e-mail e notificação também não têm como sair
  for (const k of ["RESEND_API_KEY", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VERCEL_DEPLOYMENT_ID"]) delete process.env[k];
}

/** Linhas de cada tabela */
export async function tableCounts(db: PrismaClient): Promise<Record<string, number>> {
  const models = Object.keys(db).filter((k) => !/^[$_]/.test(k)) as (keyof PrismaClient)[];
  const out: Record<string, number> = {};
  for (const m of models) {
    const table = db[m] as unknown as { count?: () => Promise<number> };
    if (typeof table?.count === "function") out[String(m)[0].toUpperCase() + String(m).slice(1)] = await table.count();
  }
  return out;
}
/** só o que mudou entre duas contagens */
export const changed = (from: Record<string, number>, to: Record<string, number>) =>
  Object.fromEntries(Object.keys(to).filter((k) => to[k] !== from[k]).map((k) => [k, Math.abs(to[k] - from[k])]));

/** `npx tsx scripts/<arquivo>` roda; importado por um teste, não */
export function runAsScript(file: string, main: () => Promise<void>) {
  if (basename(process.argv[1] ?? "").replace(/\.ts$/, "") !== file) return;
  try {
    process.loadEnvFile(".env");
  } catch {
    // sem .env: vale o que já está no ambiente, e a trava confere
  }
  outsideNext();
  main().then(
    () => process.exit(0),
    (e: unknown) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    },
  );
}
