/**
 * Apaga a demonstração da rede de motoboys e devolve a rede em Settings como estava: npx tsx scripts/demo-motoboys-remover.ts
 * Só pelo prefixo, seguindo as relações que partem das lojas e das contas da demonstração.
 */
import type { PrismaClient } from "@prisma/client";
import { changed, DEMO_EVENT, DEMO_IPS, demoIp, type DemoMark, MINE, runAsScript, tableCounts } from "./demo-base";
import { guardDemo } from "./demo-guard";

/** quantas linhas saíram de cada tabela; {} = não havia demonstração */
export async function removeDemo(): Promise<Record<string, number>> {
  guardDemo();
  const { db } = (await import("../src/lib/db")) as { db: PrismaClient };
  const { rateLimitStoreKey } = await import("../src/lib/rate-limit");
  const before = await tableCounts(db);
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
  await db.$transaction(
    async (tx) => {
      const users = ids(await tx.user.findMany({ where: MINE.users, select: { id: true } }));
      const stores = ids(await tx.store.findMany({ where: { OR: [MINE.stores, { ownerId: { in: users } }] }, select: { id: true } }));
      const profiles = await tx.courierProfile.findMany({ where: { userId: { in: users } }, select: { id: true, cpfHash: true } });
      const profileIds = ids(profiles);
      const pair = [{ storeId: { in: stores } }, { profileId: { in: profileIds } }];
      const deals = ids(await tx.courierDeal.findMany({ where: { OR: pair }, select: { id: true } }));

      // casos, registros e contratos sobrevivem à loja e à conta: saem antes delas
      await tx.courierCase.deleteMany({ where: { OR: [...pair, { openedById: { in: users } }] } });
      await tx.courierEvent.deleteMany({ where: { kind: { not: DEMO_EVENT }, OR: [...pair, { dealId: { in: deals } }, { actorId: { in: users } }] } });
      await tx.courierDeal.deleteMany({ where: { id: { in: deals } } });
      await tx.courierBan.deleteMany({ where: { cpfHash: { in: profiles.flatMap((p) => p.cpfHash ?? []) } } });
      await tx.storeStaff.deleteMany({ where: { OR: [{ storeId: { in: stores } }, { userId: { in: users } }] } });
      await tx.order.deleteMany({ where: { storeId: { in: stores } } });
      await tx.store.deleteMany({ where: { id: { in: stores } } });
      await tx.user.deleteMany({ where: { id: { in: users } } });
      // o contador de tentativas guarda só um código: apaga os que a demonstração usou
      const used = [
        ...users.flatMap((id) => [`courier-submit:${id}`, `courier-pix:${id}`, `courier-code-send:${id}`]),
        ...stores.flatMap((id) => [`courier-entry:${id}`, `courier-cards:${id}`]),
        ...Array.from({ length: DEMO_IPS }, (_, i) => `courier-submit-ip:${demoIp(i + 1)}`),
      ];
      await tx.rateLimit.deleteMany({ where: { key: { in: used.map(rateLimitStoreKey) } } });

      // a primeira marca é a que viu a rede antes da demonstração
      const mark = await tx.courierEvent.findFirst({ where: { kind: DEMO_EVENT }, orderBy: { createdAt: "asc" } });
      if (!mark) return;
      const { settings } = mark.data as DemoMark;
      if (settings) await tx.settings.updateMany({ where: { id: "global" }, data: settings });
      else await tx.settings.deleteMany({ where: { id: "global" } });
      await tx.courierEvent.deleteMany({ where: { kind: DEMO_EVENT } });
    },
    { timeout: 60_000 },
  );
  return changed(before, await tableCounts(db));
}

runAsScript("demo-motoboys-remover", async () => {
  const gone = await removeDemo();
  if (!Object.keys(gone).length) return console.log("Não há demonstração para apagar.");
  console.log("Demonstração apagada. Linhas que saíram de cada tabela:");
  console.table(gone);
});
