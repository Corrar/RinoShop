import "server-only";
import { db } from "@/lib/db";
import { documentKind, formatDocument, validCnpj, validCpf } from "@/lib/document";
import { onlyDigits } from "@/lib/utils";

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
  municipio: string;
  uf: string;
  atividade: string;
  abertura: string;
};

export type StoreFacts = {
  store: {
    id: string;
    name: string;
    status: string;
    category: string;
    otherCategory: string | null;
    tagline: string;
    city: string;
    state: string;
    neighborhood: string;
    address: string;
    whatsapp: string | null;
    email: string | null;
    document: string | null;
    documentKind: "CPF" | "CNPJ" | null;
    instagram: string | null;
    website: string | null;
    ownerName: string;
    createdAt: string;
  };
  cnpj: CnpjInfo | null;
  checks: Check[];
  hardFlags: string[];
};

const UA = "Vitraa/1.0 (marketplace local)";
const CNPJ_API = "https://brasilapi.com.br/api/cnpj/v1/";

/** Consulta pública do CNPJ (dados da Receita). null = não existe; undefined = serviço fora */
export async function lookupCnpj(cnpj: string): Promise<CnpjInfo | null | undefined> {
  try {
    const res = await fetch(CNPJ_API + cnpj, {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (res.status === 404) return null;
    if (!res.ok) return undefined;
    const j = (await res.json()) as Record<string, unknown>;
    const str = (k: string) => (typeof j[k] === "string" ? (j[k] as string).trim() : "");
    return {
      razaoSocial: str("razao_social"),
      nomeFantasia: str("nome_fantasia"),
      situacao: str("descricao_situacao_cadastral").toUpperCase(),
      municipio: str("municipio"),
      uf: str("uf"),
      atividade: str("cnae_fiscal_descricao"),
      abertura: str("data_inicio_atividade"),
    };
  } catch {
    return undefined;
  }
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

export async function gatherFacts(storeId: string): Promise<StoreFacts | null> {
  const s = await db.store.findUnique({
    where: { id: storeId },
    include: { category: { select: { name: true } }, owner: { select: { name: true, email: true } } },
  });
  if (!s) return null;

  const checks: Check[] = [];
  const hardFlags: string[] = [];
  const doc = onlyDigits(s.document ?? "") || null;
  const kind = doc ? documentKind(doc) : null;
  let cnpj: CnpjInfo | null = null;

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
        detail: `${r.razaoSocial || "Sem razão social"}${r.nomeFantasia ? ` (${r.nomeFantasia})` : ""} · situação ${r.situacao || "desconhecida"}.`,
      });
      if (!active) hardFlags.push(`CNPJ com situação ${r.situacao || "desconhecida"} na Receita.`);
      if (r.municipio)
        checks.push({
          label: "Cidade do CNPJ",
          state: sameText(r.municipio, s.city) ? "ok" : "atencao",
          detail: `Receita: ${r.municipio}/${r.uf}. Cadastro: ${s.city}/${s.state}.`,
        });
    }
  }

  // loja repetida (mesmo documento ou WhatsApp em outra loja)
  const wa = onlyDigits(s.whatsapp ?? "");
  const others = await db.store.findMany({
    where: {
      id: { not: s.id },
      OR: [...(doc ? [{ document: doc }] : []), ...(wa.length >= 10 ? [{ whatsapp: { endsWith: wa.slice(-9) } }] : [])],
    },
    select: { name: true, status: true, document: true, ownerId: true },
    take: 10,
  });
  const banned = others.filter((o) => o.status === "SUSPENDED" || o.status === "DELETED");
  if (banned.length) {
    checks.push({
      label: "Cadastro repetido",
      state: "problema",
      detail: `Mesmo documento ou WhatsApp de loja suspensa ou excluída: ${banned.map((o) => o.name).join(", ")}.`,
    });
    hardFlags.push("Dados iguais aos de uma loja suspensa ou excluída.");
  } else if (others.length) {
    const sameOwner = others.every((o) => o.ownerId === s.ownerId);
    checks.push({
      label: "Cadastro repetido",
      state: "atencao",
      detail: `${sameOwner ? "Mesmo dono de" : "Mesmo documento ou WhatsApp de"}: ${others.map((o) => o.name).join(", ")}.`,
    });
    if (!sameOwner) hardFlags.push("Documento ou WhatsApp já usado por outra conta.");
  } else checks.push({ label: "Cadastro repetido", state: "ok", detail: "Nenhuma outra loja com o mesmo documento ou WhatsApp." });

  // nome de teste
  if (TEST_NAME.test(s.name.trim())) {
    checks.push({ label: "Nome da loja", state: "problema", detail: `“${s.name}” parece nome de teste.` });
    hardFlags.push("Nome com cara de teste.");
  }

  // e-mail descartável
  const email = s.email ?? s.owner.email;
  if (email && THROWAWAY.test(email)) {
    checks.push({ label: "E-mail", state: "problema", detail: "E-mail temporário (descartável)." });
    hardFlags.push("E-mail descartável.");
  }

  return {
    store: {
      id: s.id,
      name: s.name,
      status: s.status,
      category: s.category.name,
      otherCategory: s.categoryOther,
      tagline: s.tagline,
      city: s.city,
      state: s.state,
      neighborhood: s.neighborhood,
      address: s.address,
      whatsapp: s.whatsapp,
      email,
      document: doc ? formatDocument(doc) : null,
      documentKind: kind,
      instagram: s.instagram,
      website: s.website,
      ownerName: s.owner.name,
      createdAt: s.createdAt.toISOString(),
    },
    cnpj,
    checks,
    hardFlags,
  };
}
