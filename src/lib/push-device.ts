import "server-only";
import { cookies } from "next/headers";
import { db } from "./db";
import { SESSION_COOKIE, verifySession } from "./session";

/**
 * Endereço do push deste aparelho, guardado num cookie quando os avisos são ligados. Ao sair
 * da conta, a inscrição dele é apagada: o celular emprestado para de receber os pedidos.
 */
export const PUSH_DEVICE_COOKIE = "rs_push";

export async function rememberPushDevice(endpoint: string) {
  (await cookies()).set(PUSH_DEVICE_COOKIE, endpoint, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
  });
}

/** Sair da conta neste aparelho: apaga a inscrição dele, só da conta que está saindo. Nunca lança. */
export async function forgetPushDevice() {
  try {
    const jar = await cookies();
    const endpoint = jar.get(PUSH_DEVICE_COOKIE)?.value;
    if (!endpoint) return;
    const session = await verifySession(jar.get(SESSION_COOKIE)?.value);
    if (session) await db.pushSubscription.deleteMany({ where: { userId: session.uid, endpoint } });
    jar.delete(PUSH_DEVICE_COOKIE);
  } catch (e) {
    console.error("[push] sair da conta: não deu para apagar a inscrição do aparelho", e);
  }
}
