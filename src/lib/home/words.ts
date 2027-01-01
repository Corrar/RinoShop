/**
 * O Início na palavra de cada profissão: quem vem, o que fotografar, o que fica marcado e os atalhos.
 * Só dados, sem servidor. Campo que falta = a palavra comum. Quem usa: lib/home-kit.ts e os blocos do Início.
 */
import type { HomeShortcut } from "@/lib/home-kit";
import type { PackId } from "@/lib/trade-packs";

export type ProWords = {
  /** "Você trabalha com ___?" */
  area: string;
  /** quem vem hoje, no singular e no plural */
  who?: readonly [one: string, many: string];
  /** "Mostre ___": sem isto, a profissão não tem trabalho para mostrar em foto, ou o conselho dela não deixa */
  photo?: string;
  /** título dos trabalhos marcados, em quem vive de orçamento */
  jobs?: string;
  /** na ordem de uso: valem os seis primeiros que a loja pode abrir */
  shortcuts?: readonly HomeShortcut[];
};

/** cadeira e maca: quem volta todo mês */
const CHAIR: readonly HomeShortcut[] = ["customers", "services", "works", "hours", "loyalty", "share", "coupons"];
const PET: readonly HomeShortcut[] = ["customers", "services", "hours", "loyalty", "works", "share", "coupons"];
const COACH: readonly HomeShortcut[] = ["customers", "services", "hours", "share", "coupons", "loyalty"];
/** obra e instalação: o trabalho pronto traz o próximo */
const BUILD: readonly HomeShortcut[] = ["quotes", "customers", "works", "services", "share", "hours", "coupons"];
/** oficina e conserto */
const FIX: readonly HomeShortcut[] = ["quotes", "customers", "services", "hours", "works", "share", "coupons"];
/** festa, foto e projeto: escolhem pelo que veem */
const SHOW: readonly HomeShortcut[] = ["quotes", "works", "customers", "services", "share", "hours", "ads"];
/** casa do cliente, toda semana ou todo mês */
const ROUND: readonly HomeShortcut[] = ["quotes", "customers", "services", "hours", "share", "coupons", "works"];
/** papel e prazo: sem foto para mostrar */
const DESK: readonly HomeShortcut[] = ["quotes", "customers", "services", "hours", "share", "team", "coupons"];

const PATIENT = ["Paciente", "Pacientes"] as const;
const PETS = ["Pet", "Pets"] as const;
const PUPIL = ["Aluno", "Alunos"] as const;
const CAR = ["Carro", "Carros"] as const;
const FIXED = "um conserto que você fez";

export const PRO_WORDS: Record<PackId, ProWords> = {
  nutri: { area: "nutrição", who: PATIENT },
  psico: { area: "psicologia", who: PATIENT },
  fisio: { area: "fisioterapia", who: PATIENT },
  dentist: { area: "odontologia", who: PATIENT },
  fono: { area: "fonoaudiologia", who: PATIENT },
  ocupacional: { area: "terapia ocupacional", who: PATIENT },
  podologia: { area: "podologia", who: PATIENT },
  veterinaria: { area: "veterinária", who: PETS },
  "banho-tosa": { area: "banho e tosa", who: PETS, photo: "um pet que você arrumou", shortcuts: PET },
  adestrador: { area: "adestramento", who: PETS, shortcuts: PET },
  barbeiro: { area: "barbearia", photo: "um corte que você fez", shortcuts: CHAIR },
  cabelo: { area: "corte e cor de cabelo", photo: "um cabelo que você fez", shortcuts: CHAIR },
  unhas: { area: "unhas", photo: "uma unha que você fez", shortcuts: CHAIR },
  cilios: { area: "cílios e sobrancelhas", photo: "um olhar que você fez", shortcuts: CHAIR },
  sobrancelhas: { area: "sobrancelhas", photo: "uma sobrancelha que você fez", shortcuts: CHAIR },
  // pele e corpo: foto de resultado não é conselho que o app dá
  estetica: { area: "estética", shortcuts: CHAIR },
  maquiagem: { area: "maquiagem", photo: "uma maquiagem que você fez", shortcuts: CHAIR },
  depilacao: { area: "depilação", shortcuts: CHAIR },
  massagem: { area: "massagem", shortcuts: CHAIR },
  tatuagem: { area: "tatuagem", photo: "uma tatuagem que você fez", jobs: "Tatuagens marcadas", shortcuts: SHOW },
  personal: { area: "treino personalizado", who: PUPIL, shortcuts: COACH },
  aulas: { area: "aulas particulares", who: PUPIL, shortcuts: COACH },
  idiomas: { area: "aulas de idiomas", who: PUPIL, shortcuts: COACH },
  eletricista: { area: "instalação elétrica", photo: "um quadro que você montou", shortcuts: BUILD },
  encanador: { area: "encanamento", photo: "um banheiro que você fez", shortcuts: BUILD },
  "ar-condicionado": { area: "ar-condicionado", photo: "uma instalação pronta", shortcuts: BUILD },
  pintor: { area: "pintura", photo: "uma parede que você pintou", shortcuts: BUILD },
  pedreiro: { area: "obras e reformas", photo: "uma obra que você fez", jobs: "Obras marcadas", shortcuts: BUILD },
  marceneiro: { area: "marcenaria", photo: "um móvel que você fez", shortcuts: BUILD },
  serralheiro: { area: "serralheria", photo: "um portão que você fez", shortcuts: BUILD },
  jardineiro: { area: "jardinagem", photo: "um jardim que você cuidou", shortcuts: ROUND },
  piscineiro: { area: "limpeza de piscinas", photo: "uma piscina que você cuidou", shortcuts: ROUND },
  diarista: { area: "limpeza de casas", jobs: "Limpezas marcadas", shortcuts: ROUND },
  cuidadora: { area: "cuidado de pessoas", shortcuts: ROUND },
  costureira: { area: "costura", photo: "uma peça que você fez", shortcuts: BUILD },
  montador: { area: "montagem de móveis", photo: "um móvel que você montou", jobs: "Montagens marcadas", shortcuts: BUILD },
  dedetizacao: { area: "dedetização", shortcuts: ROUND },
  chaveiro: { area: "serviço de chaveiro", shortcuts: ROUND },
  frete: { area: "fretes", jobs: "Fretes marcados", shortcuts: ROUND },
  "lava-jato": { area: "lavagem de carros", who: CAR, photo: "um carro que você lavou", shortcuts: PET },
  mecanico: { area: "mecânica", who: CAR, photo: FIXED, jobs: "Serviços marcados", shortcuts: FIX },
  borracharia: { area: "borracharia", who: CAR, jobs: "Serviços marcados", shortcuts: FIX },
  "assistencia-tecnica": { area: "assistência técnica", photo: FIXED, jobs: "Consertos marcados", shortcuts: FIX },
  eletrodomesticos: { area: "conserto de eletrodomésticos", photo: FIXED, jobs: "Consertos marcados", shortcuts: FIX },
  fotografo: { area: "fotografia", photo: "sua melhor foto", jobs: "Ensaios marcados", shortcuts: SHOW },
  som: { area: "som para festas", photo: "uma festa que você animou", jobs: "Festas marcadas", shortcuts: SHOW },
  "decoracao-festa": { area: "decoração de festas", photo: "uma festa que você montou", jobs: "Festas marcadas", shortcuts: SHOW },
  cerimonial: { area: "cerimonial de eventos", photo: "um evento que você fez", jobs: "Eventos marcados", shortcuts: SHOW },
  projeto: { area: "arquitetura ou engenharia", photo: "um projeto seu", jobs: "Visitas marcadas", shortcuts: SHOW },
  design: { area: "design e redes sociais", photo: "uma arte que você fez", shortcuts: SHOW },
  contador: { area: "contabilidade", jobs: "Atendimentos marcados", shortcuts: DESK },
  advogado: { area: "advocacia", jobs: "Atendimentos marcados" },
  despachante: { area: "documentos de veículos", jobs: "Atendimentos marcados", shortcuts: DESK },
  corretor: { area: "venda e aluguel de imóveis", jobs: "Visitas marcadas", shortcuts: SHOW },
};

export const wordsOf = (pack: { id: PackId } | null): ProWords | null => (pack ? PRO_WORDS[pack.id] : null);

/** Cozinha sem impressora na bancada: o cartão fidelidade traz mais gente de volta */
export const KITCHEN_SHORTCUTS: Record<string, readonly HomeShortcut[]> = {
  "acai-e-doces": ["hours", "delivery", "addons", "deal", "loyalty", "share"],
  pizzarias: ["hours", "delivery", "addons", "deal", "printer", "share"],
};
