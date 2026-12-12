import { describe, expect, it } from "vitest";
import { isPushEndpoint, pushSubscriptionSchema } from "@/lib/push-endpoint";

describe("isPushEndpoint", () => {
  it("aceita os serviços de push dos navegadores", () => {
    expect(isPushEndpoint("https://fcm.googleapis.com/fcm/send/abc:APA91b")).toBe(true);
    expect(isPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/gAAAA")).toBe(true);
    expect(isPushEndpoint("https://web.push.apple.com/QGuQyavXutnMH")).toBe(true);
    expect(isPushEndpoint("https://wns2-bn3p.notify.windows.com/w/?token=x")).toBe(true);
  });

  it("recusa qualquer outro endereço (SSRF)", () => {
    expect(isPushEndpoint("https://example.com/hook")).toBe(false);
    expect(isPushEndpoint("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isPushEndpoint("https://localhost/x")).toBe(false);
    expect(isPushEndpoint("http://fcm.googleapis.com/fcm/send/x")).toBe(false);
    expect(isPushEndpoint("https://fcm.googleapis.com:8443/x")).toBe(false);
    expect(isPushEndpoint("https://user:pw@fcm.googleapis.com/x")).toBe(false);
    expect(isPushEndpoint("https://fcm.googleapis.com.evil.com/x")).toBe(false);
    expect(isPushEndpoint("https://evilpush.apple.com.attacker.net/x")).toBe(false);
    expect(isPushEndpoint("https://notify.windows.com.evil.io/x")).toBe(false);
    expect(isPushEndpoint("não é url")).toBe(false);
    expect(isPushEndpoint(null)).toBe(false);
  });

  it("o schema da inscrição usa a lista", () => {
    const keys = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
    expect(pushSubscriptionSchema.safeParse({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys }).success).toBe(true);
    expect(pushSubscriptionSchema.safeParse({ endpoint: "https://example.com/x", keys }).success).toBe(false);
  });
});
