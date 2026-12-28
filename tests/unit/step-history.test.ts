import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pushSheetEntry } from "@/lib/sheet-history";
import { holdSteps, listenSteps, newStepHold } from "@/lib/step-history";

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
      // como no navegador: quem parou de ouvir no meio do aviso já não é chamado
      for (const l of [...heard]) if (heard.has(l)) l();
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
  const hold = newStepHold();
  const now = { step: 0, busy: false };
  const render = () => holdSteps(hold, { ...now, onBack: () => go(now.step - 1) }, b.win);
  const go = (step: number) => {
    now.step = step;
    render();
  };
  // o Next ouve o Voltar antes e redesenha a tela no meio do mesmo aviso
  b.win.addEventListener("popstate", render);
  render();
  const stop = listenSteps(hold, b.win);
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
    unmount: () => {
      stop();
      b.win.removeEventListener("popstate", render);
    },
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

  it("Avançar do navegador na primeira tela: o Voltar seguinte já sai", () => {
    const b = browser("/", HERE);
    const w = wizard(b);
    w.walk(1);
    b.press();
    b.jump(1);
    expect([w.step(), b.page()]).toEqual([0, HERE]);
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

  it("o cadastro e o lançamento do financeiro usam essa regra, e seguram enquanto envia", () => {
    expect(readFileSync("src/components/painel/onboarding-wizard.tsx", "utf8")).toContain("useStepBack({ step, busy: pending, onBack: () => goTo(step - 1) })");
    expect(readFileSync("src/components/admin/launch-flow.tsx", "utf8")).toContain("busy: pending, onBack: back })");
    // um ouvinte só, do começo ao fim: trocar a cada mudança perdia o Voltar
    expect(readFileSync("src/components/ui/use-step-back.ts", "utf8")).toContain("useEffect(() => listenSteps(hold.current), [])");
  });
});

describe("folha que já abre junto com o formulário", () => {
  it("fechar a folha não sai da página: a entrada é dela, não das etapas", () => {
    const b = browser("/lista", "/curso");
    // a folha das turmas abre antes de o formulário olhar o histórico
    pushSheetEntry(b.win.history);
    const hold = newStepHold();
    holdSteps(hold, { step: 0, busy: false, onBack: () => {} }, b.win);
    const stop = listenSteps(hold, b.win);
    b.press();
    expect(b.page()).toBe("/curso");
    stop();
  });
  it("pergunta por cima da folha (apagar a turma): fechar as duas também não sai da página", () => {
    const b = browser("/lista", "/curso");
    const hold = newStepHold();
    holdSteps(hold, { step: 0, busy: false, onBack: () => {} }, b.win);
    const stop = listenSteps(hold, b.win);
    pushSheetEntry(b.win.history);
    pushSheetEntry(b.win.history);
    b.press(); // respondeu a pergunta: a entrada dela sai
    b.press(); // apagou: a folha fecha
    expect(b.page()).toBe("/curso");
    stop();
  });
});
