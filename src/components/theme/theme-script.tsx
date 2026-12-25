import { headers } from "next/headers";
import { themeScript } from "@/lib/theme";
import { BarColorSync } from "./bar-color";

/** Aplica o tema escolhido no Perfil antes da primeira pintura (sem piscar claro → escuro) */
export async function ThemeScript() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <>
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript() }} />
      <BarColorSync />
    </>
  );
}
