/**
 * Loja, motoboy e rede inventados, para os testes de banco da rede de motoboys. Cada arquivo de teste usa o
 * próprio `tag` e chama `clean()` no afterAll: apaga o que criou e devolve a linha única de Settings como estava.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { Mode } from "@/lib/courier/types";

export type TestUser = { id: string; name: string; role: string; email: string };
/** CPF e CNPJ de exemplo, com os dígitos certos; não são de ninguém daqui */
export const CPF = "52998224725";
export const CPF_2 = "11144477735";
export const CNPJ = "11222333000181";
const DAY = 86_400_000;

export function courierWorld(tag: string) {
  let saved: { courierNetwork: string; courierCities: string[]; courierSignupPaused: boolean; supportPhone: string } | null = null;

  const user = (name: string, role: "CUSTOMER" | "MERCHANT" | "ADMIN" = "CUSTOMER"): Promise<TestUser> =>
    db.user.create({ data: { email: `${tag}-${randomUUID().slice(0, 8)}@exemplo.invalid`, name, passwordHash: "x", role }, select: { id: true, name: true, role: true, email: true } });

  return {
    user,
    /** rede ligada (ou no modo pedido); sem o WhatsApp do Vitraa ela não liga */
    async network(mode: Mode = "ON", cities = ["rinopolis", "tres-lagoas"], supportPhone = "18900000000") {
      const now = await db.settings.upsert({ where: { id: "global" }, update: {}, create: { id: "global" } });
      saved ??= { courierNetwork: now.courierNetwork, courierCities: now.courierCities, courierSignupPaused: now.courierSignupPaused, supportPhone: now.supportPhone };
      await db.settings.update({ where: { id: "global" }, data: { courierNetwork: mode, courierCities: cities, supportPhone } });
    },
    /** loja pronta para contratar, já liberada; `entry: null` = ainda não pediu entrada */
    async store(more: Partial<Prisma.StoreUncheckedCreateInput> = {}, entry: Partial<Prisma.CourierStoreUncheckedCreateInput> | null = {}) {
      const owner = await user("Maria Souza", "MERCHANT");
      const category = await db.category.findFirstOrThrow({ orderBy: { slug: "asc" }, select: { id: true } });
      const store = await db.store.create({
        data: {
          slug: `${tag}-${randomUUID().slice(0, 8)}`, ownerId: owner.id, categoryId: category.id, name: "Pizzaria X", document: CNPJ, whatsapp: "18900000001",
          address: "Rua A, 1", neighborhood: "Centro", city: "Rinópolis", state: "SP", status: "ACTIVE", isTest: true, ...more,
        },
      });
      if (entry)
        await db.courierStore.create({ data: { storeId: store.id, signerName: owner.name, signerCpfSealed: "v1.teste", termsVersion: "teste", allowedAt: new Date(Date.now() - DAY), ...entry } });
      return { owner, store };
    },
    /** motoboy na rede, com CNH válida e tudo o que é obrigatório conferido; falta curso e placa vermelha */
    async rider(more: Partial<Prisma.CourierProfileUncheckedCreateInput> = {}) {
      const u = await user("João Pereira");
      const profile = await db.courierProfile.create({
        data: {
          userId: u.id, status: "APPROVED", publicName: "João", legalName: "João Pereira", citySlug: "rinopolis", phone: "18900000002", hasBike: true, bikeModel: "Honda CG 160", plate: "ABC1D23",
          birthDate: new Date("1995-03-10T00:00:00Z"), cnhExpires: new Date(new Date(Date.now() + 400 * DAY).toISOString().slice(0, 10)), checkedAt: new Date(Date.now() - DAY), isTest: true,
          items: { cpf: "CHECKED", cnh: "CHECKED", face: "CHECKED", phone: "CHECKED", catA: "CHECKED", ear: "CHECKED", plate: "CHECKED", course: "NO", redPlate: "UNKNOWN" }, ...more,
        },
      });
      return { user: u, profile };
    },
    async clean() {
      const stores = (await db.store.findMany({ where: { slug: { startsWith: `${tag}-` } }, select: { id: true } })).map((s) => s.id);
      const profiles = (await db.courierProfile.findMany({ where: { user: { email: { startsWith: `${tag}-` } } }, select: { id: true } })).map((p) => p.id);
      const mine = { OR: [{ storeId: { in: stores } }, { profileId: { in: profiles } }] };
      await db.courierCase.deleteMany({ where: mine });
      await db.courierEvent.deleteMany({ where: mine });
      // contrato e dias sobrevivem à loja e ao perfil: saem antes
      await db.courierDeal.deleteMany({ where: mine });
      await db.order.deleteMany({ where: { storeId: { in: stores } } });
      await db.store.deleteMany({ where: { id: { in: stores } } });
      await db.user.deleteMany({ where: { email: { startsWith: `${tag}-` } } });
      if (saved) await db.settings.update({ where: { id: "global" }, data: saved });
      saved = null;
    },
  };
}
