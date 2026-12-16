import "server-only";
import { cookies } from "next/headers";
import { APP_COOKIE, APP_PURCHASE_BLOCKED } from "./app-mode";

/** No servidor (páginas e ações): a pessoa está dentro do app Android? Ver app-mode.ts. */
export async function isAndroidApp(): Promise<boolean> {
  return (await cookies()).get(APP_COOKIE)?.value === "android";
}

/** null fora do app; dentro do app, o resultado de ação que recusa a compra. */
export async function blockPurchaseInApp(): Promise<{ ok: false; message: string } | null> {
  return (await isAndroidApp()) ? { ok: false, message: APP_PURCHASE_BLOCKED } : null;
}
