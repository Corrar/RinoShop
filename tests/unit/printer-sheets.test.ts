import { describe, expect, it } from "vitest";
import { strips, type Bitmap } from "@/lib/printer/encode";
import { windowsShortcut } from "@/lib/printer/shortcut";

/** uma linha por letra: # tem tinta */
const bitmap = (rows: string): Bitmap => ({ bytesPerRow: 2, height: rows.length, data: Uint8Array.from([...rows].flatMap((r) => [0, r === "#" ? 1 : 0])) }) as Bitmap;

describe("folha para a impressão do Windows", () => {
  it("corta só no branco entre as linhas, sem perder nem repetir nada", () => {
    const b = bitmap("##........####...##..........#");
    const parts = strips(b);
    expect(parts).toEqual([[0, 6], [6, 24], [24, 30]]);
    expect(parts[0][0]).toBe(0);
    expect(parts.at(-1)![1]).toBe(b.height);
    parts.slice(1).forEach(([from], i) => expect(from).toBe(parts[i][1]));
  });
  it("bloco sem respiro fica inteiro; branco só no começo ou no fim não vira pedaço vazio", () => {
    expect(strips(bitmap("####"))).toEqual([[0, 4]]);
    expect(strips(bitmap("..........##"))).toEqual([[0, 12]]);
    expect(strips(bitmap("##.........."))).toEqual([[0, 12]]);
  });
});

describe("atalho do Windows", () => {
  const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0 Safari/537.36";
  it("abre o painel sem janela de impressão, num perfil só dele", () => {
    const t = windowsShortcut("https://vitraa.com.br", "/painel/pedidos", chrome);
    expect(t).toBe('cmd /c start "" chrome --kiosk-printing --no-first-run --user-data-dir="%LOCALAPPDATA%\\Vitraa" --app=https://vitraa.com.br/painel/pedidos');
    expect(windowsShortcut("https://vitraa.com.br", "/painel/pedidos", `${chrome} Edg/143.0`)).toContain('"" msedge --kiosk');
  });
  it("cabe no campo do Windows, que aceita 259 letras, mesmo na loja de nome comprido", () => {
    expect(windowsShortcut("https://vitraa.com.br", `/equipe/${"a".repeat(80)}`, chrome).length).toBeLessThan(260);
  });
});
