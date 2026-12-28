import { describe, expect, it } from "vitest";
import { orderButtonLabel, opensWhatsAppApp, whatsappAppLink } from "@/lib/order-whatsapp";

const base = { sending: false, paused: false, closed: false, onlyQuote: false, viaWhatsApp: true, openLabel: "Abre às 18:00" };

describe("orderButtonLabel", () => {
  it("loja com WhatsApp: o pedido sai pelo WhatsApp", () => {
    expect(orderButtonLabel(base)).toBe("Pedir pelo WhatsApp");
    expect(orderButtonLabel({ ...base, onlyQuote: true })).toBe("Orçamento pelo WhatsApp");
  });
  it("loja sem WhatsApp: continua Fazer pedido", () => {
    expect(orderButtonLabel({ ...base, viaWhatsApp: false })).toBe("Fazer pedido");
    expect(orderButtonLabel({ ...base, viaWhatsApp: false, onlyQuote: true })).toBe("Pedir orçamento");
  });
  it("horário que confirma na hora: marca, com ou sem WhatsApp", () => {
    expect(orderButtonLabel({ ...base, confirms: true })).toBe("Marcar horário");
    expect(orderButtonLabel({ ...base, confirms: true, viaWhatsApp: false })).toBe("Marcar horário");
    expect(orderButtonLabel({ ...base, confirms: true, paused: true })).toBe("Pedidos pausados");
  });
  it("estados da loja vêm antes", () => {
    expect(orderButtonLabel({ ...base, sending: true })).toBe("Enviando pedido…");
    expect(orderButtonLabel({ ...base, paused: true })).toBe("Pedidos pausados");
    expect(orderButtonLabel({ ...base, closed: true })).toBe("Abre às 18:00");
  });
});

describe("whatsappAppLink", () => {
  it("troca o wa.me pelo link do aplicativo, com a mesma mensagem", () => {
    const web = `https://wa.me/5518999990000?text=${encodeURIComponent("Pedido #0002\n1x Batata — R$ 20,00 & mais")}`;
    const app = whatsappAppLink(web);
    expect(app?.startsWith("whatsapp://send?phone=5518999990000&text=")).toBe(true);
    expect(new URL(app!.replace("whatsapp://", "https://x/")).searchParams.get("text")).toBe("Pedido #0002\n1x Batata — R$ 20,00 & mais");
  });
  it("sem texto ou link inválido", () => {
    expect(whatsappAppLink("https://wa.me/5518999990000")).toBe("whatsapp://send?phone=5518999990000");
    expect(whatsappAppLink("https://exemplo.com/x")).toBeNull();
    expect(whatsappAppLink(null)).toBeNull();
  });
});

describe("opensWhatsAppApp", () => {
  it("celular abre o aplicativo; computador abre o WhatsApp Web", () => {
    expect(opensWhatsAppApp("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148")).toBe(true);
    expect(opensWhatsAppApp("Mozilla/5.0 (Linux; Android 14; SM-A146M) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36")).toBe(true);
    expect(opensWhatsAppApp("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36")).toBe(false);
    expect(opensWhatsAppApp("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15")).toBe(false);
  });
});
