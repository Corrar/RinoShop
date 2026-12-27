import type { CourierFileKind, CourierStatus } from "@prisma/client";
import { dayEnd, localDayKey } from "@/lib/dates";
import { servedCityBySlug } from "@/lib/served-cities";
import { DEFAULT_ZONE, storeZone, ZONE_UTC_HOURS, type StoreZone } from "@/lib/store-zone";
import type { BikeKind, DayTerm, DealTerms, FixAsk, ItemKey, Items, ItemState, JobTerms, Result } from "./types";

/**
 * Regras da rede de motoboys, sem banco: usadas no servidor e nas telas.
 * Decisão do dono: curso, placa vermelha e vistoria que faltam NUNCA bloqueiam o motoboy, em nenhuma
 * cidade. A loja vê o que falta antes de contratar.
 */

/** Por estado: BLOCK impede, SHOW só aparece para a loja */
export const COURIER_RULES: Record<"SP" | "MS", { minAge: 21; yearsA: 2; ear: "BLOCK"; course: "SHOW"; redPlate: "SHOW"; inspection: "SHOW" }> = {
  SP: { minAge: 21, yearsA: 2, ear: "BLOCK", course: "SHOW", redPlate: "SHOW", inspection: "SHOW" },
  MS: { minAge: 21, yearsA: 2, ear: "BLOCK", course: "SHOW", redPlate: "SHOW", inspection: "SHOW" },
};

/** Limites do formulário, em centavos: só pegam erro de digitação, não sugerem preço */
export const MONEY_LIMITS = {
  daily: { min: 2_000, max: 50_000 },
  per: { min: 200, max: 5_000 },
  /** mínimo do dia, gasolina, desmarcar em cima da hora, dinheiro por saída e cada extra */
  other: { min: 0, max: 50_000 },
} as const;
export const NOTE_MAX = 200;
export const JOB_DAYS_MAX = 14;
export const JOB_AHEAD_DAYS = 30;
export const JOB_MIN_HOURS = 2;
export const JOB_MAX_HOURS = 12;
const DELIVERIES_MAX = 300;
const DAY_MS = 86_400_000;

/* ---------- datas ---------- */

/** "AAAA-MM-DD" que existe no calendário */
export const isDayKey = (s: string): boolean => {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00.000Z`) : null;
  return d !== null && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
/** "2027-01-09" → "09/01/2027" */
export const dayText = (key: string) => key.split("-").reverse().join("/");

/** Anos completos em `day`. Quem nasceu em 29/02 completa em 1º de março no ano sem esse dia */
export const fullYears = (birth: string, day: string): number => Number(day.slice(0, 4)) - Number(birth.slice(0, 4)) - (day.slice(5) < birth.slice(5) ? 1 : 0);

/** A CNH vale até o fim do último dia, no relógio da cidade. `expires` vem da coluna de data (meia-noite UTC) */
export const cnhValidOn = (expires: Date | null, at: Date, tz: StoreZone): boolean => expires !== null && localDayKey(at, tz) <= expires.toISOString().slice(0, 10);

/* ---------- tela 1: pode trabalhar? ---------- */

export const LAW = "A lei pede 21 anos ou mais e CNH A há pelo menos 2 anos. Ainda não dá para continuar. Não guardamos seus dados.";
export const NO_EAR = "Falta a observação EAR na sua CNH. Peça a inclusão no Detran e volte aqui.";
const CNH_OVER = "Sua CNH está vencida. Renove e volte aqui. Não guardamos seus dados.";

/** Quem já tinha cadastro não perde nada, e então "não guardamos" não seria verdade */
export const refusedText = (message: string, saved: boolean): string => (saved ? message.replace("Não guardamos seus dados.", "Seu cadastro ficou como estava.") : message);

/** Antes de qualquer documento. Quem não passa não tem nada guardado. Curso e placa nem são perguntados aqui */
export function screenOne(i: { birth: string; catA: boolean; twoYears: boolean; ear: boolean; expires: string; citySlug: string }, now: Date): Result {
  const wrong = (field: string, message: string): Result => ({ ok: false, message, errors: { [field]: [message] } });
  const city = servedCityBySlug(i.citySlug);
  if (!city) return wrong("citySlug", "Escolha a cidade.");
  const rule = COURIER_RULES[city.uf as keyof typeof COURIER_RULES];
  if (!rule) return wrong("citySlug", "A rede ainda não abriu na sua cidade.");
  const today = localDayKey(now, storeZone(city.uf));
  if (!isDayKey(i.birth) || i.birth >= today || fullYears(i.birth, today) > 100) return wrong("birth", "Confira a data de nascimento.");
  if (!isDayKey(i.expires) || fullYears(today, i.expires) > 20) return wrong("expires", "Confira a validade da CNH.");
  if (fullYears(i.birth, today) < rule.minAge || !i.catA || !i.twoYears) return { ok: false, message: LAW, code: "NOT_ALLOWED" };
  if (i.expires < today) return { ok: false, message: CNH_OVER, code: "NOT_ALLOWED" };
  if (!i.ear) return { ok: false, message: NO_EAR, code: "NOT_ALLOWED" };
  return { ok: true };
}

/* ---------- itens conferidos ---------- */

export const ITEM_LABEL: Record<ItemKey, string> = {
  cpf: "CPF",
  cnh: "CNH",
  // ninguém compara rostos na conferência automática: o nome do item diz o que foi visto
  face: "selfie com código",
  phone: "WhatsApp",
  catA: "tempo na categoria A",
  ear: "EAR",
  plate: "placa",
  course: "curso de motofrete",
  redPlate: "placa vermelha",
  inspection: "vistoria",
};
export const STATE_LABEL: Record<ItemState, string> = { CHECKED: "conferido", DECLARED: "declarado", NO: "não tem", UNKNOWN: "não sabe" };

/** Item nunca visto vale como "não sabe" */
export const itemState = (items: Items, key: ItemKey): ItemState => items[key] ?? "UNKNOWN";

/**
 * O que a loja lê antes de contratar (missingText). Só o que não bloqueia (curso, placa vermelha, vistoria): o resto é
 * obrigatório para entrar na rede. Placa e vistoria são da moto dele: com a moto da loja, não contam.
 */
export function missingOf(items: Items, p: { hasBike: boolean; bike: BikeKind }): ItemKey[] {
  const keys: ItemKey[] = p.hasBike && p.bike !== "STORE" ? ["course", "redPlate", "inspection"] : ["course"];
  return keys.filter((k) => ["NO", "UNKNOWN"].includes(itemState(items, k)));
}

/** "Falta: curso de motofrete. Não informou: vistoria." ("" = nada). "Não sei" não é "não tem": cada um com o seu nome */
export function missingText(items: Items, keys: ItemKey[]): string {
  const part = (label: string, unknown: boolean) => {
    const list = keys.filter((k) => (itemState(items, k) === "UNKNOWN") === unknown).map((k) => ITEM_LABEL[k]);
    return list.length ? `${label}: ${list.join(", ")}.` : "";
  };
  return [part("Falta", false), part("Não informou", true)].filter(Boolean).join(" ");
}
/** A mesma frase na caixa que a loja marca antes de assinar */
export const sawMissing = (text: string): string => text.replace(/^Falta:/, "Vi que falta:").replace(/^Não informou:/, "Vi que ele não informou:");

/** "abc-1d23" → "ABC1D23"; null = não é placa do Brasil */
export function cleanPlate(raw: string): string | null {
  const p = raw.toUpperCase().replace(/[^A-Z\d]/g, "");
  return /^[A-Z]{3}\d[A-Z\d]\d{2}$/.test(p) ? p : null;
}

/* ---------- dinheiro ---------- */

/** "R$ 152" ou "R$ 6,50": sem os centavos quando são zero, como nas mensagens da rede */
export function reais(cents: number): string {
  const whole = String(Math.trunc(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `R$ ${whole}${cents % 100 ? `,${String(cents % 100).padStart(2, "0")}` : ""}`;
}

/** `deliveries` é o total do dia; `far`, quantas dessas foram fora da cidade */
export type DayCount = { deliveries: number; far: number; extraCents: number };

/** Gasolina da moto da loja: as mesmas palavras para quem anota e para quem confere */
export const FUEL_LEVELS = ["Cheio", "Mais da metade", "Metade", "Menos da metade", "Na reserva"] as const;

/** O que está errado na conta digitada (null = certa). Conferir antes de dayTotal */
export function countProblem(c: DayCount): string | null {
  const whole = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max;
  if (!whole(c.deliveries, DELIVERIES_MAX)) return "Confira o número de entregas.";
  if (!whole(c.far, DELIVERIES_MAX)) return "Confira o número de entregas de fora da cidade.";
  if (c.far > c.deliveries) return "As entregas de fora da cidade não podem passar do total.";
  if (!whole(c.extraCents, MONEY_LIMITS.other.max)) return `Os extras vão até ${reais(MONEY_LIMITS.other.max)}.`;
  return null;
}

/** Ajuda de gasolina: só na moto dele. Na moto da loja, a loja já paga a gasolina das entregas */
const fuelHelp = (t: Pick<JobTerms, "bike" | "fuel" | "fuelCents">) => (t.bike === "COURIER" && t.fuel === "STORE" ? (t.fuelCents ?? 0) : 0);

function parts(t: JobTerms, c: DayCount) {
  const daily = t.pay === "DELIVERY" ? 0 : (t.dailyCents ?? 0);
  const per = t.pay === "DAILY" ? 0 : (t.perCents ?? 0);
  const deliveries = t.pay === "DAILY" ? 0 : (c.deliveries - c.far) * per + c.far * (t.farCents ?? per);
  // o mínimo não existe na diária simples
  const toMin = t.pay === "DAILY" ? 0 : Math.max(0, (t.minCents ?? 0) - daily - deliveries);
  return { daily, deliveries, toMin, fuel: fuelHelp(t) };
}

/** maior entre (diária + entregas + entregas de fora) e o mínimo do dia, + gasolina + extras. Tudo em centavos */
export function dayTotal(t: DealTerms, c: DayCount): number {
  const problem = countProblem(c);
  if (problem) throw new Error(problem);
  const p = parts(t, c);
  return p.daily + p.deliveries + p.toMin + p.fuel + c.extraCents;
}

/** "Com 12 entregas, o motoboy recebe R$ 152 (…)": a conta, sem sugerir preço. "" = falta preencher valor */
export function priceExample(t: JobTerms, deliveries = 12): string {
  if ((t.pay !== "DELIVERY" && !t.dailyCents) || (t.pay !== "DAILY" && !t.perCents)) return "";
  const p = parts(t, { deliveries, far: 0, extraCents: 0 });
  const total = reais(p.daily + p.deliveries + p.toMin + p.fuel);
  const list = [
    p.daily && `${reais(p.daily)} da diária`,
    p.deliveries && `${reais(p.deliveries)} das entregas`,
    p.toMin && `${reais(p.toMin)} para chegar ao mínimo do dia`,
    p.fuel && `${reais(p.fuel)} de gasolina`,
  ].filter(Boolean);
  const detail = list.length > 1 ? ` (${list.join(" + ")})` : "";
  if (t.pay === "DAILY") return `O motoboy recebe ${total} no dia${detail}, com qualquer número de entregas.`;
  return `Com ${deliveries} ${deliveries === 1 ? "entrega" : "entregas"}, o motoboy recebe ${total}${detail}.`;
}

/* ---------- resumo do combinado ---------- */

const WEEKDAY = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

function clock(at: Date, tz: StoreZone) {
  const [h, m] = new Date(at.getTime() - ZONE_UTC_HOURS[tz] * 3_600_000).toISOString().slice(11, 16).split(":").map(Number);
  return { h, text: `${h}h${m ? String(m).padStart(2, "0") : ""}` };
}

/** "sábado, 09/01, das 18h às 23h", no relógio da loja. `year`: com o ano, para o contrato */
export function whenText(days: DayTerm[], tz: StoreZone, year = false): string {
  const list = days.map((d) => {
    const key = localDayKey(new Date(d.start), tz);
    const from = clock(new Date(d.start), tz), to = clock(new Date(d.end), tz);
    return {
      day: `${WEEKDAY[new Date(`${key}T00:00:00Z`).getUTCDay()]}, ${year ? dayText(key) : dayText(key).slice(0, 5)}`,
      hours: `${from.h === 1 ? "da" : "das"} ${from.text} ${to.h === 1 ? "à" : "às"} ${to.text}`,
    };
  });
  if (new Set(list.map((d) => d.hours)).size > 1) return list.map((d) => `${d.day}, ${d.hours}`).join("; ");
  const names = list.map((d) => d.day);
  const last = names.pop();
  return `${names.length === 0 ? "" : names.length === 1 ? `${names[0]}, e ` : `${names.join("; ")}; e `}${last}, ${list[0]?.hours}`;
}

export const PAY_WHEN_TEXT: Record<JobTerms["payWhen"], string> = { SAME_DAY: "no fim do dia", NEXT_DAY: "no dia seguinte", WEEK: "em até 7 dias" };

/** Pedaços curtos, em minúscula e na terceira pessoa: a tela e a mensagem do grupo montam a frase */
export function termsSummary(t: JobTerms): { when: string; pay: string; bike: string; fuel: string; payWhen: string } {
  const daily = `${reais(t.dailyCents ?? 0)} a diária`;
  const per = `${reais(t.perCents ?? 0)} por entrega`;
  const base = t.pay === "DAILY" ? daily : t.pay === "DELIVERY" ? per : `${daily} + ${per}`;
  const far = t.pay !== "DAILY" && t.farCents ? ` (${reais(t.farCents)} fora da cidade)` : "";
  const min = t.pay !== "DAILY" && t.minCents ? `, mínimo de ${reais(t.minCents)} no dia` : "";
  const help = t.fuel === "STORE" && t.fuelCents ? `, com ajuda de ${reais(t.fuelCents)} por dia` : "";
  return {
    when: whenText(t.days, t.tz),
    pay: base + far + min,
    bike: t.bike === "COURIER" ? "do motoboy" : t.bike === "STORE" ? "da loja" : "do motoboy ou da loja",
    fuel: t.bike === "STORE" ? "por conta da loja" : `por conta do motoboy${help}`,
    payWhen: PAY_WHEN_TEXT[t.payWhen],
  };
}

/** Até quando a loja paga: fim do dia (no relógio dela) em que o trabalho acabou, do dia seguinte, ou de 7 dias depois */
export function dueAt(end: Date, when: JobTerms["payWhen"], tz: StoreZone): Date {
  const days = { SAME_DAY: 0, NEXT_DAY: 1, WEEK: 7 }[when];
  return new Date(dayEnd(localDayKey(end, tz), tz).getTime() + days * DAY_MS);
}

/* ---------- listas fechadas ---------- */

/** Motivos de denúncia (seção 13 do desenho) */
export const CASE_REASONS = {
  THEFT: "Furto ou golpe",
  FAKE_ID: "Documento falso ou outra pessoa",
  VIOLENCE: "Violência ou ameaça",
  HARASSMENT: "Assédio ou discriminação",
  ASKED_DATA: "Pediu documento, dinheiro ou senha",
  UNPAID: "Não pagou",
  FAKE_JOB: "Vaga falsa",
  UNSAFE_BIKE: "Moto perigosa",
  CUSTOMER_DATA: "Usou dados de cliente",
  OTHER: "Outro",
} as const;

/** Motivos de recusa do cadastro (seção 4). Nada além disto: nunca aparência, bairro, dívida ou antecedentes */
export const REJECT_REASONS = {
  UNREADABLE: "documento ilegível ou vencido",
  LICENSE: "sem categoria, tempo ou EAR",
  AGE: "idade",
  MISMATCH: "dados não batem",
  FAKE: "sinais de documento falso",
  NOT_SAME: "fotos não parecem da mesma pessoa",
  CPF: "CPF irregular ou em uso",
  NO_ANSWER: "sem resposta no prazo",
} as const;

/* ---------- palavras ---------- */

/** sem acento e em minúscula */
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** A lei proíbe prêmio por número de entregas (Lei 12.436/2011): faz o motoboy correr. null = pode */
export function noteProblem(note: string): string | null {
  if (note.length > NOTE_MAX) return `Use até ${NOTE_MAX} letras.`;
  if (/\bmetas?\b|\bpremi(o|os|acao|acoes)\b|\bbonus\b[\s\S]{0,30}\bentregas?\b/.test(fold(note)))
    return "Tire meta, prêmio ou bônus por entrega. A lei proíbe, porque faz o motoboy correr.";
  return null;
}

/** Nunca aparecem no que uma pessoa lê ("jornada" só no contrato, para dizer que não é) */
export const BANNED_WORDS: readonly string[] = [
  "verificado", "aprovado pelo Vitraa", "de confiança", "garantido", "sem risco", "sem vínculo", "sem antecedentes", "nosso motoboy", "turno", "escala", "jornada",
];

/** Quais palavras proibidas o texto usa, também sem acento, no feminino e no plural. Para os testes de texto */
export function bannedIn(text: string): string[] {
  const t = fold(text);
  return BANNED_WORDS.filter((w) => {
    const stem = fold(w).replace(/\b(verificad|aprovad|garantid|noss)o\b/, "$1[oa]s?");
    return new RegExp(`\\b${stem}s?\\b`).test(t);
  });
}

/* ---------- situação do cadastro ---------- */

export const sentence = (s: string) => {
  const t = s.trim();
  return !t || /[.!?]$/.test(t) ? t : `${t}.`;
};

/**
 * Prazo da resposta do cadastro, igual em toda parte. Os documentos podem ter até um dia quando ele é enviado e são
 * apagados com 4: mais que 3 dias seria prometer responder sem ter o que olhar.
 */
export const ANSWER_DAYS = 3;
export const ANSWER_BY = `em até ${ANSWER_DAYS} dias`;
/** O que o selo "Documentos conferidos em" quer dizer, para a loja e para o motoboy. O rosto ninguém compara */
export const SEAL_TEXT = "Conferência automática: CPF, nome e nascimento iguais aos da CNH, validade, categoria A, EAR e selfie com código.";
/** quem caiu na fila do Vitraa não passou pelo sistema automático: o selo não pode dizer só "automática" */
export const PERSON_TEXT = "Quando há dúvida, quem confere é uma pessoa do Vitraa.";
export const DOOR_TEXT = "O rosto e a CNH original você confere na porta.";
/** autenticidade da CNH: conselho do primeiro dia, nunca obrigatório */
export const VIO_WHY = "É grátis, do governo, e mostra se a CNH é autêntica. A conferência automática não vê isso.";
/** enquanto a conferência é automática (auto-check/); quando precisa de uma pessoa, vale ANSWER_BY */
export const CHECKING_NOW = "Estamos conferindo. Costuma levar poucos minutos.";

/** Os pedidos de correção que ainda valem: o arquivo que ele já mandou de novo sai da lista. O verso é opcional quando a CNH também foi pedida */
export const openAsks = (asks: FixAsk[], sent: CourierFileKind[]): FixAsk[] =>
  asks.filter((a) => !a.files.length || a.files.some((k) => !sent.includes(k) && !(k === "CNH_BACK" && a.files.includes("CNH"))));

/**
 * O que a pessoa lê sobre o próprio cadastro, e se ela pode aceitar trabalho agora.
 * Pausa com data acaba sozinha nessa hora (nenhuma rotina precisa rodar); sem data, só o dono encerra.
 * `citySlug` decide o relógio da CNH; sem ele, vale o de Rinópolis.
 */
export function courierView(
  p: { status: CourierStatus; statusReason: string; statusUntil: Date | null; cnhExpires: Date | null; checkedAt: Date | null; citySlug?: string },
  now: Date,
): { key: string; title: string; text: string; canAccept: boolean } {
  const tz = p.citySlug ? storeZone(servedCityBySlug(p.citySlug)?.uf) : DEFAULT_ZONE;
  const day = (d: Date) => dayText(localDayKey(d, tz));
  const why = sentence(p.statusReason);
  const no = (key: string, title: string, text: string) => ({ key, title, text, canAccept: false });
  const status = p.status === "PAUSED" && p.statusUntil && p.statusUntil <= now ? "APPROVED" : p.status;
  switch (status) {
    case "DRAFT":
      return no(status, "Rascunho", "Falta terminar seu cadastro. Continue de onde parou.");
    case "PENDING":
      return no(status, "Em conferência", `Uma pessoa do Vitraa vai conferir. A resposta sai ${ANSWER_BY}.`);
    case "FIX":
      return no(status, "Falta corrigir", why || "Falta corrigir uma parte do cadastro. Abra e mande de novo.");
    case "REJECTED":
      return no(status, "Não aprovado", `Não deu para aprovar agora. ${why ? `Motivo: ${why} ` : ""}Peça nova análise em até 15 dias.`);
    case "PAUSED": {
      // sem data: a pausa automática acaba em 72 h, mas o prazo para se defender é outro e fica no caso (ownCases)
      const kind = p.statusReason.trim().replace(/[.!?]+$/, "");
      return no(status, "Pausado", `Recebemos um relato grave${kind ? `: ${kind}` : ""}. Isso não é decisão final. Conte o seu lado.`);
    }
    case "REMOVED":
      return no(status, "Fora da rede", `Seu cadastro saiu da rede. ${why ? `Motivo: ${why} ` : ""}Se não concorda, toque em Contestar e conte o seu lado.`);
    case "APPROVED":
      if (!cnhValidOn(p.cnhExpires, now, tz)) return no("CNH_EXPIRED", "CNH vencida", "Sua CNH venceu. Mande a nova para voltar.");
      return { key: status, title: "Na rede", text: p.checkedAt ? `Pronto. Documentos conferidos em ${day(p.checkedAt)}.` : "Pronto. Você está na rede.", canAccept: true };
  }
}

/* ---------- aviso de emprego ---------- */

const NOTICE_DAYS = 8;
const NOTICE_WINDOW = 30;

/**
 * 8 dias combinados pela mesma dupla em quaisquer 30 seguidos, contando os marcados para a frente. O que já
 * passou há mais de 30 dias não conta. É aviso, não limite da lei. null = nada a avisar
 */
export function employmentNotice(starts: Date[], now: Date, tz: StoreZone = DEFAULT_ZONE): string | null {
  const index = (d: Date) => Date.parse(localDayKey(d, tz)) / DAY_MS;
  const today = index(now);
  const days = [...new Set(starts.map(index))].filter((d) => d > today - NOTICE_WINDOW).sort((a, b) => a - b);
  const most = Math.max(0, ...days.map((first) => days.filter((d) => d >= first && d < first + NOTICE_WINDOW).length));
  if (most < NOTICE_DAYS) return null;
  return `Vocês combinaram ${most} dias no último mês. Trabalho frequente, com horário fixo e ordens, pode ser emprego, mesmo com contrato. Fale com seu contador sobre registro.`;
}
