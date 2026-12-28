/**
 * Fechar o pedido pelo WhatsApp: um toque cria o pedido no painel da loja e já abre o
 * WhatsApp da loja com a mensagem pronta (o cliente só toca em Enviar). O WhatsApp não
 * deixa site nenhum enviar sozinho, então o pedido no painel é o que garante a venda.
 */

export function orderButtonLabel(s: {
  sending: boolean;
  paused: boolean;
  closed: boolean;
  onlyQuote: boolean;
  /** a loja tem WhatsApp: o pedido segue para lá também */
  viaWhatsApp: boolean;
  openLabel: string;
  /** pedido para um horário escolhido (loja fechada agora) */
  scheduled?: boolean;
  /** horário marcado que entra confirmado: não depende de a loja responder */
  confirms?: boolean;
}): string {
  if (s.sending) return "Enviando pedido…";
  if (s.paused) return "Pedidos pausados";
  if (s.closed) return s.openLabel;
  if (s.scheduled) return s.viaWhatsApp ? "Agendar pelo WhatsApp" : "Agendar pedido";
  if (s.confirms) return "Marcar horário";
  if (s.viaWhatsApp) return s.onlyQuote ? "Orçamento pelo WhatsApp" : "Pedir pelo WhatsApp";
  return s.onlyQuote ? "Pedir orçamento" : "Fazer pedido";
}

/**
 * "https://wa.me/55…?text=…" → "whatsapp://send?phone=55…&text=…": o link do aplicativo
 * abre o WhatsApp sem tirar o cliente da tela do pedido (o wa.me navegaria a página).
 */
export function whatsappAppLink(web: string | null | undefined): string | null {
  if (!web) return null;
  let u: URL;
  try {
    u = new URL(web);
  } catch {
    return null;
  }
  if (u.hostname !== "wa.me") return null;
  const phone = u.pathname.replace(/\D/g, "");
  if (!phone) return null;
  const text = u.searchParams.get("text");
  return `whatsapp://send?phone=${phone}${text ? `&text=${encodeURIComponent(text)}` : ""}`;
}

/** Celular tem o aplicativo; no computador o pedido abre no WhatsApp Web (nova aba) */
export function opensWhatsAppApp(userAgent: string): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent);
}
