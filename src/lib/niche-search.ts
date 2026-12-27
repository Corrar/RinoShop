/**
 * Pesquisa de ramo no cadastro da empresa ("O que sua loja vende?").
 *
 * 1. Acha as categorias do app pelo nome, pelos sinônimos (keywords do admin) e por
 *    erro de digitação leve ("sorveteira" → Sorveteria → Açaí e Doces).
 * 2. Ramo real que não tem categoria própria ("Bicicletaria", "Floricultura") vira a
 *    sugestão "Outro: Bicicletaria", com o nome bem escrito.
 * 3. O que não está aqui não vira sugestão sozinho: ou é ruído ("asdf", "kkkk"), ou
 *    fica "unknown" e quem chama confere com o agente (rota /api/cadastro/ramo).
 *
 * Roda no navegador (sem servidor): a lista abaixo é a base conhecida.
 */
import { isNoiseSearch } from "./search-noise";
import { saysCopies, saysPhoto } from "./service-kinds";
import { normalize } from "./utils";

export type NicheCategory = { id: string; slug?: string; name: string; keywords?: string };

/** Ramos reais. `slug`: a categoria do app onde ele já cabe; sem slug, vira "Outro". */
type Niche = { name: string; slug?: string; aka?: string[] };

const N = (slug: string | undefined, names: string[]): Niche[] =>
  names.map((n) => {
    const [name, ...aka] = n.split("|");
    return { name, slug, aka };
  });

/** pesquisou "garagem", "seminovos", "concessionária"…: vende veículos */
export const isGarageNiche = (q: string) =>
  /^(carros?|motos?|veiculos?|caminh(ao|oes))( usad[oa]s?| nov[oa]s?|$)|\bgarag(em|ens|ista)|\bsemi ?novos?\b|\bconcession|\b(loja|venda|vendo|revenda)( de)? (carros?|motos?|veiculos?|caminh(ao|oes))\b(?! ?pecas)/.test(normalize(q));

/**
 * pesquisou "lava-jato", "estética automotiva", "polimento"…: presta serviço no carro
 * (Automotivo também tem quem só vende peça ou veículo, então a categoria sozinha não diz)
 */
export const isCarServiceNiche = (q: string) => {
  const t = normalize(q).replace(/-/g, " ");
  if (/\b(loja|produtos?|venda|vendo|revenda|distribuidora)\b/.test(t)) return false;
  return /\blava ?(jato|rapido|car)\b|\blavagem\b.*\b(carros?|motos?|veiculos?|automotiv[ao]|completa|simples)\b|\bestetica (automotiva|de carros?|veicular)\b|\b(car|auto) ?detail|\bdetailing\b|\bpolimento\b|\b(cristalizacao|vitrificacao|enceramento)\b|\bhigienizacao (interna|automotiva|de (bancos?|carros?))\b|\bmartelinho\b|\bcar wash\b|\blavagem a seco\b/.test(t) || typedCarService(t);
};

/** no meio da digitação ("lava", "estetica auto"), plural e erro leve: o mesmo acerto da pesquisa que aparece ao lado */
const typedCarService = (t: string) => {
  // só pelo começo do nome: "carros" e "automotiva" também acertam esses ramos
  if (t.length < 3 || !/^(lav|est|pol)/.test(t)) return false;
  const name = bestNiche(t)?.niche.name;
  return name === "Lava-jato" || name === "Estética automotiva";
};

/** palavras que, na pesquisa, só podem ser foto e vídeo (no nome da loja "newborn" também é roupa de bebê) */
const photoQuery = (t: string) => /^(fotos?|videos?|drones?|newborn( e (gestantes?|familias?))?|ensaios?|books?|(tirar|tiro|fazer|faco) (fotos?|videos?))$/.test(t) || saysPhoto(t);

/** pesquisou "fotografia", "filmagem", "videomaker"…: o ramo de Serviços já entra como Fotografia e vídeo */
export const isPhotoNiche = (q: string): boolean => {
  const t = normalize(q);
  // no meio da digitação ("fotogr") vale o acerto da pesquisa que aparece ao lado
  return photoQuery(t) || (t.length >= 3 && /^(fot|film|vide|newb)/.test(t) && bestNiche(t)?.niche.name === PHOTO_NICHE);
};
const PHOTO_NICHE = "Fotografia";

/** a pesquisa diz foto (true), outro serviço (false) ou nada sobre isso (null) */
function photoVerdict(q: string): boolean | null {
  const t = normalize(q);
  if (isPhotoNiche(t)) return true;
  const slug = t.length >= 3 ? bestNiche(t)?.niche.slug : undefined;
  return slug === "servicos" || (!slug && saysCopies(t)) ? false : null;
}

/** O aviso de foto enquanto a pessoa digita. `base`: o que valia antes desta pesquisa */
export type PhotoTyping = { q: string; hint: boolean; base: boolean };
/** Serviços já marcado: a pesquisa nova liga ou desliga o aviso; apagar, ou procurar outra categoria, não mexe */
export function photoTyping(s: PhotoTyping, q: string): PhotoTyping {
  if (s.q.startsWith(q)) return { q, hint: s.hint, base: q ? s.base : s.hint };
  const base = s.q && q.startsWith(s.q) ? s.base : s.hint;
  return { q, hint: photoVerdict(q) ?? base, base };
}

export const KNOWN_NICHES: Niche[] = [
  ...N("acai-e-doces", ["Sorveteria|sorvete|gelateria", "Açaiteria|acai", "Confeitaria|bolos|doces finos", "Doceria|doces", "Bomboniere|bombonier", "Paleteria|paleta mexicana", "Casa de bolos"]),
  ...N("lanches", ["Lanchonete|lanche", "Hamburgueria|hamburguer|burger", "Pastelaria|pastel", "Dogueria|cachorro quente|hot dog", "Espetinho|espetaria", "Creperia|crepe", "Tapiocaria|tapioca", "Salgaderia|salgados"]),
  ...N("restaurantes", ["Restaurante", "Churrascaria|churrasco", "Marmitaria|marmita|marmitex", "Self-service|self service|comida por quilo", "Comida japonesa|sushi|temakeria", "Comida árabe", "Rotisseria|rotisserie", "Bar|choperia|boteco|petiscaria", "Pesqueiro", "Cozinha caseira"]),
  ...N("pizzarias", ["Pizzaria|pizza", "Esfiharia|esfiha"]),
  ...N("padarias", ["Padaria|panificadora|pao", "Cafeteria|cafe|coffee"]),
  ...N("mercados", ["Supermercado|mercado", "Mercearia|mercadinho|minimercado", "Hortifrúti|hortifruti|sacolao|verdurao|quitanda", "Açougue|acougue|casa de carnes", "Peixaria|peixe", "Empório|emporio|produtos naturais|loja natural", "Adega|distribuidora de bebidas|bebidas", "Atacadista|atacado", "Conveniência|conveniencia"]),
  ...N("farmacias", ["Farmácia|farmacia|drogaria", "Farmácia de manipulação|manipulacao", "Perfumaria"]),
  ...N("moda", ["Loja de roupas|roupas|confeccao", "Boutique", "Moda infantil|roupa infantil", "Moda fitness|roupa fitness", "Lingerie|moda intima", "Moda praia|biquini", "Brechó|brecho", "Bolsas e acessórios|bolsas|acessorios", "Bijuteria|bijuterias|semijoias"]),
  ...N("calcados", ["Loja de calçados|calcados|sapataria|sapatos|tenis"]),
  ...N("beleza", ["Salão de beleza|salao|cabeleireiro|cabeleireira", "Barbearia|barbeiro", "Manicure|unhas|nail designer", "Estética|estetica|clinica de estetica", "Design de sobrancelhas|sobrancelha", "Cosméticos|cosmeticos|maquiagem", "Depilação|depilacao", "Massagem|massoterapia|spa", "Extensão de cílios|cilios"]),
  ...N("saude", ["Clínica médica|clinica|consultorio|medico", "Dentista|odontologia|consultorio odontologico", "Fisioterapia|fisioterapeuta", "Psicologia|psicologo|psicologa", "Nutricionista|nutricao", "Laboratório|laboratorio|exames", "Ótica|otica|oculos", "Fonoaudiologia|fonoaudiologo", "Pilates"]),
  ...N("pet", ["Pet shop|petshop", "Clínica veterinária|veterinario|veterinaria", "Banho e tosa|tosa", "Casa de ração|racao"]),
  ...N("casa-e-construcao", ["Material de construção|material de construcao|construcao", "Loja de tintas|tintas", "Ferragens|ferragem|ferramentas", "Madeireira|madeira", "Marmoraria|marmore|granito", "Vidraçaria|vidracaria|vidros", "Loja de móveis|moveis|movelaria", "Colchões|colchoes|colchao", "Decoração|decoracao", "Marcenaria|marceneiro", "Serralheria|serralheiro", "Iluminação|iluminacao", "Elétrica|eletrica|materiais eletricos", "Hidráulica|hidraulica", "Cama, mesa e banho|cama mesa e banho", "Piscinas|piscina"]),
  ...N("eletronicos", ["Assistência técnica|assistencia tecnica|conserto de celular", "Loja de celulares|celular|celulares", "Informática|informatica|computadores", "Eletrodomésticos|eletrodomesticos", "Games|videogame"]),
  ...N("automotivo", ["Oficina mecânica|mecanica|oficina|mecanico", "Auto peças|autopecas|auto pecas", "Borracharia|pneus", "Lava-jato|lava jato|lava rapido|lavagem de carros", "Auto elétrica|auto eletrica", "Funilaria|funilaria e pintura", "Posto de combustível|posto|combustivel", "Moto peças|motopecas|moto pecas", "Estética automotiva|estetica automotiva|polimento", "Som automotivo", "Garagem de veículos|garagem|garagista|garagem de carros|revenda de carros|loja de carros|venda de carros|carros usados|seminovos|venda de motos|loja de motos", "Concessionária|concessionaria"]),
  ...N("servicos", ["Eletricista", "Encanador|bombeiro hidraulico", "Contabilidade|contador|escritorio contabil", "Gráfica|grafica|impressao", "Chaveiro", "Costureira|costura|ajustes de roupa", "Fretes e mudanças|frete|mudanca|carreto", "Advocacia|advogado|advogada", "Imobiliária|imobiliaria|corretor de imoveis", "Despachante", "Fotografia|fotografo|fotografa|filmagem|videomaker|newborn", "Lavanderia", "Dedetização|dedetizacao", "Jardinagem|jardineiro|paisagismo", "Limpeza|diarista|faxina", "Seguros|corretora de seguros", "Autoescola|auto escola", "Agência de viagens|agencia de viagens|turismo", "Aulas particulares|reforco escolar", "Escola de idiomas|ingles|curso de ingles", "Cursos|curso profissionalizante", "Buffet|eventos", "Pedreiro|construtor|reformas", "Pintor", "Técnico de ar-condicionado|ar condicionado|refrigeracao", "Conserto de eletrodomésticos"]),
  ...N("agro", ["Agropecuária|agropecuaria|casa agropecuaria", "Sementes|adubo|insumos agricolas", "Selaria|selas", "Produtos rurais|produtor rural", "Hortas e mudas|mudas|viveiro de plantas"]),
  ...N("presentes", ["Papelaria", "Bazar", "Loja de presentes|presentes", "Brinquedos|loja de brinquedos", "Artigos para festa|artigos de festa|festas|decoracao de festas", "Variedades|loja de variedades|loja de 1 99", "Utilidades domésticas|utilidades domesticas", "Embalagens|loja de embalagens"]),
  // ramos reais sem categoria própria: viram "Outro"
  ...N(undefined, [
    "Bicicletaria|bicicleta|bike",
    "Artesanato|artesa|artesao",
    "Floricultura|flores",
    "Joalheria|joias",
    "Relojoaria|relogios",
    "Livraria|livros",
    "Funerária|funeraria",
    "Academia|musculacao|crossfit",
    "Estúdio de tatuagem|tatuagem|tattoo|piercing",
    "Armarinho|aviamentos|tecidos|loja de tecidos",
    "Tabacaria|charutaria",
    "Artigos religiosos|loja religiosa",
    "Instrumentos musicais|loja de musica",
    "Artigos esportivos|loja de esportes",
    "Pesca e camping|loja de pesca|pesca",
    "Hotel|pousada|hospedagem",
    "Lotérica|loterica",
    "Banca de jornal|revistaria",
    "Revenda de gás|gas|botijao|deposito de gas",
    "Distribuidora de água|agua mineral|galao de agua",
    "Reciclagem|ferro velho",
    "Suplementos|loja de suplementos",
    "Locação de equipamentos|locadora|aluguel de equipamentos",
    "Aluguel de trajes|aluguel de roupas|trajes",
    "Escola de música|aula de musica",
    "Escola de dança|danca",
    "Escola|colegio|creche|escolinha",
    "Antiquário|antiquario|antiguidades",
    "Personalizados|brindes|sublimacao|silk",
    "Energia solar|placas solares",
    "Segurança eletrônica|cameras de seguranca|alarmes",
    "Provedor de internet|internet",
  ]),
];

export type NicheSearch =
  | { status: "empty" }
  /** palavra sem sentido: nada de sugestão */
  | { status: "noise" }
  /** categorias que servem; `via`: o ramo reconhecido que levou a elas */
  | { status: "match"; ids: string[]; via: string | null }
  /** ramo real sem categoria: sugerir "Outro: name" */
  | { status: "other"; name: string; ids: string[] }
  /** nada conhecido: conferir com o agente antes de sugerir */
  | { status: "unknown"; term: string };

/** distância de edição (com troca de letras vizinhas), parando cedo acima de `max` */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      best = Math.min(best, v);
    }
    if (best > max) return max + 1;
    prev2.splice(0, prev2.length, ...prev);
    prev = cur;
  }
  return prev[b.length];
}

/** tolerância a erro de digitação pelo tamanho da palavra */
const tolerance = (len: number) => (len >= 8 ? 2 : len >= 5 ? 1 : 0);

/** singular simples: "sorveterias" → "sorveteria", "roupas" → "roupa" (sem estragar "gas") */
const singular = (w: string) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w);

/** o termo combina com esta forma (frase inteira, começo de palavra ou erro leve)? */
function score(q: string, form: string): number {
  const f = normalize(form);
  if (!f) return 0;
  if (f === q || singular(f) === singular(q)) return 3;
  // começo: "sorvet" acha "sorveteria"; "material" acha "material de construcao"
  if (q.length >= 3 && (f.startsWith(q) || f.split(" ").some((w) => w.length >= 3 && w.startsWith(q)))) return 2;
  // erro de digitação na frase inteira ou numa palavra dela
  const tol = tolerance(q.length);
  if (tol && (editDistance(singular(q), singular(f), tol) <= tol || f.split(" ").some((w) => w.length >= 5 && editDistance(singular(q), singular(w), tol) <= tol))) return 1;
  return 0;
}

/** o ramo que mais combina; `exactAlias`: a pessoa digitou um sinônimo certinho */
function bestNiche(q: string): { niche: Niche; exactAlias: boolean } | null {
  // "estúdio fotográfico", "fotógrafo de casamento": a frase diz o ramo, mesmo parecendo outro
  if (photoQuery(q)) return { niche: KNOWN_NICHES.find((n) => n.name === PHOTO_NICHE)!, exactAlias: true };
  let best: Niche | null = null;
  let top = 0;
  let exactAlias = false;
  for (const n of KNOWN_NICHES) {
    const named = score(q, n.name);
    const alias = Math.max(0, ...(n.aka ?? []).map((a) => score(q, a)));
    const s = Math.max(named, alias);
    // empate: o ramo com categoria ganha (é melhor achar a categoria do que criar "Outro")
    if (s > top || (s === top && s > 0 && best && !best.slug && n.slug)) {
      top = s;
      best = n;
      exactAlias = s === 3 && named < 3;
    }
  }
  return best && top > 0 ? { niche: best, exactAlias } : null;
}

function categoryHits(q: string, categories: NicheCategory[]): string[] {
  const scored = categories
    .map((c) => {
      const forms = [c.name, ...(c.keywords ?? "").split(",").map((k) => k.trim()).filter(Boolean)];
      return { id: c.id, s: Math.max(...forms.map((f) => score(q, f))) };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
  // com acerto exato ou de começo, os de "erro de digitação" só atrapalham
  const top = scored[0]?.s ?? 0;
  return scored.filter((x) => top < 2 || x.s >= 2).map((x) => x.id);
}

export function searchNiches(raw: string, categories: NicheCategory[]): NicheSearch {
  const q = normalize(raw).trim();
  if (!q) return { status: "empty" };
  if (q.length < 2) return { status: "match", ids: categoryHits(q, categories), via: null };
  if (isNoiseSearch(q)) return { status: "noise" };

  const found = bestNiche(q);
  const niche = found?.niche ?? null;
  const hits = categoryHits(q, categories);
  if (niche?.slug) {
    const target = categories.find((c) => c.slug === niche.slug);
    if (target) {
      // digitou a própria categoria ("mercad"): nada a explicar; sinônimo exato: a palavra dela
      const via = score(q, target.name) >= 2 ? null : found!.exactAlias ? nicheLabel(raw) : niche.name;
      return { status: "match", ids: [target.id, ...hits.filter((id) => id !== target.id)], via };
    }
  }
  if (niche && !niche.slug) return { status: "other", name: niche.name, ids: hits };
  if (hits.length) return { status: "match", ids: hits, via: null };
  // termo curto e desconhecido ("ab", "xyz"): nem vale perguntar ao agente
  if (q.replace(/\s/g, "").length < 4) return { status: "noise" };
  return { status: "unknown", term: raw.trim().replace(/\s+/g, " ").slice(0, 48) };
}

/** Nome de ramo como aparece na loja: primeira letra maiúscula, sem espaços sobrando */
export function nicheLabel(name: string): string {
  const t = name.trim().replace(/\s+/g, " ");
  return t.charAt(0).toLocaleUpperCase("pt-BR") + t.slice(1);
}
