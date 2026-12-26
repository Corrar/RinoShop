/** Organizar pelo teclado: o leitor de tela ouve o nome e a posição em português, nunca o código do produto. */
import { describe, expect, it } from "vitest";
import { menuAnnouncements, secId } from "@/lib/menu-announce";

const groups = [
  { section: "Cabelo", items: [{ id: "cmy1", name: "Corte masculino" }, { id: "cmy2", name: "Corte feminino" }, { id: "cmy3", name: "Escova" }] },
  { section: "Unhas", items: [{ id: "cmy4", name: "Manicure" }] },
  { section: "Vazia", items: [] },
];
const say = menuAnnouncements(groups);
const at = (id: string) => ({ id });

describe("menuAnnouncements: produto", () => {
  it("pegar diz o nome e a posição na seção", () => {
    expect(say.onDragStart({ active: at("cmy2") })).toBe("Movendo Corte feminino, posição 2 de 3.");
  });
  it("passar por outro diz a posição em que vai ficar", () => {
    expect(say.onDragOver({ active: at("cmy1"), over: at("cmy2") })).toBe("Corte masculino, posição 2 de 3.");
    expect(say.onDragOver({ active: at("cmy1"), over: at("cmy3") })).toBe("Corte masculino, posição 3 de 3.");
  });
  it("em cima dele mesmo repete a frase de pegar: o aviso do dnd-kit logo depois não apaga nem troca o que foi dito", () => {
    expect(say.onDragOver({ active: at("cmy2"), over: at("cmy2") })).toBe(say.onDragStart({ active: at("cmy2") }));
  });
  it("soltar diz onde ficou", () => {
    expect(say.onDragEnd({ active: at("cmy1"), over: at("cmy3") })).toBe("Corte masculino ficou na posição 3 de 3.");
    expect(say.onDragEnd({ active: at("cmy1"), over: at("cmy1") })).toBe("Corte masculino ficou na posição 1 de 3.");
  });
  it("sem lugar para soltar, volta para onde estava", () => {
    expect(say.onDragOver({ active: at("cmy3"), over: null })).toBe("Escova, fora da lista.");
    expect(say.onDragEnd({ active: at("cmy3"), over: null })).toBe("Escova ficou na posição 3 de 3.");
  });
  it("cancelar diz que nada mudou, mesmo depois de passar por outros", () => {
    expect(say.onDragCancel({ active: at("cmy1"), over: at("cmy3") })).toBe("Mudança cancelada: Corte masculino continua na posição 1 de 3.");
  });
});

describe("menuAnnouncements: seção", () => {
  it("diz que é seção e conta as seções", () => {
    const unhas = at(secId("Unhas"));
    expect(say.onDragStart({ active: unhas })).toBe("Movendo seção Unhas, posição 2 de 3.");
    expect(say.onDragOver({ active: unhas, over: at(secId("Cabelo")) })).toBe("Seção Unhas, posição 1 de 3.");
    expect(say.onDragEnd({ active: unhas, over: at(secId("Vazia")) })).toBe("Seção Unhas ficou na posição 3 de 3.");
    expect(say.onDragCancel({ active: unhas, over: null })).toBe("Mudança cancelada: seção Unhas continua na posição 2 de 3.");
  });
});

it("código desconhecido nunca é lido em voz alta", () => {
  expect(say.onDragStart({ active: at("cmy9") })).toBeUndefined();
  expect(say.onDragOver({ active: at("cmy9"), over: at("cmy1") })).toBeUndefined();
  expect(say.onDragEnd({ active: at("cmy9"), over: null })).toBeUndefined();
  expect(say.onDragCancel({ active: at("cmy9"), over: null })).toBeUndefined();
});
