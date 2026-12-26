/** Endereço que pede uma ação ("Pedir de novo", abrir a sacola): vale uma vez por toque, nunca no Voltar nem ao recarregar. */
import { describe, expect, it } from "vitest";
import { takeHash, takeUrlParam } from "@/lib/url-param";

/** histórico com a regra do Next: quem passa o __NA dele muda a barra de endereço sem o roteador saber */
function browser(...pages: string[]) {
  const entries = pages.map((url) => ({ url, state: { __NA: true } as Record<string, unknown> }));
  let i = entries.length - 1;
  let router = entries[i].url;
  const win = {
    get location() {
      return { href: `https://vitraa.test${entries[i].url}` };
    },
    history: {
      get state() {
        return entries[i].state;
      },
      replaceState(state: Record<string, unknown> | null, _t: string, url: string) {
        if (!state?.__NA) router = url;
        entries[i] = { url, state: { ...state, __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: "árvore" } };
      },
    },
  } as unknown as Window;
  return {
    win,
    url: () => entries[i].url,
    state: () => entries[i].state,
    mark: (extra: object) => void Object.assign(entries[i].state, extra),
    go(url: string) {
      entries.splice(++i, entries.length, { url, state: { __NA: true } });
      router = url;
    },
    move(step: number) {
      i += step;
      router = entries[i].url;
    },
    /** resposta de uma ação do servidor (o envio do pedido): o Next escreve de novo o endereço que ele conhece */
    refresh: () => void (entries[i] = { ...entries[i], url: router }),
  };
}

const LINK = "/loja/lanche?pedido=abc&from=HOME#cardapio";

describe("takeUrlParam: usa o parâmetro uma vez e tira do endereço", () => {
  it("devolve o valor e deixa o resto do endereço", () => {
    const b = browser("/pedidos", LINK);
    expect(takeUrlParam("pedido", b.win)).toBe("abc");
    expect(b.url()).toBe("/loja/lanche?from=HOME#cardapio");
    expect(takeUrlParam("pedido", b.win)).toBeNull();
  });

  it("recarregar, voltar e avançar não repetem; tocar de novo no botão vale outra vez", () => {
    const b = browser("/pedidos", LINK);
    takeUrlParam("pedido", b.win);
    b.go("/categoria/lanches");
    b.move(-1);
    expect(takeUrlParam("pedido", b.win)).toBeNull();
    b.move(-1);
    b.move(1);
    expect(takeUrlParam("pedido", b.win)).toBeNull();
    b.move(-1);
    b.go(LINK);
    expect(takeUrlParam("pedido", b.win)).toBe("abc");
  });

  it("o pedido enviado faz o Next escrever o endereço de novo: o parâmetro não volta", () => {
    const b = browser("/pedidos", LINK);
    takeUrlParam("pedido", b.win);
    b.refresh();
    expect(b.url()).toBe("/loja/lanche?from=HOME#cardapio");
  });

  it("janela aberta por cima: a marca dela no histórico fica (sem ela o Voltar sairia da loja)", () => {
    const b = browser(LINK);
    b.mark({ vitraaSheet: 1 });
    takeUrlParam("pedido", b.win);
    expect(b.state()).toMatchObject({ vitraaSheet: 1 });
  });

  it("sem o parâmetro não mexe no histórico", () => {
    const b = browser("/loja/lanche");
    const before = b.state();
    expect(takeUrlParam("pedido", b.win)).toBeNull();
    expect(b.state()).toBe(before);
  });
});

describe("âncora do endereço (#p-<id>, #avaliacoes)", () => {
  const page = (url: string) => {
    let now = new URL(url, "https://vitraa.test");
    const win = {
      get location() {
        return now;
      },
      history: { replaceState: (_s: unknown, _t: string, to: string) => void (now = new URL(to, now)) },
    } as unknown as Window;
    return { win, url: () => now.pathname + now.search + now.hash };
  };

  it("vale uma vez e sai do endereço: fechar uma janela depois não corre a página até ela", () => {
    const p = page("/loja/x?from=HOME#p-abc");
    expect(takeHash(p.win)).toBe("p-abc");
    expect(p.url()).toBe("/loja/x?from=HOME");
    expect(takeHash(p.win)).toBe("");
  });

  it("endereço sem âncora ou escrito errado não quebra a página", () => {
    expect(takeHash(page("/loja/x").win)).toBe("");
    expect(takeHash(page("/loja/x#%").win)).toBe("");
  });
});
