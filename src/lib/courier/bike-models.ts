/**
 * Marcas e modelos das listas do cadastro. No banco fica um texto só ("Honda CG 160"), o mesmo que vai no contrato e que a
 * loja lê. O que não está aqui a pessoa digita ("Outra" e "Outro").
 */
type Model = readonly [/** o que fica guardado */ model: string, /** nomes pelos quais ela é conhecida */ also?: string];
export const BIKES: readonly { brand: string; models: readonly Model[] }[] = [
  { brand: "Honda", models: [["CG 125"], ["CG 150"], ["CG 160", "Titan, Fan, Start, Cargo"], ["Biz 100"], ["Biz 110i"], ["Biz 125"], ["Pop 100"], ["Pop 110i"], ["NXR 150 Bros"], ["NXR 160 Bros"], ["XRE 190"], ["XRE 300"], ["XR 300L Tornado"], ["CB 250F Twister"], ["CB 300F Twister"], ["CB 300R"], ["Elite 125"], ["PCX"], ["ADV"], ["Lead 110"]] },
  { brand: "Yamaha", models: [["Factor 125"], ["Factor 150"], ["Fazer 150"], ["Fazer 250"], ["Crosser 150"], ["Lander 250"], ["Ténéré 250"], ["MT-03"], ["R3"], ["NMax 160"], ["XMax 250"], ["Neo 125"], ["Fluo 125"]] },
  { brand: "Shineray", models: [["Jet 50"], ["Jet 125"], ["Phoenix 50"], ["Worker 125"], ["Rio 125"], ["Free 150"], ["SHI 175"], ["Storm 200"]] },
  { brand: "Suzuki", models: [["Yes 125"], ["Intruder 125"], ["Burgman 125"], ["GSR 150i"], ["DR 160"]] },
  { brand: "Haojue", models: [["DK 150"], ["DK 160"], ["DR 160"], ["NK 150"], ["Chopper Road 150"], ["Lindy 125"], ["Master Ride 150"]] },
  { brand: "Dafra", models: [["Speed 150"], ["Riva 150"], ["Apache 150"], ["Apache 200"], ["Next 250"], ["NH 190"], ["Citycom 300i"], ["Cruisym 150"]] },
  { brand: "Kawasaki", models: [["Ninja 300"], ["Ninja 400"], ["Z300"], ["Z400"], ["Versys-X 300"]] },
  { brand: "Royal Enfield", models: [["Classic 350"], ["Meteor 350"], ["Hunter 350"], ["Himalayan"]] },
  { brand: "Bajaj", models: [["Dominar 160"], ["Dominar 200"], ["Dominar 250"], ["Dominar 400"]] },
  { brand: "Avelloz", models: [["AZ1"], ["AZ125"], ["AZ160"]] },
];

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
const plain = (s: string) => tidy(s).toLowerCase();
export const modelsOf = (brand: string): readonly Model[] => BIKES.find((b) => b.brand === brand)?.models ?? [];
export const isListed = (brand: string, model: string): boolean => modelsOf(brand).some(([m]) => m === model);

/** O texto guardado. Quem digita a marca também no campo do modelo não a vê repetida */
export function bikeText(brand: string, model: string): string {
  const [b, m] = [tidy(brand), tidy(model)];
  return tidy(`${b} ${b && plain(`${m} `).startsWith(`${plain(b)} `) ? m.slice(b.length) : m}`);
}

/** O texto guardado de volta nas duas listas. Sem como saber a marca, ela volta vazia e a tela pergunta */
export function splitBike(text: string): { brand: string; model: string } {
  const all = tidy(text);
  const listed = (brand: string, model: string) => modelsOf(brand).find(([m]) => plain(m) === plain(model))?.[0] ?? model;
  const known = BIKES.find((b) => plain(all) === plain(b.brand) || plain(all).startsWith(`${plain(b.brand)} `));
  if (known) return { brand: known.brand, model: listed(known.brand, tidy(all.slice(known.brand.length))) };
  // de antes das listas, havia quem escrevesse só o modelo
  const only = BIKES.filter((b) => b.models.some(([m]) => plain(m) === plain(all)));
  if (only.length) return only.length === 1 ? { brand: only[0].brand, model: listed(only[0].brand, all) } : { brand: "", model: all };
  const cut = all.indexOf(" ");
  return cut < 0 ? { brand: "", model: all } : { brand: all.slice(0, cut), model: all.slice(cut + 1) };
}
