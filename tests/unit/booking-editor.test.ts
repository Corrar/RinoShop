import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BookingEditor } from "@/components/painel/booking-editor";
import type { Booking } from "@/lib/booking";

const value: Booking = { mode: "TIME", step: 30, pros: [{ id: "p1", name: "Ana", days: [1, 2, 3] }] };
const props = { value, onChange: () => {}, openDays: [1, 2, 3], periodOrders: 2, untimedServices: ["Escova"] } as unknown as ComponentProps<typeof BookingEditor>;
const html = renderToStaticMarkup(createElement(BookingEditor, props, "agenda"));
const classes = [...html.matchAll(/class="([^"]*)"/g)].map((m) => m[1].split(" "));

it("serviço sem duração: manda para a área com o nome que está no menu", () => {
  expect(html).toContain("Cadastre a duração em Serviços.");
  expect(html).not.toContain("Produtos");
});

describe("Agenda e serviço no celular de 360 px", () => {
  it("o campo do nome da profissional não impõe a própria largura ao cartão", () => {
    // sem w-full, a largura natural do campo (uns 260 px) somada à lixeira passava da tela e cortava o texto
    const input = /<input[^>]*aria-label="Nome da profissional 1"[^>]*>/.exec(html)?.[0] ?? "";
    expect(input).toMatch(/class="[^"]*\bw-full\b/);
    expect(input).toMatch(/class="[^"]*\bmin-w-0\b/);
  });

  it("nenhuma coluna cresce com o conteúdo", () => {
    const grids = classes.filter((c) => c.includes("grid") && !c.includes("place-items-center"));
    expect(grids.length).toBeGreaterThan(3);
    expect(grids.filter((c) => !c.some((k) => k.startsWith("grid-cols-"))).map((c) => c.join(" "))).toEqual([]);
  });
});
