/**
 * Ramos de serviço: cada um traz serviços sugeridos, opções prontas e perguntas
 * típicas, para o prestador montar o catálogo sem adaptar um formulário de loja.
 * Puro (sem servidor): usado no painel, no cadastro e nos testes.
 */
import type { ServiceQuestion } from "./service-questions";
import { notHealth } from "./trade-kits";
import { BROWS, KIND_SERVICES, LASHES, PACKS, PHOTO_ASKS, literal, packOf, type PackId, type PackStore, type ServiceSuggestion } from "./trade-packs";
import { normalize } from "./utils";

export type ServiceKind = "beauty" | "pet" | "auto" | "install" | "health" | "project" | "photo" | "other";

export const SERVICE_KINDS: readonly { id: ServiceKind; label: string; hint: string }[] = [
  { id: "beauty", label: "Beleza e Barbearia", hint: "Cabelo, barba, unhas, sobrancelha, estética" },
  { id: "pet", label: "Pet: banho e tosa", hint: "Banho, tosa, hidratação, unhas" },
  { id: "auto", label: "Lava-jato e Estética automotiva", hint: "Lavagem, polimento, higienização" },
  { id: "install", label: "Instalação e manutenção", hint: "Ar-condicionado, elétrica, hidráulica, reparos" },
  { id: "health", label: "Saúde", hint: "Consultas, exames, fisioterapia, odontologia" },
  { id: "project", label: "Projetos e consultoria", hint: "Arquitetura, engenharia, interiores, laudos" },
  { id: "photo", label: "Fotografia e vídeo", hint: "Ensaios, casamentos, festas, produtos e vídeos" },
  { id: "other", label: "Outros serviços", hint: "Aulas, costura, fretes e mais" },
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

/* ------------------------------ foto e vídeo pelo texto ------------------------------ */

/** quem vende ou ensina fotografia não fotografa: a expressão sai do texto antes de procurar */
const NOT_PHOTO =
  /\b(loja|venda|vendo|aluguel|locacao|conserto|manutencao|assistencia) (de |em )(\w+ (de |para )?)?(fotos?|fotografi\w+|fotograf[oa]s?|filmage(m|ns)|videos?)\b|\b(produtos?|equipamentos?|materia(l|is)|artigos?|acessorios?|maquinas?|cameras?|papel|cursos?|aulas?|escola) (de |para |em )?(fotos?|fotografi\w+|fotograf[oa]s?|filmage(m|ns)|videomakers?|(edicao|producao) de videos?)\b|\bpara (fotograf[oa]s?|videomakers?)\b|\bimpress(ao|oes) de alb(um|uns)\b/g;
/** a profissão ou o estúdio: basta */
const PHOTO = /\bfotograf[oa]s?\b|\bfoto ?(estudio|studio)\b|\b(estudio|studio) (de )?(fotos?|fotografias?|fotografico)\b|\b(coberturas?|servicos?) fotografic[oa]s?\b|\b(video|film) ?makers?\b|\b(cinegrafistas?|cameram[ae]n|retratistas?)\b/;
/** o que outro negócio também cita ("Buffet, decoração e fotografia", "Roupas para ensaio gestante"): conta quando o texto não diz outra coisa */
const PHOTO_WORK = new RegExp(
  [
    "fotografias?",
    "filmage(m|ns)",
    "(ensaios?|registros?|producao|books?) fotografic[oa]s?",
    "(ensaios?|books?) (de |do |da |para )?(newborn|recem nascid[oa]s?|gestantes?|infanti[sl]|15 anos|casa(l|is)|familias?|bebes?|noiv[oa]s)",
    "fotos? (e )?videos?",
    "videos? e fotos?",
    "fotos? (de |para |em )(casamentos?|noiv[oa]s|festas?|aniversarios?|eventos?|formaturas?|batizados?|familias?|15 anos|gestantes?|bebes?|criancas?|casa(l|is)|produtos?|alimentos?|imoveis|empresas?)",
    "fotos? profissiona(l|is)",
    "(imagens?|fotos?|videos?) aere[ao]s?",
    "(produtora?|producao|gravacao|edicao|editora?) de (fotos? e )?videos?",
    "(edicao|editora?) de fotos?",
    "videos? institucionais",
    "videos? (de |para )(casamentos?|festas?|eventos?|formaturas?|empresas?)",
    "(produtora|producao) audiovisual",
  ]
    .map((x) => `\\b${x}\\b`)
    .join("|"),
);
/** gráfica e loja de revelação */
const COPIES = /\brevela\w*|\bgraficas?\b|\bxerox\b|\b(foto)?copias?\b|\bimpress(ao|oes|os?|or\w*)\b|\bpapelaria\b/;
const OTHER_TRADE =
  /\b(buffets?|decora\w+|banners?|convites?|seguranca|alarmes?|cameras?|cftv|monitoramento|instalac\w+|som|dj|costur\w+|roupas?|moda|vestidos?|trajes?|fantasias?|enxova\w+|maquia\w+|camisetas?|canecas?|quadros?|molduras?|espelhos?|livros?|moveis|brindes?|lembrancinhas?|bolos?|notebooks?|computador(es)?|informatica|celulares|eletronicos|video ?games?|games?|(video ?)?locadora)\b/;

const clean = (text: string) => normalize(text).replace(NOT_PHOTO, " ");
/** O texto diz gráfica, cópia ou revelação? */
export const saysCopies = (text: string): boolean => COPIES.test(clean(text));

/** O texto da loja diz que ela fotografa ou filma? Na dúvida, não */
export function saysPhoto(text: string): boolean {
  const t = clean(text);
  return PHOTO.test(t) || (PHOTO_WORK.test(t) && !COPIES.test(t) && !OTHER_TRADE.test(t));
}

/* ------------------------------ cursos e aulas pelo texto ------------------------------ */

const TEACH = "(escolas?|escolinhas?|cursos?|aulas?|professor(a|es|as)?|ensino)";
/** quem vende para a escola, ou leva o aluno, não ensina: só conta quando vem antes ("Uniformes para escola de futebol") */
const SELLS_TO_SCHOOL = new RegExp(`\\b(lojas?|vend[ao]s? de|vendo|revenda|distribuidora|fabrica|materia(l|is)|equipamentos?|uniformes?|livros?|livraria|papelaria|apostilas?|roupas?|moveis|instrumentos|aluguel|produtos?|transporte|van|vans)\\b.*\\b${TEACH}\\b`);
/** da mais certa para a mais geral; o nome é o do ramo em niche-search */
const TEACHING: readonly (readonly [name: string, re: RegExp])[] = [
  ["Escola de idiomas", new RegExp(`\\b(${TEACH}|centro|instituto|estudio|studio)\\b.*\\b(idiomas?|linguas|ingles|espanhol|frances|italiano|alemao|japones|coreano|mandarim|libras)\\b`)],
  ["Escola de música", new RegExp(`\\b${TEACH}\\b.*\\b(musica|violao|guitarra|piano|teclado|bateria|canto|violino|viola|ukulele|cavaquinho|sanfona|acordeon|saxofone|flauta)\\b`)],
  ["Escola de dança", new RegExp(`\\b(${TEACH}|estudio|studio|academia|espaco)\\b.*\\b(dancas?|bale|ballet|balet|zumba|sapateado|forro)\\b`)],
  ["Escola de natação", new RegExp(`\\b(${TEACH}|academia)\\b.*\\b(natacao|hidroginastica)\\b`)],
  ["Autoescola", /\bauto ?escolas?\b/],
  ["Curso preparatório", /\b(cursinhos?|pre ?vestibular|(cursos?|aulas?) preparatori[oa]s?)\b/],
  ["Aulas particulares", /\b(reforco escolar|acompanhamento escolar|(aulas?|professora?|professores) particular(es)?)\b/],
  ["Cursos", /\b(aulas?|cursos?) (d|de|para|em)( |$)|\b(aulas?|cursos?) (on ?line|livres?|tecnicos?|profissionalizantes?)\b|\bescol(a|inha)s? (tecnica|profissionalizante)s?\b|\bescol(a|inha)s? de (?!samba|ensino|educacao)[a-z]{3,}/],
];

/** O texto diz que ensina (curso, aula, escola de algo)? Devolve o nome do ramo. "Escola" sozinha não diz o quê */
export function teachingTrade(text: string): string | null {
  const t = normalize(text);
  return SELLS_TO_SCHOOL.test(t) ? null : (TEACHING.find(([, re]) => re.test(t))?.[0] ?? null);
}
/** No nome de quem presta serviço, "Escola", "Cursos" e "Idiomas" já bastam */
export const teachesByName = (name: string): boolean => {
  const t = normalize(name);
  return !SELLS_TO_SCHOOL.test(t) && (teachingTrade(t) !== null || /\b(escol(a|inha)s?|colegio|creche|cursos?|idiomas)\b/.test(t));
};

/* ------------------------------ a profissão no nome ------------------------------ */

/** quem instala ou conserta fica com a lista de instalação, mesmo que cite outra coisa ("Engenharia e Instalações Elétricas") */
const HANDS_ON = /\b(instala\w*|eletric\w*|encana\w*|hidraulic\w*|ar condicionado|refrigera\w*|climatiza\w*|manutenc\w*|consert\w*|assistencia tecnica|reformas?|pedreir\w*|pint(or\w*|uras?)|montagem|montador\w*|chaveiro\w*|calhas?|serralheri\w*)\b/;
const HEALTH = /\b(nutric\w*|nutrolog\w*|(neuro)?psic(o|an)\w*|fisioterap\w*|fonoaudiolog\w*|dentistas?|odont\w*|ortodont\w*|podolog\w*|quiroprax\w*|quiropra(ta|tic)\w*|osteopat\w*|acupuntur\w*|terapeutas? ocupaciona(l|is)|terapia ocupacional|medic[oa]s?|enfermeir[oa]s?|clinica medica|pediatr\w*|cardiolog\w*|dermatolog\w*|ginecolog\w*)\b/;
const PROJECT = /\b(arquitet\w*|engenhari\w*|engenheir\w*|topograf\w*)\b/;
const DESK = /\b(contab\w*|contador(a|es)?|advoca\w*|advogad\w*|imobiliari\w*|corretor(a|es)?|despachantes?|seguros|costur\w*|fretes?|carretos?|mudancas|lavanderias?|buffets?|eventos|faxin\w*|diaristas?|cerimonia(l|lista)|consultoria|marketing)\b/;

/** Quem se cadastra em Serviços e diz no nome que não é de instalação. Na dúvida, null */
function tradeInName(name: string): ServiceKind | null {
  const t = literal(name);
  if (HANDS_ON.test(t)) return null;
  if (HEALTH.test(t) && !notHealth(t)) return "health";
  return PROJECT.test(t) ? "project" : DESK.test(t) ? "other" : null;
}

type AboutStore = { categorySlug?: string | null; name?: string | null; tagline?: string | null; description?: string | null; tags?: string | null; categoryOther?: string | null };

/** "Ana Fotos" é fotógrafa; "Loja de Fotos" e "Canecas e Fotos", não */
const named = (name: string) => saysPhoto(name) || (/\b(?!(de|das|com|em|para|e|loja) )\w+ fotos$/.test(normalize(name)) && !OTHER_TRADE.test(normalize(name)));
/** O nome fala mais alto: "Ana Fotografia" com "roupas inclusas" na descrição continua foto; "Gráfica Central" com "fotografia" na frase, não */
function photoStore(s: AboutStore): boolean {
  const all = [s.name, s.tagline, s.description, s.tags, s.categoryOther].filter(Boolean).join(" . ");
  return saysPhoto(all) || (named(s.name ?? "") && !saysCopies(all));
}

/** O ramo da categoria, ou foto e vídeo, ou aulas, quando a loja (ou a pesquisa do cadastro) diz. Beleza, saúde, pet e carro já dizem o ramo */
export function kindOrPhoto(base: ServiceKind, s: AboutStore, hint?: unknown): ServiceKind {
  if (base !== "install" && base !== "other") return base;
  const said = `${s.name ?? ""} . ${s.categoryOther ?? ""}`;
  if (photoStore(s) || (hint === "photo" && !saysCopies(said))) return "photo";
  // Serviços começa em instalação: quem ensina não troca chuveiro
  if (s.categorySlug !== "servicos") return base;
  // foto já foi decidida ali em cima, com regra mais fina que a do nome
  const pack = packOf({ name: s.name, categoryOther: s.categoryOther, categorySlug: s.categorySlug })?.kind;
  return tradeInName(said) ?? (pack !== "photo" ? pack : null) ?? (hint === "other" || teachesByName(said) ? "other" : base);
}

/** Ramo de quem ainda não escolheu. `hint`: o que a tela do cadastro mandou (só "photo" e "other" contam, e só onde fazem sentido) */
export const guessServiceKind = ({ hint, ...s }: AboutStore & { hint?: unknown }): ServiceKind => kindOrPhoto(defaultServiceKind(s.categorySlug), s, hint);

/** Ramo da loja: o gravado vale sempre; sem ele, o que o texto e a categoria dizem */
export const storeServiceKind = (s: AboutStore & { serviceKind?: string | null }): ServiceKind => cleanServiceKind(s.serviceKind) ?? guessServiceKind(s);

export type { ServiceSuggestion };

export const serviceSuggestions = (k: ServiceKind): ServiceSuggestion[] => KIND_SERVICES[k];

/** o nome não diz o ramo ("Ana Silva"): cabelo, barba e também o mais pedido de unhas */
const beautyList = (): ServiceSuggestion[] => [...KIND_SERVICES.beauty, ...PACKS.unhas.services.filter((s) => s.section === "Alongamento")];

const TITLE: Record<ServiceKind, string> = {
  beauty: "Comece pelos serviços que você faz",
  pet: "Comece pelos serviços de banho e tosa",
  auto: "Comece pelos serviços para o carro",
  install: "Comece pelos serviços de instalação e reparo",
  health: "Comece pelos atendimentos que você faz",
  project: "Diga o que você faz",
  photo: "Comece pelos serviços de foto e vídeo",
  other: "Comece pelos serviços que você faz",
};
const PACK_TITLE: Partial<Record<PackId, string>> = {
  barbeiro: "Comece pelos serviços da barbearia",
  cabelo: "Comece pelos serviços do salão",
  unhas: "Comece pelos serviços de unhas",
  cilios: "Comece pelos serviços de cílios e sobrancelhas",
  sobrancelhas: "Comece pelos serviços de sobrancelhas",
  aulas: "Comece pelas aulas e cursos",
  idiomas: "Comece pelas aulas e cursos",
  "assistencia-tecnica": "Comece pelos consertos",
  "banho-tosa": TITLE.pet,
};

/**
 * Lista pronta: a da profissão da loja (`store`); sem ela, a do ramo.
 * `text`: nome e descrição da loja, já sem acento (barbearia, salão, unhas e cílios são o mesmo ramo, com listas diferentes)
 */
export function serviceMenu(kind: ServiceKind, { categorySlug, text = "", store }: { categorySlug?: string | null; text?: string; store?: PackStore } = {}): { title: string; list: ServiceSuggestion[] } {
  const pack = store ? packOf(store) : null;
  if (pack) return { title: PACK_TITLE[pack.id] ?? (["health", "auto", "photo"].includes(pack.kind) ? TITLE[pack.kind] : TITLE.other), list: pack.services };
  const { barbeiro, unhas, cilios, sobrancelhas, aulas } = PACKS;
  if (kind === "beauty") {
    const hair = /\b(salao|cabel\w*|hair)\b/.test(text);
    if (/\bbarb(a|er\w*|ear\w*|eir\w*)\b/.test(text)) return { title: PACK_TITLE.barbeiro!, list: barbeiro.services };
    // com cílios, a lista das duas; só sobrancelha, a dela
    const eyes = LASHES.test(text) ? cilios : BROWS.test(text) ? sobrancelhas : null;
    if (!hair && /\b(unhas?|manicures?|pedicures?|nails?|esmalteria|alongamento em gel)\b/.test(text)) return { title: PACK_TITLE.unhas!, list: eyes ? [...unhas.services, ...eyes.services] : unhas.services };
    if (!hair && eyes) return { title: PACK_TITLE[eyes.id]!, list: eyes.services };
    return hair ? { title: PACK_TITLE.cabelo!, list: KIND_SERVICES.beauty } : { title: TITLE.beauty, list: beautyList() };
  }
  if (kind === "other" && categorySlug === "eletronicos") return { title: PACK_TITLE["assistencia-tecnica"]!, list: PACKS["assistencia-tecnica"].services };
  if (kind === "other" && teachesByName(text)) return { title: PACK_TITLE.aulas!, list: aulas.services };
  return { title: TITLE[kind], list: KIND_SERVICES[kind] };
}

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
  photo: [
    { label: "Quantidade de fotos", min: 1, max: 1, choices: ["10 fotos", "20 fotos", "40 fotos"] },
    { label: "Local", min: 1, max: 1, choices: ["No estúdio", "Externo"] },
    { label: "Extras", min: 0, max: 3, choices: ["Álbum", "Fotos impressas", "Vídeo curto"] },
  ],
  other: [],
};

export const optionPresets = (k: ServiceKind): OptionPreset[] => OPTION_PRESETS[k];
/** Item de foto cobrado por quantidade já pergunta quantas fotos: a opção pronta faria o cliente escolher duas vezes */
export const optionPresetsFor = (k: ServiceKind, mode: string | null): OptionPreset[] => (k === "photo" && mode === "qty" ? OPTION_PRESETS.photo.filter((p) => p.label !== "Quantidade de fotos") : OPTION_PRESETS[k]);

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
  photo: PHOTO_ASKS,
  other: [{ label: "Conte o que você precisa", kind: "text", required: false }],
};

export const questionPresets = (k: ServiceKind): Omit<ServiceQuestion, "id">[] => QUESTION_PRESETS[k];
