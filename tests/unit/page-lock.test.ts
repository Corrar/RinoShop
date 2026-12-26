/** Janela aberta trava a página de trás; com mais de uma, só a última a fechar devolve a rolagem. */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lockPage } from "@/lib/page-lock";

const page = (overflow = "") => ({ style: { overflow } });

describe("lockPage", () => {
  it("trava, e devolve o que estava antes", () => {
    const html = page("clip");
    const unlock = lockPage(html);
    expect(html.style.overflow).toBe("hidden");
    unlock();
    expect(html.style.overflow).toBe("clip");
  });

  it("janelas uma sobre a outra: fecham em qualquer ordem, e a página só solta com a última", () => {
    for (const order of [[0, 1], [1, 0]]) {
      const html = page();
      const unlocks = [lockPage(html), lockPage(html)];
      unlocks[order[0]]();
      expect(html.style.overflow).toBe("hidden");
      unlocks[order[1]]();
      expect(html.style.overflow).toBe("");
    }
  });

  it("soltar duas vezes não solta a trava de outra janela", () => {
    const html = page();
    const first = lockPage(html);
    const second = lockPage(html);
    first();
    first();
    expect(html.style.overflow).toBe("hidden");
    second();
    expect(html.style.overflow).toBe("");
  });

  it("trocar de janela no mesmo toque não perde o valor de antes", () => {
    const html = page("auto");
    const a = lockPage(html);
    a();
    const b = lockPage(html);
    b();
    expect(html.style.overflow).toBe("auto");
  });
});

describe("ninguém trava a rolagem por conta própria", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
  // src/components/admin/launch-flow.tsx ainda trava o body, o que não trava nada: a troca está pedida
  it("só lib/page-lock mexe no overflow da página", () => {
    const own = files("src").filter((f) => /(body|html|documentElement)\.style\.overflow\s*=/.test(readFileSync(f, "utf8")));
    expect(own).toEqual(["src/lib/page-lock.ts"]);
  });
});
