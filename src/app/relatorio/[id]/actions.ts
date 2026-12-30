"use server";

import { z } from "zod";
import { openReport, type OpenedReport } from "@/lib/clients/report";
import { clientIp } from "@/lib/rate-limit";

const input = z.object({
  id: z.string().max(64),
  token: z.string().max(64),
  birth: z.object({ day: z.number().int().min(1).max(31), month: z.number().int().min(1).max(12) }).nullable(),
});

/** Aberta para quem tem o link: quem confere é openReport */
export async function showReport(id: string, token: string, birth: { day: number; month: number } | null): Promise<OpenedReport> {
  const p = input.safeParse({ id, token, birth });
  if (!p.success) return { state: "gone" };
  return openReport(p.data.id, p.data.token, p.data.birth, await clientIp());
}
