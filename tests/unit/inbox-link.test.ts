import { describe, expect, it } from "vitest";
import { inboxFor } from "@/lib/inbox-link";

describe("inboxFor", () => {
  it("reconhece os provedores comuns", () => {
    expect(inboxFor("ana@gmail.com")?.label).toBe("Abrir o Gmail");
    expect(inboxFor("ana@GMAIL.com")?.href).toContain("mail.google.com");
    expect(inboxFor("ana@hotmail.com")?.label).toBe("Abrir o Outlook");
    expect(inboxFor("ana@outlook.com.br")?.label).toBe("Abrir o Outlook");
    expect(inboxFor("ana@yahoo.com.br")?.label).toBe("Abrir o Yahoo Mail");
    expect(inboxFor("ana@icloud.com")?.label).toBe("Abrir o iCloud Mail");
    expect(inboxFor("ana@bol.com.br")?.label).toBe("Abrir o UOL Mail");
  });

  it("não inventa atalho para domínios desconhecidos", () => {
    expect(inboxFor("ana@empresa.com.br")).toBeNull();
    expect(inboxFor("sem-arroba")).toBeNull();
    expect(inboxFor("ana@gmail.com.evil.io")).toBeNull();
  });
});
