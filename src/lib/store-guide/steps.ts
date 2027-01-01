import { sectionHref } from "@/lib/store-sections";
import type { MonthWays } from "@/lib/trade-fill";
import type { GuideItem, GuideLead, GuidePlan, GuideStep, GuideStepId } from "./types";

/** Para onde cada passo leva: o texto do botão, o endereço, o nome do ícone (lucide) e o motivo quando a sugestão não diz um */
export type StepInfo = { label: string; href: string; icon?: string; why: string };

export const STEP_INFO: Record<GuideStepId, StepInfo> = {
  works: { label: "Mostrar um trabalho", href: "/painel/trabalhos/novo", icon: "Images", why: "Quem vê fotos do que você já fez pede com mais confiança." },
  agenda: { label: "Abrir a agenda", href: "/painel/agenda", icon: "CalendarClock", why: "O cliente escolhe um horário livre sem precisar perguntar." },
  course: { label: "Cadastrar curso ou aula", href: "/painel/produtos/novo", icon: "GraduationCap", why: "Escolha “Por mês (curso)” para cobrar mensalidade e receber matrícula." },
  vehicles: { label: "Mostrar veículos", href: "/painel/veiculos", icon: "Car", why: "Cada veículo tem página com fotos, ficha e contato para negociar." },
  "read-menu": { label: "Ler minha lista", href: "/painel/produtos/foto", icon: "ScanText", why: "Mande a foto ou o link da sua lista e os itens entram de uma vez." },
  "on-request": { label: "Vender sob consulta", href: sectionHref("tipo"), icon: "MessageCircleQuestion", why: "Com muitos produtos, o cliente pergunta o que quer e você responde." },
  delivery: { label: "Arrumar a entrega", href: sectionHref("entrega"), icon: "Bike", why: "Diga onde entrega e quanto cobra, para o cliente já saber." },
  hours: { label: "Arrumar os horários", href: sectionHref("horarios"), icon: "Clock", why: "Assim o cliente sabe em que dias e horas você atende." },
  addons: { label: "Criar adicionais", href: "/painel/produtos/adicionais", icon: "CirclePlus", why: "O cliente escolhe os extras e o valor já soma no pedido." },
  deals: { label: "Criar uma promoção", href: "/painel/promocoes", icon: "BadgePercent", why: "A promoção aparece na sua página com o preço de antes e o de agora." },
};

export type StepsContext = {
  /** a leitura de foto do cardápio está ligada (productPhotoEnabled) */
  photoReading: boolean;
  /** a loja já vende veículos (GuideStore.sellsVehicles) */
  vehicles: boolean;
  /** a loja já atende como serviço (GuideStore.service) */
  service: boolean;
  /** já trabalha com produtos sob consulta */
  onRequest?: boolean;
  /** os jeitos por mês do cadastro desta loja (monthWays), quando ela já atende como serviço */
  month?: MonthWays;
  /** atende saúde: a tela avisa para não escrever dados de pacientes, e não guarda o que fala deles */
  discreet?: boolean;
  /** tem a área de pacientes */
  clients?: boolean;
  /** o cliente já marca horário aqui: não é dica abrir a agenda */
  agendaOn?: boolean;
  /** a categoria da loja (o slug): em loja de produtos, os exemplos e as dúvidas são os dela */
  shop?: string;
};
export type ShownStep = GuideStep & StepInfo;

/** Os passos que servem para esta loja, prontos para virar botão */
export function stepsFor(plan: Pick<GuidePlan, "steps" | "lead" | "asService">, { photoReading, vehicles, service, onRequest = false, month, agendaOn = false }: StepsContext): ShownStep[] {
  const serves = service || plan.asService !== null;
  const fits: Partial<Record<GuideStepId, boolean>> = {
    // sem a leitura, a tela só mandaria de volta para os produtos
    "read-menu": photoReading,
    // agenda e mensalidade são de quem presta serviço
    agenda: serves && !agendaOn,
    // quem não tem “Por mês (curso)” no cadastro abriria uma tela sem ele
    course: serves && (!service || month?.course !== false),
    vehicles: vehicles || plan.lead === "vehicles",
    "on-request": !onRequest,
  };
  return plan.steps.filter((s) => fits[s.id] ?? true).map((s) => ({ ...STEP_INFO[s.id], id: s.id, why: s.why || STEP_INFO[s.id].why }));
}

/** O conselho de cada caminho, quando a IA não deu um que sirva e nas regras locais */
export const LEAD_ADVICE: Record<GuideLead, string> = {
  items: "Confira cada item, complete o preço que falta e coloque na loja. Depois você pode mudar o que quiser.",
  works: "Mostre fotos do que você já fez e deixe o cliente pedir orçamento. Quem vê o trabalho pronto pede com mais confiança.",
  course: "Cadastre como curso, com o valor por mês. O aluno pede a matrícula por ali e você acompanha a turma.",
  vehicles: "Cadastre cada veículo com fotos e ficha. O cliente vê os detalhes e chama você para negociar.",
  "on-request": "Com muitos produtos, não precisa cadastrar um por um. O cliente pergunta o que quer e você responde.",
};
/** quem mostra trabalhos mas já disse o preço: o conselho não manda deixar por orçamento */
export const PRICED_WORKS_ADVICE = "Mostre fotos do que você já fez, junto com o preço que você já disse. Quem vê o trabalho pronto pede com mais confiança.";

/** Falta escrever o preço de algum item? Quem já está na loja e o campo que pode ficar em branco não contam */
export const priceMissing = (items: readonly Pick<GuideItem, "exists" | "asks">[]) => items.some((i) => !i.exists && i.asks.some((a) => a.required && a.kind === "money" && a.value == null));
export const itemsLead = (items: readonly Pick<GuideItem, "exists" | "asks">[]) => (priceMissing(items) ? LEAD_ADVICE.items : LEAD_ADVICE.items.replace(", complete o preço que falta", ""));
