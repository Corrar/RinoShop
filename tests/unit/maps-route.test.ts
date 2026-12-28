import { describe, expect, it } from "vitest";
import { missingNumber, routeLink, wazeLink } from "@/lib/maps-route";

const dest = (url: string) => new URL(url).searchParams.get("destination");
const at = { address: "Rua das Flores, 123 — Centro", neighborhood: "", city: "Rinópolis - SP" };

describe("rota no Google Maps", () => {
  it("traça a rota de moto até o cliente, saindo de onde o entregador está", () => {
    const u = new URL(routeLink(at));
    expect(u.origin + u.pathname).toBe("https://www.google.com/maps/dir/");
    expect(Object.fromEntries(u.searchParams)).toEqual({ api: "1", destination: "Rua das Flores, 123, Centro, Rinópolis - SP", travelmode: "two-wheeler" });
  });
  it("o bairro entra uma vez só, com ou sem acento", () => {
    expect(dest(routeLink({ ...at, address: "Rua A, 5", neighborhood: "São José" }))).toBe("Rua A, 5, São José, Rinópolis - SP");
    expect(dest(routeLink({ ...at, address: "Rua A, 5 — Sao Jose", neighborhood: "São José" }))).toBe("Rua A, 5, Sao Jose, Rinópolis - SP");
  });
  it("rua com o nome do bairro não esconde o bairro", () =>
    expect(dest(routeLink({ ...at, address: "Rua Centro, 5", neighborhood: "Centro" }))).toBe("Rua Centro, 5, Centro, Rinópolis - SP"));
  it("endereço de Três Lagoas vai com o estado dele", () =>
    expect(dest(routeLink({ address: "Av. Capitão Olinto, 900", neighborhood: "", city: "Três Lagoas - MS" }))).toContain("Três Lagoas - MS"));
  it("quebra de linha e espaço sobrando não quebram o link; endereço enorme cabe no limite do Maps", () => {
    expect(dest(routeLink({ ...at, address: "Rua A,\n 5 " }))).toBe("Rua A, 5, Rinópolis - SP");
    const long = routeLink({ ...at, address: "ç".repeat(900) });
    expect(long.length).toBeLessThanOrEqual(2048);
    expect(dest(long)).toMatch(/Rinópolis - SP$/);
  });
});

describe("endereço sem número", () => {
  it.each(["Rua das Flores, 123 — Centro", "Rua 7 de Setembro 45", "Rua 5, 20", "Rua A, n° 8, fundos", "Av. Brasil, 100A", "Rua B, 20, Centro"])("%s: tem número", (a) => expect(missingNumber(a)).toBe(false));
  it.each(["Rua das Flores — Centro", "Rua 7 de Setembro", "Rua 5", "Avenida 9 — Vila Nova", "Rua das Flores, s/n — Centro", "Sítio São João"])("%s: falta o número", (a) => expect(missingNumber(a)).toBe(true));
});

describe("rota no Waze", () => {
  it("leva o mesmo endereço e já abre navegando", () => {
    const u = new URL(wazeLink({ address: "Rua B, 2 — fundos", neighborhood: "Centro", city: "Rinópolis - SP" }));
    expect(u.origin + u.pathname).toBe("https://waze.com/ul");
    expect(u.searchParams.get("q")).toBe("Rua B, 2, fundos, Centro, Rinópolis - SP");
    expect(u.searchParams.get("navigate")).toBe("yes");
  });
});
