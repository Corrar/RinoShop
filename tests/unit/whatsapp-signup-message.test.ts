import { describe, expect, it } from "vitest";
import { readSignupMessage } from "@/lib/whatsapp/signup-message";

const fin = (event = "FINISH") => JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event, data: { waba_id: "111", phone_number_id: "222" } });

describe("mensagem do Cadastro Incorporado", () => {
  it("aceita só origens do facebook.com", () => {
    expect(readSignupMessage("https://www.facebook.com", fin())).toEqual({ done: { wabaId: "111", phoneNumberId: "222" } });
    expect(readSignupMessage("https://web.facebook.com", fin("FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING"))).toEqual({ done: { wabaId: "111", phoneNumberId: "222" } });
    expect(readSignupMessage("https://facebook.com.evil.com", fin())).toBeNull();
    expect(readSignupMessage("https://evilfacebook.com", fin())).toBeNull();
    expect(readSignupMessage("null", fin())).toBeNull();
  });
  it("cancelado e erro viram cancelado; outros tipos e lixo são ignorados", () => {
    expect(readSignupMessage("https://www.facebook.com", JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "CANCEL", data: {} }))).toEqual({ cancelled: true });
    expect(readSignupMessage("https://www.facebook.com", JSON.stringify({ type: "OUTRO", event: "FINISH" }))).toBeNull();
    expect(readSignupMessage("https://www.facebook.com", "{não é json")).toBeNull();
    expect(readSignupMessage("https://www.facebook.com", JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "FINISH", data: { waba_id: 1 } }))).toBeNull();
  });
});
