import "server-only";
import { z } from "zod";
import { localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { phone } from "@/lib/format";
import { monthsName } from "@/lib/monthly";
import { assess } from "@/lib/nutrition/calc";
import { bmiText, cm, kg, num, pct } from "@/lib/nutrition/format";
import { parseSlot } from "@/lib/preferred-slot";
import { storeZone, type StoreZone } from "@/lib/store-zone";
import { ABOUT_FIELDS } from "./forms";
import { REAL_PLAN } from "./plan-mark";
import { openJson } from "./secret";
import { quiet } from "./server";
import { assessmentSchema, clientDataSchema, intakeDataSchema, planSchema, type Assessment, type ClientData, type IntakeData, type Plan } from "./types";

/**
 * "Baixar todas as fichas": uma página simples, que abre em qualquer aparelho sem internet, com a cópia exata dos
 * dados (JSON) dentro de cada ficha. Sai aos pedaços para uma loja cheia não estourar a memória nem o limite da resposta.
 */
const BATCH = 25;

const HTML: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v: string) => v.replace(/[&<>"']/g, (c) => HTML[c]);
/** sem "<", nada do que foi digitado fecha a etiqueta */
const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

const br = (day: string) => day.split("-").reverse().join("/");
const row = (label: string, value: string | null | undefined | false) => (value ? `<p><b>${esc(label)}:</b> ${esc(value)}</p>` : "");

const STYLE =
  "body{font:15px/1.5 system-ui,sans-serif;max-width:720px;margin:0 auto;padding:24px 16px;color:#111;background:#fff}h1{font-size:24px}h2{font-size:20px;margin:0 0 8px}h3{font-size:16px;margin:16px 0 4px}h4{font-size:14px;margin:8px 0 4px}p{margin:2px 0;white-space:pre-wrap;overflow-wrap:anywhere}article{border-top:1px solid #999;padding:24px 0}.antes{margin-left:16px;color:#444}@media print{article{break-before:page;border:0}}";

type Kept<T> = { day: string; data: T | null };

function assessmentHtml(a: Assessment, day: string, c: ClientData): string {
  const v = assess(a, day, c);
  return (
    row("Peso", kg(v.weightKg)) +
    row("Altura", cm(v.heightCm)) +
    row("IMC", bmiText(v)) +
    row("Gordura", v.fatPct !== null && `${pct(v.fatPct)} (${v.fatMethod === "BIO" ? "bioimpedância" : "três dobras"})`) +
    row("Dobras", a.fat?.method === "JP3" && [a.fat.folds.a, a.fat.folds.b, a.fat.folds.c].map((f) => `${num(f / 10, 1)} mm`).join(", ")) +
    row("Cintura", v.waistCm !== null && cm(v.waistCm)) +
    row("Quadril", v.hipCm !== null && cm(v.hipCm)) +
    v.measures.map((m) => row(m.label, cm(m.cm))).join("") +
    row("Conduta", a.conduct)
  );
}

const planHtml = (p: Plan) =>
  p.meals.map((m) => row([m.time, m.name].filter(Boolean).join(" "), [m.text, m.swap && `Pode trocar por: ${m.swap}`].filter(Boolean).join("\n") || "sem detalhes")).join("") + row("Orientações", p.notes);

/** Um registro com as versões de antes de cada correção */
function recordHtml<T extends Assessment | Plan>(title: string, { day, data }: Kept<T>, tz: StoreZone, body: (d: T, day: string) => string): string {
  const head = `<h3>${title} de ${br(day)}${data?.voidedAt ? " (Anulada)" : ""}</h3>`;
  if (!data) return `${head}<p>Este registro não abriu.</p>`;
  const before = data.history.map((h) => {
    const was = h.day ?? day;
    return `<div class="antes"><h4>Antes da correção de ${br(localDayKey(new Date(h.at), tz))}</h4>${row("Dia", was !== day && br(was))}${body({ ...data, ...h.was } as T, was)}</div>`;
  });
  return head + body(data, day) + before.join("");
}

const intakeHtml = (a: IntakeData) =>
  row("Nascimento", br(a.birth)) +
  row("Sexo", a.sex && (a.sex === "F" ? "Feminino" : "Masculino")) +
  row("Objetivo", a.goal) +
  row("Responsável", a.guardian) +
  ABOUT_FIELDS.map((f) => (f.key === "note" ? "" : row(f.label, a.about[f.key]))).join("") +
  row("Autorização", a.consent.text) +
  row("Situação", a.loose ? "vieram de um pedido do app que ainda não foi ligado a nenhuma ficha e podem ser de outra pessoa" : a.held && "ainda não entrou na ficha");

const VISIT: Record<string, string> = { BOOKED: "marcada", DONE: "feita", MISSED: "faltou", CANCELLED: "cancelada" };

export async function* clientsExport(store: { id: string; state: string | null; proName: string | null; councilId: string | null }, now = new Date()): AsyncGenerator<string> {
  const tz = storeZone(store.state);
  const ids = (await quiet("baixar as fichas", () => db.storeClient.findMany({ where: { storeId: store.id, light: false }, select: { id: true }, orderBy: [{ name: "asc" }, { id: "asc" }] }))).map((c) => c.id);
  yield `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Fichas</title><style>${STYLE}</style></head><body><header><h1>Fichas de pacientes</h1><p>${esc([store.proName, store.councilId, `${ids.length} ${ids.length === 1 ? "ficha" : "fichas"}`, `baixado em ${br(localDayKey(now, tz))}`].filter(Boolean).join(" · "))}</p><p>São dados de saúde. Guarde este arquivo em lugar seguro.</p></header>`;

  for (let i = 0; i < ids.length; i += BATCH) {
    const batch = await quiet("baixar as fichas", () =>
      db.storeClient.findMany({
        where: { storeId: store.id, id: { in: ids.slice(i, i + BATCH) } },
        include: { records: { orderBy: [{ day: "desc" }, { createdAt: "desc" }] }, reports: { orderBy: { createdAt: "desc" } }, visits: { orderBy: { slot: "desc" } }, intakes: { where: { doneAt: { not: null } }, orderBy: { doneAt: "desc" } }, plans: { where: REAL_PLAN, orderBy: { startsOn: "desc" } } },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      }),
    );
    for (const c of batch) {
      const data = openJson("client", store.id, c.id, c.data, clientDataSchema);
      const who = data ?? clientDataSchema.parse({});
      const open = <T extends z.ZodTypeAny>(kind: string, schema: T) =>
        c.records.filter((r) => r.kind === kind).map((r) => ({ id: r.id, day: r.day, createdAt: r.createdAt, data: openJson("record", store.id, r.id, r.data, schema) }));
      const assessments = open("NUTRI", assessmentSchema);
      const plans = open("PLAN", planSchema);
      const reports = c.reports.map((r) => ({ createdAt: r.createdAt, openedAt: r.openedAt, data: openJson("report", store.id, r.id, r.data, z.unknown()) }));
      const visits = c.visits.map(({ slot, minutes, kind, status, professionalName }) => ({ slot, minutes, kind, status, professionalName }));
      const monthlyPlans = c.plans.map(({ name, months, visits, startsOn, endsOn, endedAt, createdAt }) => ({ name, months, visits, startsOn, endsOn, endedAt, createdAt }));
      const intakes = c.intakes.map((r) => ({ createdAt: r.createdAt, doneAt: r.doneAt!, data: r.data === null ? null : openJson("intake", store.id, r.id, r.data, intakeDataSchema) }));

      yield "<article>" +
        `<h2>${esc(c.name)}${c.archivedAt ? " (arquivada)" : ""}</h2>` +
        (data ? "" : "<p>Esta ficha não abriu. Fale com o suporte.</p>") +
        row("WhatsApp", phone(c.phone)) +
        row("Nascimento", who.birth && br(who.birth)) +
        row("Sexo", who.sex && (who.sex === "F" ? "Feminino" : "Masculino")) +
        row("Gestante", who.pregnant && "sim") +
        row("Objetivo", who.goal) +
        row("Responsável", who.guardian && [who.guardian.name, phone(who.guardian.phone)].filter(Boolean).join(", ")) +
        ABOUT_FIELDS.map((f) => row(f.label, who.about[f.key])).join("") +
        row("Voltar em", c.returnOn && br(c.returnOn)) +
        intakes.map((r) => `<h3>${r.data?.loose ? "Respostas à espera de ficha, de" : "Respostas do paciente em"} ${br(localDayKey(r.doneAt, tz))}</h3>${r.data ? intakeHtml(r.data) : "<p>Estas respostas não abriram.</p>"}`).join("") +
        assessments.map((r) => recordHtml("Avaliação", r, tz, (d, day) => assessmentHtml(d, day, who))).join("") +
        plans.map((r) => recordHtml("Plano", r, tz, planHtml)).join("") +
        (reports.length ? "<h3>Relatórios</h3>" + reports.map((r) => `<p>${br(localDayKey(r.createdAt, tz))}${r.openedAt ? ", aberto pelo paciente" : ""}</p>`).join("") : "") +
        (visits.length ? "<h3>Consultas marcadas por você</h3>" + visits.map((v) => `<p>${visitText(v)}</p>`).join("") : "") +
        (monthlyPlans.length ? "<h3>Acompanhamentos por mês</h3>" + monthlyPlans.map((p) => `<p>${esc(monthlyText(p))}</p>`).join("") : "") +
        `<script type="application/json">${json({ id: c.id, name: c.name, phone: c.phone, returnOn: c.returnOn, lastSeenOn: c.lastSeenOn, archivedAt: c.archivedAt, createdAt: c.createdAt, data, assessments, plans, reports, visits, monthlyPlans, intakes })}</script>` +
        "</article>";
    }
  }
  yield "</body></html>";
}

const monthlyText = (p: { name: string; months: number; visits: number | null; startsOn: string; endsOn: string; endedAt: Date | null }) =>
  `${p.name}: ${[monthsName(p.months), `de ${br(p.startsOn)} a ${br(p.endsOn)}`, p.visits && `${p.visits} ${p.visits === 1 ? "consulta" : "consultas"}`].filter(Boolean).join(", ")}${p.endedAt ? " (encerrado)" : ""}`;

function visitText(v: { slot: string; status: string }): string {
  const s = parseSlot(v.slot);
  return esc(`${s ? `${br(s.day)}${s.time ? `, ${s.time}` : ""}` : v.slot} (${VISIT[v.status] ?? v.status})`);
}
