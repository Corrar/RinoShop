/**
 * Ramos de serviço: cada um traz serviços sugeridos, opções prontas e perguntas
 * típicas, para o prestador montar o catálogo sem adaptar um formulário de loja.
 * Puro (sem servidor): usado no painel, no cadastro e nos testes.
 */
import type { ServiceQuestion } from "./service-questions";

export type ServiceKind = "beauty" | "auto" | "install" | "health" | "other";

export const SERVICE_KINDS: readonly { id: ServiceKind; label: string; hint: string }[] = [
  { id: "beauty", label: "Beleza e Barbearia", hint: "Cabelo, barba, unhas, sobrancelha, estética" },
  { id: "auto", label: "Lava-jato e Estética automotiva", hint: "Lavagem, polimento, higienização" },
  { id: "install", label: "Instalação e manutenção", hint: "Ar-condicionado, elétrica, hidráulica, reparos" },
  { id: "health", label: "Saúde", hint: "Consultas, exames, fisioterapia, odontologia" },
  { id: "other", label: "Outros serviços", hint: "Fotografia, aulas, costura, fretes e mais" },
];

const IDS = new Set<string>(SERVICE_KINDS.map((k) => k.id));

export function cleanServiceKind(v: unknown): ServiceKind | null {
  return typeof v === "string" && IDS.has(v) ? (v as ServiceKind) : null;
}

export const serviceKindLabel = (k: ServiceKind) => SERVICE_KINDS.find((x) => x.id === k)?.label ?? "Serviços";

/** Ramo provável pela categoria da loja (a loja pode trocar no painel) */
export function defaultServiceKind(categorySlug: string | null | undefined): ServiceKind {
  switch (categorySlug) {
    case "beleza":
      return "beauty";
    case "automotivo":
      return "auto";
    case "saude":
      return "health";
    case "servicos":
      return "install";
    default:
      return "other";
  }
}

export type ServiceSuggestion = {
  name: string;
  section: string;
  /** centavos; QUOTE = 0 */
  price: number;
  priceType: "FIXED" | "FROM" | "QUOTE";
  durationMin: number | null;
};

const SUGGESTIONS: Record<ServiceKind, ServiceSuggestion[]> = {
  beauty: [
    { name: "Corte masculino", section: "Cabelo", price: 3500, priceType: "FIXED", durationMin: 30 },
    { name: "Corte feminino", section: "Cabelo", price: 6000, priceType: "FROM", durationMin: 60 },
    { name: "Barba", section: "Barba", price: 2500, priceType: "FIXED", durationMin: 30 },
    { name: "Escova", section: "Cabelo", price: 4500, priceType: "FROM", durationMin: 45 },
    { name: "Manicure e pedicure", section: "Unhas", price: 5000, priceType: "FIXED", durationMin: 90 },
    { name: "Design de sobrancelha", section: "Sobrancelha", price: 3000, priceType: "FIXED", durationMin: 30 },
  ],
  auto: [
    { name: "Lavagem simples", section: "Lavagem", price: 4000, priceType: "FROM", durationMin: 45 },
    { name: "Lavagem completa", section: "Lavagem", price: 7000, priceType: "FROM", durationMin: 90 },
    { name: "Lavagem de moto", section: "Lavagem", price: 3000, priceType: "FIXED", durationMin: 30 },
    { name: "Higienização interna", section: "Estética", price: 18000, priceType: "FROM", durationMin: 240 },
    { name: "Polimento", section: "Estética", price: 25000, priceType: "FROM", durationMin: 300 },
    { name: "Cristalização de pintura", section: "Estética", price: 0, priceType: "QUOTE", durationMin: null },
  ],
  install: [
    { name: "Instalação de ar-condicionado", section: "Ar-condicionado", price: 35000, priceType: "FROM", durationMin: 180 },
    { name: "Limpeza de ar-condicionado", section: "Ar-condicionado", price: 15000, priceType: "FROM", durationMin: 90 },
    { name: "Visita técnica", section: "Manutenção", price: 8000, priceType: "FIXED", durationMin: 60 },
    { name: "Instalação de chuveiro", section: "Elétrica", price: 8000, priceType: "FIXED", durationMin: 60 },
    { name: "Troca de tomada ou interruptor", section: "Elétrica", price: 4000, priceType: "FROM", durationMin: 30 },
    { name: "Conserto de vazamento", section: "Hidráulica", price: 0, priceType: "QUOTE", durationMin: null },
  ],
  health: [
    { name: "Consulta", section: "Consultas", price: 15000, priceType: "FIXED", durationMin: 45 },
    { name: "Retorno", section: "Consultas", price: 8000, priceType: "FIXED", durationMin: 30 },
    { name: "Sessão de fisioterapia", section: "Sessões", price: 9000, priceType: "FIXED", durationMin: 60 },
    { name: "Avaliação", section: "Consultas", price: 0, priceType: "QUOTE", durationMin: 30 },
  ],
  other: [
    { name: "Visita ou orçamento", section: "Serviços", price: 0, priceType: "QUOTE", durationMin: 60 },
    { name: "Serviço por hora", section: "Serviços", price: 6000, priceType: "FROM", durationMin: 60 },
  ],
};

export const serviceSuggestions = (k: ServiceKind): ServiceSuggestion[] => SUGGESTIONS[k];

export type OptionPreset = { label: string; min: number; max: number; choices: string[] };

const OPTION_PRESETS: Record<ServiceKind, OptionPreset[]> = {
  beauty: [
    { label: "Comprimento do cabelo", min: 1, max: 1, choices: ["Curto", "Médio", "Longo"] },
    { label: "Adicionais", min: 0, max: 3, choices: ["Hidratação", "Lavagem", "Sobrancelha"] },
  ],
  auto: [
    { label: "Porte do veículo", min: 1, max: 1, choices: ["P", "M", "G", "SUV ou caminhonete"] },
    { label: "Adicionais", min: 0, max: 3, choices: ["Cera", "Pretinho nos pneus", "Aspiração"] },
  ],
  install: [
    { label: "Potência", min: 1, max: 1, choices: ["9.000 BTUs", "12.000 BTUs", "18.000 BTUs", "24.000 BTUs"] },
    { label: "Altura do serviço", min: 0, max: 1, choices: ["Térreo", "Acima do térreo"] },
  ],
  health: [{ label: "Atendimento", min: 1, max: 1, choices: ["Particular", "Convênio"] }],
  other: [],
};

export const optionPresets = (k: ServiceKind): OptionPreset[] => OPTION_PRESETS[k];

const QUESTION_PRESETS: Record<ServiceKind, Omit<ServiceQuestion, "id">[]> = {
  beauty: [{ label: "Tem alguma alergia a produtos?", kind: "text", required: false }],
  auto: [
    { label: "Modelo do carro", kind: "text", required: true },
    { label: "O carro está muito sujo?", kind: "yesno", required: false },
  ],
  install: [
    { label: "Já tem o suporte instalado?", kind: "yesno", required: false },
    { label: "Qual o problema?", kind: "text", required: false },
  ],
  health: [
    { label: "É primeira consulta?", kind: "yesno", required: false },
    { label: "Convênio (se tiver)", kind: "text", required: false },
  ],
  other: [{ label: "Conte o que você precisa", kind: "text", required: false }],
};

export const questionPresets = (k: ServiceKind): Omit<ServiceQuestion, "id">[] => QUESTION_PRESETS[k];
