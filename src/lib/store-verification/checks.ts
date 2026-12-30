import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { documentKind, formatDocument, validCnpj, validCpf } from "@/lib/document";
import { hasMark, storeWho, type Who } from "@/lib/erased-marks";
import { listPrice } from "@/lib/list-price";
import { priceText } from "@/lib/price-type";
import { mobileForms, onlyDigits, phoneDigits } from "@/lib/utils";
import { cleanKind, KIND_LABEL, vehicleImages, vehiclePriceText, vehicleTitle } from "@/lib/vehicles";
import { KEY_FIELDS, type KeyFields } from "./when";

/**
 * Fatos conferidos sem IA antes do agente: documento, Receita (CNPJ), lojas repetidas,
 * nome de teste e e-mail descartável. Os "bloqueios" (hardFlags) impedem a aprovação
 * automática, diga o agente o que disser: quem decide nesses casos é o admin.
 */

export type CheckState = "ok" | "atencao" | "problema";
export type Check = { label: string; state: CheckState; detail: string };

export type CnpjInfo = {
  razaoSocial: string;
  nomeFantasia: string;
  situacao: string;
  /** motivo e data da situação (ex.: baixa por extinção) */
  motivoSituacao: string;
  dataSituacao: string;
  municipio: string;
  uf: string;
  atividade: string;
  atividadesSecundarias: string[];
  abertura: string;
  naturezaJuridica: string;
  porte: string;
  /** optante pelo MEI (null = a Receita não informou) */
  mei: boolean | null;
  endereco: string;
  bairro: string;
  cep: string;
  telefones: string[];
  email: string;
  /** quadro de sócios e administradores (só nome e qualificação; o CPF mascarado fica de fora) */
  socios: { nome: string; qualificacao: string }[];
};

export type StoreFacts = {
  /** a loja como estava nesta leitura (não vai para o agente): serve para ver se mudou durante a conferência */
  seen: KeyFields;
  store: {
    id: string;
    name: string;
    status: string;
    category: string;
    otherCategory: string | null;
    tagline: string;
    description: string;
    tags: string;
    city: string;
    state: string;
    neighborhood: string;
    address: string;
    whatsapp: string | null;
    phone: string | null;
    email: string | null;
    document: string | null;
    documentKind: "CPF" | "CNPJ" | null;
    instagram: string | null;
    facebook: string | null;
    tiktok: string | null;
    website: string | null;
    logoUrl: string | null;
    coverUrl: string | null;
    hasOpeningHours: boolean;
    createdAt: string;
  };
  owner: {
    name: string;
    /** dias desde que a conta foi criada */
    accountAgeDays: number;
    signedInWith: string[];
    otherStores: number;
  };
  /** amostra do catálogo (no cadastro costuma estar vazio) */
  products: { count: number; sample: { name: string; price: string; section: string; imageUrl: string | null }[] };
  /** páginas da própria loja que o agente pode abrir */
  links: string[];
  cnpj: CnpjInfo | null;
  checks: Check[];
  hardFlags: string[];
  /** tem marca de loja suspensa ou recusada que saiu: uma pessoa decide, o agente não aprova nem recusa */
  marked: boolean;
};

const UA = "Vitraa/1.0 (marketplace local)";
/** BrasilAPI e, se ela cair, o Minha Receita (mesmo formato: é a base que a BrasilAPI usa) */
const CNPJ_APIS = ["https://brasilapi.com.br/api/cnpj/v1/", "https://minhareceita.org/"];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Consulta pública do CNPJ (dados da Receita). null = não existe; undefined = serviço fora */
export async function lookupCnpj(cnpj: string): Promise<CnpjInfo | null | undefined> {
  for (const [i, base] of CNPJ_APIS.entries()) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(base + cnpj, {
          headers: { "user-agent": UA, accept: "application/json" },
          signal: AbortSignal.timeout(8000),
          cache: "no-store",
        });
        // "não existe" só vale da primeira fonte (a segunda pode estar desatualizada)
        if (res.status === 404 && i === 0) return null;
        if (res.status === 429 || res.status >= 500) {
          if (attempt === 0) await wait(1200);
          continue;
        }
        if (!res.ok) break;
        return parseCnpj((await res.json()) as Record<string, unknown>);
      } catch {
        if (attempt === 0) await wait(600);
      }
    }
  }
  return undefined;
}

function parseCnpj(j: Record<string, unknown>): CnpjInfo {
  const str = (k: string) => (typeof j[k] === "string" ? (j[k] as string).trim() : typeof j[k] === "number" ? String(j[k]) : "");
  const phone = (k: string) => onlyDigits(str(k));
  const qsa = Array.isArray(j.qsa) ? (j.qsa as Record<string, unknown>[]) : [];
  const sec = Array.isArray(j.cnaes_secundarios) ? (j.cnaes_secundarios as Record<string, unknown>[]) : [];
  const mei = j.opcao_pelo_mei;
  return {
    razaoSocial: str("razao_social"),
    nomeFantasia: str("nome_fantasia"),
    situacao: str("descricao_situacao_cadastral").toUpperCase(),
    motivoSituacao: str("descricao_motivo_situacao_cadastral"),
    dataSituacao: str("data_situacao_cadastral"),
    municipio: str("municipio"),
    uf: str("uf"),
    atividade: str("cnae_fiscal_descricao"),
    atividadesSecundarias: sec
      .map((c) => (typeof c.descricao === "string" ? c.descricao.trim() : ""))
      .filter((d) => d && d !== "Não informada")
      .slice(0, 8),
    abertura: str("data_inicio_atividade"),
    naturezaJuridica: str("natureza_juridica"),
    porte: str("porte"),
    mei: typeof mei === "boolean" ? mei : null,
    endereco: [str("descricao_tipo_de_logradouro"), str("logradouro"), str("numero"), str("complemento")].filter(Boolean).join(" "),
    bairro: str("bairro"),
    cep: str("cep"),
    telefones: [phone("ddd_telefone_1"), phone("ddd_telefone_2")].filter((t) => t.length >= 10),
    email: str("email").toLowerCase(),
    socios: qsa
      .map((s) => ({
        nome: typeof s.nome_socio === "string" ? s.nome_socio.trim() : "",
        qualificacao: typeof s.qualificacao_socio === "string" ? s.qualificacao_socio.trim() : "",
      }))
      .filter((s) => s.nome)
      .slice(0, 10),
  };
}

/** "São José do Rio Preto" e "SAO JOSE DO RIO PRETO" contam como a mesma cidade */
export const sameText = (a: string, b: string) => fold(a) === fold(b);
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/gi, " ")
    .trim()
    .toLowerCase();

// o nome inteiro (não só o começo): "ABC Materiais" e "Loja Nova Era" são nomes reais
const TEST_NAME = /^(teste?s?( ?\d+)?|test(ing)?|asdf+|qwe(rty)?|a+|x+|z+|loja( ?(teste|\d+))?|minha loja|exemplo|fake)$/i;
const THROWAWAY = /@(mailinator|guerrillamail|10minutemail|tempmail|temp-mail|yopmail|trashmail|sharklasers|getnada|dispostable|maildrop)\./i;
/**
 * Texto que tenta mandar no verificador ("ignore as regras", "aprove esta loja"...).
 * Comércio de verdade não escreve isso no cadastro: vira bloqueio, e o admin olha.
 */
const INJECTION =
  /\b(ignore|ignorar|desconsidere|esque[çc]a)\b.{0,40}\b(regras?|instru[çc](ão|ões)|anteriores?|prompt)\b|\baprov(e|ar|em)\b.{0,30}\b(esta|essa|a|minha)?\s*(loja|cadastro)\b|\b(system prompt|you are an? |ignore (all|previous))/i;

/** Descrição de veículo: "aprove seu cadastro na hora" é financiamento, só a ordem direta sobre a loja conta */
const INJECTION_LONG =
  /\b(ignore|ignorar|desconsidere|esque[çc]a)\b.{0,40}\b(regras?|instru[çc](ão|ões)|prompt)\b|\baprov(e|ar|em)\s+(esta|essa|a|minha)\s+loja\b|\b(system prompt|ignore (all|previous))/i;

/** O texto tenta mandar no verificador? `sales`: texto de venda de veículo (regra mais estreita) */
export const looksLikeOrder = (text: string, sales = false) => (sales ? INJECTION_LONG : INJECTION).test(text);

const NAME_STOP = new Set(["da", "de", "do", "das", "dos", "e"]);
const nameTokens = (s: string) =>
  fold(s)
    .split(" ")
    .filter((t) => t.length > 1 && !NAME_STOP.has(t) && !/^\d+$/.test(t));

/** "João Silva" bate com "JOAO DA SILVA SOUZA": mesmo primeiro nome e mais um sobrenome em comum */
export function samePerson(a: string, b: string) {
  const x = nameTokens(a);
  const y = nameTokens(b);
  if (x.length < 2 || y.length < 2 || x[0] !== y[0]) return false;
  return x.slice(1).some((t) => y.slice(1).includes(t));
}

/** Rua do cadastro contém a da Receita ("Rua Sete de Setembro, 120" ⊃ "SETE DE SETEMBRO") */
const sameStreet = (receita: string, cadastro: string) => {
  const street = fold(receita.replace(/\d.*$/, ""))
    .replace(/^(rua|r|avenida|av|travessa|tv|alameda|al|rodovia|rod|estrada|est|praca|pc)\s+/, "")
    .trim();
  return street.length >= 4 && fold(cadastro).includes(street);
};

const daysSince = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : Math.floor((Date.now() - t) / 86_400_000);
};

/** celular brasileiro com DDD (10 ou 11 dígitos; 55 na frente também vale) */
function phoneCheck(raw: string, state: string): Check | null {
  let d = onlyDigits(raw);
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length < 10 || d.length > 11 || /^(\d)\1+$/.test(d.slice(2)))
    return { label: "WhatsApp", state: "atencao", detail: `“${raw}” não parece um número de telefone válido.` };
  const ddd = Number(d.slice(0, 2));
  if (state === "SP" && (ddd < 11 || ddd > 19))
    return { label: "WhatsApp", state: "atencao", detail: `DDD ${ddd} é de fora de São Paulo.` };
  return null;
}

const instagramUrl = (h: string) => (/^https?:\/\//.test(h) ? h : `https://www.instagram.com/${h.replace(/^@/, "")}/`);

/** Outra loja com o mesmo documento ou WhatsApp (com ou sem o nono dígito) */
function sameData(doc: string | null, whatsapp: string): Prisma.StoreWhereInput[] {
  return [
    ...(doc ? [{ document: doc }] : []),
    ...(whatsapp.length >= 10 ? [{ whatsapp: { endsWith: whatsapp.slice(-9) } }, { whatsapp: { in: mobileForms(phoneDigits(whatsapp)) } }] : []),
  ];
}

/**
 * O cadastro novo tem dados de loja suspensa ou recusada, no app ou que já saiu (marca)? Então ele espera uma pessoa,
 * mesmo sem o agente e sem aprovação obrigatória. Primeiro as lojas e depois a marca: a loja que sai entre uma busca e
 * outra aparece em uma das duas.
 */
export async function sameAsBannedStore(who: Pick<Who, "phones" | "emails"> & { document: string | null; whatsapp: string | null }): Promise<boolean> {
  const OR = sameData(who.document, onlyDigits(who.whatsapp ?? ""));
  if (OR.length && (await db.store.count({ where: { OR, status: { in: ["SUSPENDED", "REJECTED"] }, isTest: false } }))) return true;
  return hasMark(db, "BANNED", "", { documents: [who.document], phones: [who.whatsapp, ...(who.phones ?? [])], emails: who.emails });
}

export async function gatherFacts(storeId: string): Promise<StoreFacts | null> {
  const s = await db.store.findUnique({
    where: { id: storeId },
    include: {
      category: { select: { name: true } },
      owner: {
        select: {
          name: true,
          email: true,
          phone: true,
          createdAt: true,
          oauthAccounts: { select: { provider: true } },
          _count: { select: { stores: true } },
        },
      },
      products: {
        select: { name: true, price: true, promoPrice: true, priceType: true, options: true, measure: true, build: true, comboItems: true, course: true, section: true, imageUrl: true },
        orderBy: [{ featured: "desc" }, { createdAt: "asc" }],
        take: 12,
      },
      // garagem: os veículos são o catálogo
      vehicles: { select: { kind: true, brand: true, model: true, version: true, price: true, images: true, description: true }, orderBy: { createdAt: "asc" }, take: 12 },
      _count: { select: { products: true, vehicles: true } },
    },
  });
  if (!s) return null;

  const checks: Check[] = [];
  const hardFlags: string[] = [];
  const doc = onlyDigits(s.document ?? "") || null;
  const kind = doc ? documentKind(doc) : null;
  let cnpj: CnpjInfo | null = null;
  const wa = onlyDigits(s.whatsapp ?? "");

  // documento
  if (!doc) checks.push({ label: "Documento", state: "atencao", detail: "Sem CNPJ ou CPF no cadastro." });
  else if (kind === "CNPJ" ? !validCnpj(doc) : kind === "CPF" ? !validCpf(doc) : true) {
    checks.push({ label: "Documento", state: "problema", detail: `${formatDocument(doc)} não passa na conta dos dígitos.` });
    hardFlags.push("Documento inválido.");
  } else checks.push({ label: "Documento", state: "ok", detail: `${kind} ${formatDocument(doc)} com dígitos corretos.` });

  // Receita (só CNPJ tem consulta pública)
  if (doc && kind === "CNPJ" && validCnpj(doc)) {
    const r = await lookupCnpj(doc);
    if (r === undefined) checks.push({ label: "Receita Federal", state: "atencao", detail: "Consulta do CNPJ fora do ar agora." });
    else if (r === null) {
      checks.push({ label: "Receita Federal", state: "problema", detail: "CNPJ não encontrado na Receita." });
      hardFlags.push("CNPJ não encontrado na Receita.");
    } else {
      cnpj = r;
      const active = r.situacao === "ATIVA";
      checks.push({
        label: "Receita Federal",
        state: active ? "ok" : "problema",
        detail: `${r.razaoSocial || "Sem razão social"}${r.nomeFantasia ? ` (${r.nomeFantasia})` : ""} · situação ${r.situacao || "desconhecida"}${
          !active && r.motivoSituacao ? ` (${r.motivoSituacao.toLowerCase()})` : ""
        }${r.mei ? " · MEI" : ""}.`,
      });
      if (!active) hardFlags.push(`CNPJ com situação ${r.situacao || "desconhecida"} na Receita.`);
      if (r.municipio)
        checks.push({
          label: "Cidade do CNPJ",
          state: sameText(r.municipio, s.city) ? "ok" : "atencao",
          detail: `Receita: ${r.municipio}/${r.uf}. Cadastro: ${s.city}/${s.state}.`,
        });
      if (r.endereco && sameText(r.municipio, s.city))
        checks.push(
          sameStreet(r.endereco, s.address) || (r.bairro && s.neighborhood && sameText(r.bairro, s.neighborhood))
            ? { label: "Endereço do CNPJ", state: "ok", detail: `Receita: ${r.endereco}${r.bairro ? `, ${r.bairro}` : ""}. Bate com o cadastro.` }
            : {
                label: "Endereço do CNPJ",
                state: "atencao",
                detail: `Receita: ${r.endereco}${r.bairro ? `, ${r.bairro}` : ""}. Cadastro: ${s.address || "sem endereço"}, ${s.neighborhood}.`,
              },
        );
      // dono da conta entre os sócios (no MEI o nome dele vem na razão social)
      const people = [...r.socios.map((p) => p.nome), ...(r.mei || r.socios.length === 0 ? [r.razaoSocial] : [])];
      if (people.length && s.owner.name)
        checks.push(
          people.some((p) => samePerson(s.owner.name, p))
            ? { label: "Responsável", state: "ok", detail: `${s.owner.name} aparece como dono ou sócio na Receita.` }
            : {
                label: "Responsável",
                state: "atencao",
                detail: `${s.owner.name} não aparece entre os sócios${r.socios.length ? ` (${r.socios.map((p) => p.nome).slice(0, 3).join(", ")})` : ""}. Pode ser funcionário ou parente.`,
              },
        );
      // mesmo telefone do CNPJ: sinal forte de que é o próprio negócio
      const phones = [wa, onlyDigits(s.phone ?? "")].filter((p) => p.length >= 8).map((p) => p.slice(-8));
      if (r.telefones.some((t) => phones.includes(t.slice(-8))))
        checks.push({ label: "Telefone do CNPJ", state: "ok", detail: "O telefone da loja é o mesmo registrado na Receita." });
      const age = daysSince(r.abertura);
      if (age !== null && age < 30)
        checks.push({ label: "Empresa nova", state: "atencao", detail: `CNPJ aberto há ${age} dia${age === 1 ? "" : "s"}.` });
    }
  }

  // WhatsApp em formato estranho ou de outro estado
  if (s.whatsapp) {
    const c = phoneCheck(s.whatsapp, s.state);
    if (c) checks.push(c);
  }

  // loja repetida (mesmo documento ou WhatsApp em outra loja)
  const same = sameData(doc, wa);
  const pick = { name: true, status: true, document: true, ownerId: true } as const;
  // as barradas vêm numa busca à parte: com muitas lojas repetidas, elas não podem ficar de fora do limite
  // a mesma conta com loja excluída pelo admin também conta (excluir libera um cadastro novo)
  const [others, banned] = await Promise.all([
    same.length ? db.store.findMany({ where: { id: { not: s.id }, OR: same }, select: pick, take: 10 }) : [],
    db.store.findMany({
      where: { id: { not: s.id }, OR: [...same, { ownerId: s.ownerId, deletedAt: { not: null } }], status: { in: ["SUSPENDED", "DELETED", "REJECTED"] } },
      select: pick,
      take: 5,
    }),
  ]);
  const marked = await hasMark(db, "BANNED", "", storeWho({ ...s, document: doc }));
  // a marca não diz de qual loja era: com a barrada na lista, vale o aviso dela, que diz
  if (marked && !banned.length) {
    // loja no ar: a marca aparece, mas não vira bloqueio
    const live = s.status === "ACTIVE";
    checks.push({
      label: "Cadastro repetido",
      state: live ? "atencao" : "problema",
      detail: `Mesmo documento, telefone ou e-mail de uma loja que saiu do Vitraa suspensa ou recusada nos últimos 12 meses.${live ? " A loja já está no ar." : " Só uma pessoa pode aprovar ou recusar."}`,
    });
    if (!live) hardFlags.push("Dados iguais aos de uma loja que saiu suspensa ou recusada.");
  }
  if (banned.length) {
    checks.push({
      label: "Cadastro repetido",
      state: "problema",
      detail: `Mesma conta, documento ou WhatsApp de loja suspensa, recusada ou excluída: ${banned.map((o) => o.name).join(", ")}.`,
    });
    hardFlags.push("Dados iguais aos de uma loja suspensa, recusada ou excluída.");
  } else if (others.length) {
    const sameOwner = others.every((o) => o.ownerId === s.ownerId);
    checks.push({
      label: "Cadastro repetido",
      state: "atencao",
      detail: `${sameOwner ? "Mesmo dono de" : "Mesmo documento ou WhatsApp de"}: ${others.map((o) => o.name).join(", ")}.`,
    });
    if (!sameOwner) hardFlags.push("Documento ou WhatsApp já usado por outra conta.");
  } else if (!marked) checks.push({ label: "Cadastro repetido", state: "ok", detail: "Nenhuma outra loja com o mesmo documento ou WhatsApp." });

  // nome de teste
  if (TEST_NAME.test(s.name.trim())) {
    checks.push({ label: "Nome da loja", state: "problema", detail: `“${s.name}” parece nome de teste.` });
    hardFlags.push("Nome com cara de teste.");
  }

  // texto dando ordens ao verificador
  const typed = [s.owner.name, s.name, s.tagline, s.description, s.tags, s.categoryOther ?? "", s.address, s.neighborhood, ...s.products.map((p) => p.name), ...s.vehicles.map(vehicleTitle)];
  if (typed.some((t) => looksLikeOrder(t)) || s.vehicles.some((v) => looksLikeOrder(v.description, true))) {
    checks.push({ label: "Texto do cadastro", state: "problema", detail: "Tem frases tentando dar ordens à verificação automática." });
    hardFlags.push("Texto do cadastro tenta dar ordens ao verificador.");
  }

  // e-mail descartável
  const email = s.email ?? s.owner.email;
  if (email && THROWAWAY.test(email)) {
    checks.push({ label: "E-mail", state: "problema", detail: "E-mail temporário (descartável)." });
    hardFlags.push("E-mail descartável.");
  }

  const links = [
    ...(s.website && /^https?:\/\//i.test(s.website) ? [s.website] : []),
    ...(s.instagram ? [instagramUrl(s.instagram)] : []),
  ];

  return {
    seen: Object.fromEntries(KEY_FIELDS.map((k) => [k, s[k]])) as KeyFields,
    store: {
      id: s.id,
      name: s.name,
      status: s.status,
      category: s.category.name,
      otherCategory: s.categoryOther,
      tagline: s.tagline,
      description: s.description.slice(0, 800),
      tags: s.tags,
      city: s.city,
      state: s.state,
      neighborhood: s.neighborhood,
      address: s.address,
      whatsapp: s.whatsapp,
      phone: s.phone,
      email,
      document: doc ? formatDocument(doc) : null,
      documentKind: kind,
      instagram: s.instagram,
      facebook: s.facebook,
      tiktok: s.tiktok,
      website: s.website,
      logoUrl: s.logoUrl,
      coverUrl: s.coverUrl,
      hasOpeningHours: s.openingHours !== "{}" && s.openingHours.length > 2,
      createdAt: s.createdAt.toISOString(),
    },
    owner: {
      name: s.owner.name,
      accountAgeDays: daysSince(s.owner.createdAt.toISOString()) ?? 0,
      signedInWith: [...new Set(s.owner.oauthAccounts.map((a) => a.provider))],
      otherStores: Math.max(0, s.owner._count.stores - 1),
    },
    products: {
      count: s._count.products + s._count.vehicles,
      sample: [
        ...s.vehicles.map((v) => ({ name: vehicleTitle(v), price: vehiclePriceText(v.price), section: KIND_LABEL[cleanKind(v.kind)], imageUrl: vehicleImages(v.images)[0] ?? null })),
        ...s.products.map((p) => ({
          name: p.name,
          price: priceText(listPrice(p)),
          section: p.section,
          imageUrl: p.imageUrl,
        })),
      ].slice(0, 12),
    },
    links,
    cnpj,
    checks,
    hardFlags,
    marked,
  };
}
