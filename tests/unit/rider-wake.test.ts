import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// a conferência retomada roda depois da resposta: sem o tempo da página antiga, ela seria cortada no meio
it("quem só usa o app também retoma a conferência parada, com o mesmo tempo da página antiga", () => {
  const max = (file: string) => readFileSync(file, "utf8").match(/^export const maxDuration = (\d+)/m)?.[1];
  const page = "src/app/motoboy/perfil/page.tsx";
  expect(readFileSync(page, "utf8")).toMatch(/await wakeCheck\(profile\)/);
  expect(max(page)).toBe(max("src/app/(site)/motoboys/meu/page.tsx"));
});
