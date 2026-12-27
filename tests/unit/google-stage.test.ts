/** Nenhum erro do script do Google pode derrubar a tela: ele vira aviso, e a tela volta ao mapa de sempre. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { GMaps } from "@/lib/google-maps";

const boom = () => {
  throw new TypeError("Cannot read properties of undefined (reading 'setAt')");
};
type Lib = typeof import("@/lib/google-maps");
let lib: Lib;
let openStage: (typeof import("@/lib/google-stage"))["openStage"];
let broken: Set<string>;
let opened: number;
let paths: unknown[][];

/** Google de mentira: o que estiver em `broken` lança */
function fake(): GMaps {
  const may =
    <T,>(name: string, value: T) =>
    () =>
      broken.has(name) ? boom() : value;
  const px = { fromLatLngToDivPixel: may("pixel", { x: 1, y: 2 }), fromLatLngToContainerPixel: may("pixel", { x: 3, y: 4 }) };
  return {
    Map: class {
      constructor() {
        may("Map", null)();
        opened++;
      }
      setOptions = may("setOptions", undefined);
      moveCamera = may("camera", undefined);
      panTo = may("camera", undefined);
      addListener = may("addListener", { remove: may("remove", undefined) });
    },
    Polyline: class {
      setPath(p: unknown[]) {
        may("setPath", undefined)();
        paths.push(p);
      }
      setOptions = may("setOptions", undefined);
    },
    OverlayView: class {
      setMap = may("overlay", undefined);
      getPanes = may("overlay", null);
      getProjection = may("projection", px);
    },
    LatLng: class {},
  } as unknown as GMaps;
}

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal("document", { createElement: () => ({ style: {}, remove: () => undefined, append: () => undefined }) });
  broken = new Set();
  opened = 0;
  paths = [];
  lib = await import("@/lib/google-maps");
  ({ openStage } = await import("@/lib/google-stage"));
});
afterEach(() => vi.unstubAllGlobals());

const p = { lat: -21.7, lng: -50.7 };
const open = () => openStage(fake(), p, 15)!;

it("um mapa por página: a segunda tela recebe o mesmo", () => {
  const maps = fake();
  expect(openStage(maps, p, 15)).toBe(openStage(maps, p, 12));
  expect(opened).toBe(1);
});

it("funcionando: linha, ponto na tela e nenhum aviso", () => {
  const s = open();
  s.path([p, p]);
  expect(paths).toEqual([
    [p, p],
    [p, p],
  ]);
  expect(s.at(p)).toEqual({ x: 3, y: 4, px: 1, py: 2 });
  expect(lib.mapsDown()).toBe(false);
});

it("mapa que não abre: null e aviso", async () => {
  broken.add("Map");
  expect(openStage(fake(), p, 15)).toBeNull();
  await Promise.resolve();
  expect(lib.mapsDown()).toBe(true);
});

it.each(["setPath", "setOptions", "camera", "addListener", "remove", "projection", "pixel"])("%s com defeito: não lança, e a tela é avisada", async (part) => {
  const seen = vi.fn();
  lib.onMapsDown(seen);
  const s = open();
  broken.add(part);
  s.path([p, p]);
  s.look([], { core: "#000", edge: "#fff" });
  s.jump(p, 15);
  s.pan(p);
  s.on("idle", () => undefined)();
  s.at(p);
  await Promise.resolve();
  expect(seen).toHaveBeenCalledTimes(1);
});

it("depois da chave recusada, nada mais é pedido ao Google", () => {
  const s = open();
  lib.reportMapsDown();
  s.path([p, p]);
  expect(paths).toEqual([]);
  expect(s.at(p)).toBeNull();
  expect(openStage(fake(), p, 15)).toBeNull();
});
