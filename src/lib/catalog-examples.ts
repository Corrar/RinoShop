import { centsToInput } from "./format";
import { serviceSuggestions, type OptionPreset, type ServiceKind } from "./service-kinds";
import type { StoreKind } from "./verticals";

/** Exemplos e atalhos das telas de Produtos: cada loja lê os do seu ramo. Só texto, nada vai para o servidor. */
export type CatalogExamples = {
  /** nome de um produto */
  name: string;
  /** o que escrever na descrição */
  description: string;
  /** o que costuma virar opção */
  options: string;
  /** botões prontos de opção (serviço tem os dele em service-kinds) */
  presets: readonly OptionPreset[];
  combo: string;
  sections: string;
  /** o que só vende em alguns dias ou horários */
  saleHours: string;
  tags: string;
  /** serviço: o que costuma ser perguntado ao cliente */
  questions?: string;
  /** linhas da planilha de exemplo: nome, preço, descrição, seção */
  sheet: readonly (readonly [string, string, string, string])[];
};

const COLOR: OptionPreset = { label: "Cor", min: 1, max: 1, choices: ["Preto", "Branco", "Azul"] };
const SIZE: OptionPreset = { label: "Tamanho", min: 1, max: 1, choices: ["Pequeno", "Médio", "Grande"] };

/** Vale para qualquer ramo: papelaria, mercado, eletrônicos, construção… */
const NEUTRAL: CatalogExamples = {
  name: "Garrafa térmica 1 litro",
  description: "Marca, tamanho, material…",
  options: "Tamanho, cor, modelo, adicionais pagos.",
  presets: [SIZE, COLOR],
  combo: "três produtos vendidos juntos",
  sections: "Novidades, Mais vendidos, Promoções",
  saleHours: "uma promoção de quinta",
  tags: "infantil, presente, 500 ml",
  sheet: [
    ["Garrafa térmica 1 litro", "59,90", "Inox, cor preta", "Novidades"],
    ["Guarda-chuva", "35,00", "", "Mais vendidos"],
  ],
};

const FOOD: CatalogExamples = {
  name: "X-Salada artesanal",
  description: "Ingredientes, tamanho, sabores…",
  options: "Ponto da carne, tamanho, borda, adicionais pagos.",
  presets: [
    { label: "Sabor", min: 1, max: 1, choices: ["Carne", "Queijo", "Frango"] },
    { label: "Ponto da carne", min: 1, max: 1, choices: ["Mal passado", "Ao ponto", "Bem passado"] },
    SIZE,
    { label: "Adicionais", min: 0, max: 3, choices: ["Bacon", "Cheddar", "Ovo"] },
  ],
  combo: "lanche, batata e refrigerante",
  sections: "Lanches, Bebidas, Sobremesas",
  saleHours: "almoço, café da manhã ou promoção de quinta",
  tags: "vegano, sem glúten, 500ml",
  sheet: [
    ["X-Burger", "18,90", "Pão, hambúrguer 120 g e queijo", "Lanches"],
    ["Coca-Cola 2L", "12,00", "", "Bebidas"],
  ],
};

const SWEETS: CatalogExamples = {
  ...FOOD,
  name: "Bolo de brigadeiro",
  description: "Recheio, cobertura, para quantas pessoas…",
  options: "Sabor, tamanho, cobertura, adicionais pagos.",
  presets: [
    { label: "Sabor", min: 1, max: 1, choices: ["Brigadeiro", "Ninho", "Prestígio"] },
    SIZE,
    { label: "Adicionais", min: 0, max: 3, choices: ["Morango", "Leite condensado", "Granola"] },
  ],
  combo: "bolo, docinhos e refrigerante",
  sections: "Bolos, Doces, Açaí",
  saleHours: "uma promoção de quinta",
  tags: "sem lactose, festa, infantil",
  sheet: [
    ["Bolo de pote", "12,00", "Brigadeiro com morango", "Doces"],
    ["Açaí 500 ml", "19,00", "", "Açaí"],
  ],
};

const CLOTHES: CatalogExamples = {
  ...NEUTRAL,
  name: "Camiseta básica de algodão",
  description: "Tecido, medidas, como veste…",
  options: "Tamanho, cor, estampa, embrulho para presente.",
  presets: [{ label: "Tamanho", min: 1, max: 1, choices: ["P", "M", "G", "GG"] }, COLOR],
  // peça com tamanho não entra em combo
  combo: "cinto, carteira e boné",
  sections: "Camisetas, Calças, Vestidos",
  tags: "algodão, infantil, verão",
  sheet: [
    ["Camiseta básica", "39,90", "100% algodão, do P ao GG", "Camisetas"],
    ["Calça jeans", "119,90", "", "Calças"],
  ],
};

/** Ramos com exemplo próprio, pela categoria da loja; os outros usam o neutro */
const BY_CATEGORY = new Map<string, CatalogExamples>([
  [
    "calcados",
    {
      ...NEUTRAL,
      name: "Tênis de caminhada",
      description: "Material, numeração, cores…",
      options: "Número, cor, embrulho para presente.",
      presets: [{ label: "Tamanho", min: 1, max: 1, choices: ["34", "35", "36", "37", "38", "39", "40", "41", "42"] }, COLOR],
      combo: "meias, cadarço e graxa",
      sections: "Tênis, Sandálias, Chinelos",
      tags: "couro, infantil, esportivo",
      sheet: [
        ["Tênis de caminhada", "159,90", "Do 34 ao 42", "Tênis"],
        ["Chinelo de borracha", "29,90", "", "Chinelos"],
      ],
    },
  ],
  [
    "farmacias",
    {
      ...NEUTRAL,
      name: "Protetor solar FPS 50",
      description: "Marca, quantidade, para quem é…",
      options: "Tamanho, cor, fragrância.",
      combo: "xampu, condicionador e sabonete",
      sections: "Higiene, Beleza, Infantil",
      tags: "infantil, sem perfume, 200 ml",
      sheet: [
        ["Protetor solar FPS 50", "49,90", "Frasco de 200 ml", "Beleza"],
        ["Escova de dentes macia", "9,90", "", "Higiene"],
      ],
    },
  ],
  [
    "pet",
    {
      ...NEUTRAL,
      name: "Ração para cães adultos 10 kg",
      description: "Marca, peso, porte e idade do pet…",
      options: "Tamanho, sabor, cor.",
      presets: [SIZE, { label: "Sabor", min: 1, max: 1, choices: ["Carne", "Frango", "Peixe"] }, COLOR],
      combo: "ração, petisco e brinquedo",
      sections: "Rações, Petiscos, Acessórios",
      tags: "filhote, castrado, porte pequeno",
      sheet: [
        ["Ração para cães adultos 10 kg", "129,90", "Sabor frango", "Rações"],
        ["Coleira ajustável", "24,90", "", "Acessórios"],
      ],
    },
  ],
  [
    "automotivo",
    {
      ...NEUTRAL,
      name: "Óleo de motor 5W30 1 litro",
      description: "Marca, medida, em quais veículos serve…",
      options: "Medida, cor, lado, adicionais pagos.",
      combo: "óleo, filtro de óleo e aditivo",
      sections: "Óleos, Peças, Acessórios",
      tags: "original, dianteiro, moto",
      sheet: [
        ["Óleo de motor 5W30 1 litro", "42,90", "Sintético", "Óleos"],
        ["Palheta do para-brisa", "39,90", "", "Peças"],
      ],
    },
  ],
]);

/** Ramos de serviço com exemplos próprios; os outros usam os gerais */
const BY_SERVICE: Partial<Record<ServiceKind, Partial<CatalogExamples>>> = {
  photo: {
    description: "Fotos editadas, entregues pelo celular ou impressas, prazo de entrega. Uma coisa por linha.",
    options: "Estúdio ou externo, álbum, fotos impressas.",
    combo: "ensaio, álbum e vídeo curto",
    tags: "infantil, estúdio, ao ar livre",
    questions: "a ocasião, a data ou o lugar da foto",
  },
  health: {
    options: "Particular ou convênio, no consultório ou em casa.",
    combo: "consulta e dois retornos",
    questions: "se é a primeira consulta ou qual é o convênio",
  },
};

function service(kind: ServiceKind): CatalogExamples {
  const all = serviceSuggestions(kind);
  return {
    ...NEUTRAL,
    name: all[0].name,
    description: "O que está incluso, uma coisa por linha.",
    options: "Porte e pelo do pet, porte do veículo, comprimento do cabelo, adicionais pagos.",
    presets: [],
    sections: [...new Set(all.map((s) => s.section))].slice(0, 3).join(", "),
    tags: "infantil, a domicílio, com hora marcada",
    questions: "o modelo do carro ou se já tem o suporte instalado",
    // a planilha pede um preço só: fica de fora o sob orçamento, o por quantidade e o por hora
    sheet: all.filter((s) => s.price > 0 && !s.packs && !s.unit).slice(0, 2).map((s) => [s.name, centsToInput(s.price), "", s.section] as const),
    ...BY_SERVICE[kind],
  };
}

export function catalogExamples(o: { kind: StoreKind; categorySlug?: string | null; serviceKind?: ServiceKind | null }): CatalogExamples {
  if (o.kind === "service") return service(o.serviceKind ?? "other");
  if (o.kind === "food") return o.categorySlug === "acai-e-doces" ? SWEETS : FOOD;
  return BY_CATEGORY.get(o.categorySlug ?? "") ?? (o.kind === "fashion" ? CLOTHES : NEUTRAL);
}

/** Planilha de exemplo pronta para colar em "Importar" */
export const sheetExample = (e: CatalogExamples) => ["Nome\tPreço\tDescrição\tSeção", ...e.sheet.map((r) => r.join("\t"))].join("\n");
