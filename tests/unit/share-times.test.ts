/** Divulgar os horários livres de hoje: a mensagem pronta e os que ainda valem na hora do toque. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/painel/divulgar/actions", () => ({ markKitShared: async () => undefined }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {} }) }));
const { ShareTimes, stillFree, timesText } = await import("@/components/painel/home/share-times");

const URL = "https://exemplo.test/loja/barbearia-do-teo";
const DAY = "2027-03-12";
const at = (hhmm: string) => new Date(`${DAY}T${hhmm}:00-03:00`);

describe("mensagem", () => {
  it("diz as horas e o link", () => {
    expect(timesText(["14:00", "15:30", "17:00"], URL)).toBe(`Tenho horário hoje: 14:00, 15:30 e 17:00. Marque aqui: ${URL}`);
    expect(timesText(["14:00", "15:30"], URL)).toContain("hoje: 14:00 e 15:30.");
    expect(timesText(["14:00"], URL)).toContain("hoje: 14:00.");
  });
  it("muitos horários: os seis primeiros e outros, sem travessão", () => {
    const t = timesText(["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00"], URL);
    expect(t).toContain("12:00, 13:00 e outros.");
    expect(t).not.toContain("14:00");
    expect(t).not.toMatch(/[—–]/);
  });
});

describe("na hora do toque", () => {
  const times = ["14:00", "15:30", "17:00"];
  it("sai o que já passou ou está em cima da hora; no dia seguinte, tudo", () => {
    expect(stillFree(times, DAY, at("10:00"), "America/Sao_Paulo")).toEqual(times);
    expect(stillFree(times, DAY, at("13:31"), "America/Sao_Paulo")).toEqual(["15:30", "17:00"]);
    // em Três Lagoas ainda é uma hora antes
    expect(stillFree(times, DAY, at("13:31"), "America/Campo_Grande")).toEqual(times);
    expect(stillFree(times, DAY, new Date("2027-03-13T08:00:00-03:00"), "America/Sao_Paulo")).toEqual([]);
  });
});

describe("a linha", () => {
  const html = (times: string[], url: string | null = URL) => renderToStaticMarkup(createElement(ShareTimes, { times, url, day: DAY, tz: "America/Sao_Paulo" }));
  it("conta certo e tem um botão de 44 px", () => {
    expect(html(["14:00"])).toContain("1 horário livre<");
    const h = html(["14:00", "15:30"]);
    expect(h).toContain("2 horários livres<");
    expect(h).toContain("14:00 e 15:30");
    expect(h).toMatch(/<button[^>]*aria-label="Divulgar horários livres"[^>]*class="[^"]*h-11/);
  });
  it("cabe em 360 px: com muitos, só o próximo; a mensagem leva os outros", () => {
    const h = html(["12:30", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00"]);
    expect(h).toContain("7 horários livres<");
    expect(h).toContain("Próximo: 12:30<");
    expect(h).not.toContain("16:00");
  });
  it("loja sem link no ar: só a conta", () => {
    expect(html(["14:00"], null)).not.toContain("<button");
  });
});
