import "server-only";
import { db } from "@/lib/db";
import { checkAppSecret, checkAssets, exchangeCode, requestSync, subscribeApp, unsubscribeApp, WhatsAppApiError } from "./api";
import { signupEnabled, testNumberFor, whatsappOpenFor } from "./config";
import { connByStore, disconnectStore, otherHolder, saveConnection, WhatsAppError } from "./store";

/* ==========================================================================
   Fim do Cadastro Incorporado: o navegador do lojista manda o código (vale 5 min) e os ids
   do WABA e do número. Aqui trocamos o código pelo token, conferimos na Meta que o número é
   daquele WABA, assinamos os avisos do app e guardamos a conexão (token selado).
   ========================================================================== */

export type ConnectInput = { code: string; wabaId: string; phoneNumberId: string };
export type ConnectResult = { ok: boolean; message: string };

/** ids da Meta são números; o código é opaco, mas sem espaços e de tamanho limitado */
const ID_RE = /^\d{5,30}$|^[A-Za-z0-9_-]{2,64}$/;
const CODE_RE = /^[A-Za-z0-9_\-.#=]{4,1024}$/;

export function validConnectInput(i: Partial<ConnectInput>): i is ConnectInput {
  return (
    typeof i.code === "string" &&
    typeof i.wabaId === "string" &&
    typeof i.phoneNumberId === "string" &&
    CODE_RE.test(i.code) &&
    ID_RE.test(i.wabaId) &&
    ID_RE.test(i.phoneNumberId)
  );
}

const fail = (message: string): ConnectResult => ({ ok: false, message });

export async function connectStoreWhatsApp(storeId: string, input: Partial<ConnectInput>): Promise<ConnectResult> {
  const store = await db.store.findUnique({ where: { id: storeId }, select: { slug: true } });
  if (!store || !signupEnabled() || !whatsappOpenFor(store.slug)) return fail("A conexão com o WhatsApp ainda não está disponível.");
  if (!validConnectInput(input)) return fail("Os dados do cadastro vieram incompletos. Toque em Conectar de novo.");

  const other = await otherHolder(input.phoneNumberId, storeId);
  if (other && !other.free) return fail("Este número de WhatsApp já está ligado a outra loja do Vitraa.");

  let token: string;
  try {
    token = await exchangeCode(input.code);
  } catch (e) {
    logFail("exchange", e);
    return fail("O cadastro na Meta expirou ou foi recusado. Toque em Conectar de novo.");
  }

  try {
    const assets = await checkAssets(token, input.wabaId, input.phoneNumberId);
    await subscribeApp(token, input.wabaId);
    await saveConnection(storeId, { wabaId: input.wabaId, phoneNumberId: input.phoneNumberId, token, ...assets });
  } catch (e) {
    if (e instanceof WhatsAppError) return fail(e.message);
    logFail("assets", e);
    return fail("Não deu para confirmar o número com a Meta. Confira se escolheu o número da loja e tente de novo.");
  }

  // coexistência: a Meta pede a sincronização logo depois do cadastro (falha aqui só vai para o log)
  await requestSync(token, input.phoneNumberId);
  return { ok: true, message: "WhatsApp conectado. A partir de agora o Vitraa responde e avisa seus clientes por ele." };
}

/** Fase de teste: liga o número de teste da Meta (chave no servidor) à loja citada em WHATSAPP_STORES */
export async function connectTestNumber(storeId: string): Promise<ConnectResult> {
  const store = await db.store.findUnique({ where: { id: storeId }, select: { slug: true } });
  const test = store && testNumberFor(store.slug);
  if (!test) return fail("O número de teste não está liberado para esta loja.");
  try {
    if (!(await checkAppSecret(test.token, test.phoneNumberId)))
      return fail("A chave secreta (WHATSAPP_APP_SECRET na Vercel) não é a deste app da Meta. Copie de novo em Configurações do app > Básico, troque na Vercel e publique.");
    const assets = await checkAssets(test.token, test.wabaId, test.phoneNumberId);
    await subscribeApp(test.token, test.wabaId);
    await saveConnection(storeId, { ...test, ...assets });
  } catch (e) {
    if (e instanceof WhatsAppError) return fail(e.message);
    logFail("test", e);
    return fail("A Meta não aceitou a chave ou os números de identificação do teste. Confira as variáveis WHATSAPP_TEST_ na Vercel.");
  }
  return { ok: true, message: "Número de teste conectado." };
}

/**
 * Desliga o WhatsApp da loja (painel, ou loja que saiu do Vitraa): pede à Meta para parar de mandar as
 * mensagens dos clientes e só então apaga o token, que é o único que pode pedir isso. A assinatura é
 * da conta (WABA): se outra loja conectada usa a mesma, ela fica. Falha na Meta não segura a desconexão.
 */
export async function disconnectStoreWhatsApp(storeId: string) {
  try {
    const conn = await connByStore(storeId);
    const shared = conn && (await db.storeWhatsApp.count({ where: { wabaId: conn.wabaId, status: "CONNECTED", storeId: { not: storeId } } }));
    if (conn && !shared) await unsubscribeApp(conn.token, conn.wabaId);
  } catch (e) {
    console.error(JSON.stringify({ event: "wa_unsubscribe_failed", error: e instanceof Error ? e.message : "erro" }));
  }
  await disconnectStore(storeId);
}

function logFail(step: string, e: unknown) {
  console.error(JSON.stringify({ event: "wa_connect_failed", step, error: e instanceof WhatsAppApiError || e instanceof Error ? e.message : "erro" }));
}
