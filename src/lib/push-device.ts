import "server-only";
import { cookies } from "next/headers";
import { db } from "./db";
import { touchReach } from "./order-touch";
import { SESSION_COOKIE, verifySession } from "./session";

/**
 * Endereço do push deste aparelho, guardado num cookie quando os avisos são ligados. Ao sair
 * da conta, a inscrição dele é apagada: o celular emprestado para de receber os pedidos.
 */
export const PUSH_DEVICE_COOKIE = "rs_push";
/** O mesmo para o aviso de um orçamento ou matrícula da conta. Separado: rs_push é a inscrição da loja no painel */
export const WATCH_DEVICE_COOKIE = "rs_watch";

const remember = (cookie: string) => async (endpoint: string) => {
  (await cookies()).set(cookie, endpoint, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
  });
};
export const rememberPushDevice = remember(PUSH_DEVICE_COOKIE);
export const rememberWatchDevice = remember(WATCH_DEVICE_COOKIE);

/** Sair da conta neste aparelho: apaga a inscrição e os avisos dele, só da conta que está saindo. Nunca lança. */
export async function forgetPushDevice() {
  try {
    const jar = await cookies();
    const endpoint = jar.get(PUSH_DEVICE_COOKIE)?.value;
    const watching = jar.get(WATCH_DEVICE_COOKIE)?.value;
    if (!endpoint && !watching) return;
    const userId = (await verifySession(jar.get(SESSION_COOKIE)?.value))?.uid;
    if (userId && endpoint) await db.pushSubscription.deleteMany({ where: { userId, endpoint } });
    if (endpoint) jar.delete(PUSH_DEVICE_COOKIE);
    // rs_watch fica: é do aparelho, e vale para a próxima conta que sair dele
    if (userId && watching) {
      await db.quoteWatch.deleteMany({ where: { endpoint: watching, quote: { userId } } });
      await db.enrollmentWatch.deleteMany({ where: { endpoint: watching, enrollment: { userId } } });
      const watched = { endpoint: watching, order: { userId } };
      const ids = (await db.orderWatch.findMany({ where: watched, select: { orderId: true } })).map((w) => w.orderId);
      await db.orderWatch.deleteMany({ where: watched });
      if (ids.length) await touchReach({ id: { in: ids } });
    }
  } catch (e) {
    console.error("[push] sair da conta: não deu para apagar a inscrição do aparelho", e);
  }
}
