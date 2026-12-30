/** Admin da rede de motoboys: frases que dependem de tempo e de registro, e palavras que as telas não podem usar. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { agentRead, eventText, nameDiffers, FILE_LABEL, leftText, picturesText, RECORD_NONE, courierRecordText, sinceText, storeRecordText, WHY_TEXT } from "@/components/admin/courier/texts";
import { neededRows } from "@/lib/courier/check";
import { MAX_FIXES } from "@/lib/courier/check-view";
import { bannedIn } from "@/lib/courier/rules";
import type { Items } from "@/lib/courier/types";

const SRC = fileURLToPath(new URL("../../src", import.meta.url));
const NOW = new Date("2027-01-10T15:00:00Z");
const inH = (h: number) => new Date(NOW.getTime() + h * 3_600_000).toISOString();

describe("tempo que falta", () => {
  it("fala em minutos, horas ou dias, sempre arredondando para menos", () => {
    expect([0.5, 1, 41.9, 47, 49, 120].map((h) => leftText(inH(h), NOW))).toEqual(["30 min", "1 h", "41 h", "47 h", "2 dias", "5 dias"]);
    expect(leftText(inH(-1), NOW)).toBe("");
  });
  it("as imagens somem em…", () => {
    expect(picturesText(inH(50), NOW)).toBe("Imagens somem em 2 dias");
    expect(picturesText(inH(3), NOW)).toBe("Imagens somem em 3 h");
    expect(picturesText(inH(-3), NOW)).toBe("Imagens já passaram do prazo");
    expect(picturesText(null, NOW)).toBe("");
  });
  it("há quanto tempo", () => {
    expect([0, -0.5, -5, -30, -72].map((h) => sinceText(inH(h), NOW))).toEqual(["agora", "há 30 min", "há 5 h", "há 1 dia", "há 3 dias"]);
  });
});

describe("histórico", () => {
  it("todo registro que os serviços gravam tem nome em português", () => {
    const kinds = new Set<string>();
    for (const f of readdirSync(join(SRC, "lib/courier"), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"))) {
      const text = readFileSync(join(SRC, "lib/courier", f), "utf8");
      for (const m of text.matchAll(/courierEvent\.create(?:Many)?\(\{\s*(?:\/\/[^\n]*\n\s*)?data: \{[^;]*?kind: ([^,\n}]+)/g)) for (const k of m[1].matchAll(/"([A-Z_]+)"/g)) kinds.add(k[1]);
      for (const m of text.matchAll(/\bnote\([\w.]+, "([A-Z_]+)"/g)) kinds.add(m[1]);
      for (const m of text.matchAll(/_EVENT = "([A-Z_]+)"/g)) kinds.add(m[1]);
      for (const m of text.matchAll(/\blog\("([A-Z_]+)"\)/g)) kinds.add(m[1]);
    }
    // é a decisão (`action`), não o nome do registro
    for (const k of ["REJECT", "OUT"]) kinds.delete(k);
    expect([...kinds]).toEqual(expect.arrayContaining(["AUTO_START", "AUTO_FAIL", "AUTO_PERSON", "PERSON_ASKED", "CHECK_UNDONE"]));
    expect(kinds.size).toBeGreaterThan(20);
    for (const kind of kinds) expect(eventText({ kind, data: {} }).title, kind).not.toBe("Registro");
  });
  it("conta a decisão com o motivo, e a correção sem os valores", () => {
    expect(eventText({ kind: "CHECK", data: { action: "APPROVE", first: true } })).toEqual({ title: "Aprovado", detail: "" });
    expect(eventText({ kind: "CHECK", data: { action: "APPROVE", first: false } }).title).toBe("Mudança aceita");
    expect(eventText({ kind: "CHECK", data: { action: "FIX", reason: "A selfie saiu tremida." } })).toEqual({ title: "Pedido de correção", detail: "A selfie saiu tremida." });
    expect(eventText({ kind: "CORRECTED", data: { fields: ["fullName", "publicName", "cpf"], reason: "Pedido dele." } })).toEqual({ title: "Dados corrigidos: nome, nome nas lojas e CPF", detail: "Pedido dele." });
    expect(eventText({ kind: "FILE_OPEN", data: { file: "CNH" } }).title).toBe("Documento aberto: CNH");
    expect(eventText({ kind: "AUTO_WAIT", data: { sent: "x" } })).toEqual({ title: "Limite de leituras do dia: o agente tenta de novo depois", detail: "" });
    expect(eventText({ kind: "TYPED", data: null })).toEqual({ title: "Mudou dados do cadastro", detail: "" });
    expect(eventText({ kind: "SENT", data: { auto: true } }).title).toBe("Mandou o cadastro");
    expect(WHY_TEXT.FIXES).toBe(`O agente já pediu correção ${MAX_FIXES} vezes`);
    expect(eventText({ kind: "ALGO_NOVO", data: null }).title).toBe("Registro");
  });
  it("o que o agente decidiu, item por item, e por que passou para uma pessoa", () => {
    const sheet = { cpf: "MATCH", cnh: "MATCH", face: "NO", catA: "UNABLE", ear: "MATCH", phone: "UNABLE", course: "UNABLE" };
    expect(agentRead({ origin: "AGENT", files: ["CNH", "PHOTO", "SELFIE"], sheet, action: "FIX" })).toEqual({ ok: "CPF, CNH e EAR", bad: "selfie com código", unseen: "tempo na categoria A" });
    // a CNH não mostrou a data da categoria A: valeu a palavra dele, e isso não "bateu"
    expect(agentRead({ origin: "AGENT", sheet: { cpf: "MATCH", catA: "MATCH" }, items: { cpf: "CHECKED", catA: "DECLARED" }, action: "APPROVE" })).toEqual({ ok: "CPF", bad: "", unseen: "tempo na categoria A" });
    // a EAR estava num verso sem o número da CNH: também não "bateu"
    expect(agentRead({ origin: "AGENT", sheet: { cpf: "MATCH", ear: "MATCH" }, items: { cpf: "CHECKED", ear: "DECLARED" }, action: "APPROVE" })).toEqual({ ok: "CPF", bad: "", unseen: "", note: "O verso não mostra o número da CNH da frente: a EAR ficou como ele declarou." });
    // parou na suspeita, antes de comparar: não é que não deu para ler
    expect(agentRead({ origin: "AGENT", why: "TAMPER", sheet: { cpf: "UNABLE", cnh: "UNABLE", face: "UNABLE", catA: "UNABLE", ear: "UNABLE" } })).toBeNull();
    // decisão de uma pessoa não é leitura do agente
    expect(agentRead({ sheet })).toBeNull();
    expect(agentRead({ origin: "AGENT" })).toBeNull();
    expect(agentRead(null)).toBeNull();
    const e = eventText({ kind: "AUTO_PERSON", data: { origin: "AGENT", why: "TAMPER", signs: [{ file: "CNH", signs: ["font", "screen"] }] } });
    expect(e).toEqual({ title: "Passou para uma pessoa", detail: "Sinal de montagem em um arquivo. CNH: fonte trocada e foto de tela." });
    expect(eventText({ kind: "AUTO_PERSON", data: { why: "FIXES", text: "A selfie saiu borrada." } }).detail).toBe(`${WHY_TEXT.FIXES}. A selfie saiu borrada.`);
    expect(Object.values(WHY_TEXT).every((t) => t.length > 8 && !t.endsWith("."))).toBe(true);
    expect(eventText({ kind: "REJECTED", data: { undone: true, reason: "CNH" } }).title).toBe("Aprovação desfeita: fora da rede");
  });
  it("mudança de quem já está na rede: só o que ele mandou aparece", () => {
    const none = { cpf: "UNABLE", cnh: "UNABLE", face: "UNABLE", catA: "UNABLE", ear: "UNABLE", course: "UNABLE" };
    expect(agentRead({ origin: "AGENT", action: "APPROVE", first: false, files: ["PHOTO_NEW", "PHOTO"], sheet: { ...none, face: "MATCH" } })).toEqual({ ok: "foto do perfil", bad: "", unseen: "" });
    expect(agentRead({ origin: "AGENT", action: "FIX", first: false, files: ["COURSE", "PHOTO"], sheet: none })).toEqual({ ok: "", bad: "", unseen: "" });
    expect(agentRead({ origin: "AGENT", action: "FIX", first: false, files: ["CNH", "PHOTO"], sheet: { ...none, cpf: "MATCH" } })).toEqual({ ok: "CPF", bad: "", unseen: "CNH, tempo na categoria A e EAR" });
  });
  it("nome nas lojas sem nenhuma palavra do nome da CNH: o dono é avisado, e nada além disso", () => {
    for (const [shown, name] of [["Zé", "José da Silva"], ["Carla", "Carlos Silva"], ["", "José Silva"]]) expect(nameDiffers(shown, name), shown).toBe(shown !== "");
    for (const [shown, name] of [["João", "JOAO PEREIRA"], ["Silva Motos", "José da Silva"], ["Pereira", ""]]) expect(nameDiffers(shown, name), shown).toBe(false);
  });
  it("histórico de trabalho em uma linha", () => {
    expect(courierRecordText({ days: 0, stores: 0, reviewed: 0, again: 0, noShows: 0 })).toBe(RECORD_NONE);
    expect(courierRecordText({ days: 12, stores: 3, reviewed: 4, again: 3, noShows: 1 })).toBe("12 dias em 3 lojas · 3 de 4 chamariam de novo · 1 falta");
    expect(storeRecordText({ days: 0, paid: 0, toPay: 0, reviewed: 0, again: 0, lateCancels: 0 })).toBe(RECORD_NONE);
    expect(storeRecordText({ days: 1, paid: 1, toPay: 1, reviewed: 0, again: 0, lateCancels: 2 })).toBe("1 dia · pagamentos confirmados: 1 de 1 · desmarcou em cima da hora: 2 vezes");
  });
  it("todo arquivo tem nome", () => {
    expect(Object.values(FILE_LABEL).every(Boolean)).toBe(true);
  });
});

describe("palavras proibidas", () => {
  const dirs = ["app/admin/motoboys", "components/admin/courier"];
  const files = [...dirs.flatMap((d) => readdirSync(join(SRC, d), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).map((f) => join(SRC, d, f))), join(SRC, "app/admin/configuracoes/network-card.tsx")];
  it("nenhum texto das telas do admin usa", () => {
    expect(files.length).toBeGreaterThan(8);
    for (const f of files) expect(bannedIn(readFileSync(f, "utf8")), f).toEqual([]);
  });
});

describe("linhas obrigatórias da ficha", () => {
  it("cadastro novo pede o que está na CNH, e o rosto só se ele mandou selfie ou foto; quem já está na rede, só o que a mudança mexeu", () => {
    const all: Items = { cpf: "CHECKED", cnh: "CHECKED", face: "CHECKED", phone: "CHECKED", plate: "DECLARED" };
    expect(neededRows({ items: {}, member: false }, ["CNH"]).sort()).toEqual(["catA", "cnh", "cpf", "ear"]);
    expect(neededRows({ items: {}, member: false }, ["CNH", "SELFIE", "PHOTO"]).sort()).toEqual(["catA", "cnh", "cpf", "ear", "face"]);
    const photo = neededRows({ items: all, member: true }, ["PHOTO", "PHOTO_NEW"]);
    expect(photo).toContain("face");
    expect(photo).not.toContain("cpf");
  });
});
