/** "Minha loja": salvar com a categoria escondida pelo admin e com a tela aberta desde cedo (outro aparelho mudou a loja). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { tradeOf } from "@/lib/trade-kits";

let storeId = "";
/** o que o salvar disparou: ponto no mapa, visual do cartão na Carteira e nova conferência da loja */
const ran = vi.hoisted(() => ({ place: 0, look: 0, check: 0 }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void fn() }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ ok: true, remaining: 1, retryAfterSec: 1 }) }));
vi.mock("@/lib/google-wallet-sync", () => ({
  inBackground: (fn: () => unknown) => void fn(),
  syncWalletPlace: async () => void ran.place++,
  syncWalletStore: async () => void ran.look++,
}));
vi.mock("@/lib/store-verification/run", () => ({ verificationEnabled: () => true, verificationRunning: async () => false, verifyStore: async () => void ran.check++ }));
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => ({ store: await db.store.findUniqueOrThrow({ where: { id: storeId } }) }) }));

const { updateStore } = await import("@/app/painel/loja/actions");
const { busyBlocks } = await import("@/lib/booking-server");

const TAG = `salvar-${randomUUID().slice(0, 8)}`;
const cats: Record<"own" | "hidden" | "open", string> = { own: "", hidden: "", open: "" };
let ownerId = "";

beforeAll(async () => {
  for (const k of ["own", "hidden", "open"] as const)
    cats[k] = (await db.category.create({ data: { slug: `${TAG}-${k}`, name: `${TAG} ${k}`, icon: "Store", active: k === "open" }, select: { id: true } })).id;
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: cats.own, name: "Loja da Ana", status: "ACTIVE" }, select: { id: true } })).id;
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.category.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.$disconnect();
});

const form = (over: Record<string, string>) => {
  const f = new FormData();
  const base = {
    name: "Loja da Ana",
    tagline: "",
    description: "",
    brandColor: "#112233",
    whatsapp: "18997123456",
    address: "Rua A, 1",
    neighborhood: "Centro",
    priceLevel: "2",
    tags: "",
    pickupAvailable: "on",
    openingHours: JSON.stringify({ 1: [["08:00", "18:00"]] }),
  };
  for (const [k, v] of Object.entries({ ...base, ...over })) f.set(k, v);
  return f;
};

describe("updateStore", () => {
  it("categoria da loja saiu do app: salva o resto; outra categoria escondida continua recusada", async () => {
    expect(await updateStore(null as never, form({ categoryId: cats.own, address: "Rua B, 2" }))).toMatchObject({ ok: true });
    expect(await db.store.findUniqueOrThrow({ where: { id: storeId } })).toMatchObject({ address: "Rua B, 2", categoryId: cats.own });
    expect(await updateStore(null as never, form({ categoryId: cats.hidden }))).toMatchObject({ ok: false, errors: { categoryId: expect.any(Array) } });
    expect(await updateStore(null as never, form({ categoryId: cats.open }))).toMatchObject({ ok: true });
    // depois de trocar, a escondida não volta
    expect(await updateStore(null as never, form({ categoryId: cats.own }))).toMatchObject({ ok: false });
  });

  it("com destaque no topo da categoria, a categoria só muda quando ele acaba; o resto salva", async () => {
    await db.store.update({ where: { id: storeId }, data: { categoryId: cats.own } });
    const ad = await db.adProduct.findUniqueOrThrow({ where: { type: "CATEGORY_TOP" }, select: { id: true } });
    const day = (n: number) => new Date(Date.now() + n * 86_400_000);
    const promo = await db.promotion.create({ data: { storeId, adProductId: ad.id, title: "Topo", startsAt: day(-1), endsAt: day(2), days: 3, amount: 1, status: "ACTIVE" }, select: { id: true } });
    const move = () => updateStore(null as never, form({ categoryId: cats.open }));
    expect(await move()).toMatchObject({ ok: false, errors: { categoryId: expect.any(Array) } });
    expect(await updateStore(null as never, form({ categoryId: cats.own, tagline: "Oi" }))).toMatchObject({ ok: true });
    await db.promotion.update({ where: { id: promo.id }, data: { endsAt: day(-0.5) } });
    expect(await move()).toMatchObject({ ok: true });
  });

  it("formas de pagamento: guarda as marcadas, exige uma e não mexe quando a tela não mostrou", async () => {
    const saved = () => db.store.findUniqueOrThrow({ where: { id: storeId }, select: { payments: true } }).then((s) => s.payments);
    const send = (over: Record<string, string>) => updateStore(null as never, form({ categoryId: cats.open, ...over }));
    expect(await saved()).toBe("PIX,CARD,CASH");
    expect(await send({ payments: "CASH,PIX" })).toMatchObject({ ok: true });
    expect(await saved()).toBe("PIX,CASH");
    expect(await send({ payments: "" })).toMatchObject({ ok: false, errors: { payments: expect.any(Array) } });
    expect(await send({})).toMatchObject({ ok: true });
    expect(await saved()).toBe("PIX,CASH");
  });

  it("desmarcou o Pix com uma chave errada digitada: salva o resto e mantém a chave que valia", async () => {
    const key = () => db.store.findUniqueOrThrow({ where: { id: storeId }, select: { pixKey: true } }).then((s) => s.pixKey);
    const send = (over: Record<string, string>) => updateStore(null as never, form({ categoryId: cats.open, ...over }));
    expect(await send({ payments: "PIX", pixKey: "loja@teste.vitraa" })).toMatchObject({ ok: true });
    expect(await send({ payments: "CASH", pixKey: "minha chave" })).toMatchObject({ ok: true });
    expect(await key()).toBe("loja@teste.vitraa");
    // com Pix marcado, a chave errada continua sendo avisada
    expect(await send({ payments: "PIX", pixKey: "minha chave" })).toMatchObject({ ok: false, errors: { pixKey: expect.any(Array) } });
  });

  it("descrição guarda as linhas, e o Enter conta como um caractere", async () => {
    // o navegador envia cada quebra de linha como \r\n
    const text = Array.from({ length: 80 }, () => "polimento").join("\r\n"); // 799 com \n, 878 com \r\n
    expect(await updateStore(null as never, form({ categoryId: cats.open, description: text }))).toMatchObject({ ok: true });
    expect((await db.store.findUniqueOrThrow({ where: { id: storeId } })).description).toBe(text.replace(/\r/g, ""));
  });
});

describe("taxa por bairro que não dá para usar", () => {
  const zones = (fee: number | null) => JSON.stringify([{ neighborhood: "Centro", fee }]);
  const send = (over: Record<string, string>) => updateStore(null as never, form({ categoryId: cats.open, deliveryAvailable: "on", ...over }));
  const saved = () => db.store.findUniqueOrThrow({ where: { id: storeId } }).then((s) => s.deliveryZones);

  it("recusa dizendo o bairro, sem virar grátis nem tirar o bairro; 0,00 continua sendo grátis", async () => {
    expect(await send({ deliveryZones: zones(750) })).toMatchObject({ ok: true });
    for (const fee of [null, 700_00]) expect(await send({ deliveryZones: zones(fee) })).toMatchObject({ ok: false, errors: { deliveryZones: [expect.stringContaining("Taxa de Centro")] } });
    expect(await saved()).toEqual([{ neighborhood: "Centro", fee: 750 }]);
    expect(await send({ deliveryZones: zones(0) })).toMatchObject({ ok: true });
    expect(await saved()).toEqual([{ neighborhood: "Centro", fee: 0 }]);
  });

  it("com a entrega desligada, a taxa que saiu da tela não trava o resto", async () => {
    expect(await updateStore(null as never, form({ categoryId: cats.open, deliveryZones: zones(null) }))).toMatchObject({ ok: true });
  });
});

describe("tela aberta desde cedo: grava só o que a pessoa mudou nela", () => {
  const COVER = "/api/uploads/0a1b2c3d-0000-4000-8000-000000000001.webp";
  /** o que outro aparelho salvou depois que esta tela abriu */
  const fresh = () => ({
    status: "ACTIVE" as const,
    categoryId: cats.open,
    extraCategoryId: null,
    name: "Loja da Ana e do Beto",
    verified: true,
    coverUrl: null,
    brandColor: "#112233",
    pixKey: "nova@teste.vitraa",
    payments: "PIX,CASH",
    openingHours: '{"2":[["09:00","19:00"]]}',
    address: "Rua Nova, 9",
    neighborhood: "Jardim",
    latitude: -21.6,
    longitude: -50.7,
    deliveryAvailable: false,
    deliveryFee: 900,
    offersServices: false,
    serviceKind: "beauty",
    booking: {},
  });
  const saved = () => db.store.findUniqueOrThrow({ where: { id: storeId } });
  /** a tela manda sempre o formulário inteiro, com os valores de quando abriu, e a lista do que mudou */
  const send = (changed: string | null, over: Record<string, string> = {}) =>
    updateStore(null as never, form({ categoryId: cats.open, pixKey: "antiga@teste.vitraa", payments: "PIX,CARD", ...(changed === null ? {} : { changed }), ...over }));

  beforeEach(async () => {
    await db.store.update({ where: { id: storeId }, data: fresh() });
    Object.assign(ran, { place: 0, look: 0, check: 0 });
  });

  it("trocou só a capa: chave Pix, horário, nome, selo e endereço de agora continuam", async () => {
    expect(await send("cover", { coverUrl: COVER })).toMatchObject({ ok: true });
    expect(await saved()).toMatchObject({ ...fresh(), coverUrl: COVER });
    // a capa mudou: o cartão na Carteira e a conferência acompanham; o endereço não
    expect(ran).toEqual({ place: 0, look: 1, check: 1 });
  });

  it("mudou só o horário: o nome antigo da tela não tira o selo nem pede conferência", async () => {
    expect(await send("hours", { openingHours: '{"3":[["10:00","12:00"]]}' })).toMatchObject({ ok: true });
    expect(await saved()).toMatchObject({ ...fresh(), openingHours: '{"3":[["10:00","12:00"]]}' });
    expect(ran).toEqual({ place: 0, look: 0, check: 0 });
    // em análise também não: nada do que a conferência olha mudou
    await db.store.update({ where: { id: storeId }, data: { status: "PENDING" } });
    expect(await send("hours")).toMatchObject({ ok: true });
    expect(ran.check).toBe(0);
    expect(await send("name", { name: "Loja da Bia" })).toMatchObject({ ok: true });
    expect(ran.check).toBe(1);
  });

  it("mudou o nome: o selo sai, como sempre", async () => {
    expect(await send("name", { name: "Loja da Bia" })).toMatchObject({ ok: true });
    expect(await saved()).toMatchObject({ name: "Loja da Bia", verified: false, pixKey: "nova@teste.vitraa" });
  });

  it("sem a lista (tela aberta antes da mudança) grava o formulário inteiro", async () => {
    expect(await send(null)).toMatchObject({ ok: true });
    expect(await saved()).toMatchObject({ name: "Loja da Ana", verified: false, pixKey: "antiga@teste.vitraa", payments: "PIX,CARD", address: "Rua A, 1", latitude: null });
    expect(ran.place).toBe(1);
  });

  it("nada mudou: não grava nada", async () => {
    expect(await send("")).toMatchObject({ ok: true });
    expect(await saved()).toMatchObject(fresh());
    expect(ran).toEqual({ place: 0, look: 0, check: 0 });
  });

  it("mudou a taxa: não religa a entrega que outro aparelho desligou", async () => {
    expect(await send("fee", { deliveryAvailable: "on", deliveryFee: "7,00" })).toMatchObject({ ok: true });
    expect(await saved()).toMatchObject({ deliveryAvailable: false, deliveryFee: 700 });
  });

  it("ponto do GPS: só vale quando o endereço mudou nesta tela", async () => {
    const gps = { gpsLat: "-21.725", gpsLng: "-50.722" };
    // o ponto do salvar anterior continua no formulário: trocar a capa depois não mexe no mapa
    expect(await send("cover", { coverUrl: COVER, ...gps })).toMatchObject({ ok: true });
    expect(await saved()).toMatchObject({ latitude: -21.6, longitude: -50.7 });
    expect(ran.place).toBe(0);
    // usou o GPS: o ponto e o endereço que ele achou vão juntos
    expect(await send("gps", gps)).toMatchObject({ ok: true });
    expect(await saved()).toMatchObject({ latitude: -21.725, longitude: -50.722, address: "Rua A, 1", neighborhood: "Centro" });
    // corrigiu o número: o ponto fica
    expect(await send("address", { address: "Rua A, 15", ...gps })).toMatchObject({ ok: true });
    expect(await saved()).toMatchObject({ latitude: -21.725, longitude: -50.722, address: "Rua A, 15" });
    // trocou de rua sem GPS: o ponto antigo sai
    expect(await send("address", { address: "Rua C, 3" })).toMatchObject({ ok: true });
    expect(await saved()).toMatchObject({ latitude: null, longitude: null, geocodedAt: null });
  });

  it("categoria: a antiga da tela não trava nem volta; a segunda sai quando fica igual à principal", async () => {
    // outro aparelho já trocou a categoria e o admin escondeu a que esta tela ainda mostra
    expect(await send("cover", { coverUrl: COVER, categoryId: cats.hidden })).toMatchObject({ ok: true });
    expect(await saved()).toMatchObject({ categoryId: cats.open, coverUrl: COVER });
    await db.store.update({ where: { id: storeId }, data: { categoryId: cats.own, extraCategoryId: cats.open } });
    expect(await send("categoryId", { categoryId: cats.open })).toMatchObject({ ok: true });
    expect(await saved()).toMatchObject({ categoryId: cats.open, extraCategoryId: null });
  });

  it("horário marcado: confere com o horário que vai valer", async () => {
    const time = JSON.stringify({ mode: "TIME", step: 30, pros: [] });
    // a tela antiga não tem horário, mas a loja já tem: pode ligar
    expect(await send("booking", { booking: time, openingHours: "{}" })).toMatchObject({ ok: true });
    expect((await saved()).booking).toMatchObject({ mode: "TIME" });
    // apagar o horário com o horário marcado ligado continua recusado, mesmo com a tela mostrando "por período"
    expect(await send("hours", { booking: JSON.stringify({ mode: "PERIOD", step: 30, pros: [] }), openingHours: "{}" })).toMatchObject({ ok: false, errors: { booking: expect.any(Array) } });
    // e não trava quem só troca a capa
    expect(await send("cover", { coverUrl: COVER, booking: time, openingHours: "{}" })).toMatchObject({ ok: true });
    expect(await saved()).toMatchObject({ openingHours: fresh().openingHours, coverUrl: COVER });
  });

  it("ramo do serviço: grava o da categoria quando a loja ainda não tem, sem passar por cima do escolhido", async () => {
    expect(await send("cover", { coverUrl: COVER, serviceKind: "auto" })).toMatchObject({ ok: true });
    expect((await saved()).serviceKind).toBe("beauty");
    await db.store.update({ where: { id: storeId }, data: { serviceKind: null } });
    expect(await send("cover", { coverUrl: COVER, serviceKind: "auto" })).toMatchObject({ ok: true });
    expect((await saved()).serviceKind).toBe("auto");
  });
});

describe("mudar o nome do professor na agenda", () => {
  const pros = (...names: string[]) => ({ mode: "TIME", step: 30, pros: names.map((name, i) => ({ id: `p${i}`, name, days: [0, 1, 2, 3, 4, 5, 6] })) });
  const send = (booking: object, changed = "booking") => updateStore(null as never, form({ categoryId: cats.open, offersServices: "on", booking: JSON.stringify(booking), changed }));
  const busy = async () => [...new Set((await busyBlocks(db, storeId)).map((b) => `${b.start} ${b.pro}`))].sort();
  it("as turmas dele continuam ocupando o horário; uma troca de nomes não mistura as pessoas", async () => {
    await db.store.update({ where: { id: storeId }, data: { categoryId: cats.open, offersServices: true, openingHours: '{"1":[["08:00","18:00"]]}', booking: pros("Ana", "Leo") } });
    const { id: productId } = await db.product.create({ data: { storeId, name: "Inglês", section: "Cursos", price: 25000, course: { format: "CLASS" } }, select: { id: true } });
    const klass = (name: string, start: number, teacher: string) => db.courseClass.create({ data: { storeId, productId, name, days: [1, 2, 3, 4, 5], start, end: start + 60, seats: 5, teacher } });
    await klass("Kids", 840, "ana");
    await klass("Básico", 960, "Leo");
    expect(await busy()).toEqual(["840 p0", "960 p1"]);
    expect(await send(pros("Ana Paula", "Leo"))).toMatchObject({ ok: true });
    expect(await busy()).toEqual(["840 p0", "960 p1"]);
    expect(await send(pros("Leo", "Ana Paula"))).toMatchObject({ ok: true });
    expect(await busy()).toEqual(["840 p0", "960 p1"]);
    // mexeu em outra coisa, com a agenda antiga na tela: nada muda
    expect(await send(pros("Ana", "Leo"), "tagline")).toMatchObject({ ok: true });
    expect((await db.courseClass.findMany({ where: { storeId }, orderBy: { start: "asc" } })).map((c) => c.teacher)).toEqual(["Leo", "Ana Paula"]);
  });
});

describe("profissão em Minha loja", () => {
  const now = () => db.store.findUniqueOrThrow({ where: { id: storeId }, select: { trade: true, serviceKind: true, booking: true, tagline: true } });
  const send = (over: Record<string, string>) => updateStore(null as never, form({ categoryId: cats.open, ...over }));
  beforeEach(() => db.store.update({ where: { id: storeId }, data: { categoryId: cats.open, extraCategoryId: null, trade: null, serviceKind: "install", booking: {}, openingHours: "{}", tagline: "" } }));

  it("escolheu a profissão: grava e o ramo acompanha, mesmo com o ramo antigo na tela", async () => {
    expect(await send({ trade: "nutri", serviceKind: "install", changed: "trade" })).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ trade: "nutri", serviceKind: "health" });
  });
  it("mudou os dois na mesma tela: vale o ramo que a pessoa marcou", async () => {
    expect(await send({ trade: "nutri", serviceKind: "other", changed: "trade,serviceKind" })).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ trade: "nutri", serviceKind: "other" });
  });
  it("Outra fica gravada e não mexe no ramo nem na agenda; valor inventado não entra", async () => {
    await db.store.update({ where: { id: storeId }, data: { trade: "nutri", serviceKind: "health", booking: { mode: "TIME", step: 30, pros: [] } } });
    expect(await send({ trade: "other", serviceKind: "health", changed: "trade" })).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ trade: "other", serviceKind: "health", booking: { mode: "TIME" } });
    expect(await send({ trade: "pirata", changed: "trade" })).toMatchObject({ ok: true });
    expect((await now()).trade).toBeNull();
  });
  describe("trocou de categoria", () => {
    const cat = async (slug: string) => (await db.category.findUniqueOrThrow({ where: { slug }, select: { id: true } })).id;
    it("nutricionista em Beleza continua nutricionista; eletricista, não", async () => {
      const to = async (trade: string) => {
        await db.store.update({ where: { id: storeId }, data: { categoryId: await cat("saude"), offersServices: false, trade } });
        expect(await send({ categoryId: await cat("beleza"), changed: "categoryId" })).toMatchObject({ ok: true });
        return (await now()).trade;
      };
      expect(await to("nutri")).toBe("nutri");
      expect(await to("eletricista")).toBeNull();
    });
    it("o ramo de fotografia sai onde fotógrafo não cabe, e fica em Serviços", async () => {
      const to = async (slug: string) => {
        await db.store.update({ where: { id: storeId }, data: { categoryId: await cat("outros"), offersServices: false, serviceKind: "photo" } });
        expect(await send({ categoryId: await cat(slug), changed: "categoryId" })).toMatchObject({ ok: true });
        return (await now()).serviceKind;
      };
      expect(await to("pet")).toBeNull();
      expect(await to("servicos")).toBe("photo");
    });
  });
  it("reconhecida pelo nome: trocar o nome guarda a profissão antes, e o painel não muda sem ela pedir", async () => {
    const named = (trade: string | null) => db.store.update({ where: { id: storeId }, data: { name: "Nutri Ana", trade, serviceKind: "health" } });
    await named(null);
    expect(await send({ name: "Nutri Ana Prado", serviceKind: "health", changed: "name" })).toMatchObject({ ok: true });
    expect((await now()).trade).toBeNull();
    expect(await send({ name: "Ana Prado", trade: "nutri", serviceKind: "health", changed: "name" })).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ trade: "nutri", serviceKind: "health" });
    // trocou o nome e a profissão juntos: vale a que ela escolheu
    await named(null);
    expect(await send({ name: "Ana Prado", trade: "other", serviceKind: "health", changed: "name,trade" })).toMatchObject({ ok: true });
    expect((await now()).trade).toBe("other");
    // já tinha dito Outra: continua
    await named("other");
    expect(await send({ name: "Ana Prado", changed: "name" })).toMatchObject({ ok: true });
    expect((await now()).trade).toBe("other");
    // mudou de ramo na mesma tela: é outro negócio
    await named(null);
    expect(await send({ name: "Ana Reparos", serviceKind: "install", changed: "name,serviceKind" })).toMatchObject({ ok: true });
    expect((await now()).trade).toBeNull();
  });
  it("a profissão do cadastro (barbeiro) continua, dá para trocar, e sai quando a categoria nova não serve para ela", async () => {
    const real = Object.fromEntries((await db.category.findMany({ where: { slug: { in: ["beleza", "servicos", "moda"] } }, select: { id: true, slug: true } })).map((c) => [c.slug, c.id]));
    const start = () => db.store.update({ where: { id: storeId }, data: { categoryId: real.beleza, trade: "barbeiro", serviceKind: "beauty", offersServices: false } });
    await start();
    expect(await send({ categoryId: real.beleza, trade: "barbeiro", serviceKind: "beauty", tagline: "Oi", changed: "tagline" })).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ trade: "barbeiro", tagline: "Oi" });
    expect(await send({ categoryId: real.beleza, trade: "unhas", serviceKind: "beauty", changed: "trade" })).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ trade: "unhas", serviceKind: "beauty" });
    await start();
    expect(await send({ categoryId: real.servicos, trade: "barbeiro", serviceKind: "beauty", changed: "categoryId" })).toMatchObject({ ok: true });
    expect((await now()).trade).toBe("barbeiro");
    expect(await send({ categoryId: real.servicos, trade: "eletricista", serviceKind: "beauty", changed: "trade" })).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ trade: "eletricista", serviceKind: "install" });
    expect(await send({ categoryId: real.moda, trade: "eletricista", changed: "categoryId" })).toMatchObject({ ok: true });
    expect((await now()).trade).toBeNull();
  });
  it("a nutricionista virou outra coisa: a profissão sai com a categoria, e não fica presa num campo que sumiu", async () => {
    const real = Object.fromEntries((await db.category.findMany({ where: { slug: { in: ["saude", "servicos", "pizzarias"] } }, select: { id: true, slug: true } })).map((c) => [c.slug, c.id]));
    const start = (d = {}) => db.store.update({ where: { id: storeId }, data: { categoryId: real.saude, extraCategoryId: null, trade: "nutri", serviceKind: "health", offersServices: false, ...d } });
    const move = (over: Record<string, string>) => send({ trade: "nutri", serviceKind: "health", changed: "categoryId", ...over });
    await start();
    expect(await move({ categoryId: real.pizzarias })).toMatchObject({ ok: true });
    expect((await now()).trade).toBeNull();
    // o nome ainda diz a profissão, gravada ou não: o ramo de saúde também sai, senão o painel dela continuaria
    for (const trade of ["nutri", null]) {
      await start({ name: "Nutri Ana", trade });
      expect(await move({ name: "Nutri Ana", categoryId: real.pizzarias })).toMatchObject({ ok: true });
      expect(await now(), String(trade)).toMatchObject({ trade: null, serviceKind: null });
      expect(tradeOf({ ...(await db.store.findUniqueOrThrow({ where: { id: storeId } })), categorySlug: "pizzarias" })).toBeNull();
    }
    // de Saúde para Serviços, com Saúde na segunda ou ainda prestando serviço: continua
    await start();
    expect(await move({ categoryId: real.servicos })).toMatchObject({ ok: true });
    expect((await now()).trade).toBe("nutri");
    await start();
    expect(await move({ categoryId: real.pizzarias, extraCategoryId: real.saude, changed: "categoryId,extraCategoryId" })).toMatchObject({ ok: true });
    expect((await now()).trade).toBe("nutri");
    await start({ offersServices: true });
    expect(await move({ categoryId: real.pizzarias })).toMatchObject({ ok: true });
    expect((await now()).trade).toBe("nutri");
    await db.store.update({ where: { id: storeId }, data: { offersServices: false } });
  });
  it("profissão que não serve para a categoria, mandada pelo navegador, não entra nem muda o ramo", async () => {
    const { id } = await db.category.findUniqueOrThrow({ where: { slug: "beleza" }, select: { id: true } });
    await db.store.update({ where: { id: storeId }, data: { categoryId: id, trade: "barbeiro", serviceKind: "beauty", offersServices: false } });
    expect(await send({ categoryId: id, trade: "eletricista", changed: "trade" })).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ trade: null, serviceKind: "beauty" });
  });
  it("reconhecida só pelo nome: salvar sem escolher na lista não grava profissão", async () => {
    const { id } = await db.category.findUniqueOrThrow({ where: { slug: "beleza" }, select: { id: true } });
    await db.store.update({ where: { id: storeId }, data: { name: "Barbearia do Téo", categoryId: id, serviceKind: "beauty" } });
    const same = { name: "Barbearia do Téo", categoryId: id, trade: "", serviceKind: "beauty" };
    for (const changed of ["", "tagline", "name", null]) {
      expect(await send({ ...same, tagline: "Oi", ...(changed !== null && { changed }) }), String(changed)).toMatchObject({ ok: true });
      expect(await now(), String(changed)).toMatchObject({ trade: null, serviceKind: "beauty" });
    }
  });
  it("tela que não mudou, ou aberta antes do campo existir, deixa a profissão como está", async () => {
    await db.store.update({ where: { id: storeId }, data: { trade: "nutri" } });
    expect(await send({ trade: "", changed: "tagline", tagline: "Oi" })).toMatchObject({ ok: true });
    expect(await send({ tagline: "Olá" })).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ trade: "nutri", tagline: "Olá" });
  });
  it("nasceu com horário marcado e ainda sem horário de funcionamento: o resto salva; ligar sem horário continua recusado", async () => {
    const time = JSON.stringify({ mode: "TIME", step: 30, pros: [] });
    await db.store.update({ where: { id: storeId }, data: { booking: JSON.parse(time) } });
    expect(await send({ booking: time, openingHours: "{}", offersServices: "on", changed: "services" })).toMatchObject({ ok: true });
    await db.store.update({ where: { id: storeId }, data: { booking: {} } });
    expect(await send({ booking: time, openingHours: "{}", changed: "booking" })).toMatchObject({ ok: false, errors: { booking: expect.any(Array) } });
  });
});
