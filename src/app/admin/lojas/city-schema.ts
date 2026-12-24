import { z } from "zod";
import { SERVED_CITIES } from "@/lib/served-cities";

/** Código do IBGE vindo do formulário → cidade atendida (nome e estado saem da lista, nunca do formulário) */
export const servedCityId = z.string({ error: "Escolha a cidade." }).transform((v, ctx) => {
  const city = SERVED_CITIES.find((c) => String(c.id) === v);
  if (city) return city;
  ctx.addIssue({ code: "custom", message: "Escolha a cidade." });
  return z.NEVER;
});
