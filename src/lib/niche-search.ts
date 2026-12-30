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
import { saysCopies, saysPhoto, teachingTrade } from "./service-kinds";
import type { TradeChoice } from "./store-save";
import { NO_TRADE, TRADES, tradeFromText } from "./trade-kits";
import { packOf, SWEETS_TRADE, tradeFits, type TradeKey } from "./trade-packs";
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

/** pesquisou "aula de violão", "curso de inglês", "autoescola"…: Serviços entra como aulas, e não como instalação */
export function isTeachingNiche(q: string): boolean {
  const t = normalize(q);
  if (photoQuery(t)) return false;
  return teachingTrade(t) !== null || (t.length >= 3 && TEACHING_NICHES.has(bestNiche(t)?.niche.name ?? ""));
}
const TEACHING_NICHES = new Set(["Escola de idiomas", "Escola de música", "Escola de dança", "Escola de natação", "Autoescola", "Curso preparatório", "Aulas particulares", "Cursos"]);

/** O ramo de serviço que a pesquisa diz: foto e vídeo, aulas ("other") ou nada ("": vale o da categoria) */
export type KindHint = "" | "photo" | "other";
export const kindHint = (q: string): KindHint => (isPhotoNiche(q) ? "photo" : isTeachingNiche(q) ? "other" : "");
/** idem, separando "é outro serviço" ("") de "não fala disso" (null) */
const kindVerdict = (q: string): KindHint | null => kindHint(q) || (photoVerdict(q) === false ? "" : null);

/** O aviso enquanto a pessoa digita. `base`: o que valia antes desta pesquisa */
type Typing<T> = { q: string; hint: T; base: T };
export type PhotoTyping = Typing<boolean>;
/** Serviços já marcado: a pesquisa nova muda o aviso; apagar, ou procurar outra categoria, não mexe */
function typing<T>(s: Typing<T>, q: string, verdict: (q: string) => T | null): Typing<T> {
  if (s.q.startsWith(q)) return { q, hint: s.hint, base: q ? s.base : s.hint };
  const base = s.q && q.startsWith(s.q) ? s.base : s.hint;
  return { q, hint: verdict(q) ?? base, base };
}
export const kindTyping = (s: Typing<KindHint>, q: string) => typing(s, q, kindVerdict);
export const photoTyping = (s: PhotoTyping, q: string): PhotoTyping => typing(s, q, photoVerdict);

/** ramos de doce sob encomenda: o Início deles é o da encomenda */
const SWEETS_NICHES = new Set(["Confeitaria", "Casa de bolos"]);

/** pesquisou "nutricionista", "barbeiro", "professora de piano"…: a profissão que fica gravada na loja */
export function tradeNiche(q: string): TradeKey | null {
  const t = normalize(q).trim();
  if (TRADES.some((x) => x.re.test(t))) return tradeFromText(t);
  if (t.length < 3 || isNoiseSearch(t)) return null;
  const niche = bestNiche(t)?.niche;
  if (niche && SWEETS_NICHES.has(niche.name)) return SWEETS_TRADE;
  // "maquiagem" é Cosméticos: em loja, a palavra solta não faz a maquiadora ("maquiadora" faz)
  const at = { categorySlug: niche?.name === "Cosméticos" ? "outros" : (niche?.slug ?? "outros") };
  // uma palavra só, no meio da digitação ou com erro leve: vale o nome do ramo achado por ela
  const partial = niche && /^\S+$/.test(t) && [niche.name, ...(niche.aka ?? [])].some((f) => opens(t, normalize(f).split(" ")[0]));
  return (packOf({ ...at, name: t }) ?? (partial ? packOf({ ...at, name: niche.name }) : null))?.id ?? null;
}
/** a palavra é o começo desta ou ela com erro leve: "designer" não abre "nail designer" */
const opens = (word: string, first: string) => first.startsWith(word) || editDistance(word, first) <= tolerance(word.length);
/** "" = a pesquisa diz outro ramo; null = não diz nada */
const tradeVerdict = (q: string): TradeKey | "" | null => tradeNiche(q) ?? (normalize(q).length >= 3 && bestNiche(normalize(q)) ? "" : null);
export const tradeTyping = (s: Typing<TradeKey | "">, q: string) => typing(s, q, tradeVerdict);

/** Onde a loja está, para a profissão só ficar quando serve para a categoria */
export type TradeAt = { slugs: readonly (string | null | undefined)[]; categoryOther?: string | null };
/** O que o cadastro grava em Store.trade: o que a pessoa tocou, a última pesquisa ou o que o nome da loja diz. Tela e servidor usam esta */
export function signupTrade(choice: TradeChoice, searched: TradeKey | "", name: string, at?: TradeAt): TradeChoice {
  const fits = (k: TradeKey) => !at || tradeFits(k, at.slugs);
  if (choice === NO_TRADE || (choice && fits(choice))) return choice;
  if (searched && fits(searched)) return searched;
  const four = tradeFromText(name);
  if (four && fits(four)) return four;
  const said = at ? packOf({ name, categoryOther: at.categoryOther, categorySlug: at.slugs[0] ?? "outros" })?.id : null;
  return said && fits(said) ? said : null;
}
/** "Sua profissão" só aparece quando a pesquisa não disse e uma das quatro pode servir: em Saúde, ou quando o nome diz uma delas */
export function asksTrade(searched: TradeKey | "", name: string, at: TradeAt): boolean {
  if (!at.slugs.some((s) => s === "saude" || s === "servicos") || (searched && tradeFits(searched, at.slugs))) return false;
  if (tradeFromText(name)) return true;
  // o nome já diz outra (fonoaudióloga, podóloga): não há o que perguntar
  return at.slugs.includes("saude") && !signupTrade(null, "", name, at);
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
  ...N("beleza", ["Salão de beleza|salao|cabeleireiro|cabeleireira", "Barbearia|barbeiro", "Manicure|unhas|nails|nail designer|manicure e pedicure|pedicure", "Esmalteria", "Estética|estetica|clinica de estetica", "Design de sobrancelhas|sobrancelha", "Cosméticos|cosmeticos|maquiagem|esmaltes", "Depilação|depilacao", "Massagem|massoterapia|spa", "Extensão de cílios|cilios|lash designer", "Micropigmentação|micropigmentacao|microblading"]),
  ...N("saude", ["Clínica médica|clinica|consultorio|medico", "Dentista|odontologia|consultorio odontologico", "Fisioterapia|fisioterapeuta", "Psicologia|psicologo|psicologa", "Nutricionista|nutricao", "Laboratório|laboratorio|exames", "Ótica|otica|oculos", "Fonoaudiologia|fonoaudiologo", "Podologia|podologo|podologa", "Pilates"]),
  ...N("pet", ["Pet shop|petshop", "Clínica veterinária|veterinario|veterinaria", "Banho e tosa|tosa", "Casa de ração|racao"]),
  ...N("casa-e-construcao", ["Material de construção|material de construcao|construcao", "Loja de tintas|tintas", "Ferragens|ferragem|ferramentas", "Madeireira|madeira", "Marmoraria|marmore|granito", "Vidraçaria|vidracaria|vidros", "Loja de móveis|moveis|movelaria", "Colchões|colchoes|colchao", "Decoração|decoracao", "Marcenaria|marceneiro", "Serralheria|serralheiro", "Iluminação|iluminacao", "Elétrica|eletrica|materiais eletricos", "Hidráulica|hidraulica", "Cama, mesa e banho|cama mesa e banho", "Piscinas|piscina"]),
  ...N("eletronicos", ["Assistência técnica|assistencia tecnica|conserto de celular", "Loja de celulares|celular|celulares", "Informática|informatica|computadores", "Eletrodomésticos|eletrodomesticos", "Games|videogame"]),
  ...N("automotivo", ["Oficina mecânica|mecanica|oficina|mecanico", "Auto peças|autopecas|auto pecas", "Borracharia|pneus", "Lava-jato|lava jato|lava rapido|lavagem de carros", "Auto elétrica|auto eletrica", "Funilaria|funilaria e pintura", "Posto de combustível|posto|combustivel", "Moto peças|motopecas|moto pecas", "Estética automotiva|estetica automotiva|polimento", "Som automotivo", "Garagem de veículos|garagem|garagista|garagem de carros|revenda de carros|loja de carros|venda de carros|carros usados|seminovos|venda de motos|loja de motos", "Concessionária|concessionaria"]),
  ...N("servicos", ["Eletricista", "Encanador|bombeiro hidraulico", "Contabilidade|contador|escritorio contabil", "Gráfica|grafica|impressao", "Chaveiro", "Costureira|costura|ajustes de roupa", "Fretes e mudanças|frete|mudanca|carreto", "Advocacia|advogado|advogada", "Imobiliária|imobiliaria|corretor de imoveis", "Despachante", "Fotografia|fotografo|fotografa|filmagem|videomaker|newborn", "Lavanderia", "Dedetização|dedetizacao", "Jardinagem|jardineiro|paisagismo", "Limpeza|diarista|faxina", "Seguros|corretora de seguros", "Autoescola|auto escola", "Agência de viagens|agencia de viagens|turismo", "Aulas particulares|reforco escolar", "Escola de idiomas|ingles|espanhol|curso de ingles", "Cursos|curso profissionalizante", "Curso preparatório|cursinho|pre vestibular", "Escola de música", "Escola de dança|danca|ballet", "Escola de natação|natacao", "Buffet|eventos", "Pedreiro|construtor|reformas", "Pintor", "Técnico de ar-condicionado|ar condicionado|refrigeracao", "Conserto de eletrodomésticos"]),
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
    "Escola|colegio|creche|escolinha|escola infantil|escola particular|escola de educacao infantil",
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
  // palavra curta com outra letra no começo é outra palavra: "cunha" não é "unha"
  if (tol === 1 && singular(q).length <= 5 && q[0] !== f[0]) return 0;
  if (tol && (editDistance(singular(q), singular(f), tol) <= tol || f.split(" ").some((w) => w.length >= 5 && editDistance(singular(q), singular(w), tol) <= tol))) return 1;
  return 0;
}

const named = (name: string) => KNOWN_NICHES.find((n) => n.name === name)!;

/** "Estúdio de unhas da Ana": o que vem antes do nome da dona ou do bairro */
const OWNER = /\s+d[ao]s?\s+\S+(\s+\S+){0,2}$/i;
/** "elétrica da moto", "estética do carro": é o objeto, não o dono */
const NOT_OWNER = /\b(carros?|motos?|caminh(ao|oes)|veiculos?|cachorros?|gatos?|pets?|casa|lar|cabelo|corpo|rosto|pele)$/;

/** bicho também tem unha */
const ANIMAL = /\b(pets?|cachorr\w+|caes|cao|gat[oa]s?|anima(l|is)|cavalos?)\b/;
/** quem vende o produto entra como cosmético */
const BEAUTY_GOODS = /\b(lojas?|produtos?|venda|vendo|revenda|distribuidora|atacado|materia(l|is)|artigos?)\b.*\b(unhas?|nails?|cilios|sobrancelhas?|esmaltes?)\b/;
/** o ramo de beleza ou saúde pelo miolo da frase, da mais certa para a mais geral */
const BEAUTY: readonly (readonly [re: RegExp, niche: string, label?: string])[] = [
  [BEAUTY_GOODS, "Cosméticos"],
  [/\b(podolog\w*|unhas? encravadas?)\b/, "Podologia"],
  [/\b(salao de beleza|(studio|estudio|espaco|instituto) (de )?beleza|cabelos?|cabeleireir[oa]s?|hair)\b/, "Salão de beleza"],
  [/\b(unhas?|nails?|esmalteria|manicures?|pedicures?|alongamento (em|de) (gel|fibra))\b/, "Manicure", "Estúdio de unhas"],
  [/\b(cilios?|lash|lashes)\b/, "Extensão de cílios"],
  [/\b(micropigmenta\w+|microblading)\b/, "Micropigmentação"],
  [/\bsobrancelhas?\b/, "Design de sobrancelhas"],
  [/\bdepila\w+/, "Depilação"],
  [/\bpilates\b/, "Pilates"],
];
/** a frase começa pelo ramo: dá para repetir o que a pessoa escreveu ("Ana Nails" não) */
const STARTS_WITH_TRADE =
  /^(studio|estudio|espaco|clinica|salao|escol|curs|aula|professor|centro|instituto|academia|auto ?escola|pre ?vestibular|reforco|unha|nail|esmalteria|manicure|pedicure|alongamento|extensao|cilios|lash|micro|sobrancelha|design|depila|podolog|loja|produtos|distribuidora|cabel)/;

/** ramo de beleza ou de ensino dito no meio da frase */
function phraseNiche(q: string): { niche: Niche; label?: string } | null {
  const teach = teachingTrade(q);
  if (teach) return { niche: named(teach) };
  const hit = ANIMAL.test(q) ? undefined : BEAUTY.find(([re]) => re.test(q));
  return hit ? { niche: named(hit[1]), label: hit[2] } : null;
}

/** `typed`: a pessoa escreveu o ramo (ou um sinônimo) certinho; `label`: o nome a mostrar quando não é o do ramo */
type Found = { niche: Niche; typed: boolean; label?: string };

/** o ramo que mais combina */
function bestNiche(q: string): Found | null {
  // "estúdio fotográfico", "fotógrafo de casamento": a frase diz o ramo, mesmo parecendo outro
  if (photoQuery(q)) return { niche: named(PHOTO_NICHE), typed: true };
  let best: Niche | null = null;
  let top = 0;
  let exactAlias = false;
  for (const n of KNOWN_NICHES) {
    const byName = score(q, n.name);
    const alias = Math.max(0, ...(n.aka ?? []).map((a) => score(q, a)));
    const s = Math.max(byName, alias);
    // empate: o ramo com categoria ganha (é melhor achar a categoria do que criar "Outro")
    if (s > top || (s === top && s > 0 && best && !best.slug && n.slug)) {
      top = s;
      best = n;
      exactAlias = s === 3 && byName < 3;
    }
  }
  if (best && top === 3) return { niche: best, typed: exactAlias };
  const phrase = phraseNiche(q);
  // a última palavra curta é digitação no meio ("aula de vi"): ainda não dá para repetir
  if (phrase) return { ...phrase, typed: STARTS_WITH_TRADE.test(q) && /[a-z]{3,}$/.test(q) };
  const mine = NOT_OWNER.test(q) ? q : q.replace(OWNER, "");
  const owned = mine === q ? undefined : KNOWN_NICHES.find((n) => score(mine, n.name) === 3);
  if (owned) return { niche: owned, typed: false };
  return best && top > 0 ? { niche: best, typed: false } : null;
}

/** quem digita sem acento vê o ramo bem escrito */
const ACCENTS: Record<string, string> = {
  cilios: "cílios", extensao: "extensão", micropigmentacao: "micropigmentação", depilacao: "depilação", estetica: "estética", podologo: "podólogo", podologa: "podóloga", salao: "salão", estudio: "estúdio", espaco: "espaço",
  fotografico: "fotográfico", ingles: "inglês", frances: "francês", japones: "japonês", alemao: "alemão", violao: "violão", musica: "música", danca: "dança", natacao: "natação", informatica: "informática", preparatorio: "preparatório", reforco: "reforço", pre: "pré",
};
/** o que a pessoa escreveu, com acento e sem o nome da dona */
function typedLabel(raw: string): string {
  const t = raw.trim();
  const cut = t.replace(OWNER, "");
  const text = cut !== t && phraseNiche(normalize(cut)) ? cut : t;
  return nicheLabel(text.replace(/[a-zA-Z]+/g, (w) => ACCENTS[w.toLowerCase()] ?? w));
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
      const via = score(q, target.name) >= 2 ? null : found!.typed ? typedLabel(raw) : (found!.label ?? niche.name);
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
