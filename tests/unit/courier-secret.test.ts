import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { courierSecretReady, cpfHash, emailCodeHash, open, openBytes, seal, sealBytes } from "@/lib/courier/secret";

const SECRET = "segredo-so-deste-teste-0123456789-abcdef";
const CPF = "52998224725";

beforeEach(() => void vi.stubEnv("COURIER_SECRET", SECRET));
afterEach(() => vi.unstubAllEnvs());

const thrown = (run: () => unknown) => {
  try {
    run();
  } catch (e) {
    return `${(e as Error).message} ${(e as Error).stack}`;
  }
  throw new Error("não lançou");
};

describe("texto cifrado", () => {
  it("vai e volta, com acento e vazio", () => {
    for (const text of ["João da Silva, 529.982.247-25", "", "x".repeat(20_000)]) {
      const sealed = seal(text, "cpf");
      expect(sealed.startsWith("v1.")).toBe(true);
      expect(open(sealed, "cpf")).toBe(text);
    }
    expect(seal(CPF, "cpf")).not.toContain(CPF);
  });

  it("o mesmo texto cifrado duas vezes sai diferente", () => {
    expect(seal(CPF, "cpf")).not.toBe(seal(CPF, "cpf"));
  });

  it("qualquer letra trocada não abre", () => {
    const sealed = seal(CPF, "cpf");
    for (let i = 0; i < sealed.length; i++) {
      for (const c of ["A", "B"]) {
        if (sealed[i] === c) continue;
        expect(open(sealed.slice(0, i) + c + sealed.slice(i + 1), "cpf"), `letra ${i}`).toBeNull();
      }
    }
    for (const wrong of ["", "v1.", "v1.a.b.c", `${sealed}.x`, `${sealed}A`, sealed.slice(0, -1), null, undefined]) expect(open(wrong, "cpf")).toBeNull();
  });

  it("não abre com o nome de outro campo nem com outro segredo", () => {
    const sealed = seal(CPF, "cpf");
    expect(open(sealed, "pix")).toBeNull();
    vi.stubEnv("COURIER_SECRET", `${SECRET}-outro`);
    expect(open(sealed, "cpf")).toBeNull();
  });
});

describe("arquivo cifrado", () => {
  it("vai e volta, começa com a versão e não mostra o conteúdo", () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...Array(500).fill(7)]);
    const sealed = sealBytes(jpeg, "file");
    expect(sealed[0]).toBe(1);
    expect(Buffer.from(sealed).includes(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(false);
    expect(Buffer.from(openBytes(sealed, "file")!).equals(Buffer.from(jpeg))).toBe(true);
    expect(openBytes(sealed, "outro")).toBeNull();
    for (const i of [0, 1, 13, 29, sealed.length - 1]) {
      const bad = Uint8Array.from(sealed);
      bad[i] ^= 1;
      expect(openBytes(bad, "file"), `byte ${i}`).toBeNull();
    }
    expect(openBytes(new Uint8Array(), "file")).toBeNull();
    expect(openBytes(sealed.slice(0, 20), "file")).toBeNull();
  });
});

describe("sem segredo", () => {
  it("vazio, curto ou igual ao AUTH_SECRET não serve, e o erro não leva o texto", () => {
    expect(courierSecretReady()).toBe(true);
    vi.stubEnv("AUTH_SECRET", SECRET);
    expect(courierSecretReady()).toBe(false);
    vi.stubEnv("AUTH_SECRET", "outro-valor");
    const sealed = seal(CPF, "cpf");
    for (const bad of ["", "   ", "curto", "x".repeat(31), ` ${"x".repeat(31)} `]) {
      vi.stubEnv("COURIER_SECRET", bad);
      expect(courierSecretReady()).toBe(false);
      for (const run of [() => seal(CPF, "cpf"), () => sealBytes(Buffer.from(CPF), "file"), () => cpfHash(CPF), () => emailCodeHash("u1", "483112")]) {
        const text = thrown(run);
        expect(text).toContain("COURIER_SECRET");
        expect(text).not.toContain(CPF);
        expect(text).not.toContain("483112");
      }
      expect(open(sealed, "cpf")).toBeNull();
      expect(openBytes(Uint8Array.from([1, 2, 3]), "file")).toBeNull();
    }
  });
});

describe("códigos sem volta", () => {
  it("o do CPF é sempre o mesmo e não é um SHA-256 simples", () => {
    expect(cpfHash(CPF)).toBe(cpfHash(CPF));
    expect(cpfHash(CPF)).not.toBe(cpfHash("11144477735"));
    expect(cpfHash(CPF)).not.toBe(createHash("sha256").update(CPF).digest("hex"));
    expect(cpfHash(CPF)).not.toContain(CPF);
    vi.stubEnv("COURIER_SECRET", `${SECRET}-outro`);
    const other = cpfHash(CPF);
    vi.stubEnv("COURIER_SECRET", SECRET);
    expect(cpfHash(CPF)).not.toBe(other);
  });

  it("CPF com ponto ou letra é erro de quem chamou, sem repetir o valor", () => {
    // com pontuação daria outro código, e o CPF repetido passaria
    expect(thrown(() => cpfHash("529.982.247-25"))).not.toContain("529.982");
  });

  it("o do e-mail muda de pessoa para pessoa", () => {
    expect(emailCodeHash("u1", "483112")).toBe(emailCodeHash("u1", "483112"));
    expect(emailCodeHash("u1", "483112")).not.toBe(emailCodeHash("u2", "483112"));
    expect(emailCodeHash("u1", "483112")).not.toBe(emailCodeHash("u1", "483113"));
  });
});

describe("o que já está guardado", () => {
  it("continua abrindo depois que a cifra virou cofre compartilhado", () => {
    // amostra feita com o código de antes da mudança, com o segredo deste teste
    expect(open("v1.pf0rw8PxFFzpjcDG.ycaN3V-enNoKFLxgpOLqZw.AHrudcADzy8-dWJ3yzJK2P8", "contract")).toBe("contrato do teste");
    const file = Buffer.from("AVZFhYXTn1kqY72wM48oWEdKtXohDbzwJqSycHXV73sIMlhFZ46qRydLU9zZ", "base64url");
    expect(Buffer.from(openBytes(file, "file:1")!).toString()).toBe("arquivo do teste");
    expect(cpfHash(CPF)).toBe("dda3050b299572ac39ae6fa0de892d98c12c0f07dc67087d194f8fdd5174ad3c");
    expect(emailCodeHash("u1", "123456")).toBe("fc8c3f0e0178c00c35913ae7662d456ed8fc4899ec0f0a3efcaa16b49a862c40");
  });
});
