import { existsSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, LIMITS, paperDots, testHeight, withPaper } from "@/lib/printer/config";
import { OTHER_PAPERS, PRINTER_MODELS, configFor, configForOther, devMessage, fitFor, imageOf, labelSizes, modelById, searchModels, testMessage, waysFor, type PrinterModel } from "@/lib/printer/models";

const model = (o: Partial<PrinterModel> = {}): PrinterModel => ({ id: "x-1", brand: "Marca", name: "X-1", about: "Cupom de 80 mm", kind: "roll", width: 80, dpi: 203, lang: "escpos", cut: true, link: "spp", ok: "android", also: [], ...o });
const LIST = [
  model({ id: "mp", brand: "Bematech", name: "MP-4200 TH", ok: "pc" }),
  model({ id: "l42", brand: "Elgin", name: "L42 Pro", kind: "label", lang: "tspl", also: ["etiqueta"] }),
  model({ id: "i9", brand: "Elgin", name: "i9", ok: "no" }),
  model({ id: "pt", brand: "Goojprt", name: "PT-210", width: 58, also: ["gooprt", "mini impressora bluetooth"] }),
];
const ids = (q: string) => searchModels(q, LIST).map((m) => m.id);

describe("pesquisa de impressora", () => {
  it("sem nada escrito mostra tudo, com as que conectam primeiro", () => {
    expect(ids("  ")).toEqual(["l42", "pt", "mp", "i9"]);
  });
  it("acha com ou sem traço e espaço, em qualquer ordem, por marca, modelo ou apelido", () => {
    for (const q of ["mp4200", "MP-4200", "mp 4200", "4200 bematech"]) expect(ids(q)).toEqual(["mp"]);
    expect(ids("elgin")).toEqual(["l42", "i9"]);
    expect(ids("gooprt")).toEqual(["pt"]);
    expect(ids("mini")).toEqual(["pt"]);
    expect(ids("etiquéta")).toEqual(["l42"]);
  });
  it("letra solta no meio de outra palavra não conta: 'i9' não traz o que não é i9", () => {
    expect(ids("i9")).toEqual(["i9"]);
    expect(ids("zebra")).toEqual([]);
  });
});

describe("pesquisa na lista de verdade", () => {
  const real = (q: string) => searchModels(q);
  it("palavra comum, plural e frase acham o mesmo que a palavra certa", () => {
    const labels = real("etiqueta").length;
    expect(labels).toBeGreaterThan(20);
    for (const q of ["etiquetas", "impressora de etiqueta", "Impressoras para etiquetas"]) expect(real(q)).toHaveLength(labels);
    expect(real("térmica").length).toBeGreaterThan(80);
    expect(real("impressora")).toHaveLength(PRINTER_MODELS.length);
  });
  it("do jeito que se escreve no anúncio", () => {
    const ids = (q: string) => real(q).map((m) => m.id);
    expect(ids("impressora elgin")).toEqual(ids("elgin"));
    expect(ids("etiqueta 100x150")).toContain("xprinter-xp-420b");
    expect(ids("etiqueta 100 × 150")).toContain("xprinter-xp-420b");
    expect(ids("etiqueta 100x150")).not.toContain("tsc-alpha-30l");
    expect(ids("serial")).toContain("elgin-i9");
    expect(ids("usb")).toContain("elgin-i7-plus");
    // XP-80 é outra impressora: não pode cair numa etiquetadora de 80 mm
    expect(ids("xp-80")).toEqual([]);
    expect(ids("80")).not.toContain("epson-ecotank");
    for (const [q, id] of [["mp4200", "bematech-mp-4200-th"], ["mp 4200 th", "bematech-mp-4200-th"], ["bematech mp-4200", "bematech-mp-4200-hs"], ["tm t20", "epson-tm-t20"], ["epson tm-t20x", "epson-tm-t20x"], ["xp420b", "xprinter-xp-420b"], ["XP-420B", "xprinter-xp-420b"], ["l42", "elgin-l42-pro"], ["elgin i 9", "elgin-i9"], ["gs-9220b", "goldensky-gs-9220b"]]) expect(ids(q), q).toContain(id);
  });
  it("bluetooth traz toda impressora que conecta por ele", () => {
    const found = real("bluetooth");
    for (const m of PRINTER_MODELS) if (m.link === "spp" || m.link === "ble") expect(found, m.id).toContain(m);
  });
  it("a largura vale também para as que não conectam", () => {
    const ids = real("58mm").map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining(["mtp-ii", "knup-kp-im607", "datecs-dpp-250"]));
    expect(ids).not.toContain("elgin-i9");
    expect(real("80 mm").map((m) => m.id)).toEqual(expect.arrayContaining(["elgin-i9", "epson-tm-t88vii"]));
  });
});

describe("conecta neste aparelho?", () => {
  it("a mesma impressora pode servir num aparelho e não no outro", () => {
    expect(fitFor(model(), "android")).toBe("yes");
    expect(fitFor(model(), "pc")).toBe("yes");
    expect(fitFor(model(), "none")).toBe("elsewhere");
    expect(fitFor(model({ ok: "pc" }), "android")).toBe("elsewhere");
    expect(fitFor(model({ ok: "pc" }), "pc")).toBe("yes");
    for (const d of ["android", "pc", "none"] as const) expect(fitFor(model({ ok: "no" }), d)).toBe("no");
  });
});

describe("por onde ela imprime", () => {
  const usb = model({ link: "usb" });
  it("só cabo USB: direto no Android, no Mac e no ChromeOS; no Windows, pelo driver", () => {
    expect(waysFor(usb, "android")).toEqual(["usb"]);
    expect(waysFor(usb, "pc")).toEqual(["usb"]);
    expect(waysFor(usb, "pc", true)).toEqual(["windows", "system"]);
    expect(waysFor(usb, "none")).toEqual([]);
  });
  it("de mesa com cabo USB e porta serial: no Windows, o programa que instala tudo vem antes; no Android sobra o cabo", () => {
    const desk = model({ link: "com", ok: "pc", usb: true });
    expect(waysFor(desk, "pc", true)).toEqual(["windows", "serial", "system"]);
    expect(waysFor(desk, "pc")).toEqual(["serial", "usb"]);
    // toda impressora de mesa compatível tem USB: a mais comum do balcão não pode ficar sem "Instalar no Windows"
    for (const m of PRINTER_MODELS) if (m.ok !== "no" && (m.usb || m.link === "usb")) expect(waysFor(m, "pc", true).includes("windows"), m.id).toBe(true);
    for (const m of PRINTER_MODELS) if (m.ok === "pc" && m.usb) expect(waysFor(m, "pc", true)[0], m.id).toBe("windows");
    expect(waysFor(desk, "android")).toEqual(["usb"]);
    expect(waysFor(model({ link: "com", ok: "pc", kind: "label" }), "pc", true)[0]).toBe("windows");
    // esta só fala por uma porta serial que o driver dela cria
    expect(waysFor(modelById("bematech-mp-4200-th")!, "pc", true)).toEqual(["serial"]);
    expect(fitFor(desk, "android")).toBe("yes");
    expect(waysFor(model({ link: "com", ok: "pc" }), "android")).toEqual([]);
  });
  it("Bluetooth continua como era, e a fora da lista tenta de tudo", () => {
    expect(waysFor(model({ link: "spp" }), "android")).toEqual(["serial", "ble"]);
    expect(waysFor(model({ link: "ble" }), "android")).toEqual(["ble", "serial"]);
    expect(waysFor(null, "android")).toEqual(["serial", "ble", "usb"]);
    expect(waysFor(null, "pc", true)).toEqual(["windows", "serial", "ble", "system"]);
  });
  it("toda impressora marcada como compatível tem um caminho no aparelho dela", () => {
    for (const m of PRINTER_MODELS)
      for (const host of ["android", "pc"] as const) if (fitFor(m, host) === "yes") expect(waysFor(m, host), `${m.id} ${host}`).not.toEqual([]);
  });
  it("a Oásis OIA-8371 está na lista, por qualquer jeito de escrever", () => {
    for (const q of ["oasis", "OIA-8371", "oia8371", "oásis market"]) expect(searchModels(q).map((m) => m.id), q).toContain("oasis-oia-8371");
    expect(modelById("oasis-oia-8371")).toMatchObject({ link: "usb", width: 80, cut: true, untested: true });
  });
});

describe("papel e comandos do modelo", () => {
  it("rolo de 80 mm com guilhotina", () => {
    expect(configFor(DEFAULT_CONFIG, model())).toMatchObject({ kind: "roll", width: 80, lang: "escpos", dpi: 203, cut: true, margin: 4 });
    expect(configFor(DEFAULT_CONFIG, model({ cut: false })).cut).toBe(false);
  });
  it("etiqueta: fica a medida que a loja já usa, se couber na impressora", () => {
    const label = model({ kind: "label", lang: "tspl", width: 108, dpi: 300, cut: false });
    expect(configFor(DEFAULT_CONFIG, label)).toMatchObject({ kind: "label", width: 60, height: 40, lang: "tspl", dpi: 300 });
    const mine = withPaper(DEFAULT_CONFIG, "label", 100, 150);
    expect(configFor(mine, label)).toMatchObject({ width: 100, height: 150 });
    expect(configFor(mine, { ...label, width: 58 })).toMatchObject({ width: 50, height: 30 });
  });
  it("etiqueta com a medida que a loja respondeu", () => {
    const label = model({ kind: "label", lang: "tspl", width: 108, cut: false });
    expect(labelSizes(label)).toContainEqual([100, 150]);
    expect(labelSizes({ ...label, width: 58 }).every(([w]) => w <= 58)).toBe(true);
    expect(configFor(DEFAULT_CONFIG, label, [100, 150])).toMatchObject({ width: 100, height: 150 });
  });
  it("cabeça mais estreita que o papel: 512 pontos no papel de 80 mm", () => {
    const c = configFor(DEFAULT_CONFIG, model({ margin: 8 }));
    expect(c.width).toBe(80);
    expect(paperDots(c).width).toBe(512);
  });
  it("trocar de modelo volta à margem comum e guarda para qual impressora é o papel", () => {
    const c = configFor({ ...DEFAULT_CONFIG, margin: 0 }, model({ width: 58, cut: false }));
    expect(paperDots(c).width).toBe(384);
    expect(c.model).toBe("x-1");
  });
  it("fora da lista: vale o tipo que a loja respondeu, sem herdar os comandos da antiga", () => {
    const old = configFor(DEFAULT_CONFIG, model({ kind: "label", lang: "tspl", width: 108, dpi: 300 }));
    expect(OTHER_PAPERS.map((p) => p.label)).toEqual(["Cupom 58 mm", "Cupom 80 mm", "Etiqueta"]);
    expect(configForOther(old, OTHER_PAPERS[0])).toMatchObject({ kind: "roll", width: 58, lang: "escpos", dpi: 203, model: null });
    expect(configForOther(DEFAULT_CONFIG, OTHER_PAPERS[2])).toMatchObject({ kind: "label", width: 60, height: 40, lang: "tspl", model: null });
    // já usava etiqueta: a medida que a loja escolheu fica inteira
    const big = configFor(DEFAULT_CONFIG, model({ kind: "label", lang: "tspl", width: 108 }), [100, 150]);
    expect(configForOther(big, OTHER_PAPERS[2])).toMatchObject({ width: 100, height: 150 });
    // o corte é do tipo de papel, não da impressora anterior
    const small = configFor(DEFAULT_CONFIG, model({ width: 58, cut: false }));
    expect([configForOther(small, OTHER_PAPERS[0]).cut, configForOther(small, OTHER_PAPERS[1]).cut]).toEqual([false, true]);
  });
  it("não mexe no que a loja escolheu imprimir quando o tipo de papel é o mesmo", () => {
    const c = { ...DEFAULT_CONFIG, footer: "Volte sempre", copies: { ...DEFAULT_CONFIG.copies, kitchen: 2 } };
    expect(configFor(c, model())).toMatchObject({ footer: "Volte sempre", copies: c.copies });
  });
});

describe("catálogo", () => {
  it("cada modelo está completo e sem repetição", () => {
    expect(PRINTER_MODELS.length).toBeGreaterThan(30);
    expect(new Set(PRINTER_MODELS.map((m) => m.id)).size).toBe(PRINTER_MODELS.length);
    expect(new Set(PRINTER_MODELS.map((m) => `${m.brand} ${m.name}`.toLowerCase())).size).toBe(PRINTER_MODELS.length);
    for (const m of PRINTER_MODELS) {
      expect(m.id, m.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(m.about.length, m.id).toBeGreaterThan(9);
      expect(m.about.length, m.id).toBeLessThanOrEqual(80);
      if (m.ok === "no") expect(m.why, m.id).toBeTruthy();
      else {
        expect(m.link, m.id).toBeTruthy();
        expect(m.width, m.id).toBeGreaterThanOrEqual(LIMITS.width[0]);
        expect(m.width, m.id).toBeLessThanOrEqual(LIMITS.width[1]);
      }
      expect(modelById(m.id)).toBe(m);
    }
  });
  it("toda impressora tem imagem, e leve", () => {
    for (const m of PRINTER_MODELS) {
      const file = `public${imageOf(m)}`;
      expect(existsSync(file), file).toBe(true);
      expect(statSync(file).size, file).toBeLessThan(25_000);
    }
  });
  it("a busca acha cada modelo pelo próprio nome", () => {
    for (const m of PRINTER_MODELS) expect(searchModels(`${m.brand} ${m.name}`), m.id).toContain(m);
  });
});

describe("falar com o dev", () => {
  it("a mensagem já diz qual impressora", () => {
    expect(devMessage(model({ brand: "Elgin", name: "i9" }))).toBe("Olá! Quero usar a impressora Elgin i9 no Vitraa. Dá para deixar compatível?");
    expect(devMessage("  knup  kp ")).toBe("Olá! Não achei a minha impressora na lista do Vitraa: knup kp. Dá para conectar?");
    expect(devMessage("")).toBe("Olá! Não achei a minha impressora na lista do Vitraa. Dá para conectar?");
  });
});

describe("o teste que não acertou", () => {
  it("a mensagem para o suporte leva o modelo, o problema e o que foi tentado, sem repetir", () => {
    const a = { config: withPaper(DEFAULT_CONFIG, "roll", 80), baud: 9600 };
    const text = testMessage(model(), "Não saiu nada", [a, { ...a, config: { ...a.config, lang: "tspl" as const } }, a]);
    expect(text).toBe("Olá! Conectei a impressora Marca X-1 no Vitraa e o teste não saiu certo: não saiu nada. Já tentei: ESC/POS, 80 mm, margem 4, 203 dpi, porta 9600; TSPL, 80 mm, margem 4, 203 dpi, porta 9600.");
    expect(testMessage(null, "Outro problema", [a])).toContain("(fora da lista)");
  });
});

describe("altura do teste de conexão", () => {
  it("rolo e etiqueta TSPL gastam 13 mm; etiqueta em ESC/POS vai inteira, para não desalinhar as seguintes", () => {
    const label = withPaper(DEFAULT_CONFIG, "label", 60, 40);
    expect(testHeight(withPaper(DEFAULT_CONFIG, "roll", 58))).toBe(13 * 8);
    expect(testHeight({ ...label, lang: "tspl" })).toBe(13 * 8);
    expect(testHeight({ ...label, lang: "escpos" })).toBe(paperDots(label).height);
  });
});
