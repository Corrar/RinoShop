import { describe, expect, it } from "vitest";
import { noteSpan } from "@/lib/home/note-span";

describe("quanto dura a anotação", () => {
  it("sem hora vale a parte do dia; com hora, 1 hora", () => {
    expect(noteSpan("MORNING", null)).toEqual(noteSpan("MORNING", null, { start: 840, end: 900 }));
    expect(noteSpan("AFTERNOON", 840)).toEqual([840, 900]);
    expect(noteSpan("EVENING", 1410)).toEqual([1410, 1440]);
  });
  it("mudar só o nome não encurta; mudar a hora leva a duração junto", () => {
    expect(noteSpan("MORNING", 480, { start: 480, end: 1020 })).toEqual([480, 1020]);
    expect(noteSpan("MORNING", 540, { start: 480, end: 1020 })).toEqual([540, 1080]);
  });
});
