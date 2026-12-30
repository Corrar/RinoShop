"use server";

import { z } from "zod";
import { submitIntake, type IntakeInput, type SentIntake } from "@/lib/clients/intake";
import { clientIp } from "@/lib/rate-limit";

const text = z.string().max(3000).optional();
const input = z.object({
  id: z.string().max(64),
  token: z.string().max(64),
  said: z.object({ birth: text, sex: z.enum(["", "F", "M"]).optional(), goal: text, guardian: text, allergies: text, conditions: text, medicines: text, avoids: text, routine: text, consent: z.boolean() }),
});

/** Aberta para quem tem o link: quem confere é submitIntake */
export async function sendIntake(id: string, token: string, said: IntakeInput): Promise<SentIntake> {
  const p = input.safeParse({ id, token, said });
  if (!p.success) return { state: "gone" };
  return submitIntake(p.data.id, p.data.token, p.data.said, await clientIp());
}
