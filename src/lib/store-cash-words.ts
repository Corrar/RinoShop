import { makesSweets } from "./client-card";
import { discreetStore } from "./discreet-store";
import { keepsSecret } from "./home-kit";
import type { PanelStore } from "./painel-kit";
import { storeServiceKind, type ServiceKind } from "./service-kinds";
import { packOf, type PackId } from "./trade-packs";
import { storeKindOf } from "./verticals";

/** O que cada profissão costuma anotar no caixa, para preencher com um toque. Puro, sem servidor */
export type CashWords = {
  in: readonly string[];
  out: readonly string[];
  /** quem guarda segredo de quem atende: o lembrete embaixo do campo */
  care: string | null;
};
type Pair = readonly [came: readonly string[], went: readonly string[]];

const PLACE = "Aluguel da sala";
const WORKS: Pair = [["Serviço", "Sinal"], ["Material", "Combustível", "Ferramenta", "Ajudante"]];
const SHOP: Pair = [["Venda no balcão"], ["Reposição", "Embalagem", "Aluguel", "Luz"]];
const KITCHEN: Pair = [["Venda no balcão", "Encomenda por fora"], ["Ingredientes", "Gás", "Embalagem", "Luz"]];
const SWEETS: Pair = [["Encomenda por fora", "Venda no balcão", "Sinal"], ["Ingredientes", "Embalagem", "Gás", "Luz"]];
const FASHION: Pair = [["Venda na loja", "Crediário"], ["Reposição", "Embalagem", "Aluguel", "Luz"]];
const GARAGE: Pair = [["Venda de veículo", "Sinal"], ["Compra de veículo", "Oficina", "Documentos", "Combustível"]];
const CHAIR: Pair = [["Atendimento", "Venda de produto"], ["Produtos", "Aluguel", "Luz"]];
const HEALTH: Pair = [["Consulta", "Retorno"], [PLACE, "Material", "Transporte"]];
const SESSION: Pair = [["Sessão", "Consulta"], [PLACE, "Material", "Transporte"]];
const LESSON: Pair = [["Aula avulsa", "Mensalidade"], ["Material", "Transporte", "Aluguel"]];
const ROUND: Pair = [["Serviço", "Mensalidade"], ["Produtos", "Combustível", "Equipamento"]];
const WORKSHOP: Pair = [["Serviço", "Venda de peça"], ["Peças", "Ferramenta", "Aluguel", "Luz"]];
const PARTY: Pair = [["Festa", "Sinal"], ["Material", "Transporte", "Equipamento", "Ajudante"]];
const DESK: Pair = [["Serviço", "Mensalidade"], ["Programas", "Transporte", "Aluguel", "Internet"]];

const BY_KIND: Record<ServiceKind, Pair> = {
  beauty: CHAIR,
  pet: [["Atendimento", "Venda de produto"], ["Produtos", "Aluguel", "Luz"]],
  auto: WORKSHOP,
  install: WORKS,
  health: HEALTH,
  project: [["Projeto", "Sinal"], ["Transporte", "Impressão", "Programas"]],
  photo: [["Ensaio", "Sinal"], ["Equipamento", "Transporte", "Álbum"]],
  other: [["Serviço", "Sinal"], ["Material", "Transporte", "Aluguel", "Luz"]],
};

const BY_TRADE: Partial<Record<PackId, Pair>> = {
  psico: SESSION,
  fisio: SESSION,
  fono: SESSION,
  ocupacional: SESSION,
  podologia: [["Atendimento", "Venda de produto"], [PLACE, "Material", "Produtos"]],
  veterinaria: [["Consulta", "Vacina"], ["Remédios", "Material", "Aluguel"]],
  "banho-tosa": [["Banho no balcão", "Venda de produto"], ["Xampu", "Produtos", "Água", "Luz"]],
  adestrador: [["Aula avulsa", "Pacote de aulas"], ["Transporte", "Petiscos", "Material"]],
  barbeiro: [["Corte no balcão", "Barba", "Venda de produto"], ["Lâminas", "Produtos", "Aluguel", "Luz"]],
  cabelo: [["Corte no balcão", "Escova", "Venda de produto"], ["Tintas", "Produtos", "Aluguel", "Luz"]],
  unhas: [["Unha no balcão", "Venda de produto"], ["Esmaltes", "Material", "Aluguel", "Luz"]],
  cilios: [["Atendimento", "Manutenção"], ["Fios e cola", "Material", "Aluguel"]],
  sobrancelhas: [["Atendimento", "Venda de produto"], ["Henna", "Material", "Aluguel"]],
  maquiagem: [["Maquiagem", "Sinal"], ["Produtos", "Transporte", "Pincéis"]],
  massagem: [["Sessão", "Pacote"], ["Óleos", "Aluguel", "Transporte"]],
  depilacao: [["Atendimento", "Pacote"], ["Cera", "Material", "Aluguel"]],
  tatuagem: [["Tatuagem", "Sinal"], ["Tintas", "Agulhas", "Material", "Aluguel"]],
  personal: [["Aula avulsa", "Mensalidade"], ["Aluguel do espaço", "Transporte", "Equipamento"]],
  aulas: LESSON,
  idiomas: LESSON,
  pintor: [["Serviço", "Sinal"], ["Tintas", "Material", "Combustível", "Ajudante"]],
  marceneiro: [["Serviço", "Sinal"], ["Madeira", "Ferragens", "Combustível", "Ajudante"]],
  serralheiro: [["Serviço", "Sinal"], ["Ferro", "Material", "Combustível", "Ajudante"]],
  jardineiro: ROUND,
  piscineiro: ROUND,
  dedetizacao: ROUND,
  diarista: [["Diária", "Hora extra"], ["Transporte", "Produtos"]],
  cuidadora: [["Diária", "Mensalidade"], ["Transporte", "Material"]],
  costureira: [["Conserto de roupa", "Sinal"], ["Tecido", "Linhas", "Luz"]],
  "lava-jato": [["Lavagem no balcão", "Mensalidade"], ["Produtos", "Água", "Luz", "Aluguel"]],
  mecanico: WORKSHOP,
  borracharia: [["Conserto", "Venda de pneu"], ["Pneus", "Material", "Luz", "Aluguel"]],
  chaveiro: [["Cópia de chave", "Serviço"], ["Chaves", "Combustível", "Ferramenta"]],
  frete: [["Frete", "Sinal"], ["Combustível", "Pedágio", "Ajudante", "Oficina"]],
  "assistencia-tecnica": [["Conserto", "Venda de peça"], ["Peças", "Ferramenta", "Aluguel", "Luz"]],
  eletrodomesticos: [["Conserto", "Visita"], ["Peças", "Combustível", "Ferramenta"]],
  som: PARTY,
  "decoracao-festa": PARTY,
  cerimonial: [["Evento", "Sinal"], ["Equipe", "Transporte", "Material"]],
  design: [["Arte", "Mensalidade"], ["Programas", "Impressão", "Internet"]],
  contador: DESK,
  despachante: [["Serviço", "Consulta"], ["Taxas", "Transporte", "Aluguel"]],
  advogado: [["Honorários", "Consulta"], ["Custas", "Transporte", "Aluguel"]],
  corretor: [["Comissão", "Aluguel"], ["Combustível", "Anúncios", "Placas"]],
};

type Store = PanelStore & { extraCategory?: { slug: string } | null };

export function cashWords(s: Store): CashWords {
  const about = { ...s, categorySlug: s.category.slug };
  const pack = packOf(about);
  const discreet = discreetStore(s);
  const [came, went] = pairOf(s, pack?.id ?? null, pack?.kind ?? null, discreet);
  const patient = discreet || pack?.id === "podologia";
  return { in: came, out: went, care: patient ? "Não escreva o nome do paciente." : keepsSecret({ discreet, pack }) ? "Não escreva o nome do cliente." : null };
}

function pairOf(s: Store, pack: PackId | null, packKind: ServiceKind | null, discreet: boolean): Pair {
  if (pack) return BY_TRADE[pack] ?? BY_KIND[packKind!];
  if (s.sellsVehicles) return GARAGE;
  const kind = storeKindOf({ categorySlug: s.category.slug, offersServices: s.offersServices });
  if (kind === "food") return makesSweets(s) ? SWEETS : KITCHEN;
  if (kind === "fashion") return FASHION;
  if (discreet) return HEALTH;
  if (kind !== "service") return makesSweets(s) ? SWEETS : SHOP;
  return BY_KIND[storeServiceKind({ ...s, categorySlug: s.category.slug })];
}
