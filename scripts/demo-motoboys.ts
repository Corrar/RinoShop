/**
 * Demonstração da rede de motoboys, no banco local: npx tsx scripts/demo-motoboys.ts
 * Lojas, motoboys e documentos inventados. Tudo passa pelos mesmos serviços das telas, cada passo com a hora em que
 * teria acontecido; só o que não é da rede (conta, loja, produtos e pedidos) é gravado direto. Rodar de novo não faz
 * nada; para atualizar os dias, apague (scripts/demo-motoboys-remover.ts) e crie outra vez.
 */
import { randomBytes, randomUUID } from "node:crypto";
import type { CourierFileKind, Prisma } from "@prisma/client";
import { splitBike } from "../src/lib/courier/bike-models";
import type { FileKey, Reading, Sign } from "../src/lib/courier/auto-check/decide";
import { DEMO_EVENT, demoIp, type DemoMark, mailOf, PREFIX, runAsScript } from "./demo-base";
import { type Face, paper, portrait, selfie } from "./demo-desenhos";
import { guardDemo } from "./demo-guard";
import { removeDemo } from "./demo-motoboys-remover";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/* ---------- números que não são de ninguém: base inventada, com os dígitos certos ---------- */

const mod11 = (digits: string, weights: number[]) => {
  const rest = weights.reduce((sum, w, i) => sum + Number(digits[i]) * w, 0) % 11;
  return rest < 2 ? "0" : String(11 - rest);
};
const down = (from: number, n: number) => Array.from({ length: n }, (_, i) => from - i);
/** 9000000NN + dígitos */
function cpfOf(n: number): string {
  const base = String(900_000_000 + n);
  const one = base + mod11(base, down(10, 9));
  return one + mod11(one, down(11, 10));
}
/** 900000NN/0001 + dígitos */
function cnpjOf(n: number): string {
  const base = `${90_000_000 + n}0001`;
  const one = base + mod11(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return one + mod11(one, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
}
const phoneOf = (ddd: string, n: number) => `(${ddd}) 90000-${String(n).padStart(4, "0")}`;
const digits = (s: string) => s.replace(/\D/g, "");

/* ---------- elenco ---------- */

type ShopSpec = {
  slug: string; name: string; owner: string; ownerKey: string; category: string; tagline: string; color: string; city: string; state: string; address: string; neighborhood: string;
  /** o que já fez na rede: nada, pediu entrada, liberada */
  network: "NONE" | "ASKED" | "ALLOWED"; products: [string, number, string][];
};
const SHOPS = {
  pizzaria: {
    slug: "pizzaria", name: "Pizzaria Forno da Vila", owner: "Sônia Martins Falcão", ownerKey: "dona-pizzaria", category: "pizzarias", tagline: "Pizza no forno a lenha, do nosso bairro para a sua mesa", color: "#C8371F",
    city: "Rinópolis", state: "SP", address: "Rua das Acácias, s/nº", neighborhood: "Centro", network: "ALLOWED",
    products: [["Pizza grande de calabresa", 5200, "Pizzas"], ["Pizza grande de frango com catupiry", 5600, "Pizzas"], ["Pizza grande portuguesa", 5800, "Pizzas"], ["Esfiha de carne", 700, "Esfihas"], ["Refrigerante 2 litros", 1400, "Bebidas"]],
  },
  lanches: {
    slug: "lanches", name: "Lanches Bem-te-vi", owner: "Rubens Tavares Couto", ownerKey: "dono-lanches", category: "lanches", tagline: "Lanche caprichado até mais tarde", color: "#E0A100",
    city: "Rinópolis", state: "SP", address: "Avenida dos Ipês, s/nº", neighborhood: "Vila Nova", network: "ALLOWED",
    products: [["X-salada da casa", 2200, "Lanches"], ["X-tudo", 2900, "Lanches"], ["Porção de batata", 2500, "Porções"], ["Suco de laranja 500 ml", 1000, "Bebidas"]],
  },
  marmitaria: {
    slug: "marmitaria", name: "Marmitaria Três Luas", owner: "Ivone Barros Cunha", ownerKey: "dona-marmitaria", category: "restaurantes", tagline: "Comida de casa, quentinha", color: "#2F7D5B",
    city: "Três Lagoas", state: "MS", address: "Rua das Palmeiras, s/nº", neighborhood: "Centro", network: "ALLOWED",
    products: [["Marmita média", 2200, "Marmitas"], ["Marmita grande", 2700, "Marmitas"], ["Salada do dia", 1200, "Acompanhamentos"]],
  },
  acai: {
    slug: "acai", name: "Açaí da Pracinha", owner: "Priscila Ramos Dutra", ownerKey: "dona-acai", category: "acai-e-doces", tagline: "Açaí batido na hora", color: "#6B3FA0",
    city: "Rinópolis", state: "SP", address: "Praça das Mangueiras, s/nº", neighborhood: "Centro", network: "ASKED", products: [["Açaí 500 ml", 1800, "Açaí"], ["Açaí 700 ml", 2400, "Açaí"]],
  },
  mercearia: {
    slug: "mercearia", name: "Mercearia do Seu Gil", owner: "Gilberto Nunes Sá", ownerKey: "dono-mercearia", category: "mercados", tagline: "O de todo dia, perto de casa", color: "#3B6EA8",
    city: "Rinópolis", state: "SP", address: "Rua dos Jasmins, s/nº", neighborhood: "Jardim Bela Vista", network: "NONE", products: [["Café torrado 500 g", 1900, "Mercearia"], ["Pão caseiro", 1200, "Padaria"]],
  },
} satisfies Record<string, ShopSpec>;
type ShopKey = keyof typeof SHOPS;

type Answer = "DECLARED" | "NO" | "UNKNOWN";
type RiderSpec = {
  name: string; publicName: string; from: ShopKey; citySlug: string; also?: string[]; birth: string; bike: [model: string, color: string, year: string, plate: string]; bag: boolean; mei?: boolean;
  course: Answer; redPlate: Answer; inspection: Answer; dailyFrom?: string; deliveryFrom?: string; face: Face;
  /** há quantos dias entrou; quem espera ou precisa corrigir não entrou */
  joined?: number;
};
const RIDERS = {
  joao: {
    name: "João Batista Nogueira", publicName: "João", from: "pizzaria", citySlug: "rinopolis", birth: "1991-04-18", bike: ["Honda CG 160", "preta", "2020", "EXE1P01"], bag: true, mei: true, joined: 52,
    course: "DECLARED", redPlate: "NO", inspection: "DECLARED", dailyFrom: "80,00", deliveryFrom: "6,00", face: { back: "#f2c879", skin: "#8d5a3b", hair: "#1f1a17", shirt: "#2f6f8f", style: "curto", beard: "rala" },
  },
  caio: {
    name: "Caio Fernandes Prado", publicName: "Caio", from: "pizzaria", citySlug: "rinopolis", birth: "2002-09-05", bike: ["Yamaha Factor 150", "vermelha", "2022", "EXE2P02"], bag: true, joined: 4,
    course: "UNKNOWN", redPlate: "UNKNOWN", inspection: "UNKNOWN", deliveryFrom: "7,00", face: { back: "#a9d3c4", skin: "#e8b48c", hair: "#5a3a22", shirt: "#d9643a", style: "topete" },
  },
  diego: {
    name: "Diego Martins Rocha", publicName: "Diego", from: "lanches", citySlug: "rinopolis", birth: "1996-01-27", bike: ["Honda Biz 125", "branca", "2018", "EXE3P03"], bag: false, joined: 24,
    course: "NO", redPlate: "NO", inspection: "UNKNOWN", dailyFrom: "70,00", face: { back: "#c7c2e6", skin: "#6b412a", hair: "#17120f", shirt: "#e8e4da", style: "cacheado", beard: "bigode" },
  },
  wesley: {
    name: "Wesley Duarte Lima", publicName: "Wesley", from: "marmitaria", citySlug: "tres-lagoas", birth: "1994-07-11", bike: ["Honda CG 150", "cinza", "2017", "EXE4P04"], bag: true, joined: 12,
    course: "NO", redPlate: "UNKNOWN", inspection: "NO", dailyFrom: "75,00", deliveryFrom: "6,50", face: { back: "#f0b7a4", skin: "#c98a5f", hair: "#2a1e18", shirt: "#3d5a45", style: "bone", beard: "cheia" },
  },
  renan: {
    name: "Renan Queiroz Alves", publicName: "Renan", from: "lanches", citySlug: "rinopolis", birth: "1999-12-02", bike: ["Yamaha YBR 125", "azul", "2016", "EXE5P05"], bag: true, joined: 15,
    course: "DECLARED", redPlate: "NO", inspection: "UNKNOWN", face: { back: "#dfe3b4", skin: "#a86f48", hair: "#231a15", shirt: "#8f3b4a", style: "raspado", glasses: true, beard: "rala" },
  },
  thiago: {
    name: "Thiago Ramos Leal", publicName: "Thiago", from: "pizzaria", citySlug: "rinopolis", birth: "1998-06-23", bike: ["Honda Pop 110", "vermelha", "2021", "EXE6P06"], bag: false,
    course: "UNKNOWN", redPlate: "UNKNOWN", inspection: "UNKNOWN", face: { back: "#e6c9d8", skin: "#d9a077", hair: "#332420", shirt: "#26547c", style: "curto", beard: "cheia" },
  },
  marcos: {
    name: "Marcos Vinícius Teles", publicName: "Marcos", from: "pizzaria", citySlug: "rinopolis", birth: "2000-02-14", bike: ["Honda CG 160", "azul", "2023", "EXE7P07"], bag: true,
    course: "DECLARED", redPlate: "DECLARED", inspection: "DECLARED", face: { back: "#b9d7ee", skin: "#f0c6a4", hair: "#7a4e2a", shirt: "#4a4e69", style: "ondulado", glasses: true },
  },
} satisfies Record<string, RiderSpec>;
type RiderKey = keyof typeof RIDERS;

const CUSTOMERS: [string, string][] = [
  ["Beatriz Campos Leão", "Rua dos Girassóis, s/nº"], ["Otávio Pires Mota", "Rua das Hortênsias, s/nº"], ["Neusa Lopes Vidal", "Avenida dos Flamboyants, s/nº"], ["Heitor Salles Brito", "Rua dos Cravos, s/nº"], ["Clarice Rezende Paiva", "Travessa das Violetas, s/nº"],
];

/* ---------- criação ---------- */

export const newPassword = () => randomBytes(12).toString("base64url");

/** "exists": já estava criada, nada mudou. Criação que parou no meio é apagada e refeita */
export async function createDemo({ password }: { password: string }): Promise<"created" | "exists"> {
  guardDemo();
  const { db } = await import("../src/lib/db");
  const { must } = await services();
  const mark = await db.courierEvent.findFirst({ where: { kind: DEMO_EVENT }, orderBy: { createdAt: "asc" }, select: { data: true } });
  if ((mark?.data as DemoMark | undefined)?.done) return "exists";
  await removeDemo();
  await openNetwork(must);
  await build(password);
  const done = await db.courierEvent.findFirstOrThrow({ where: { kind: DEMO_EVENT } });
  await db.courierEvent.update({ where: { id: done.id }, data: { data: { ...(done.data as DemoMark), done: true } } });
  return "created";
}

/** carregados só depois da trava: abrir o banco já é usar o endereço */
async function services() {
  const [profile, files, check, deal, day, reviews, store, courier, staff, agent] = await Promise.all([
    import("../src/lib/courier/profile"), import("../src/lib/courier/files"), import("../src/lib/courier/check"), import("../src/lib/courier/deal"), import("../src/lib/courier/day"),
    import("../src/lib/courier/reviews"), import("../src/lib/courier/queries-store"), import("../src/lib/courier/queries-courier"), import("../src/lib/staff"), import("../src/lib/courier/auto-check/run"),
  ]);
  const must = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
    if (!r.ok) {
      const { message, errors } = r as { message?: string; errors?: Record<string, string[]> };
      throw new Error(`A demonstração parou: ${message ?? "recusado"} ${errors ? JSON.stringify(errors) : ""}`);
    }
    return r as Extract<T, { ok: true }>;
  };
  return { applyReading: agent.applyReading, ...profile, ...files, ...check, ...deal, ...day, ...reviews, ...staff, store, courier, must };
}

/** Liga a rede e guarda antes como ela estava, para a remoção devolver */
async function openNetwork(must: (r: { ok: boolean; message?: string }) => unknown) {
  const { db } = await import("../src/lib/db");
  const { courierSecretReady } = await import("../src/lib/courier/secret");
  must({ ok: courierSecretReady(), message: "falta COURIER_SECRET no .env." });
  const s = await db.settings.findUnique({ where: { id: "global" } });
  const saved: DemoMark["settings"] = s && { courierNetwork: s.courierNetwork, courierCities: s.courierCities, courierSignupPaused: s.courierSignupPaused, supportPhone: s.supportPhone };
  const on = { courierNetwork: "ON", courierCities: [...new Set([...(s?.courierCities ?? []), "rinopolis", "tres-lagoas"])], courierSignupPaused: false, supportPhone: s?.supportPhone || digits(phoneOf("18", 1)) };
  await db.$transaction([
    db.courierEvent.create({ data: { kind: DEMO_EVENT, data: { done: false, settings: saved } satisfies DemoMark } }),
    db.settings.upsert({ where: { id: "global" }, update: on, create: { id: "global", ...on } }),
  ]);
}

type Shop = { id: string; ownerId: string; tz: "America/Sao_Paulo" | "America/Campo_Grande"; name: string };
type Rider = { id: string; userId: string };

async function build(password: string) {
  const { db } = await import("../src/lib/db");
  const { hashPassword } = await import("../src/lib/auth");
  const { dayStart, localDayKey } = await import("../src/lib/dates");
  const { storeZone } = await import("../src/lib/store-zone");
  const { TERMS_VERSION } = await import("../src/lib/legal");
  const s = await services();
  const { must } = s;
  const NOW = new Date();
  const ago = (ms: number) => new Date(NOW.getTime() - ms);
  const passwordHash = await hashPassword(password);

  /* contas */
  const account = (key: string, name: string, role: "CUSTOMER" | "MERCHANT" | "ADMIN", days: number) =>
    db.user.create({
      data: { email: mailOf(key), name, role, passwordHash, emailConfirmedAt: ago(days * DAY), termsAcceptedAt: ago(days * DAY), termsVersion: TERMS_VERSION, createdAt: ago(days * DAY) },
      select: { id: true },
    });
  const admin = await account("admin", "Lúcia Amaral Freitas", "ADMIN", 400);
  await account("cliente", "Beatriz Campos Leão", "CUSTOMER", 90);
  const attendant = await account("atendente", "Lívia Moura Antunes", "CUSTOMER", 120);

  /* lojas */
  const hours = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["10:00", "23:30"]]])));
  const fallback = await db.category.findFirstOrThrow({ orderBy: { slug: "asc" }, select: { id: true } });
  const shops = {} as Record<ShopKey, Shop>;
  for (const [i, key] of (Object.keys(SHOPS) as ShopKey[]).entries()) {
    const spec: ShopSpec = SHOPS[key];
    const owner = await account(spec.ownerKey, spec.owner, "MERCHANT", 380);
    const category = await db.category.findUnique({ where: { slug: spec.category }, select: { id: true } });
    const phone = digits(phoneOf(spec.state === "MS" ? "67" : "18", 100 + i));
    const { id } = await db.store.create({
      data: {
        slug: `${PREFIX}${spec.slug}`, ownerId: owner.id, categoryId: (category ?? fallback).id, name: spec.name, tagline: spec.tagline, brandColor: spec.color, document: cnpjOf(i + 1), whatsapp: phone, phone,
        address: spec.address, neighborhood: spec.neighborhood, city: spec.city, state: spec.state, openingHours: hours, status: "ACTIVE", isTest: true, deliveryAvailable: true, deliveryFee: 600, deliveryTimeMin: 30, deliveryTimeMax: 50,
        createdAt: ago(380 * DAY), termsAcceptedAt: ago(380 * DAY), termsVersion: TERMS_VERSION,
        products: { create: spec.products.map(([name, price, section], n) => ({ name, price, section, sortOrder: n, featured: n < 2 })) },
      },
      select: { id: true },
    });
    shops[key] = { id, ownerId: owner.id, tz: storeZone(spec.state), name: spec.name };
    if (spec.network === "NONE") continue;
    must(await s.askStoreEntry(id, owner.id, { signerName: spec.owner, signerCpf: cpfOf(50 + i), terms: "on" }));
    // sem pendência, a loja entra na hora; a que já foi tirada pelo Vitraa fica na fila
    if (spec.network === "ASKED") must(await s.allowStore(admin.id, id, false));
  }
  const { token } = await s.inviteStaff(shops.pizzaria.id, "Lívia", "ATTENDANT");
  await s.acceptInvite(token, attendant.id);

  /* motoboys: cadastro, documentos de exemplo e conferência, um de cada vez (a fila da rede é pequena de propósito) */
  const riders = {} as Record<RiderKey, Rider>;
  for (const [i, key] of (Object.keys(RIDERS) as RiderKey[]).entries()) {
    const r: RiderSpec = RIDERS[key];
    const sent = r.joined ? ago(r.joined * DAY + 5 * HOUR) : ago(key === "thiago" ? 2 * DAY : 20 * HOUR);
    const user = await account(key, r.name, "CUSTOMER", (r.joined ?? 2) + 2);
    const expires = `${NOW.getUTCFullYear() + 5}-08-20`;
    const { profileId } = must(await s.savePart(user.id, 1, { birth: r.birth, catA: "yes", twoYears: "yes", ear: "yes", expires, citySlug: r.citySlug, store: `${PREFIX}${SHOPS[r.from].slug}` }, sent)) as { profileId: string };
    const ddd = r.citySlug === "tres-lagoas" ? "67" : "18";
    const [bike, bikeColor, bikeYear, plate] = r.bike;
    const { brand: bikeBrand, model: bikeModel } = splitBike(bike);
    must(
      await s.savePart(user.id, 2, {
        legalName: r.name, publicName: r.publicName, cpf: cpfOf(i + 1), phone: phoneOf(ddd, 201 + i), alsoCities: r.also ?? [], meiCnpj: r.mei ? cnpjOf(60 + i) : "", hasBike: "yes", bikeBrand, bikeModel, bikeColor, bikeYear, plate,
        ...(r.bag ? { hasBag: "yes" } : { hasBag: "no" }), course: r.course, redPlate: r.redPlate, inspection: r.inspection, dailyFrom: r.dailyFrom ?? "", deliveryFrom: r.deliveryFrom ?? "",
      }, sent),
    );
    const files: [CourierFileKind, Buffer][] = [
      ["CNH", await paper("CNH", "#4d7c63", r.face)], ["CNH_BACK", await paper("Verso da CNH", "#4d7c63")], ["SELFIE", await selfie(r.face)], ["PHOTO", await portrait(r.face)],
      ...(r.course === "DECLARED" ? [["COURSE", await paper("Curso de motofrete", "#8a6a2f")] as [CourierFileKind, Buffer]] : []),
      ...(r.inspection === "DECLARED" ? [["BIKE_DOC", await paper("Documento da moto", "#4a5d8a")] as [CourierFileKind, Buffer]] : []),
    ];
    for (const [kind, bytes] of files) must(await s.saveCourierFile(profileId, kind, bytes));
    must(await s.submitProfile(user.id, { truth: "on", documents: "on", terms: "on", liability: "on" }, demoIp(i + 1), sent));
    riders[key] = { id: profileId, userId: user.id };
    const seen = (yes: boolean) => (yes ? ("MATCH" as const) : ("UNABLE" as const));
    const sheet = {
      cpf: "MATCH", cnh: "MATCH", face: "MATCH", phone: "MATCH", catA: "MATCH", ear: "MATCH", plate: "MATCH",
      course: seen(r.course === "DECLARED"), redPlate: "UNABLE", inspection: seen(r.inspection === "DECLARED"),
    } as const;
    // três passam pelo agente, com uma leitura inventada: um aprovado, um que precisa corrigir e um que ficou para uma pessoa. O modelo nunca é chamado
    const agent = async (when: Date, wanted: string, change: Partial<Reading> = {}) => {
      const p = await db.courierProfile.findUniqueOrThrow({ where: { id: profileId } });
      const kinds = files.map(([kind]) => ({ kind, type: "image/jpeg" }));
      const reading: Reading = {
        files: files.map(([kind]) => ({ file: kind as FileKey, right: true, clear: true, flaw: "none", signs: [] })), orders: false,
        cnh: { name: r.name, cpf: cpfOf(i + 1), birth: r.birth, expires, categories: "AB", first: "", catA: "", ear: "YES", earOn: "FRONT", regFront: "", regBack: "" },
        selfie: { paper: true, code: s.phoneCodeOf(p) ?? "", people: "ONE" }, photo: "ONE", course: { name: r.name }, bike: { plate, rental: "UNSEEN", inspection: "UNSEEN" }, ...change,
      };
      const got = await s.applyReading(profileId, p.submittedAt!.toISOString(), kinds, reading, "claude-demonstracao", when);
      must({ ok: got === wanted, message: `o agente respondeu ${got}` });
    };
    const all = files.map(([kind]) => ({ file: kind as FileKey, right: true, clear: true, flaw: "none" as const, signs: [] as Sign[] }));
    if (key === "thiago") await agent(ago(DAY), "FIX", { files: all.map((f) => (f.file === "CNH" ? { ...f, clear: false, flaw: "dark" } : f)) });
    if (key === "marcos") await agent(ago(19 * HOUR), "PERSON", { files: all.map((f) => (f.file === "CNH" ? { ...f, signs: ["font", "edge"] } : f)) });
    if (!r.joined) continue;
    if (key === "caio") await agent(ago(r.joined * DAY), "APPROVED");
    else must(await s.decideProfile(admin.id, { profileId, action: "APPROVE", sheet, cnhExpires: expires }, ago(r.joined * DAY)));
    must(await s.setPix(user.id, mailOf(key)));
    must(await s.saveSafety(profileId, { contactName: "Nair Coelho Prates", contactPhone: phoneOf(ddd, 301 + i), insurance: key === "joao" ? "YES" : "NO", inss: key === "joao" ? "YES" : "UNKNOWN" }));
  }

  /* ---------- trabalho ---------- */

  const sign = (userId: string, at: Date) => ({ userId, read: true as const, readAt: at, evidence: { ip: demoIp(200), userAgent: "Demonstração" } });
  const key = () => randomUUID();
  const dayKey = (shop: Shop, n: number) => localDayKey(new Date(NOW.getTime() + n * DAY), shop.tz);
  /** o dia daqui a n dias, nesta hora do relógio da loja */
  const at = (shop: Shop, n: number, hhmm: string) => new Date(dayStart(dayKey(shop, n), shop.tz).getTime() + (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))) * MIN);
  const plus = (d: Date, min: number) => new Date(d.getTime() + min * MIN);
  const owner = (shop: Shop) => ({ userId: shop.ownerId, side: "STORE" as const });
  const him = (r: Rider) => ({ userId: r.userId, side: "COURIER" as const });

  /** os termos de cada loja: R$ 80 + R$ 6 por entrega; ou só por entrega, com mínimo; ou diária com a moto da loja */
  const EVENING = { from: "18:00", to: "23:00", payWhen: "SAME_DAY" };
  const PIZZA = { ...EVENING, pay: "BOTH", daily: "80,00", per: "6,00", far: "10,00", bike: "COURIER", area: "Rinópolis e sítios até 5 km", late: "30,00", snack: "on" };
  const LANCHE = { ...EVENING, pay: "DELIVERY", per: "8,00", min: "60,00", bike: "COURIER", area: "Rinópolis", late: "20,00", cardMachine: "on" };
  const MARMITA = {
    from: "10:30", to: "14:30", payWhen: "SAME_DAY", pay: "DAILY", daily: "95,00", bike: "STORE", storeModel: "Honda Pop 110", storePlate: "EXE9L09", storeDocOk: "YES", storeRedPlate: "NO", storeInspection: "UNKNOWN", storeInsurance: "YES",
    area: "Centro e bairros perto", snack: "on",
  };
  type Form = Record<string, unknown>;

  async function invite(shop: Shop, r: Rider, form: Form, when: Date): Promise<string> {
    const { missing } = must(await s.store.previewInvite(shop.id, r.id, form, when));
    return must(await s.sendInvite(shop.id, r.id, { ...form, missingAck: missing }, sign(shop.ownerId, when), key(), when)).dealId;
  }
  /** convite aceito: o contrato e os dias, em ordem */
  async function hire(shop: Shop, r: Rider, days: number[], form: Form, more: Form = {}) {
    // convidado na antevéspera; o de hoje, ontem de manhã
    const asked = at(shop, Math.min(days[0] - 2, -1), "10:00");
    const dealId = await invite(shop, r, { ...form, days: days.map((n) => dayKey(shop, n)), ...more }, asked);
    const said = plus(asked, 70);
    const { deal } = (await s.courier.courierDealView(dealId, r.id, said))!;
    must(await s.acceptDeal({ dealId, side: "COURIER", version: deal.version, termsHash: deal.termsHash }, sign(r.userId, said), said));
    return { dealId, days: await db.courierDay.findMany({ where: { dealId }, orderBy: { startsAt: "asc" } }) };
  }

  async function order(shop: Shop, n: number, more: Partial<Prisma.OrderUncheckedCreateInput>) {
    const menu = await db.product.findMany({ where: { storeId: shop.id }, orderBy: { sortOrder: "asc" } });
    const lines = [menu[n % 2], menu[2 + (n % (menu.length - 2))]].map((p, i) => ({ productId: p.id, name: p.name, qty: i ? 1 + (n % 2) : 1, unitPrice: p.price }));
    const subtotal = lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);
    const [customerName, address] = CUSTOMERS[n % CUSTOMERS.length];
    const { orderSeq } = await db.store.update({ where: { id: shop.id }, data: { orderSeq: { increment: 1 } }, select: { orderSeq: true } });
    return db.order.create({
      data: {
        storeId: shop.id, number: orderSeq, channel: "APP", mode: "DELIVERY", status: "ACCEPTED", customerName, customerPhone: digits(phoneOf("18", 401 + (n % CUSTOMERS.length))), address, neighborhood: n % 2 ? "Vila Nova" : "Centro",
        reference: n % 2 ? "Portão branco" : "", payment: n % 3 ? "PIX" : "CASH", changeFor: n % 3 ? null : 10_000, items: lines.map((l) => ({ ...l, note: "", options: [] })), itemCount: lines.reduce((sum, l) => sum + l.qty, 0), subtotal,
        deliveryCharged: 600, total: subtotal + 600, lines: { create: lines }, ...more,
      },
      select: { id: true },
    });
  }

  type WorkDay = { id: string; startsAt: Date; endsAt: Date };
  /** vai, chega, é conferido, entrega e encerra; a loja manda a conta. Devolve a hora em que mandou */
  async function work(shop: Shop, r: Rider, d: WorkDay, deliveries: number, extra: { far?: number; cents?: number; note?: string } = {}): Promise<Date> {
    must(await s.sayGoing(d.id, him(r), true, plus(d.startsAt, -7 * 60)));
    must(await s.arrive(d.id, him(r), plus(d.startsAt, -12)));
    must(await s.checkDoor(d.id, owner(shop), { same: true, vio: true }, plus(d.startsAt, -8)));
    const { staffId } = await db.courierDay.findUniqueOrThrow({ where: { id: d.id }, select: { staffId: true } });
    // pedidos de dias que já passaram: entram prontos, porque a entrega é marcada com a hora de agora
    const step = (d.endsAt.getTime() - d.startsAt.getTime()) / (deliveries + 1) / MIN;
    for (let n = 0; n < deliveries; n++) {
      const done = plus(d.startsAt, step * (n + 1));
      await order(shop, n, { courierId: staffId, status: "COMPLETED", createdAt: plus(done, -45), acceptedAt: plus(done, -42), readyAt: plus(done, -15), completedAt: done, paidAt: done });
    }
    must(await s.endDay(d.id, owner(shop), d.endsAt));
    const sent = plus(d.endsAt, 6);
    must(await s.sendSettlement(d.id, owner(shop), { deliveries, far: extra.far ?? 0, extraCents: extra.cents ?? 0, extraNote: extra.note ?? "", inssCents: null, version: 0 }, sent));
    return sent;
  }
  const agree = async (r: Rider, dayId: string, when: Date) => must(await s.agreeSettlement(dayId, him(r), { version: 1 }, when));
  /** o dia inteiro, até "Recebi" */
  async function fullDay(shop: Shop, r: Rider, d: WorkDay, deliveries: number, extra?: { far?: number; cents?: number; note?: string }) {
    const sent = await work(shop, r, d, deliveries, extra);
    await agree(r, d.id, plus(sent, 9));
    must(await s.markPaid(d.id, owner(shop), plus(sent, 14)));
    must(await s.markReceived(d.id, him(r), plus(sent, 22)));
  }
  const review = async (dealId: string, last: Date, again = true) => {
    for (const side of ["STORE", "COURIER"] as const) must(await s.saveReview(dealId, side, { asAgreed: true, goodWork: true, again: side === "STORE" || again }, plus(last, 15 * 60)));
  };

  const { pizzaria, lanches, marmitaria } = shops;
  const { joao, caio, diego, wesley, renan } = riders;

  // João já trabalhou 10 dias nas duas lojas, em ordem: 6 na pizzaria e 4 na lanchonete. Nunca 8 em 30 dias com a mesma
  const past: [Shop, Form, number[], number[], boolean][] = [
    [pizzaria, PIZZA, [-40, -39], [9, 7], true], [lanches, LANCHE, [-34, -33], [8, 10], true], [pizzaria, PIZZA, [-27, -26], [8, 11], true], [lanches, LANCHE, [-19, -18], [6, 9], false], [pizzaria, PIZZA, [-12], [10], true],
  ];
  for (const [shop, form, days, counts, again] of past) {
    const h = await hire(shop, joao, days, form);
    for (const [i, d] of h.days.entries()) await fullDay(shop, joao, d, counts[i], i ? { far: 1 } : undefined);
    await review(h.dealId, h.days.at(-1)!.endsAt, again);
  }

  // falta anotada pela lanchonete e contestada por ele no dia seguinte
  const absent = (await hire(lanches, joao, [-9], LANCHE)).days[0];
  must(await s.markNoShow(absent.id, owner(lanches), plus(absent.startsAt, 50)));
  must(await s.answerNoShow(absent.id, him(joao), "CAME", at(lanches, -8, "09:10")));

  // Diego entregou na lanchonete há 4 dias, o prazo passou e ele tocou em "Ainda não recebi"
  const owedDay = (await hire(lanches, diego, [-4], LANCHE)).days[0];
  await agree(diego, owedDay.id, plus(await work(lanches, diego, owedDay, 9), 12));

  // a pizzaria marcou que pagou; João ainda não confirmou
  const paid = (await hire(pizzaria, joao, [-3], PIZZA)).days[0];
  const paidSent = await work(pizzaria, joao, paid, 12, { far: 2 });
  await agree(joao, paid.id, plus(paidSent, 10));
  must(await s.markPaid(paid.id, owner(pizzaria), plus(paidSent, 18)));

  // ontem: a conta espera o Diego conferir; e, na lanchonete, quem chegou não era o Renan do cadastro
  const settling = (await hire(pizzaria, diego, [-1], PIZZA)).days[0];
  await work(pizzaria, diego, settling, 7, { far: 1, cents: 1_000, note: "Ficou mais 20 minutos para a última entrega" });
  const notHim = (await hire(lanches, renan, [-1], LANCHE)).days[0];
  must(await s.sayGoing(notHim.id, him(renan), true, plus(notHim.startsAt, -5 * 60)));
  must(await s.arrive(notHim.id, him(renan), plus(notHim.startsAt, -10)));
  must(await s.checkDoor(notHim.id, owner(lanches), { same: false, vio: false }, plus(notHim.startsAt, -6)));

  // hoje: as horas saem do relógio de verdade, para a demonstração servir a qualquer hora do dia. À noite elas são
  // fixas: ninguém começa depois de `latest`, e todo mundo termina até a meia-noite
  const minuteOf = (shop: Shop) => (NOW.getTime() - dayStart(dayKey(shop, 0), shop.tz).getTime()) / MIN;
  const today = (shop: Shop, fromNow: number, long: number, latest: number) => {
    const start = Math.min(latest * 60, Math.max(0, Math.floor((minuteOf(shop) + fromNow) / 30) * 30));
    const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${m % 60 ? "30" : "00"}`;
    return { from: hhmm(start), to: hhmm(Math.min(24 * 60, start + long * 60)) };
  };
  // João já passou pela porta
  const working = (await hire(pizzaria, joao, [0], PIZZA, today(pizzaria, -60, 10, 18))).days[0];
  must(await s.sayGoing(working.id, him(joao), true, plus(working.startsAt, -4 * 60)));
  must(await s.arrive(working.id, him(joao), plus(working.startsAt, -12)));
  must(await s.checkDoor(working.id, owner(pizzaria), { same: true, vio: true }, plus(working.startsAt, -7)));
  const { staffId } = await db.courierDay.findUniqueOrThrow({ where: { id: working.id }, select: { staffId: true } });
  const orders: string[] = [];
  for (let n = 0; n < 4; n++) orders.push((await order(pizzaria, n, { createdAt: ago((50 - n * 9) * MIN), acceptedAt: ago((47 - n * 9) * MIN) })).id);
  // um entregue, um na rua, um esperando sair e um sem entregador
  for (const id of orders.slice(0, 3)) await s.assignCourier(pizzaria.id, id, staffId);
  await s.advanceDelivery(joao.userId, orders[0], "ACCEPTED");
  const atDoor = await db.orderHandoff.findUniqueOrThrow({ where: { orderId: orders[0] }, select: { code: true } });
  await s.advanceDelivery(joao.userId, orders[0], "READY", atDoor.code);
  await s.advanceDelivery(joao.userId, orders[1], "ACCEPTED");
  // Caio chegou e espera a conferência
  const door = (await hire(pizzaria, caio, [0], PIZZA, today(pizzaria, 60, 8, 21))).days[0];
  must(await s.sayGoing(door.id, him(caio), true, ago(2 * HOUR)));
  must(await s.arrive(door.id, him(caio), ago(4 * MIN)));
  // Diego ainda não respondeu "Você vai?": hoje, ou amanhã quando já é tarde para começar
  if (minuteOf(lanches) < 20 * 60) await hire(lanches, diego, [0], LANCHE, today(lanches, 180, 6, 21));
  else await hire(lanches, diego, [1], LANCHE);

  // vaga aberta com três candidatos, um deles com outro valor
  const publish = async (shop: Shop, form: Form, when: Date) => must(await s.publishJob(shop.id, form, key(), when)).code;
  const code = await publish(pizzaria, { ...PIZZA, kind: "OPEN", slots: 1, days: [dayKey(pizzaria, 3), dayKey(pizzaria, 4)], note: "Movimento forte à noite. Tem lugar coberto para a moto." }, ago(6 * HOUR));
  const starts = [at(pizzaria, 3, "18:00").toISOString(), at(pizzaria, 4, "18:00").toISOString()];
  const apply = async (r: Rider, choices: object, when: Date) => must(await s.applyToJob(r.id, code, { starts, ...choices }, sign(r.userId, when), key(), when));
  await apply(joao, {}, ago(5 * HOUR));
  await apply(caio, { other: { dailyCents: 9_000, perCents: 700 } }, ago(4 * HOUR));
  await apply(diego, {}, ago(3 * HOUR));
  // outra vaga, sem candidatos: é a que aparece para eles se candidatarem
  await publish(lanches, { ...LANCHE, kind: "OPEN", slots: 2, days: [dayKey(lanches, 5)], note: "Festa na praça. Precisamos de duas pessoas." }, ago(2 * HOUR));
  // convites que esperam resposta
  await invite(pizzaria, diego, { ...PIZZA, days: [dayKey(pizzaria, 6)] }, ago(90 * MIN));
  await invite(marmitaria, wesley, { ...MARMITA, days: [dayKey(marmitaria, 2), dayKey(marmitaria, 3)] }, ago(70 * MIN));
  // por último, porque a queixa conta para a loja contratar
  must(await s.markUnpaid(owedDay.id, him(diego), ago(3 * HOUR)));
}

runAsScript("demo-motoboys", async () => {
  const given = process.env.DEMO_PASSWORD;
  if (given && given.length < 8) throw new Error("DEMO_PASSWORD precisa ter 8 letras ou mais.");
  const password = given || newPassword();
  if ((await createDemo({ password })) === "exists") return console.log("A demonstração já está criada: nada mudou. Para refazer, rode antes scripts/demo-motoboys-remover.ts.");
  console.log(`Demonstração criada. Contas: ${mailOf("<nome>")}, com <nome> de ${["admin", "cliente", "atendente", ...Object.values(SHOPS).map((x) => x.ownerKey), ...Object.keys(RIDERS)].join(", ")}.`);
  // só aparece aqui, uma vez: no banco fica o código dela
  console.log(given ? "Senha: a de DEMO_PASSWORD." : `Senha de todas: ${password}`);
});
