import { z } from "zod";

/**
 * O que mora cifrado na ficha do paciente, na avaliação, no plano e no relatório. Puro.
 * Medidas em inteiros: gramas e milímetros. Os cálculos (IMC, % de gordura) não são guardados: saem daqui na leitura.
 */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max: number) => z.string().trim().max(max).default("");
const mm = z.number().int().min(10).max(4000).nullable().default(null);

export const clientDataSchema = z.object({
  v: z.literal(1).default(1),
  birth: day.nullable().default(null),
  sex: z.enum(["F", "M"]).nullable().default(null),
  goal: text(200),
  pregnant: z.boolean().default(false),
  guardian: z.object({ name: text(80), phone: text(20) }).nullable().default(null),
  about: z
    .object({ allergies: text(500), conditions: text(500), medicines: text(500), avoids: text(500), routine: text(1000), note: text(2000) })
    .default({ allergies: "", conditions: "", medicines: "", avoids: "", routine: "", note: "" }),
  /** nasceu sozinha deste pedido (auto-link.ts; true: de um que não ficou anotado). Salvar pela tela tira a marca */
  auto: z.union([z.literal(true), z.string().max(64)]).optional(),
  /** pedidos de que ela disse "Não é esta pessoa": nenhum se liga sozinho de novo */
  notOrders: z.array(z.string().max(64)).optional(),
  /** o telefone veio da ligação com este pedido: desligar tira. Trocar o número pela tela tira a marca */
  phoneFrom: z.string().max(64).optional(),
});
export type ClientData = z.infer<typeof clientDataSchema>;
/** Nasceu de um pedido e ninguém pôs nada nela ainda */
export const untouched = ({ auto, ...c }: ClientData): boolean => Boolean(auto) && JSON.stringify(c) === JSON.stringify(clientDataSchema.parse({}));

/** O que o paciente respondeu pelo link, inteiro. `held`: guardado à parte, sem entrar na ficha, até a profissional decidir */
export const intakeDataSchema = z.object({
  v: z.literal(1).default(1),
  birth: day,
  sex: z.enum(["F", "M"]).nullable().default(null),
  goal: text(200),
  /** menor de idade: quem respondeu por ele */
  guardian: text(80),
  about: z.object({ allergies: text(500), conditions: text(500), medicines: text(500), avoids: text(500), routine: text(1000) }),
  /** o texto que a pessoa marcou e quando */
  consent: z.object({ at: z.string(), text: z.string() }),
  held: z.literal(true).optional(),
  /** vieram de um pedido que a agenda ainda não sabe de quem é: só esperam nesta ficha, sem aparecer nela, até a consulta ser ligada a uma (moveAnswers) */
  loose: z.literal(true).optional(),
});
export type IntakeData = z.infer<typeof intakeDataSchema>;

/** Dobras em milímetros com uma casa (12,5 mm = 125); `sex` é o do dia, que diz quais pontos foram medidos. Pollock 3: mulher tríceps, supra-ilíaca e coxa; homem peitoral, abdome e coxa */
const folds = z.object({ a: z.number().int().min(10).max(1200), b: z.number().int().min(10).max(1200), c: z.number().int().min(10).max(1200) });
export const FAT_METHODS = ["BIO", "JP3"] as const;

const assessmentCore = z.object({
  weightG: z.number().int().min(1000).max(500_000),
  heightMm: z.number().int().min(300).max(2600),
  waistMm: mm,
  hipMm: mm,
  armMm: mm,
  abdomenMm: mm,
  thighMm: mm,
  calfMm: mm,
  /** BIO: o que o aparelho mostrou (pct10 = 253 para 25,3%). JP3: as três dobras; o % é calculado na leitura */
  fat: z
    .discriminatedUnion("method", [z.object({ method: z.literal("BIO"), pct10: z.number().int().min(20).max(750) }), z.object({ method: z.literal("JP3"), folds, sex: z.enum(["F", "M"]).nullable().default(null) })])
    .nullable()
    .default(null),
  conduct: text(4000),
  /** gestante no dia. O servidor preenche com o que está na ficha: mudar a ficha depois não muda a avaliação */
  pregnant: z.boolean().nullable().default(null),
});
const planCore = z.object({
  meals: z.array(z.object({ time: z.string().max(5).default(""), name: z.string().trim().min(1).max(60), text: text(1500), swap: text(1000) })).max(12),
  notes: text(3000),
});
/** corrigir guarda a versão anterior, com a hora; anulada continua guardada, mas sai das contas e do relatório */
const kept = <T extends z.ZodTypeAny>(core: T) => ({
  v: z.literal(1).default(1),
  history: z.array(z.object({ at: z.string(), day: day.optional(), was: core })).default([]),
  voidedAt: z.string().nullable().default(null),
  /** o retorno que este registro marcou e o que havia antes: anular devolve */
  back: z.object({ was: day.nullable(), set: day.nullable() }).nullable().default(null),
  /** a consulta da agenda que este registro concluiu e como ela estava: anular devolve */
  visit: z.object({ id: z.string(), was: z.enum(["BOOKED", "MISSED"]), slot: z.string() }).optional(),
});

export const assessmentSchema = assessmentCore.extend(kept(assessmentCore));
export const planSchema = planCore.extend(kept(planCore));
export type AssessmentInput = z.input<typeof assessmentCore>;
export type PlanInput = z.input<typeof planCore>;
export type Assessment = z.infer<typeof assessmentSchema>;
export type Plan = z.infer<typeof planSchema>;
export { assessmentCore, planCore };

export type RecordKind = "NUTRI" | "PLAN";
export type RecordOf<K extends RecordKind> = { id: string; clientId: string; day: string; createdAt: Date; updatedAt: Date; kind: K; data: K extends "NUTRI" ? Assessment : Plan };

/** Uma linha da lista de pacientes: nada que precise abrir a cifra */
export type ClientRow = { id: string; name: string; phone: string; returnOn: string | null; lastSeenOn: string | null; /** último dia em que foi chamado para voltar */ calledOn?: string | null; archived: boolean };
/** broken: a cifra não abriu (outro segredo). A tela avisa e não deixa gravar por cima */
export type ClientFull = ClientRow & { data: ClientData; broken: boolean; createdAt: Date };

/** Teto técnico por loja: a lista e o "baixar tudo" cabem numa resposta */
export const MAX_CLIENTS = 2000;
export const MAX_RECORDS = 500;
/** Correções de um mesmo registro: cada uma guarda a versão de antes inteira */
export const MAX_FIXES = 50;
