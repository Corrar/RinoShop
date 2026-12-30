import { firstName } from "@/lib/first-name";
import { ageOn } from "@/lib/nutrition/calc";
import type { ClientData, IntakeData } from "./types";

/** "Pedir para preencher": perguntas, textos e a mescla. Sem zod, para a página do paciente ficar leve. Puro */

/** `yes`: "Não" responde com um toque, "Sim" abre o espaço para escrever. `askOf`: a pergunta feita ao responsável */
export const INTAKE_QUESTIONS = [
  { key: "allergies", ask: "Tem alergia ou intolerância?", hint: "Leite, glúten, camarão…", yes: true, max: 500 },
  { key: "conditions", ask: "Tem alguma doença?", hint: "Diabetes, pressão alta…", yes: true, max: 500 },
  { key: "medicines", ask: "Toma remédio ou suplemento?", hint: "O nome de cada um", yes: true, max: 500 },
  { key: "avoids", ask: "Tem comida que você não come?", askOf: "Tem comida que não come?", hint: "Peixe, carne, jiló…", yes: true, max: 500 },
  { key: "routine", ask: "Como é a sua rotina?", askOf: "Como é a rotina?", hint: "Trabalho, sono, exercício", yes: false, max: 1000 },
] as const satisfies readonly { key: Exclude<keyof ClientData["about"], "note">; ask: string; askOf?: string; hint: string; yes: boolean; max: number }[];

export const isMinor = (birth: string | null, today: string): boolean => {
  const age = ageOn(birth, today);
  return age !== null && age < 18;
};

/** O texto que a pessoa marca, guardado junto com as respostas */
export const consentText = (minor: boolean) =>
  minor ? "Sou responsável por esta pessoa e autorizo guardar estes dados de saúde para o atendimento dela." : "Eu autorizo guardar estes dados de saúde para o meu atendimento.";

/** O primeiro nome de quem não responde por si: menor de idade, ou quem só tem o número do responsável. "" quando não dá para dizer o nome; null = a própria pessoa responde */
export const careOf = (c: { name: string; phone: string }, data: ClientData, today: string): string | null =>
  isMinor(data.birth, today) || (!c.phone && data.guardian?.phone) ? (firstName(c.name) ?? "") : null;

/** "o atendimento de Teo". Só o primeiro nome, e nunca do que se trata */
export const careText = (of: string) => `o atendimento de ${of || "quem está com você"}`;

/** Nada além disto vai para o WhatsApp. `of`: quem recebe é o responsável por esta pessoa (careOf) */
export function intakeMessage(name: string, url: string, of: string | null = null): string {
  const first = firstName(name);
  return `Olá${first ? `, ${first}` : ""}! Para adiantar ${of === null ? "seu atendimento" : careText(of)}, preencha por aqui: ${url}`;
}

/** Nascimento ou sexo que não é o da ficha: pode ser outra pessoa, e nada entra sozinho */
export const otherPerson = (c: ClientData, a: IntakeData): "birth" | "sex" | null => (c.birth && c.birth !== a.birth ? "birth" : c.sex && a.sex && c.sex !== a.sex ? "sex" : null);

/** Falta o que muda as contas ou o cuidado: aí vale pedir para a pessoa preencher */
export const missingData = (c: ClientData): boolean => !c.birth || !c.sex || INTAKE_QUESTIONS.every((q) => !c.about[q.key]);

/** As respostas entram só no que está vazio: o que a profissional escreveu fica */
export function mergeAnswers(c: ClientData, a: IntakeData, today: string): ClientData {
  const birth = c.birth ?? a.birth;
  const about = { ...c.about };
  for (const { key } of INTAKE_QUESTIONS) about[key] ||= a.about[key];
  return {
    ...c,
    birth,
    sex: c.sex ?? a.sex,
    goal: c.goal || a.goal,
    guardian: a.guardian && !c.guardian?.name && isMinor(birth, today) ? { name: a.guardian, phone: c.guardian?.phone ?? "" } : c.guardian,
    about,
  };
}
