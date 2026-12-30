/** Cadastro do motoboy: peças da tela que mudam o que a pessoa entende ou faz. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SelfieGuide } from "@/components/motoboy/doc-art";
import { FoldPart, Part } from "@/components/motoboy/signup-kit";
import { FileField } from "@/components/motoboy/file-field";
import { Signup } from "@/components/motoboy/signup";
import { BikeFields, type About } from "@/components/motoboy/about-fields";
import { DutyStep } from "@/components/motoboy/signup-review";
import { SIGNUP_STEPS, stepNo } from "@/components/motoboy/signup-steps";
import { COURIER_DUTY_TEXT, DUTY_ACCEPT, DUTY_TITLE } from "@/lib/legal";
import type { SignupView } from "@/lib/courier/profile";
import { bannedIn, LAW, NO_EAR, refusedText, screenOne } from "@/lib/courier/rules";

vi.mock("@/app/(site)/motoboys/actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/" }));

const ok = { birth: "1990-05-10", catA: true, twoYears: true, ear: true, expires: "2030-05-10", citySlug: "rinopolis" };
const now = new Date("2026-12-27T15:00:00Z");

describe("o porquê do Não, na tela e no servidor", () => {
  it("é a mesma frase nos dois", () => {
    expect(screenOne(ok, now).ok).toBe(true);
    expect(screenOne({ ...ok, catA: false }, now)).toMatchObject({ ok: false, message: LAW });
    expect(screenOne({ ...ok, twoYears: false }, now)).toMatchObject({ ok: false, message: LAW });
    expect(screenOne({ ...ok, ear: false }, now)).toMatchObject({ ok: false, message: NO_EAR });
    expect([...bannedIn(LAW), ...bannedIn(NO_EAR)]).toEqual([]);
  });
});

describe("quem já tem cadastro guardado", () => {
  it("não lê que nada foi guardado", () => {
    expect(refusedText(LAW, false)).toBe(LAW);
    expect(refusedText(LAW, true)).toContain("Seu cadastro ficou como estava.");
    expect(refusedText(LAW, true)).not.toContain("Não guardamos");
    expect(refusedText(NO_EAR, true)).toBe(NO_EAR);
  });
});

describe("selfie com o papel", () => {
  it("o código aparece no desenho e escrito fora dele, para quem usa leitor de tela", () => {
    const html = renderToStaticMarkup(h(SelfieGuide, { code: "4821" }));
    expect(html.match(/4821/g)).toHaveLength(2);
    expect(html.replace(/<svg[\s\S]*?<\/svg>/g, "")).toContain("4821");
  });
});

describe("parte opcional do cadastro", () => {
  const fold = (start: boolean, force: boolean) => renderToStaticMarkup(h(FoldPart, { title: "Valores", text: "Opcional", icon: null, start, force, children: "dentro" }));
  it("começa fechada; abre com o que já foi preenchido ou com erro", () => {
    expect(fold(false, false)).toMatch(/aria-expanded="false"[\s\S]*hidden=""/);
    expect(fold(true, false)).toMatch(/aria-expanded="true"/);
    expect(fold(false, true)).toMatch(/aria-expanded="true"/);
    expect(fold(false, true)).not.toContain('hidden=""');
  });
  it("dentro de outro cartão, a parte não vira cartão", () => {
    expect(renderToStaticMarkup(h(Part, { title: "Sua moto", flat: true, children: null }))).not.toContain("shadow-float");
  });
});

describe("quem responde pelo quê", () => {
  it("o aviso inteiro à vista, e a caixa nunca vem marcada", () => {
    const html = renderToStaticMarkup(h(DutyStep, { id: "x", checked: false, onChange: () => {} }));
    for (const t of [DUTY_TITLE, ...COURIER_DUTY_TEXT, DUTY_ACCEPT]) expect(html).toContain(t);
    expect(html).not.toMatch(/checked|<details|hidden=""/);
  });
});

describe("topo do cadastro", () => {
  it.each(["app", "site"] as const)("no %s: sair, Ajuda e a barra de passos, sem marca nenhuma", (at) => {
    const view = { mode: "OPEN", cities: ["rinopolis"], emailConfirmed: true, closed: null, profile: null } as unknown as SignupView;
    const html = renderToStaticMarkup(h(Signup, { at, account: "ivo", base: "", view, first: 1, asked: false, name: "Ivo Prado", email: "ivo@exemplo.invalid", cities: [], openCities: [], store: null, supportPhone: "18900000000", docsText: "" }));
    const top = html.match(/<header[\s\S]*?<\/header>/)![0];
    expect(top).toContain("Sair do cadastro");
    expect(top).toContain("Ajuda");
    expect(top).toContain('role="progressbar"');
    expect(top.replace(/href="[^"]*"/g, "")).not.toMatch(/vitraa|beta|entrega/i);
  });
});

describe("telas limpas", () => {
  const view = (profile: unknown = null) => ({ mode: "OPEN", cities: ["rinopolis"], emailConfirmed: true, closed: null, profile }) as unknown as SignupView;
  const screen = (key: Parameters<typeof stepNo>[0], profile: unknown = null) =>
    renderToStaticMarkup(h(Signup, { at: "app", account: "ivo", base: "", view: view(profile), first: stepNo(key), asked: false, name: "Ivo Prado", email: "ivo@exemplo.invalid", cities: [], openCities: [], store: null, supportPhone: "18900000000", docsText: "" }));
  const seen = (html: string) => html.replace(/<(\w+)[^>]*hidden=""[\s\S]*$/, "");

  it("um título só por tela, sem repetir o nome do passo", () => {
    for (const key of ["you", "name", "contact", "bike", "course", "duty"] as const) {
      const html = screen(key);
      expect(html.match(/<h1/g), key).toHaveLength(1);
      expect(html.match(/<h2/g), key).toBeNull();
      expect(html, key).toContain(`Passo ${stepNo(key)} de ${SIGNUP_STEPS.length}`);
    }
  });
  it("CNH: uma pergunta de cada vez; a próxima aparece com o Sim", () => {
    expect(screen("cnh")).toContain('name="catA"');
    for (const later of ["twoYears", "ear", "expires"]) expect(screen("cnh"), later).not.toContain(`name="${later}"`);
  });
  it("documentos: antes de autorizar, só a autorização", () => {
    const html = screen("files");
    expect(html).toContain('name="documents"');
    expect(seen(html)).not.toContain('data-kind="CNH"');
  });
  it("documentos: só a CNH. O que a conferência pedir aparece junto", () => {
    const kinds = (html: string) => [...html.matchAll(/data-kind="(\w+)"/g)].map((m) => m[1]);
    expect(kinds(screen("files"))).toEqual(["CNH"]);
    expect(screen("files")).not.toMatch(/selfie|foto do perfil|certificado|documento da moto/i);
    const asks = (...files: string[]) => ({ key: "FIX", text: "", asks: [{ text: "Mande de novo.", files }], items: {}, files: [{ kind: "CNH" }], birth: "", expires: "", phone: "", meiCnpj: "", plate: "", bikeModel: "", publicName: "", legalName: "", alsoCities: [], dailyFrom: null, deliveryFrom: null });
    expect(kinds(screen("files", asks("CNH_BACK")))).toEqual(["CNH", "CNH_BACK"]);
    expect(kinds(screen("files", asks("SELFIE")))).toEqual(["CNH", "SELFIE"]);
  });
  it("moto: marca e modelo em listas separadas, e a bag sem resposta pronta", () => {
    const fields = (more: Partial<About> = {}) => renderToStaticMarkup(h(BikeFields, { value: { hasBike: "yes", bikeBrand: "", bikeModel: "", bikeColor: "", bikeYear: "", plate: "", hasBag: null, ...more } as About, set: () => {}, errors: {} }));
    const empty = fields();
    expect(empty).toMatch(/<select[^>]*name="bikeBrand"/);
    expect(empty).toMatch(/<select[^>]*name="bikeModel"[^>]*disabled=""/);
    expect(empty.match(/name="hasBag"/g)).toHaveLength(2);
    expect(empty).not.toMatch(/name="hasBag"[^>]*checked/);
    // o modelo é o da marca escolhida
    expect(fields({ bikeBrand: "Honda" })).toContain('value="CG 160"');
    expect(fields({ bikeBrand: "Yamaha" })).not.toContain('value="CG 160"');
    // fora da lista: a pessoa digita, e o que estava guardado aparece
    expect(fields({ bikeBrand: "Honda", bikeModel: "Turuna" })).toMatch(/<input[^>]*value="Turuna"/);
    expect(fields({ bikeBrand: "Marca", bikeModel: "Nova 200" })).toMatch(/<input[^>]*value="Marca"[\s\S]*<input[^>]*value="Nova 200"/);
    // sem moto própria, a bag continua obrigatória
    expect(fields({ hasBike: "no" })).toContain('name="hasBag"');
    expect(fields({ hasBike: "no" })).not.toContain("<select");
  });
  it("valores em branco: o botão diz que dá para pular", () => {
    expect(screen("pay")).toContain("Pular por agora");
    expect(screen("name")).toContain("Continuar");
  });
});

describe("um documento de cada vez", () => {
  const row = (more = {}) => renderToStaticMarkup(h(FileField, { kind: "SELFIE", title: "Selfie com o papel", hint: "Rosto bem visível.", camera: "user", sent: false, onSent: () => {}, folded: true, onOpen: () => {}, ...more }));
  it("o que ainda não é a vez fica numa linha, e um toque abre", () => {
    expect(row()).toContain('aria-expanded="false"');
    expect(row()).not.toContain("Rosto bem visível.");
    expect(row()).not.toContain("Tirar foto");
    expect(row({ folded: false })).toContain("Tirar foto");
  });
  it("o que já chegou ou precisa trocar nunca fica dobrado", () => {
    expect(row({ sent: true })).toContain("Trocar");
    expect(row({ error: "Mande de novo." })).toContain("Mande de novo.");
  });
});
