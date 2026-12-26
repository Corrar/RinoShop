import { describe, expect, it } from "vitest";
import { draftFits, draftOnLeave, draftToStore, followServer, openDraft, sendDraft, type StoredDraft } from "@/lib/form-draft";

/** Uma tela com formulário, com os mesmos passos do useFormDraft (a aba guarda `stored`) */
class Tela {
  stored: StoredDraft | null = null;
  private track;
  private json;
  private base;
  constructor(server: object, saved: StoredDraft | null = null, reloaded = true) {
    this.base = JSON.stringify(server);
    this.track = openDraft(this.base);
    this.json = draftFits(saved, this.base, reloaded) ? JSON.stringify(saved.values) : this.base;
    this.keep();
  }
  private keep() {
    this.stored = draftToStore(this.track, this.json);
  }
  digita(values: object) {
    this.json = JSON.stringify(values);
    this.keep();
  }
  envia() {
    this.track = sendDraft(this.track, this.json, this.base);
    this.keep();
  }
  responde(ok: boolean) {
    this.track = followServer(this.track, this.base, { ok });
    this.keep();
  }
  /** a página recebe dados novos do servidor */
  atualiza(server: object) {
    this.base = JSON.stringify(server);
    this.track = followServer(this.track, this.base, null);
    this.keep();
  }
  /** a tela fecha com o envio no ar e o app abre `path` */
  fecha(path: string) {
    this.stored = draftOnLeave(this.track, this.json, path);
  }
  get valores() {
    return JSON.parse(this.json) as Record<string, unknown>;
  }
}
const A = { nome: "Loja", frase: "" };
const B = { nome: "Loja", frase: "Aberta até tarde" };

describe("rascunho: envio que falha", () => {
  it("falhou: o rascunho continua depois de recarregar", () => {
    const t = new Tela(A);
    t.digita(B);
    t.envia();
    t.responde(false);
    expect(new Tela(A, t.stored).valores).toEqual(B);
    // sem mexer em mais nada, também vale para quem sai da tela e volta por um link
    expect(new Tela(A, t.stored, false).valores).toEqual(B);
  });

  it("falhou duas vezes seguidas: continua", () => {
    const t = new Tela(A);
    t.digita(B);
    for (let i = 0; i < 2; i++) {
      t.envia();
      t.responde(false);
    }
    expect(t.stored?.values).toEqual(B);
    expect(t.stored?.sent).toBeUndefined();
  });

  it("falhou, corrigiu e voltou atrás: guarda o que está na tela, não o que foi apagado", () => {
    const t = new Tela(A);
    t.digita({ nome: "Suco", frase: "" });
    t.envia();
    t.responde(false);
    t.digita({ nome: "SucoX", frase: "" });
    t.digita({ nome: "Suco", frase: "" });
    expect(t.stored?.values).toEqual({ nome: "Suco", frase: "" });
  });

  it("a sessão venceu antes de salvar e o app foi para o login: ao voltar, está lá", () => {
    const t = new Tela(A);
    t.digita(B);
    t.envia();
    t.fecha("/entrar");
    expect(new Tela(A, t.stored, false).valores).toEqual(B);
  });

  it("a resposta não chegou e a pessoa recarregou: o rascunho está lá", () => {
    const t = new Tela(A);
    t.digita(B);
    t.envia();
    expect(t.stored?.sent).toBe(true);
    expect(new Tela(A, t.stored, true).valores).toEqual(B);
  });
});

describe("rascunho: envio que dá certo", () => {
  it("salvou e abriu a página seguinte: sem rascunho, mesmo se digitou algo enquanto salvava", () => {
    const t = new Tela(A);
    t.digita(B);
    t.envia();
    t.digita({ ...B, nome: "Loja Nova" });
    t.fecha("/painel/produtos");
    expect(t.stored).toBeNull();
  });

  it("salvou e continua na tela: sem rascunho, mesmo se o servidor arrumou o texto", () => {
    for (const ordem of ["resposta primeiro", "dados primeiro"]) {
      const t = new Tela(A);
      t.digita({ nome: " Loja ", frase: "Oi" });
      t.envia();
      if (ordem === "resposta primeiro") t.responde(true);
      t.atualiza({ nome: "Loja", frase: "Oi" });
      if (ordem === "dados primeiro") t.responde(true);
      expect(t.stored, ordem).toBeNull();
    }
  });

  it("salvou, digitou algo e desfez: sem rascunho", () => {
    const t = new Tela(A);
    t.digita(B);
    t.envia();
    t.responde(true);
    t.atualiza(B);
    t.digita({ ...B, nome: "Lojax" });
    expect(t.stored?.values).toEqual({ ...B, nome: "Lojax" });
    t.digita(B);
    expect(t.stored).toBeNull();
  });

  it("falhou e depois salvou: sem rascunho", () => {
    const t = new Tela(A);
    t.digita(B);
    t.envia();
    t.responde(false);
    t.envia();
    t.responde(true);
    t.atualiza(B);
    expect(t.stored).toBeNull();
  });

  it("digitou enquanto salvava: o que veio depois do envio fica no rascunho e volta", () => {
    const C = { ...B, nome: "Loja Nova" };
    const t = new Tela(A);
    t.digita(B);
    t.envia();
    t.digita(C);
    t.responde(true);
    t.atualiza(B);
    expect(new Tela(B, t.stored).valores).toEqual(C);
  });

  it("salvou, mexeu de novo e o segundo envio falhou: volta o segundo, em cima do que já foi salvo", () => {
    const C = { ...B, nome: "Loja Nova" };
    const t = new Tela(A);
    t.digita(B);
    t.envia();
    t.responde(true);
    t.atualiza(B);
    t.digita(C);
    t.envia();
    t.responde(false);
    expect(new Tela(B, t.stored).valores).toEqual(C);
  });

  it("salvou igual, o segundo envio falhou sem mudança nenhuma: nada a recuperar", () => {
    const t = new Tela(A);
    t.digita({ nome: " Loja ", frase: "Oi" });
    t.envia();
    t.responde(true);
    t.atualiza({ nome: "Loja", frase: "Oi" });
    t.envia();
    t.responde(false);
    expect(t.stored).toBeNull();
  });

  it("cadastro novo salvo e a página seguinte abriu do zero (versão nova no ar): não oferece o que já foi salvo", () => {
    const t = new Tela(A);
    t.digita(B);
    t.envia();
    expect(new Tela(A, t.stored, false).valores).toEqual(A);
  });
});

describe("rascunho: dados que mudam sem ser por esta tela", () => {
  it("ninguém mexeu na tela e a página se atualizou sozinha: nenhum rascunho falso", () => {
    const t = new Tela(A);
    t.atualiza(B);
    expect(t.stored).toBeNull();
    expect(new Tela(B, t.stored).valores).toEqual(B);
  });

  it("mexeu, e depois mudou em outro aparelho: o rascunho antigo não é oferecido por cima", () => {
    const t = new Tela(A);
    t.digita({ ...A, nome: "Loja Nova" });
    t.atualiza(B);
    expect(new Tela(B, t.stored).valores).toEqual(B);
  });

  it("rascunho de antes da mudança em outro aparelho não é oferecido", () => {
    const t = new Tela(A);
    t.digita({ ...A, nome: "Loja Nova" });
    expect(new Tela(B, t.stored).valores).toEqual(B);
    expect(new Tela(A, t.stored).valores).toEqual({ ...A, nome: "Loja Nova" });
  });

  it("salvou aqui e depois mudou em outro aparelho: a próxima edição daqui não traz os dados velhos de volta", () => {
    const outro = { ...B, frase: "Fechada hoje" };
    const t = new Tela(A);
    t.digita(B);
    t.envia();
    t.responde(true);
    t.atualiza(B);
    t.atualiza(outro);
    expect(t.stored).toBeNull();
    t.digita({ ...B, nome: "Loja Nova" });
    expect(new Tela(outro, t.stored).valores).toEqual(outro);
  });

  it("o envio falhou e os dados mudaram em outro aparelho: não oferece por cima", () => {
    const t = new Tela(A);
    t.digita({ ...A, nome: "Loja Nova" });
    t.envia();
    t.atualiza(B);
    t.responde(false);
    expect(new Tela(B, t.stored).valores).toEqual(B);
  });
});
