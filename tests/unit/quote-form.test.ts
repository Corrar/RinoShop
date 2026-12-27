/** Formulário "Pedir orçamento": conferência no aparelho, rascunho, chave de reenvio e telas. */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SendQuoteResult } from "@/app/(site)/loja/[slug]/quote-actions";
import { deliverQuote, getQuoteDraft, setQuoteDraft } from "@/components/site/quote/quote-draft";
import { enterKey, QuoteFieldsForm } from "@/components/site/quote/quote-fields";
import { firstQuoteError, quoteClosedText, quoteErrors, quoteFormData, quotePhotoProblem, quotePlaceholder, similarWorkText } from "@/components/site/quote/quote-form";
import { QuotePhotoField } from "@/components/site/quote/quote-photo-field";
import { QuoteSent } from "@/components/site/quote/quote-sent";
import { quoteInputSchema } from "@/lib/quotes";

const good = { text: "Pintar a sala", wishDate: "Esta semana", name: "Ana Lima", phone: "(18) 99876-5432" };
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const tab = new Map<string, string>();
beforeEach(() => {
  tab.clear();
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => tab.get(k) ?? null,
    setItem: (k: string, v: string) => void tab.set(k, v),
    removeItem: (k: string) => void tab.delete(k),
  });
});

describe("Pedir orçamento parecido", () => {
  const casa = "Quero um orçamento parecido com este trabalho: Casa térrea.";
  it("diz qual trabalho é, sem repetir nem apagar o que a pessoa escreveu", () => {
    expect(similarWorkText("", "Casa térrea")).toBe(`${casa}\n`);
    expect(similarWorkText(`${casa}\ncom garagem`, "Casa térrea")).toBe(`${casa}\ncom garagem`);
    expect(similarWorkText("com garagem", "Casa térrea")).toBe(`${casa}\ncom garagem`);
    // abriu outro trabalho depois: a frase troca, o resto fica
    expect(similarWorkText(`${casa}\ncom garagem`, "Sobrado")).toBe("Quero um orçamento parecido com este trabalho: Sobrado.\ncom garagem");
    // não cabe: o texto da pessoa vale mais
    const long = "a".repeat(1190);
    expect(similarWorkText(long, "Casa térrea")).toBe(long);
  });
});

describe("conferência no aparelho", () => {
  it("diz o mesmo que o servidor, campo a campo", () => {
    for (const patch of [{}, { text: "  oi " }, { text: "a".repeat(1201) }, { name: " A " }, { phone: "99876-5432" }, { phone: "+55 (18) 99876-5432" }, { phone: "5518998765432" }, { phone: "" }, { text: "", name: "", phone: "1" }]) {
      const f = { ...good, ...patch };
      const r = quoteInputSchema.safeParse({ ...f, storeId: "s1", idemKey: "k".repeat(20) });
      const server = r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message]));
      expect(quoteErrors(f), JSON.stringify(patch).slice(0, 60)).toEqual(server);
    }
  });
  it("o primeiro erro segue a ordem da tela", () => {
    expect(firstQuoteError(quoteErrors({ ...good, text: "", phone: "" }))).toBe("text");
    expect(firstQuoteError({ text: undefined })).toBeNull();
  });
  it("foto: recusa GIF e arquivo que não é foto, sem oferecer GIF", () => {
    expect(quotePhotoProblem({ type: "image/jpeg", size: 9e6 })).toBeNull();
    expect(quotePhotoProblem({ type: "image/gif", size: 10 })).toContain("GIF não é aceito");
    expect(quotePhotoProblem({ type: "application/pdf", size: 10 })).toBe("Formato não aceito. Envie a foto em JPG, PNG ou WEBP.");
    expect(quotePhotoProblem({ type: "image/png", size: 26 * 1024 * 1024 })).toContain("25 MB");
  });
  it("exemplo conforme o ramo, e aviso só quando o horário diz que está fechada", () => {
    expect(quotePlaceholder("service", "install")).toContain("ar-condicionado");
    expect(quotePlaceholder("service", null)).not.toBe(quotePlaceholder("service", "install"));
    expect(quotePlaceholder("food")).toContain("salgados");
    expect(quoteClosedText({ open: false, openLabel: "Abre amanhã às 08:00" })).toContain("fechada agora e abre amanhã às 08:00.");
    expect(quoteClosedText({ open: false, openLabel: "Horário não informado" })).toBeNull();
    expect(quoteClosedText({ open: true, openLabel: "Aberto até 18:00" })).toBeNull();
  });
});

describe("rascunho", () => {
  it("fica guardado na aba por loja e some depois do envio", () => {
    setQuoteDraft("a", { text: "Pintar" });
    setQuoteDraft("a", { wishDate: "Sem pressa" });
    expect(getQuoteDraft("a")).toMatchObject({ text: "Pintar", wishDate: "Sem pressa" });
    expect(getQuoteDraft("b").text).toBe("");
    expect(JSON.parse(tab.get("vitraa:quote-draft:a")!)).toMatchObject({ text: "Pintar" });
    setQuoteDraft("a", null);
    expect(getQuoteDraft("a").text).toBe("");
    expect(tab.size).toBe(0);
  });
  it("volta depois de recarregar a página; gravação estragada não quebra", () => {
    tab.set("vitraa:quote-draft:c", JSON.stringify({ text: "Voltei", wishDate: "", photosLost: true }));
    tab.set("vitraa:quote-draft:d", "{");
    expect(getQuoteDraft("c")).toEqual({ text: "Voltei", wishDate: "", photosLost: true });
    expect(getQuoteDraft("d").text).toBe("");
  });
});

describe("chave do envio", () => {
  const sender = (...answers: (SendQuoteResult | Error)[]) => {
    const used: string[] = [];
    const send = async (fd: FormData) => {
      used.push(String(fd.get("idemKey")));
      const a = answers.shift()!;
      if (a instanceof Error) throw a;
      return a;
    };
    return { used, go: (store: string, t = good.text) => deliverQuote(store, (key) => quoteFormData(store, key, { ...good, text: t }, []), send) };
  };
  const ok = { ok: true, id: "q", token: "t", created: true, linked: false } as const;

  it("resposta perdida: o reenvio leva a mesma chave, mesmo com o texto mudado; o pedido seguinte, outra", async () => {
    const s = sender(new Error("rede"), { ok: false, message: "Tente de novo." }, ok, ok);
    await expect(s.go("k1")).rejects.toThrow("rede");
    await s.go("k1", "Pintar a sala e o corredor");
    await s.go("k1", "Pintar a sala e o corredor");
    await s.go("k1");
    expect(s.used[0]).toMatch(/^[\w-]{16,64}$/);
    expect(s.used[1]).toBe(s.used[0]);
    expect(s.used[2]).toBe(s.used[0]);
    expect(s.used[3]).not.toBe(s.used[0]);
  });
  it("a chave sobrevive a recarregar a página, e é de cada loja", async () => {
    tab.set("vitraa:quote-key:k2", "chave-de-antes-da-recarga");
    const s = sender(ok, ok);
    await s.go("k2");
    await s.go("k3");
    expect(s.used[0]).toBe("chave-de-antes-da-recarga");
    expect(s.used[1]).not.toBe(s.used[0]);
  });
  it("chave de outra conta neste aparelho: troca e envia, uma vez só", async () => {
    const s = sender({ ok: false, message: "x", newKey: true }, ok, { ok: false, message: "x", newKey: true }, { ok: false, message: "x", newKey: true });
    expect((await s.go("k4")).ok).toBe(true);
    expect(s.used[1]).not.toBe(s.used[0]);
    expect((await s.go("k4")).ok).toBe(false);
    expect(s.used).toHaveLength(4);
  });
  describe("reenvio depois de a resposta se perder", () => {
    const had = { ...ok, created: false };
    const lost = new Error("rede");
    /** cada envio leva estas fotos; devolve o outdated de cada um (null = sem resposta) */
    const resend = async (store: string, tries: [photos: string[], answer: SendQuoteResult | Error][]) => {
      const out: (boolean | null)[] = [];
      for (const [photos, a] of tries) {
        const send = async () => {
          if (a instanceof Error) throw a;
          return a;
        };
        const build = (key: string) => quoteFormData(store, key, good, photos.map((p) => new Blob([p])));
        out.push(await deliverQuote(store, build, send).then((r) => r.ok && r.outdated, () => null));
      }
      return out;
    };

    it("foto trocada pela mesma quantidade: a loja tem a antiga, e a tela avisa", async () => {
      expect(await resend("f1", [[["errada"], lost], [["certa!"], had]])).toEqual([null, true]);
      expect(await resend("f2", [[["1", "2"], lost], [["1", "3"], had]])).toEqual([null, true]);
    });
    it("a troca ainda conta depois de mais uma resposta perdida, ou de recarregar a página", async () => {
      expect(await resend("f3", [[["errada"], lost], [["certa!"], lost], [["certa!"], had]])).toEqual([null, null, true]);
      tab.set("vitraa:quote-key:f4", "chave-de-antes-da-recarga");
      await resend("f5", [[["errada"], lost]]);
      tab.set("vitraa:quote-photos:f4", tab.get("vitraa:quote-photos:f5")!);
      expect(await resend("f4", [[["certa!"], had]])).toEqual([true]);
    });
    it("mesmas fotos (em qualquer ordem) ou gravado só agora: nada a avisar", async () => {
      expect(await resend("f6", [[["1", "2"], lost], [["2", "1"], had]])).toEqual([null, false]);
      expect(await resend("f7", [[["errada"], lost], [["certa!"], ok]])).toEqual([null, false]);
      // chave antiga, sem registro das fotos
      tab.set("vitraa:quote-key:f8", "chave-de-antes-da-recarga");
      expect(await resend("f8", [[["1"], had]])).toEqual([false]);
    });
    it("texto antigo (before) também é outdated; o pedido seguinte começa do zero", async () => {
      expect(await resend("f9", [[["a"], { ...had, before: { text: "x", photos: 1 } }], [["b"], had]])).toEqual([true, false]);
      expect([...tab.keys()].filter((k) => k.endsWith(":f9"))).toEqual([]);
    });
  });
  it("leva todas as fotos no campo photo", () => {
    expect(quoteFormData("s", "k", good, [new Blob(["a"]), new Blob(["b"])]).getAll("photo")).toHaveLength(2);
  });
});

describe("Enter num campo de uma linha", () => {
  const press = (over: { key?: string; keyCode?: number; isComposing?: boolean } = {}, next?: string) => {
    const calls: string[] = [];
    const { key = "Enter", keyCode = 13, isComposing = false } = over;
    enterKey(
      {
        key,
        nativeEvent: { isComposing, keyCode },
        preventDefault: () => calls.push("não envia"),
        currentTarget: { blur: () => calls.push("fecha o teclado"), form: { querySelector: (q: string) => ({ focus: () => calls.push(`foco ${q}`) }) } },
      } as unknown as Parameters<typeof enterKey>[0],
      next as "phone" | undefined,
    );
    return calls;
  };
  it("nunca envia: fecha o teclado ou vai ao próximo campo", () => {
    expect(press()).toEqual(["não envia", "fecha o teclado"]);
    expect(press({}, "phone")).toEqual(["não envia", 'foco [data-field="phone"] input']);
  });
  it("outra tecla, ou o Enter que só confirma a palavra em composição, fica com o teclado", () => {
    expect(press({ key: "a", keyCode: 65 })).toEqual([]);
    expect(press({ isComposing: true })).toEqual([]);
    expect(press({ keyCode: 229 })).toEqual([]);
  });
});

describe("telas", () => {
  const photo = (over = {}) => createElement(QuotePhotoField, { state: { photos: [], preparing: false, error: null, add: async () => {}, remove: () => {}, ...over }, lost: false });
  const form = (over: Record<string, unknown> = {}, photos: ReactNode = photo()) =>
    renderToStaticMarkup(createElement(QuoteFieldsForm, { values: good, errors: {}, failure: null, placeholder: "Ex.: pintar", hint: null, wishPlaceholder: "Ex.: sexta", closedText: null, sending: false, preparing: false, photos, onChange: () => {}, onSubmit: () => {}, ...over }));

  it("campos com rótulo ligado, e o atalho escolhido marcado", () => {
    const h = form();
    for (const m of h.matchAll(/<label for="([^"]+)"/g)) expect(h).toContain(`id="${m[1]}"`);
    expect([...h.matchAll(/<label for=/g)]).toHaveLength(4);
    expect(h).toMatch(/aria-pressed="true"[^>]*>Esta semana/);
    expect([...h.matchAll(/aria-pressed="true"/g)]).toHaveLength(1);
    expect(text(h)).toContain("Só a loja vê.");
    expect(h).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(text(h)).toContain("13/1200");
  });
  it("a tecla do teclado não promete enviar: vai ao próximo campo ou fecha", () => {
    const hints = [...form().matchAll(/<input[^>]*>/g)].map((m) => m[0]).filter((i) => !i.includes('type="file"')).map((i) => /enterkeyhint="(\w+)"/i.exec(i)?.[1]);
    expect(hints).toEqual(["done", "next", "done"]);
  });
  it("o texto cresce rolando, sem o puxador de redimensionar", () => {
    expect(form()).toMatch(/<textarea[^>]*resize-none/);
  });
  it("erro no campo certo; falha do envio como alerta, com o texto ainda na tela", () => {
    const h = form({ errors: { phone: "Informe seu WhatsApp com DDD." }, failure: "Sem conexão." });
    const id = h.match(/aria-invalid="true" aria-describedby="([^"]+)"/)?.[1];
    expect(h).toContain(`<p id="${id}"`);
    expect(h).toMatch(/role="alert"[^>]*>Sem conexão\./);
    expect(h).toContain("Pintar a sala</textarea>");
  });
  it("enviando: campos e botão desligados", () => {
    const h = form({ sending: true });
    expect(h).toContain("<fieldset disabled");
    expect(h).toMatch(/type="submit" disabled/);
    expect(text(h)).toContain("Enviando…");
  });
  it("com 3 fotos não oferece mais uma", () => {
    const photos = ["a", "b", "c"].map((u) => ({ url: `blob:${u}`, blob: new Blob([u]) }));
    expect(text(form({}, photo({ photos: photos.slice(0, 2) })))).toContain("Mais uma");
    expect(text(form({}, photo({ photos })))).not.toMatch(/Mais uma|Pôr foto/);
  });

  const sent = (over = {}) =>
    renderToStaticMarkup(
      createElement(QuoteSent, { sent: { href: "/orcamento/q1?t=abc", whatsapp: "https://wa.me/5518990000000?text=oi", outdated: false, linked: false, ...over }, storeName: "Loja X", onNavigate: () => {}, onWhatsApp: () => {}, onResend: () => {} }),
    );
  it("enviado: acompanhar primeiro, WhatsApp só quando a loja tem", () => {
    const h = sent();
    expect(h.indexOf('href="/orcamento/q1?t=abc"')).toBeGreaterThan(-1);
    expect(h.indexOf("Acompanhar</a>")).toBeLessThan(h.indexOf("Mandar também no WhatsApp"));
    expect(text(h)).toContain("neste aparelho");
    expect(text(sent({ linked: true }))).toContain("na sua conta");
    expect(sent({ whatsapp: null })).not.toContain("WhatsApp");
    expect(h).not.toContain("Enviar como outro pedido");
  });
  it("o que chegou foi o texto antigo: avisa e oferece enviar como outro pedido", () => {
    expect(text(sent({ outdated: true }))).toMatch(/sem as mudanças.*Enviar como outro pedido/);
  });
});
