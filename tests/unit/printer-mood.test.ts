/** O palco da impressora conta de longe se está tudo bem: verde pronta, grafite precisa de alguém, vermelho por conectar. */
import { describe, expect, it } from "vitest";
import { printerMood } from "@/lib/printer/mood";

const ready = { state: "ready", error: null, ok: true, alone: true, low: false, queued: false } as const;

describe("situação da impressora", () => {
  it("só fica verde quando dá para esquecer dela", () => {
    expect(printerMood(ready)).toEqual({ tone: "ok", label: "Pronta" });
    expect(printerMood({ ...ready, state: "printing" })).toEqual({ tone: "ok", label: "Imprimindo" });
    expect(printerMood({ ...ready, low: true })).toEqual({ tone: "ok", label: "Papel acabando" });
  });
  it("precisa de alguém: grafite, com o motivo", () => {
    expect(printerMood({ ...ready, state: "lost" })).toEqual({ tone: "off", label: "Desconectada" });
    expect(printerMood({ ...ready, state: "error", error: "x" })).toEqual({ tone: "off", label: "Precisa de atenção" });
    // o teste recusado deixa um recado mesmo com ela conectada
    expect(printerMood({ ...ready, error: "x" })).toEqual({ tone: "off", label: "Precisa de atenção" });
    expect(printerMood({ ...ready, queued: true })).toEqual({ tone: "off", label: "Pedido na fila" });
  });
  it("ainda por terminar: vermelho", () => {
    expect(printerMood({ ...ready, state: "none" })).toEqual({ tone: "brand", label: null });
    expect(printerMood({ ...ready, ok: false })).toEqual({ tone: "brand", label: "Falta o teste" });
    expect(printerMood({ ...ready, ok: false, state: "printing" })).toEqual({ tone: "brand", label: "Imprimindo" });
    expect(printerMood({ ...ready, alone: false })).toEqual({ tone: "brand", label: "Abre uma janela" });
  });
});
