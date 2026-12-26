import { z } from "zod";
import { intField, moneyField, multilineText, optionalPhone, optionalText } from "@/components/painel/schemas";
import { isOwnImage } from "./images";
import { cleanFeatures, cleanPayments, FUELS, GEARBOXES, VEHICLE_KINDS, VEHICLE_MAX_PHOTOS } from "./vehicles";

/** Validação do formulário de veículo do painel (criar e editar) */

/** abaixo disso quase sempre faltaram os zeros ("45" para 45 mil) */
const MIN_PRICE_CENTS = 50_000;

const text = (max: number) => z.string().trim().max(max, `Use até ${max} caracteres.`);

/** lista em JSON num campo escondido; torta vira null */
const jsonList = (raw: string | undefined): unknown[] | null => {
  try {
    const v: unknown = JSON.parse(raw || "[]");
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
};

const photos = z.string().transform((raw, ctx) => {
  const v = jsonList(raw);
  const fail = (message: string) => {
    ctx.addIssue({ code: "custom", message });
    return z.NEVER;
  };
  if (!v || !v.every((u) => typeof u === "string" && isOwnImage(u))) return fail("Envie as fotos pelo botão de foto.");
  const list = [...new Set(v as string[])];
  if (!list.length) return fail("Envie pelo menos uma foto do veículo.");
  if (list.length > VEHICLE_MAX_PHOTOS) return fail(`Use até ${VEHICLE_MAX_PHOTOS} fotos por veículo.`);
  return list;
});

const code = (map: Record<string, string>) =>
  z
    .string()
    .optional()
    .transform((v) => (v && Object.hasOwn(map, v) ? v : ""));

/** `now` entra como parâmetro: o ano mais alto aceito anda com o calendário */
export const vehicleInput = (now = new Date()) => {
  const top = now.getFullYear() + 1;
  return z
    .object({
      kind: z.enum(VEHICLE_KINDS, { message: "Escolha o tipo do veículo." }),
      brand: text(30).min(1, "Informe a marca."),
      model: text(40).min(1, "Informe o modelo."),
      version: text(60).default(""),
      yearMade: intField({ min: 1900, max: top, label: "um ano" }),
      yearModel: intField({ min: 1900, max: top + 1, label: "um ano" }),
      km: intField({ max: 3_000_000, label: "a quilometragem em número" }),
      price: moneyField({ label: "o preço", max: 1_000_000_000 /* R$ 10 milhões: caminhão novo passa de 1 */ }),
      fuel: code(FUELS),
      gearbox: code(GEARBOXES),
      color: text(24).default(""),
      features: z
        .string()
        .optional()
        .transform((v) => cleanFeatures(jsonList(v))),
      description: multilineText(2000).default(""),
      images: photos,
      payments: z
        .string()
        .optional()
        .transform((v) => cleanPayments(jsonList(v))),
      paymentNote: text(120).default(""),
      tradeNote: text(120).default(""),
      contactName: optionalText(40),
      contactPhone: optionalPhone,
    })
    .superRefine((v, ctx) => {
      if (v.price != null && v.price < MIN_PRICE_CENTS)
        ctx.addIssue({ code: "custom", path: ["price"], message: "Escreva o valor cheio, ex.: 45.000. Para não mostrar preço, deixe em branco." });
      if (v.yearMade != null && v.yearModel != null && (v.yearModel < v.yearMade || v.yearModel > v.yearMade + 1))
        ctx.addIssue({ code: "custom", path: ["yearModel"], message: "O ano do modelo é o mesmo da fabricação ou o seguinte." });
    });
};

export type VehicleInput = z.infer<ReturnType<typeof vehicleInput>>;
