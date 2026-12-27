/** O arquivo que a loja baixa é o que está em tools/windows, e nada além disso. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OUT, build } from "../../tools/windows/gerar.mjs";
import { WINDOWS_APP } from "@/lib/printer/windows-app";

const code = readFileSync(join(process.cwd(), "tools/windows/VitraaImpressora.cs"), "utf8");

describe("programa do Windows", () => {
  it("o arquivo servido é o gerado (rode: node tools/windows/gerar.mjs)", () => {
    expect(existsSync(join(process.cwd(), "public", WINDOWS_APP.file))).toBe(true);
    expect(readFileSync(OUT, "utf8") === build()).toBe(true);
  });
  it("fala só com o site, de dentro do computador, nas portas que o painel procura", () => {
    expect(code).toContain('Site = "https://vitraa.com.br"');
    expect(code).toContain("new TcpListener(IPAddress.Loopback, port)");
    expect(code).toContain(`Ports = { ${WINDOWS_APP.ports.join(", ")} }`);
    expect(code).toContain(`Version = ${WINDOWS_APP.version};`);
    expect(code).not.toMatch(/IPAddress\.Any|WebClient|HttpWebRequest|HttpClient|DownloadFile|powershell|FromBase64/i);
  });
  it("todo aviso que o programa dá tem um texto no painel", async () => {
    const { APP_ERRORS } = await import("@/lib/printer/windows-app");
    const said = [...code.matchAll(/(?:Fail\(|return |\? |: )"([a-z]{4,12})"/g)].map((m) => m[1]).filter((w) => !["cupom", "escritorio", "outra", "true", "false", "null"].includes(w));
    expect(said.length).toBeGreaterThan(5);
    for (const w of said) expect([w, Object.hasOwn(APP_ERRORS, w)]).toEqual([w, true]);
  });
});
