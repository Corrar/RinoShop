import { z } from "zod";
import { cleanLabel, FIRST_DAY, isDay, LABEL_MAX, MAX_CASH } from "./store-cash-rules";

/** O que o servidor aceita numa anotação do caixa. Fora de store-cash-rules para a tela não carregar o zod */

/** `today` no relógio da loja: anotação é do que já aconteceu */
export const cashInput = (today: string) =>
  z.object({
    kind: z.enum(["IN", "OUT"], { error: "Escolha se entrou ou saiu." }),
    amount: z.number({ error: "Confira o valor." }).int("Confira o valor.").min(1, "Escreva o valor. Exemplo: 35,00").max(MAX_CASH, "Valor alto demais."),
    label: z.string().max(400, "Texto longo demais.").transform(cleanLabel).pipe(z.string().max(LABEL_MAX, `Use até ${LABEL_MAX} letras.`)),
    day: z
      .string({ error: "Escolha o dia." })
      .refine((d) => isDay(d) && d >= FIRST_DAY, { error: "Confira o dia.", abort: true })
      .refine((d) => d <= today, "Este dia ainda não chegou."),
  });
export type CashInput = z.output<ReturnType<typeof cashInput>>;
