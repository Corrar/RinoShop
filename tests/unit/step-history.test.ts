import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { holdSteps, type StepHold } from "@/lib/step-history";

/** navegador de mentira: anda no histórico depois do código, uma ida de cada vez, e avisa quem escuta */
function browser(...pages: string[]) {
  const entries: Record<string, unknown>[] = pages.map((page) => ({ __NA: true, page }));
  let i = entries.length - 1;
  let pushes = 0;
  const heard = new Set<() => void>();
  const queue: number[] = [];
  const history = {
    get state() {
      return entries[i];
    },
    pushState: (d: Record<string, unknown>) => {
      entries.splice(++i, entries.length, d);
      pushes++;
    },
    replaceState: (d: Record<string, unknown>) => void (entries[i] = d),
    back: () => void queue.push(-1),
    forward: () => void queue.push(1),
  };
  const win = {
    history,
    location: {
      get pathname() {
        return entries[i].page;
      },
    },
    addEventListener: (_: string, l: () => void) => heard.add(l),
    removeEventListener: (_: string, l: () => void) => heard.delete(l),
  } as unknown as Window;
  const settle = () => {
    for (let d = queue.shift(); d !== undefined; d = queue.shift()) {
      if (!entries[i + d]) continue; // fora do histórico: nada acontece
      i += d;
      for (const l of [...heard]) l();
    }
  };
  return {
    win,
    page: () => entries[i].page,
    size: () => entries.length,
    pushes: () => pushes,
    /** botão Voltar do celular */
    press: () => (history.back(), settle()),
    /** segurou o Voltar e escolheu uma página antiga da lista */
    jump: (d: number) => (queue.push(d), settle()),
    /** router.refresh(): o Next reescreve a entrada atual sem as marcas do app */
    refresh: () => history.replaceState({ __NA: true, page: entries[i].page }),
  };
}

/** o cadastro: começa na primeira tela e escuta de novo a cada mudança, como o efeito do React */
function wizard(b: ReturnType<typeof browser>) {
  const hold: StepHold = { depth: null, coming: false };
  const now = { step: 0, busy: false };
  let stop = () => {};
  const render = () => {
    stop();
    stop = holdSteps(hold, { ...now, onBack: () => go(now.step - 1) }, b.win);
  };
  const go = (step: number) => {
    now.step = step;
    render();
  };
  render();
  return {
    go,
    /** responde e avança tela por tela */
    walk: (to: number) => {
      while (now.step < to) go(now.step + 1);
    },
    busy: (v: boolean) => {
      now.busy = v;
      render();
    },
    step: () => now.step,
    unmount: () => stop(),
  };
}

const HERE = "/cadastro/empresa";

describe("Voltar do celular no cadastro da loja", () => {
  it("volta uma tela de cada vez e só sai do cadastro na primeira", () => {
    const b = browser("/", HERE);
    const w = wizard(b);
    w.walk(6);
    for (const step of [5, 4, 3, 2, 1, 0]) {
      b.press();
      expect(b.page()).toBe(HERE);
      expect(w.step()).toBe(step);
    }
    b.press();
    expect(b.page()).toBe("/");
  });

  it("todas as telas usam uma entrada só, criada no toque de avançar", () => {
    // o Chrome pula, no Voltar, a entrada criada sem toque; e dez entradas viram dez paradas depois do cadastro
    const b = browser("/", HERE);
    const w = wizard(b);
    w.walk(9);
    b.press();
    b.press();
    w.walk(9);
    b.press();
    expect(w.step()).toBe(8);
    expect(b.pushes()).toBe(1);
    expect(b.size()).toBe(3);
  });

  it("chegou à primeira tela pela seta do topo ou pelo Editar: o Voltar seguinte já sai", () => {
    const b = browser("/", HERE);
    const w = wizard(b);
    w.walk(9);
    w.go(0);
    b.press();
    expect(b.page()).toBe("/");
  });

  it("a página recarregou no meio e o cadastro recomeçou: não sobram paradas da vez passada", () => {
    const b = browser("/", HERE);
    const first = wizard(b);
    first.walk(6);
    first.unmount();
    // recarregar mantém a entrada e a marca
    const w = wizard(b);
    expect(w.step()).toBe(0);
    w.walk(2);
    expect(b.pushes()).toBe(1);
    b.press();
    b.press();
    expect([w.step(), b.page()]).toEqual([0, HERE]);
    b.press();
    expect(b.page()).toBe("/");

    const c = browser("/", HERE);
    const again = wizard(c);
    again.walk(6);
    again.unmount();
    wizard(c);
    c.press();
    expect(c.page()).toBe("/");
  });

  it("concluindo o cadastro: o Voltar não sai nem troca de tela no meio do envio", () => {
    const b = browser("/", HERE);
    const w = wizard(b);
    w.walk(9);
    w.busy(true);
    b.press();
    expect([w.step(), b.page()]).toEqual([9, HERE]);
    w.busy(false);
    b.press();
    expect(w.step()).toBe(8);
  });

  it("o app se atualizou sozinho no meio (a marca da entrada some): continua uma tela por vez", () => {
    const b = browser("/", HERE);
    const w = wizard(b);
    w.walk(5);
    b.refresh();
    b.press();
    expect(w.step()).toBe(4);
    b.press();
    expect(w.step()).toBe(3);
  });

  it("escolheu uma página antiga na lista do Voltar: vai direto para ela", () => {
    const b = browser("/", HERE);
    const w = wizard(b);
    w.walk(4);
    b.jump(-2);
    expect(b.page()).toBe("/");
    expect(w.step()).toBe(4);
  });

  it("o cadastro usa essa regra, e segura enquanto envia", () => {
    const src = readFileSync("src/components/painel/onboarding-wizard.tsx", "utf8");
    expect(src.includes("holdSteps(hold.current, { step, busy: pending, onBack: () => goTo(step - 1) })")).toBe(true);
  });
});
