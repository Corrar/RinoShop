import { z } from "zod";
import { MAX_FLAVOR_CHOICES, MAX_OPTION_CHOICES, MAX_OPTION_MINUTES } from "@/lib/cart";
import { AMOUNT_MAX, MEASURE_UNITS, SERVES_MAX } from "@/lib/measure";
import type { ChargeWire } from "./form";

/* O que chega do navegador em "Como você cobra?". Aqui só se confere o formato e o tamanho; preços, nomes e
   coerência ficam com `resolveCharge`, que diz qual campo está errado. */

const id = z.string().regex(/^[A-Za-z0-9_-]{1,24}$/);
const price = z.string().max(20);
const name = z.string().max(60);
const minutes = z.number().int().min(0).max(MAX_OPTION_MINUTES).optional();
const title = z.string().max(40);
/** linhas em branco não contam: a folga deixa a conferência dizer o limite certo */
const some = <T extends z.ZodType>(item: T, max: number) => z.array(item).max(max + 20);

const rows = some(z.object({ id, name, price, tier: title.optional(), minutes }), MAX_FLAVOR_CHOICES);
const list = { price, on: z.boolean(), rows };
const base = { title, flavorId: id, flavorAxis: z.enum(["size", "color"]).optional() };

const schema = z.discriminatedUnion("mode", [
  z.object({ ...base, mode: z.literal("fixed"), fixed: z.object(list) }),
  z.object({ ...base, mode: z.literal("from"), fixed: z.object(list) }),
  z.object({
    ...base,
    mode: z.literal("measure"),
    measure: z.object({
      ...list,
      unit: z.enum(MEASURE_UNITS),
      min: z.number().int().min(1).max(AMOUNT_MAX),
      step: z.number().int().min(1).max(AMOUNT_MAX),
      weigh: z.boolean(),
      serves: z.number().int().min(1).max(SERVES_MAX).optional(),
      finishes: some(z.object({ id, name, price, how: z.enum(["included", "per", "once"]) }), MAX_OPTION_CHOICES),
    }),
  }),
  z.object({
    ...base,
    mode: z.literal("qty"),
    qty: z.object({
      id,
      name: title,
      on: z.boolean(),
      packs: some(z.object({ id, name, price, units: z.number().int().min(1).max(99_999).optional(), minutes }), MAX_OPTION_CHOICES),
      tiers: z.array(z.object({ key: id, name: title, prices: z.record(id, price), items: some(z.object({ id, name, minutes }), MAX_FLAVOR_CHOICES) })).max(MAX_FLAVOR_CHOICES + 20),
    }),
  }),
  z.object({ ...base, mode: z.literal("quote"), quote: z.object({ on: z.boolean(), price }) }),
]);

/** a lista mais cheia (40 sabores e 20 quantidades em grupos próprios) cabe folgada */
const JSON_MAX = 80_000;

/** null = não deu para ler */
export function readWire(raw: FormDataEntryValue | null): ChargeWire | null {
  if (typeof raw !== "string" || !raw || raw.length > JSON_MAX) return null;
  try {
    return schema.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}
