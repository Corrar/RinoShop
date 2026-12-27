import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, withPaper } from "@/lib/printer/config";
import { nextFix, systemFix, type Setup } from "@/lib/printer/fix";

const roll = (width: number): Setup => ({ config: withPaper(DEFAULT_CONFIG, "roll", width), baud: 9600 });
const label: Setup = { config: withPaper(DEFAULT_CONFIG, "label", 60, 40), baud: 9600 };
/** repete a mesma resposta até acabarem as tentativas */
function run(symptom: Parameters<typeof nextFix>[0], start: Setup, cable = false, checked: Parameters<typeof nextFix>[3] = ["blank", "nothing"]) {
  const tried = [start];
  for (let i = 0; i < 20; i++) {
    const f = nextFix(symptom, tried, cable, checked);
    if (!f?.setup) return { tried, last: f };
    tried.push(f.setup);
  }
  throw new Error("não termina");
}

describe("acertar a impressora pelo que saiu no papel", () => {
  it("símbolos no Bluetooth: troca os comandos uma vez e desiste", () => {
    const { tried, last } = run("symbols", roll(58));
    expect(tried.map((t) => t.config.lang)).toEqual(["escpos", "tspl"]);
    expect(tried.every((t) => t.baud === 9600)).toBe(true);
    expect(last).toBeNull();
  });

  it("símbolos no cabo serial: tenta as velocidades antes dos comandos, sem repetir nenhuma", () => {
    const { tried } = run("symbols", roll(80), true);
    expect(tried.map((t) => [t.config.lang, t.baud])).toEqual([
      ["escpos", 9600],
      ["escpos", 115200],
      ["escpos", 19200],
      ["escpos", 38400],
      ["escpos", 57600],
      ["tspl", 9600],
    ]);
  });

  it("não saiu nada: antes de trocar o comando, manda conferir papel e tampa", () => {
    const f = nextFix("nothing", [roll(58)], false)!;
    expect(f.setup).toBeUndefined();
    expect(f.say).toMatch(/papel.*tampa/);
  });

  it("não saiu nada, com o papel conferido: troca os comandos", () => {
    expect(nextFix("nothing", [label], false, ["nothing"])?.setup?.config.lang).toBe("escpos");
  });

  it("trocar os comandos não mexe no papel nem nas vias", () => {
    const next = nextFix("symbols", [label], false)!.setup!.config;
    expect(next).toEqual({ ...label.config, lang: "escpos" });
  });

  it("cortado dos lados: 80 mm tenta a margem da cabeça menor, depois 58, e a margem cresce até o limite", () => {
    const { tried } = run("cut", roll(80));
    expect(tried.map((t) => [t.config.width, t.config.margin])).toEqual([[80, 4], [80, 8], [58, 5], [58, 7], [58, 9]]);
  });

  it("pequeno demais: 58 mm vira 80, e depois 300 dpi", () => {
    const { tried } = run("small", roll(58));
    expect(tried.map((t) => [t.config.width, t.config.dpi])).toEqual([[58, 203], [80, 203], [80, 300]]);
  });

  it("etiqueta não vira rolo nem muda de medida sozinha", () => {
    for (const s of ["cut", "small", "symbols", "nothing"] as const)
      for (const t of run(s, label).tried) expect([t.config.kind, t.config.width, t.config.height]).toEqual(["label", 60, 40]);
  });

  it("papel em branco é o rolo ao contrário: só orienta", () => {
    const f = nextFix("blank", [roll(58)], false)!;
    expect(f.setup).toBeUndefined();
    expect(f.say).toMatch(/lado/);
    expect(nextFix("blank", [roll(58)], false, ["blank"])?.setup?.config.lang).toBe("tspl");
  });

  it("misturar respostas não volta para o que já foi tentado", () => {
    const a = roll(58);
    const b = nextFix("symbols", [a], false)!.setup!;
    expect(nextFix("nothing", [a, b], false, ["nothing"])).toBeNull();
  });

  it("a orientação de uma resposta não vale pela outra: virar o rolo não é conferir a tampa", () => {
    expect(nextFix("nothing", [roll(58)], false, ["blank"])?.setup).toBeUndefined();
  });

  it("trocou porque não saía nada e virou letra: volta uma vez ao comando de antes, e termina", () => {
    const a = roll(58);
    const checked = ["nothing"] as const;
    const b = nextFix("nothing", [a], false, checked)!.setup!;
    const back = nextFix("symbols", [a, b], false, checked)!.setup!;
    expect([b.config.lang, back.config]).toEqual(["tspl", a.config]);
    expect(nextFix("nothing", [a, b, back], false, checked)).toBeNull();
    expect(nextFix("symbols", [a, b, back], false, checked)).toBeNull();
  });
});

describe("impressora do Windows: quem fala com ela é o driver", () => {
  const roll = (width: number): Setup => ({ config: withPaper(DEFAULT_CONFIG, "roll", width), baud: 9600 });
  it("nunca troca comando nem velocidade: daqui só muda o tamanho da folha", () => {
    for (const s of ["symbols", "cut", "small", "blank", "nothing"] as const) {
      const fix = systemFix(s, [roll(80)]);
      expect(fix?.say, s).toBeTruthy();
      expect(fix?.setup?.config.lang ?? "escpos", s).toBe("escpos");
      expect(fix?.setup?.baud ?? 9600, s).toBe(9600);
    }
    expect(systemFix("small", [roll(58)])?.setup?.config.width).toBe(80);
  });
  it("deu a orientação e continua igual: não repete", () => {
    for (const s of ["symbols", "small", "blank", "nothing"] as const) expect(systemFix(s, [roll(80)], [s]), s).toBeNull();
  });
});
