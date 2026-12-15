import { describe, expect, it } from "vitest";
import { readableOn } from "@/lib/utils";

describe("readableOn", () => {
  it("escolhe a cor de texto com mais contraste", () => {
    expect(readableOn("#000000")).toBe("#F5F5F5");
    expect(readableOn("#FFFFFF")).toBe("#0B0B0B");
    // tons médios (coral, verde-água) liam mal com branco
    expect(readableOn("#EE5641")).toBe("#0B0B0B");
    expect(readableOn("#14B8A6")).toBe("#0B0B0B");
    expect(readableOn("#1E3A8A")).toBe("#F5F5F5");
    expect(readableOn("lixo")).toBe("#F5F5F5");
  });
});
