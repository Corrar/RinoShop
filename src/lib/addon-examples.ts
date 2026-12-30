import { MAX_OPTION_CHOICES } from "./cart";
import { catalogExamples } from "./catalog-examples";
import { optionPresets, type OptionPreset, type ServiceKind } from "./service-kinds";
import type { StoreKind } from "./verticals";
import { packOptions } from "./trade-fill";
import type { TradePack } from "./trade-packs";

/** Grupo de adicionais pronto para começar. Os preços são só uma ideia: abrem no formulário para a loja conferir */
export type AddonExample = { name: string; min: number; max: number; choices: { name: string; /** centavos */ price: number; minutes?: number }[] };

const ANY = MAX_OPTION_CHOICES;
const group = (name: string, min: number, max: number, choices: Record<string, number>): AddonExample => ({ name, min, max, choices: Object.entries(choices).map(([n, price]) => ({ name: n, price })) });

const EXTRAS = group("Adicionais", 0, ANY, { Bacon: 600, Cheddar: 400, Ovo: 300, "Hambúrguer extra": 800, "Queijo extra": 400, "Batata palha": 200 });
const SAUCES = group("Molhos", 0, 3, { "Maionese da casa": 0, Barbecue: 200, "Alho frito": 200 });
const POINT = group("Ponto da carne", 1, 1, { "Mal passado": 0, "Ao ponto": 0, "Bem passado": 0 });

const FOOD: AddonExample[] = [EXTRAS, SAUCES, POINT];
const FOOD_BY_CATEGORY: Record<string, AddonExample[]> = {
  pizzarias: [
    group("Borda recheada", 0, 1, { Catupiry: 1000, Cheddar: 1000, Chocolate: 1200 }),
    group("Adicionais", 0, ANY, { Bacon: 600, Calabresa: 500, "Queijo extra": 600, Azeitona: 300 }),
  ],
  "acai-e-doces": [
    group("Complementos", 0, ANY, { Granola: 200, "Leite em pó": 300, "Leite condensado": 200, Banana: 200, Morango: 400, Paçoca: 200, "Creme de avelã": 500 }),
    group("Cobertura", 0, 1, { Chocolate: 0, Morango: 0, Caramelo: 0 }),
  ],
  restaurantes: [
    group("Adicionais", 0, ANY, { "Ovo frito": 300, "Bife extra": 1000, "Batata frita": 800, Farofa: 300 }),
    POINT,
  ],
  padarias: [
    group("Adicionais", 0, ANY, { "Queijo extra": 300, Presunto: 300, Requeijão: 200, Ovo: 300 }),
    group("Leite", 1, 1, { Integral: 0, Desnatado: 0, "Sem lactose": 200 }),
  ],
};
const GIFT = group("Para presente", 0, 2, { "Embrulho para presente": 500, "Cartão com mensagem": 300 });

/** Preço de partida nos modelos que já vêm prontos por ramo (service-kinds): sem ele, tudo sairia de graça */
const PRICES: Record<string, Record<string, number>> = {
  Adicionais: { Hidratação: 3000, Lavagem: 1500, Sobrancelha: 2000, Cera: 3000, "Pretinho nos pneus": 1000, Aspiração: 2000 },
  "Comprimento do cabelo": { Médio: 1500, Longo: 3000 },
  Porte: { "Médio (10 a 25 kg)": 1500, "Grande (25 a 45 kg)": 3000, "Gigante (mais de 45 kg)": 5000 },
  Pelo: { Longo: 1500 },
  "Porte do veículo": { M: 1000, G: 2000, "SUV ou caminhonete": 3000 },
};
const fromPreset = (p: OptionPreset): AddonExample => ({
  name: p.label,
  min: p.min,
  max: p.min === 0 && p.max > 1 ? ANY : p.max,
  choices: p.choices.map((c) => {
    const o = typeof c === "string" ? { name: c } : c;
    return { ...o, price: PRICES[p.label]?.[o.name] ?? 0 };
  }),
});
const OTHER_SERVICE = group("Adicionais", 0, ANY, { "Atendimento no mesmo dia": 3000, "Fora do horário comercial": 4000 });

/** Modelos do ramo da loja, do mais útil para o menos */
export function addonExamples(o: { kind: StoreKind; categorySlug?: string | null; serviceKind?: ServiceKind | null }, pack?: Pick<TradePack, "id" | "kind"> | null): AddonExample[] {
  if (o.kind === "food") return FOOD_BY_CATEGORY[o.categorySlug ?? ""] ?? FOOD;
  if (o.kind === "service") {
    const ready = (pack ? packOptions(pack, null) : optionPresets(o.serviceKind ?? "other")).map(fromPreset);
    return ready.length ? ready : [OTHER_SERVICE];
  }
  // tamanho e cor de roupa têm quantidade: ficam na peça
  if (o.kind === "fashion") return [GIFT];
  // o sabor costuma ter preço próprio em cada item: fica no cadastro dele
  return [...catalogExamples(o).presets.filter((p) => p.label !== "Sabor").map(fromPreset), GIFT];
}
