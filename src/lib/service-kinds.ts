/**
 * Ramos de serviço: cada um traz serviços sugeridos, opções prontas e perguntas
 * típicas, para o prestador montar o catálogo sem adaptar um formulário de loja.
 * Puro (sem servidor): usado no painel, no cadastro e nos testes.
 */
import type { ServiceQuestion } from "./service-questions";

export type ServiceKind = "beauty" | "pet" | "auto" | "install" | "health" | "project" | "other";

export const SERVICE_KINDS: readonly { id: ServiceKind; label: string; hint: string }[] = [
  { id: "beauty", label: "Beleza e Barbearia", hint: "Cabelo, barba, unhas, sobrancelha, estética" },
  { id: "pet", label: "Pet: banho e tosa", hint: "Banho, tosa, hidratação, unhas" },
  { id: "auto", label: "Lava-jato e Estética automotiva", hint: "Lavagem, polimento, higienização" },
  { id: "install", label: "Instalação e manutenção", hint: "Ar-condicionado, elétrica, hidráulica, reparos" },
  { id: "health", label: "Saúde", hint: "Consultas, exames, fisioterapia, odontologia" },
  { id: "project", label: "Projetos e consultoria", hint: "Arquitetura, engenharia, interiores, laudos" },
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
    case "pet":
      return "pet";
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
  pet: [
    { name: "Banho", section: "Banho", price: 4000, priceType: "FROM", durationMin: 60 },
    { name: "Banho e tosa", section: "Tosa", price: 7000, priceType: "FROM", durationMin: 90 },
    { name: "Tosa higiênica", section: "Tosa", price: 3000, priceType: "FROM", durationMin: 30 },
    { name: "Hidratação de pelo", section: "Cuidados", price: 2500, priceType: "FIXED", durationMin: 30 },
    { name: "Corte de unhas", section: "Cuidados", price: 1500, priceType: "FIXED", durationMin: 15 },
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
  project: [
    { name: "Projeto arquitetônico", section: "Projetos", price: 0, priceType: "QUOTE", durationMin: null },
    { name: "Projeto de interiores", section: "Projetos", price: 0, priceType: "QUOTE", durationMin: null },
    { name: "Regularização na prefeitura", section: "Documentação", price: 0, priceType: "QUOTE", durationMin: null },
    { name: "Laudo técnico", section: "Documentação", price: 0, priceType: "QUOTE", durationMin: null },
    { name: "Visita técnica", section: "Consultoria", price: 25000, priceType: "FIXED", durationMin: 90 },
  ],
  other: [
    { name: "Visita ou orçamento", section: "Serviços", price: 0, priceType: "QUOTE", durationMin: 60 },
    { name: "Serviço por hora", section: "Serviços", price: 6000, priceType: "FROM", durationMin: 60 },
  ],
};

export const serviceSuggestions = (k: ServiceKind): ServiceSuggestion[] => SUGGESTIONS[k];

/** opção pronta: só o nome, ou nome e minutos a mais na duração */
export type PresetChoice = string | { name: string; minutes?: number };
export type OptionPreset = { label: string; min: number; max: number; choices: PresetChoice[] };

const OPTION_PRESETS: Record<ServiceKind, OptionPreset[]> = {
  beauty: [
    { label: "Comprimento do cabelo", min: 1, max: 1, choices: ["Curto", "Médio", "Longo"] },
    { label: "Adicionais", min: 0, max: 3, choices: ["Hidratação", "Lavagem", "Sobrancelha"] },
  ],
  pet: [
    {
      label: "Porte",
      min: 1,
      max: 1,
      choices: [
        { name: "Pequeno (até 10 kg)" },
        { name: "Médio (10 a 25 kg)", minutes: 15 },
        { name: "Grande (25 a 45 kg)", minutes: 30 },
        { name: "Gigante (mais de 45 kg)", minutes: 45 },
      ],
    },
    { label: "Pelo", min: 1, max: 1, choices: [{ name: "Curto" }, { name: "Longo", minutes: 30 }] },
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
  project: [{ label: "Tipo de imóvel", min: 1, max: 1, choices: ["Casa", "Apartamento", "Comercial", "Rural"] }],
  other: [],
};

export const optionPresets = (k: ServiceKind): OptionPreset[] => OPTION_PRESETS[k];

const QUESTION_PRESETS: Record<ServiceKind, Omit<ServiceQuestion, "id">[]> = {
  beauty: [{ label: "Tem alguma alergia a produtos?", kind: "text", required: false }],
  pet: [
    { label: "Nome e raça do pet", kind: "text", required: true },
    { label: "Vacinas em dia?", kind: "yesno", required: false },
    { label: "Fica agitado ou morde?", kind: "yesno", required: false },
  ],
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
  project: [
    { label: "Tamanho do espaço (m²)", kind: "text", required: false },
    { label: "Bairro e cidade da obra", kind: "text", required: true },
    { label: "Prazo desejado", kind: "choice", required: false, choices: ["Sem pressa", "Até 3 meses", "Até 1 mês"] },
  ],
  other: [{ label: "Conte o que você precisa", kind: "text", required: false }],
};

export const questionPresets = (k: ServiceKind): Omit<ServiceQuestion, "id">[] => QUESTION_PRESETS[k];
