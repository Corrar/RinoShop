import { NextResponse } from "next/server";
import { REMINDER_TOPIC, reminderQueue } from "@/lib/scheduled-queue";

export const dynamic = "force-dynamic";

/** TEMPORÁRIO, só na prévia: prova que a fila entrega com atraso. Sai antes do merge. */
export async function GET() {
  if (process.env.VERCEL_ENV !== "preview") return NextResponse.json({ ok: false }, { status: 404 });
  const { messageId } = await reminderQueue.send(REMINDER_TOPIC, { orderId: "teste-da-fila" }, { delaySeconds: 45, retentionSeconds: 600 });
  return NextResponse.json({ ok: true, messageId, at: new Date().toISOString() });
}
