import { describe, expect, it } from "vitest";
import {
  filterVehicles,
  kmText,
  negotiateText,
  SOLD_VISIBLE_DAYS,
  tradeText,
  vehiclePriceText,
  vehicleSearchHints,
  vehicleSearchTags,
  vehicleShareText,
  vehicleTitle,
  visibleVehicles,
  yearText,
  type VehicleRow,
} from "@/lib/vehicles";
import { vehicleInput } from "@/lib/vehicle-input";

const img = (n: number) => `/api/uploads/${String(n).padStart(8, "0")}-0000-4000-8000-000000000000.webp`;
const imgs = (n: number) => Array.from({ length: n }, (_, i) => img(i + 1));
const NOW = new Date("2026-12-23T15:00:00Z");

const form = (over: Record<string, unknown> = {}) => ({
  kind: "CAR",
  brand: "Volkswagen",
  model: "Gol",
  version: "1.0 MPI",
  yearMade: "2019",
  yearModel: "2020",
  km: "45.000",
  price: "45.900",
  fuel: "FLEX",
  gearbox: "MANUAL",
  color: "Prata",
  features: JSON.stringify(["Ar-condicionado", "Único dono"]),
  description: "",
  images: JSON.stringify(imgs(3)),
  payments: JSON.stringify(["CASH", "FINANCE"]),
  paymentNote: "",
  tradeNote: "",
  contactName: "",
  contactPhone: "",
  ...over,
});
const parse = (over: Record<string, unknown> = {}) => vehicleInput(NOW).safeParse(form(over));
const errorAt = (over: Record<string, unknown>, field: string) => {
  const r = parse(over);
  return r.success ? null : (r.error.issues.find((i) => i.path[0] === field)?.message ?? null);
};

const row = (over: Partial<VehicleRow> = {}): VehicleRow => ({
  id: "v1",
  kind: "CAR",
  brand: "Volkswagen",
  model: "Gol",
  version: "",
  yearMade: 2019,
  yearModel: 2020,
  km: 45000,
  price: 4_590_000,
  fuel: "FLEX",
  gearbox: "MANUAL",
  color: "Prata",
  features: [],
  description: "",
  images: imgs(2),
  payments: ["CASH"],
  paymentNote: "",
  acceptsTrade: false,
  tradeNote: "",
  contactName: null,
  contactPhone: null,
  status: "AVAILABLE",
  soldAt: null,
  featured: false,
  createdAt: new Date("2026-12-01T12:00:00Z"),
  ...over,
});
const store = { whatsapp: "18991234567", phone: "1832221111" };

describe("vehicleInput", () => {
  it("lê o formulário completo: preço de carro em reais vira centavos", () => {
    const r = parse();
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data).toMatchObject({ price: 4_590_000, km: 45000, yearMade: 2019, yearModel: 2020, payments: ["CASH", "FINANCE"], contactPhone: null });
    expect(r.data.images).toHaveLength(3);
  });

  it("descrição de 2000 com linhas passa: o navegador manda cada Enter como dois caracteres", () => {
    const typed = `${"a".repeat(99)}\n`.repeat(19) + "b".repeat(100);
    expect(typed).toHaveLength(2000);
    const r = parse({ description: typed.replace(/\n/g, "\r\n") });
    expect(r.success && r.data.description).toBe(typed);
    expect(errorAt({ description: `${typed}c` }, "description")).toBe("Use no máximo 2000 caracteres.");
    const none = parse({ description: undefined });
    expect(none.success && none.data.description).toBe("");
  });

  it("obrigatórios: marca, modelo e pelo menos uma foto; o resto pode faltar", () => {
    expect(errorAt({ brand: " " }, "brand")).toBeTruthy();
    expect(errorAt({ model: "" }, "model")).toBeTruthy();
    expect(errorAt({ images: "[]" }, "images")).toMatch(/pelo menos uma foto/);
    const r = parse({ version: "", yearMade: "", yearModel: "", km: "", price: "", fuel: "", gearbox: "", color: "", features: "[]", payments: "[]" });
    expect(r.success && r.data).toMatchObject({ yearMade: null, yearModel: null, km: null, price: null, fuel: "", gearbox: "", payments: [] });
  });

  it("fotos: até 20, só as enviadas pelo app", () => {
    expect(parse({ images: JSON.stringify(imgs(20)) }).success).toBe(true);
    expect(errorAt({ images: JSON.stringify(imgs(21)) }, "images")).toMatch(/até 20/);
    expect(errorAt({ images: JSON.stringify(["https://exemplo.com/a.jpg"]) }, "images")).toBeTruthy();
  });

  it("preço que parece faltar zeros é recusado com a dica do valor cheio", () => {
    expect(errorAt({ price: "45" }, "price")).toMatch(/45\.000/);
    expect(errorAt({ price: "45,900" }, "price")).toBeTruthy();
    expect(parse({ price: "R$ 45.900,00" }).success).toBe(true);
  });

  it("anos: do modelo é igual ou o seguinte ao de fabricação; futuro distante não", () => {
    expect(errorAt({ yearMade: "2019", yearModel: "2018" }, "yearModel")).toBeTruthy();
    expect(errorAt({ yearMade: "2019", yearModel: "2022" }, "yearModel")).toBeTruthy();
    expect(errorAt({ yearMade: "2035", yearModel: "" }, "yearMade")).toBeTruthy();
    expect(parse({ yearMade: "2026", yearModel: "2027" }).success).toBe(true);
    expect(parse({ yearMade: "", yearModel: "2020" }).success).toBe(true);
  });

  it("código desconhecido some; opcional repetido ou vazio some", () => {
    const r = parse({ payments: JSON.stringify(["CASH", "XYZ", "CASH"]), fuel: "AGUA", features: JSON.stringify([" Airbag ", "airbag", "", 3]) });
    expect(r.success && r.data).toMatchObject({ payments: ["CASH"], fuel: "", features: ["Airbag"] });
  });

  it("contato próprio: telefone com DDD; texto torto é recusado", () => {
    const r = parse({ contactName: "João", contactPhone: "(18) 99876-5432" });
    expect(r.success && r.data).toMatchObject({ contactName: "João", contactPhone: "18998765432" });
    expect(errorAt({ contactPhone: "9987" }, "contactPhone")).toBeTruthy();
  });
});

describe("textos", () => {
  it("título, ano, km e preço", () => {
    expect(vehicleTitle({ brand: "Volkswagen", model: "Gol", version: "1.0" })).toBe("Volkswagen Gol 1.0");
    // quem digita a marca também no modelo não vê "Fiat Fiat Uno"
    expect(vehicleTitle({ brand: "Fiat", model: "Fiat Uno", version: "" })).toBe("Fiat Uno");
    expect(yearText({ yearMade: 2019, yearModel: 2020 })).toBe("2019/2020");
    expect(yearText({ yearMade: 2020, yearModel: 2020 })).toBe("2020");
    expect(yearText({ yearMade: null, yearModel: 2020 })).toBe("2020");
    expect(yearText({ yearMade: null, yearModel: null })).toBe("");
    expect(kmText(45000)).toBe("45.000 km");
    expect(kmText(0)).toBe("0 km");
    expect(kmText(null)).toBe("");
    expect(vehiclePriceText(4_590_000).replace(/\s/g, " ")).toBe("R$ 45.900");
    expect(vehiclePriceText(4_590_050).replace(/\s/g, " ")).toBe("R$ 45.900,50");
    expect(vehiclePriceText(null)).toBe("A combinar");
  });

  it("mensagem de negociação leva o veículo, o preço e o link", () => {
    const [v] = visibleVehicles([row()], store, NOW);
    const t = negotiateText(v, "https://vitraa.com.br/loja/x?veiculo=v1").replace(/\u00a0/g, " ");
    expect(t).toContain("Volkswagen Gol 2019/2020");
    expect(t).toContain("R$ 45.900");
    expect(t).toContain("https://vitraa.com.br/loja/x?veiculo=v1");
    expect(tradeText(v, "https://l")).toMatch(/troca/i);
  });

  it("palavras da busca seguem o tipo", () => {
    expect(vehicleSearchTags({ kind: "MOTO" })).toContain("moto");
    expect(vehicleSearchTags({ kind: "MOTO" })).not.toContain("carro");
    expect(vehicleSearchTags({ kind: "PICKUP" })).toEqual(["veiculo", "caminhonete", "picape", "carro"]);
    expect(vehicleSearchHints({ fuel: "DIESEL", gearbox: "AUTO", acceptsTrade: true, km: 10 })).toEqual(["usado", "seminovo", "diesel", "automatico", "troca"]);
    expect(vehicleSearchHints({ fuel: "", gearbox: "", acceptsTrade: false, km: 0 })).not.toContain("usado");
  });
});

describe("visibleVehicles", () => {
  it("destaque primeiro, depois os mais novos; vendidos no fim", () => {
    const rows = [
      row({ id: "velho", createdAt: new Date("2026-10-01T00:00:00Z") }),
      row({ id: "vendido", status: "SOLD", soldAt: new Date("2026-12-20T00:00:00Z"), featured: true }),
      row({ id: "novo", createdAt: new Date("2026-12-10T00:00:00Z") }),
      row({ id: "destaque", featured: true, createdAt: new Date("2026-01-01T00:00:00Z") }),
      row({ id: "reservado", status: "RESERVED", createdAt: new Date("2026-12-05T00:00:00Z") }),
    ];
    expect(visibleVehicles(rows, store, NOW).map((v) => v.id)).toEqual(["destaque", "novo", "reservado", "velho", "vendido"]);
  });

  it("vendido: sem preço e sem contato, e some depois do prazo", () => {
    const at = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
    const [v] = visibleVehicles([row({ status: "SOLD", soldAt: at(1), contactPhone: "18998765432", paymentNote: "Entrada", acceptsTrade: true })], store, NOW);
    expect(v).toMatchObject({ status: "SOLD", price: null, whatsapp: null, phone: null, payments: [], paymentNote: "", acceptsTrade: false });
    expect(visibleVehicles([row({ status: "SOLD", soldAt: at(SOLD_VISIBLE_DAYS + 1) })], store, NOW)).toEqual([]);
    // sem data (gravado à mão): não fica no ar para sempre
    expect(visibleVehicles([row({ status: "SOLD", soldAt: null })], store, NOW)).toEqual([]);
  });

  it("contato: o do veículo vem antes; sem ele, o da loja", () => {
    const [own] = visibleVehicles([row({ contactPhone: "18998765432", contactName: "João" })], store, NOW);
    expect(own).toMatchObject({ whatsapp: "18998765432", phone: "18998765432", contactName: "João" });
    const [shop] = visibleVehicles([row()], store, NOW);
    expect(shop).toMatchObject({ whatsapp: "18991234567", phone: "1832221111", contactName: null });
    const [only] = visibleVehicles([row()], { whatsapp: "18991234567", phone: null }, NOW);
    expect(only.phone).toBe("18991234567");
    const [none] = visibleVehicles([row()], { whatsapp: null, phone: null }, NOW);
    expect(none).toMatchObject({ whatsapp: null, phone: null });
  });

  it("foto que não é nossa sai; dado torto no banco não quebra", () => {
    const [v] = visibleVehicles([row({ images: [img(1), "https://x.com/a.jpg", 5], features: "torto", payments: null, kind: "NAVE", status: "???" })], store, NOW);
    expect(v).toMatchObject({ images: [img(1)], features: [], payments: [], kind: "OTHER", status: "AVAILABLE" });
  });
});

describe("filterVehicles", () => {
  const list = visibleVehicles(
    [
      row({ id: "gol", createdAt: new Date("2026-12-10T00:00:00Z") }),
      row({ id: "cg", kind: "MOTO", brand: "Honda", model: "CG 160", price: 1_500_000, km: 8000, acceptsTrade: true, createdAt: new Date("2026-12-09T00:00:00Z") }),
      row({ id: "s10", kind: "PICKUP", brand: "Chevrolet", model: "S10", price: null, km: null, payments: ["FINANCE"], createdAt: new Date("2026-12-08T00:00:00Z") }),
      row({ id: "vendido", status: "SOLD", soldAt: new Date("2026-12-20T00:00:00Z") }),
    ],
    store,
    NOW,
  );
  const ids = (f: Parameters<typeof filterVehicles>[1]) => filterVehicles(list, f).map((v) => v.id);

  it("procura sem acento por marca, modelo e palavras soltas", () => {
    expect(ids({ q: "cg honda" })).toEqual(["cg"]);
    expect(ids({ q: "GÓL" })).toEqual(["gol", "vendido"]);
    expect(ids({ q: "zzz" })).toEqual([]);
  });

  it("tipo, troca e financiamento", () => {
    expect(ids({ kind: "MOTO" })).toEqual(["cg"]);
    expect(ids({ trade: true })).toEqual(["cg"]);
    expect(ids({ finance: true })).toEqual(["s10"]);
  });

  it("ordem por preço e km: sem valor vai depois, vendido sempre no fim", () => {
    expect(ids({ sort: "price-asc" })).toEqual(["cg", "gol", "s10", "vendido"]);
    expect(ids({ sort: "price-desc" })).toEqual(["gol", "cg", "s10", "vendido"]);
    expect(ids({ sort: "km" })).toEqual(["cg", "gol", "s10", "vendido"]);
    expect(ids({})).toEqual(["gol", "cg", "s10", "vendido"]);
  });
});

describe("compartilhar um veículo", () => {
  it("vendido diz Vendido, sem fingir que está a combinar", () => {
    expect(vehicleShareText({ title: "Fiat Uno", year: "2015", price: 2_000_000, status: "AVAILABLE" }, "Garagem Silva")).toBe("Fiat Uno 2015 · R$ 20.000 · Garagem Silva".replace("R$ ", "R$\u00a0"));
    expect(vehicleShareText({ title: "Fiat Uno", year: "", price: null, status: "SOLD" }, "Garagem Silva")).toBe("Fiat Uno · Vendido · Garagem Silva");
  });
});
