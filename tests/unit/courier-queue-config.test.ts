/** Fila dos lembretes da rede de motoboys: a rota que recebe existe e escuta o assunto que o app envia. */
import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { DAY_TOPIC } from "@/lib/courier/queue";
import { REMINDER_TOPIC } from "@/lib/scheduled-queue";

it("vercel.json, rota e código usam o mesmo assunto, que é só desta fila", () => {
  const file = "src/app/api/queues/motoboy/route.ts";
  const cfg = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as {
    functions: Record<string, { experimentalTriggers?: { type: string; topic: string }[] }>;
  };
  expect(existsSync(new URL(`../../${file}`, import.meta.url))).toBe(true);
  expect(cfg.functions[file]?.experimentalTriggers).toEqual([{ type: "queue/v2beta", topic: DAY_TOPIC }]);
  expect(DAY_TOPIC).not.toBe(REMINDER_TOPIC);
});
