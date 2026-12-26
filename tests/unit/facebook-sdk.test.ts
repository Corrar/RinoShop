import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadFacebookSdk } from "@/components/painel/facebook-sdk";

type Tag = { src: string; events: Record<string, (() => void)[]>; fire: (e: string) => void };

/** página de mentira: guarda as tags de script que estão nela */
function page() {
  const tags: Tag[] = [];
  const createElement = () => {
    const tag = {
      src: "",
      events: {} as Record<string, (() => void)[]>,
      addEventListener: (e: string, l: () => void) => void (tag.events[e] ??= []).push(l),
      removeEventListener: (e: string, l: () => void) => void (tag.events[e] = (tag.events[e] ?? []).filter((x) => x !== l)),
      remove: () => void (tags.includes(tag) && tags.splice(tags.indexOf(tag), 1)),
      fire: (e: string) => [...(tag.events[e] ?? [])].forEach((l) => l()),
    };
    return tag;
  };
  const win = {
    document: { createElement, querySelector: () => tags[0] ?? null, body: { appendChild: (t: Tag) => void tags.push(t) } },
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
    clearTimeout: (t: ReturnType<typeof setTimeout>) => clearTimeout(t),
  } as unknown as Window;
  return { win, tags };
}

const listen = (win: Window) => {
  const seen: string[] = [];
  const stop = loadFacebookSdk({ onReady: () => seen.push("pronto"), onFail: () => seen.push("falhou") }, win);
  return { seen, stop };
};

describe("janela da Meta para conectar o WhatsApp", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("bloqueador de anúncios: avisa, tira a tag que falhou, e tentar de novo carrega outra", () => {
    const { win, tags } = page();
    const first = listen(win);
    const blocked = tags[0];
    blocked.fire("error");
    expect(first.seen).toEqual(["falhou"]);
    expect(tags).toEqual([]);
    first.stop();

    const second = listen(win);
    expect(tags).toHaveLength(1);
    expect(tags[0]).not.toBe(blocked);
    win.fbAsyncInit?.();
    expect(second.seen).toEqual(["pronto"]);
  });

  it("internet que não responde: depois de um tempo avisa também", () => {
    const { win, tags } = page();
    const { seen } = listen(win);
    vi.advanceTimersByTime(14_000);
    expect(seen).toEqual([]);
    vi.advanceTimersByTime(2_000);
    expect(seen).toEqual(["falhou"]);
    expect(tags).toEqual([]);
    // carregou atrasado, com o aviso na tela: vale o "pronto"
    win.fbAsyncInit?.();
    expect(seen).toEqual(["falhou", "pronto"]);
  });

  it("carregou a tempo: nenhum aviso aparece depois", () => {
    const { win } = page();
    const { seen } = listen(win);
    win.fbAsyncInit?.();
    vi.advanceTimersByTime(60_000);
    expect(seen).toEqual(["pronto"]);
  });

  it("saiu da tela com o script no meio e voltou: a tela nova também fica sabendo da falha", () => {
    const { win, tags } = page();
    listen(win).stop();
    const back = listen(win);
    expect(tags).toHaveLength(1);
    tags[0].fire("error");
    expect(back.seen).toEqual(["falhou"]);
    expect(tags).toEqual([]);
  });

  it("falhou com a tela já fechada: a tag sai mesmo assim, para a próxima visita carregar", () => {
    const { win, tags } = page();
    const { stop, seen } = listen(win);
    stop();
    tags[0].fire("error");
    expect(seen).toEqual([]);
    expect(tags).toEqual([]);
  });

  it("SDK já na página: pronto na hora, sem outra tag", () => {
    const { win, tags } = page();
    win.FB = {} as Window["FB"];
    expect(listen(win).seen).toEqual(["pronto"]);
    expect(tags).toEqual([]);
  });

  it("o botão mostra o motivo e o jeito de tentar de novo", () => {
    const src = readFileSync("src/components/painel/whatsapp-connect.tsx", "utf8");
    for (const text of ["loadFacebookSdk(", "Não conseguimos abrir a janela da Meta. Desligue o bloqueador de anúncios ou confira a internet.", "Tentar de novo"]) {
      expect(src.includes(text), text).toBe(true);
    }
  });
});
