import "server-only";
import { importPKCS8, SignJWT } from "jose";
import { siteUrl } from "./site";

/* ==========================================================================
   Google Wallet (Carteira do Google): monta a classe (uma por loja) e o objeto
   (um por cartão), assina o link de "salvar na carteira" e fala com a API.
   Sem as 3 variáveis o recurso fica desligado. Nada aqui toca o banco: quem
   sincroniza é google-wallet-sync.ts.
   ========================================================================== */

const API = "https://walletobjects.googleapis.com/walletobjects/v1";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/wallet_object.issuer";
const SAVE_URL = "https://pay.google.com/gp/v/save/";

export class WalletError extends Error {}

function env() {
  const issuer = process.env.GOOGLE_WALLET_ISSUER_ID?.trim() ?? "";
  const email = process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL?.trim() ?? "";
  // a chave costuma vir numa linha só, com "\n" escrito no lugar das quebras
  const key = (process.env.GOOGLE_WALLET_PRIVATE_KEY ?? "").replace(/\\n/g, "\n").trim();
  return { issuer, email, key };
}

export function walletEnabled(): boolean {
  const { issuer, email, key } = env();
  return Boolean(issuer && email && key);
}

/**
 * O Google já liberou a publicação? Até lá a conta fica em modo de demonstração e só
 * as contas de teste do emissor conseguem salvar; para o resto a página do Google dá erro.
 * Liga com GOOGLE_WALLET_PUBLIC=1 depois da aprovação.
 */
export function walletPublic(): boolean {
  return process.env.GOOGLE_WALLET_PUBLIC?.trim() === "1";
}

/** Quem vê o botão: todo mundo depois da aprovação; antes, só o admin (para testar) */
export function walletOpenTo(role: string | undefined): boolean {
  return walletEnabled() && (walletPublic() || role === "ADMIN");
}

function issuer() {
  const { issuer: id } = env();
  if (!id) throw new WalletError("Carteira do Google não configurada.");
  return id;
}

/** ids só com letras, números, ".", "_" e "-" (regra do Google) */
const safe = (s: string) => s.replace(/[^\w.-]/g, "_");
export const walletClassId = (storeId: string) => `${issuer()}.store-${safe(storeId)}`;
export const walletObjectId = (cardId: string) => `${issuer()}.card-${safe(cardId)}`;

export type WalletStore = {
  id: string;
  name: string;
  /** nome do cartão ("Clube da Doceria" ou "Cartão fidelidade") */
  programName: string;
  logoUrl: string;
  /** #RRGGBB */
  color: string;
  paused: boolean;
  storeUrl: string;
  /** ponto da loja para o aviso "você está perto" (null = sem ponto ou sem endereço público) */
  location: { lat: number; lng: number } | null;
};

export type WalletCard = {
  id: string;
  storeId: string;
  /** só o primeiro nome do cliente vai para o Google */
  firstName: string;
  stamps: number;
  goal: number;
  rewards: number;
  /** "1 Bolo de pote de ninho" */
  rewardLine: string;
  /** "Faltam 3 compras para ganhar …" */
  progressLine: string;
  /** "A cada 8 compras, ganhe …" */
  rulesLine: string;
  /** faixa de selos (imagem pública assinada, sem dado pessoal) */
  heroUrl: string;
  storeUrl: string;
  active: boolean;
};

const text = (id: string, header: string, body: string) => ({ id, header, body });
const path = (fieldPath: string) => ({ firstValue: { fields: [{ fieldPath }] } });
const field = (id: string) => path(`object.textModulesData['${id}']`);
const PAUSED = "Programa pausado pela loja";

export function buildClass(s: WalletStore): Record<string, unknown> {
  return {
    id: walletClassId(s.id),
    issuerName: s.name.slice(0, 60),
    programName: s.programName.slice(0, 60),
    programLogo: { sourceUri: { uri: s.logoUrl }, contentDescription: { defaultValue: { language: "pt-BR", value: `Logo de ${s.name}` } } },
    hexBackgroundColor: s.color,
    reviewStatus: "UNDER_REVIEW",
    countryCode: "BR",
    accountNameLabel: "Cliente",
    multipleDevicesAndHoldersAllowedStatus: "ONE_USER_ALL_DEVICES",
    classTemplateInfo: {
      // frente do cartão: Selos | Prêmio (e a faixa de selos, que é a imagem do objeto)
      cardTemplateOverride: { cardRowTemplateInfos: [{ twoItems: { startItem: field("selos"), endItem: field("premio") } }] },
      // detalhes: só o que a frente não diz (a lista padrão do Google repetia tudo)
      detailsTemplateOverride: {
        detailsItemInfos: [
          ...(s.paused ? [path("class.textModulesData['aviso']")] : []),
          field("progresso"),
          field("regra"),
          path("object.linksModuleData.uris['pedir']"),
          path("class.linksModuleData.uris['cartao']"),
        ].map((item) => ({ item })),
      },
    },
    textModulesData: s.paused ? [text("aviso", "Aviso da loja", PAUSED)] : [],
    // cliente perto da loja: o próprio Google mostra o cartão na tela do celular (ele decide a
    // distância e o texto). Lista vazia apaga o ponto antigo; programa pausado não chama ninguém
    merchantLocations: s.location && !s.paused ? [{ latitude: s.location.lat, longitude: s.location.lng }] : [],
    linksModuleData: { uris: [{ id: "cartao", uri: `${s.storeUrl}/cartao`, description: "Ver o cartão no Vitraa" }] },
    messages: s.paused
      ? [{ id: "pausado", header: s.name.slice(0, 60), body: PAUSED, messageType: "TEXT" }]
      : [],
  };
}

export function buildObject(c: WalletCard): Record<string, unknown> {
  const ready = c.rewards > 0;
  return {
    id: walletObjectId(c.id),
    classId: walletClassId(c.storeId),
    state: c.active ? "ACTIVE" : "INACTIVE",
    accountName: c.firstName.slice(0, 20),
    loyaltyPoints: { label: "Selos", balance: { string: `${ready ? c.goal : c.stamps} de ${c.goal}` } },
    secondaryLoyaltyPoints: { label: "Prêmios", balance: { string: String(c.rewards) } },
    heroImage: { sourceUri: { uri: c.heroUrl }, contentDescription: { defaultValue: { language: "pt-BR", value: `${c.stamps} de ${c.goal} selos` } } },
    textModulesData: [
      text("selos", "Selos", `${ready ? c.goal : c.stamps} de ${c.goal}`),
      text("premio", !ready ? "Prêmio" : c.rewards === 1 ? "Prêmio liberado" : `${c.rewards} prêmios liberados`, c.rewardLine),
      text("progresso", "Seu progresso", c.progressLine),
      text("regra", "Como funciona", c.rulesLine),
    ],
    linksModuleData: { uris: [{ id: "pedir", uri: c.storeUrl, description: "Fazer pedido no Vitraa" }] },
  };
}

let keyCache: { pem: string; key: CryptoKey } | null = null;
async function privateKey() {
  const { key } = env();
  if (!key) throw new WalletError("Carteira do Google não configurada.");
  if (keyCache?.pem !== key) keyCache = { pem: key, key: await importPKCS8(key, "RS256") };
  return keyCache.key;
}

/** Link "Adicionar à Carteira do Google" para estes objetos (já criados na API) */
export async function saveUrl(objectIds: string[]): Promise<string> {
  const { email } = env();
  if (!walletEnabled()) throw new WalletError("Carteira do Google não configurada.");
  const site = new URL(siteUrl()).origin;
  const jwt = await new SignJWT({
    typ: "savetowallet",
    origins: [site],
    payload: { loyaltyObjects: objectIds.map((id) => ({ id })) },
  })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(email)
    .setAudience("google")
    .setIssuedAt()
    .sign(await privateKey());
  return SAVE_URL + jwt;
}

/* token da conta de serviço: guardado em memória até 5 min antes de vencer */
let token: { value: string; until: number } | null = null;
export function resetWalletToken() {
  token = null;
}

async function accessToken() {
  if (token && token.until > Date.now()) return token.value;
  const { email } = env();
  const assertion = await new SignJWT({ scope: SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(email)
    .setAudience(TOKEN_URL)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(await privateKey());
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!res.ok || !data.access_token) throw new WalletError(`Token do Google Wallet recusado (${res.status}).`);
  token = { value: data.access_token, until: Date.now() + Math.max(60, (data.expires_in ?? 3600) - 300) * 1000 };
  return token.value;
}

/** Chamada à API do Google Wallet (status e corpo; quem chama decide o que é erro) */
export async function walletRequest(
  method: "GET" | "POST" | "PATCH" | "PUT",
  path: string,
  body?: unknown,
): Promise<{ status: number; json: unknown }> {
  if (!walletEnabled()) throw new WalletError("Carteira do Google não configurada.");
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${await accessToken()}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 401) token = null;
  return { status: res.status, json: await res.json().catch(() => null) };
}
