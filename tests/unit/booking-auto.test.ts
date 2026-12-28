import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AutoAgenda } from "@/components/painel/auto-agenda";
import { BookingEditor } from "@/components/painel/booking-editor";
import { CHANGE_OPTIONS, withAuto, withChangeHours } from "@/components/painel/booking-auto";
import { CHANGE_HOURS, parseBooking, type Booking } from "@/lib/booking";
import { readStoreServiceFields } from "@/lib/service-product";
import { changedFields, STORE_FIELDS, type StoreField } from "@/lib/store-save";

const pros = [{ id: "p1", name: "Ana", days: [1, 2] }];
const base: Booking = { mode: "TIME", step: 15, pros };
const editor = (value: Booking) => renderToStaticMarkup(createElement(BookingEditor, { value, onChange: () => {}, openDays: [1, 2], periodOrders: 0, untimedServices: [] } as unknown as ComponentProps<typeof BookingEditor>, "agenda"));
/** o que o navegador manda no campo escondido */
const sent = (value: Booking) => /name="booking" value="([^"]*)"/.exec(editor(value))![1].replaceAll("&quot;", '"');

describe("confirmar sozinho e prazo do cliente", () => {
  it("ligar com o prazo vazio preenche 12 horas; com prazo escolhido, mantém", () => {
    expect(withAuto(base, true)).toEqual({ ...base, auto: true, changeHours: 12 });
    expect(withAuto({ ...base, changeHours: 48 }, true)).toEqual({ ...base, auto: true, changeHours: 48 });
  });

  it("desligar tira só o que a chave preencheu", () => {
    expect(withAuto(withAuto(base, true), false, true)).toEqual(base);
    expect(withAuto({ ...base, auto: true, changeHours: 12 }, false)).toEqual({ ...base, changeHours: 12 });
  });

  it("ligar e desligar volta ao que estava salvo: a tela não acusa mudança", () => {
    const values = (booking: Booking) => Object.fromEntries(STORE_FIELDS.map((k) => [k, k === "booking" ? booking : ""])) as Record<StoreField, unknown>;
    const saved = parseBooking({ ...base, auto: true, changeHours: 6 });
    const back = withAuto(withAuto(saved, false), true);
    expect(changedFields(values(saved), values(back), [])).toEqual([]);
    expect(changedFields(values(saved), values(withAuto(saved, false)), [])).toEqual(["booking"]);
    expect(changedFields(values(saved), values(withChangeHours(saved, 24)), [])).toEqual(["booking"]);
    expect(changedFields(values(saved), values(withChangeHours(withChangeHours(saved, 24), 6)), [])).toEqual([]);
  });

  it("só falando comigo tira o prazo e guarda o resto", () => {
    expect(withChangeHours({ ...base, auto: true, changeHours: 6 }, 0)).toEqual({ ...base, auto: true });
  });

  it("as pastilhas são os prazos que o servidor aceita", () => {
    expect(CHANGE_OPTIONS.map((o) => o.value)).toEqual([0, ...CHANGE_HOURS]);
  });
});

describe("tela do horário marcado", () => {
  it("o campo escondido leva os dois, e o servidor lê igual", () => {
    const value: Booking = { ...base, auto: true, changeHours: 24 };
    const fd = new FormData();
    fd.set("booking", sent(value));
    expect(readStoreServiceFields(fd).booking).toEqual(value);
  });

  it("mostra a chave e o prazo escolhido", () => {
    const html = renderToStaticMarkup(createElement(AutoAgenda, { value: { ...base, auto: true, changeHours: 12 }, onChange: () => {} }));
    expect(html).toContain("Agenda que anda sozinha");
    expect(html).toMatch(/role="switch"[^>]*checked=""/);
    expect(html).toMatch(/aria-checked="true"[^>]*>12 h</);
    expect(renderToStaticMarkup(createElement(AutoAgenda, { value: base, onChange: () => {} }))).toMatch(/aria-checked="true"[^>]*>Só falando comigo/);
  });

  it("por período não tem o cartão, mas o que estava ligado segue no campo", () => {
    const value: Booking = { ...base, mode: "PERIOD", auto: true, changeHours: 2 };
    expect(editor(value)).not.toContain("Agenda que anda sozinha");
    expect(JSON.parse(sent(value))).toEqual(value);
  });
});
