import { STORE_STATUS_LABEL, type StoreStatus } from "./constants";
import { NO_HOURS_LABEL, type OpenState } from "./hours";

/**
 * O que o painel diz e mostra conforme a situação da loja (em análise, no ar, recusada, suspensa).
 * Funções puras: servem a páginas do servidor e a componentes do navegador.
 */

/** Endereço da loja no app, ou null fora do ar: sem estar aprovada a página responde 404 até para o dono */
export function publicStoreHref(store: { slug: string; status: string }, hash = ""): string | null {
  return store.status === "ACTIVE" ? `/loja/${store.slug}${hash}` : null;
}

/** Boas-vindas depois do cadastro: "live" = já está no ar, "pending" = em análise, null = recusada ou suspensa (não há o que festejar) */
export function welcomeKind(status: string): "live" | "pending" | null {
  return status === "ACTIVE" ? "live" : status === "PENDING" ? "pending" : null;
}

/** Mensagem depois de salvar "Minha loja" */
export function storeSavedMessage(status: string): string {
  if (status === "ACTIVE") return "Pronto! Sua loja foi atualizada e já aparece assim no app.";
  if (status === "PENDING") return "Pronto! Salvamos. Sua loja ainda está em análise: conferimos de novo e avisamos quando entrar no ar.";
  return "Pronto! Salvamos. Sua loja está fora do ar: fale com o suporte do Vitraa para voltar.";
}

/** Situação da loja no topo do painel (`short` cabe na barra lateral, que é estreita) */
export function panelStatus(status: string, hours: OpenState): { tone: string; text: string; label: string; short: string } {
  const say = (tone: string, text: string, label: string, short = label) => ({ tone, text, label, short });
  if (status !== "ACTIVE") return say("bg-amber", "text-fg-2", STORE_STATUS_LABEL[status as StoreStatus] ?? status);
  if (hours.open) {
    const until = hours.label.replace("Aberto ", "");
    return say("bg-mint", "text-mint", `Aberta agora · ${until}`, `Aberta · ${until}`);
  }
  // sem horário cadastrado a loja recebe pedidos a qualquer hora: dizer "Fechada" seria mentira
  if (hours.label === NO_HOURS_LABEL) return say("bg-amber", "text-fg-2", NO_HOURS_LABEL);
  return say("bg-fg-3", "text-fg-2", `Fechada · ${hours.label.replace(/^(Abre|Sem) /, (w) => w.toLowerCase())}`);
}
