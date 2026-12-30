"use client";

import { useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { Input } from "@/components/ui/field";
import { packUnits, type ChargeTrade } from "@/lib/charge-mode";
import { money, parseMoney } from "@/lib/format";
import { SERVES_MAX, UNIT, amountInput, amountText, type MeasureUnit } from "@/lib/measure";
import { cn } from "@/lib/utils";
import { PRICE, changeUnit, dropPack, isGoods, minChoices, nameKey, newId, packChoices, priceKey, readMinimum, stepChoices, unitChoices, type ChargeForm, type FinishRow, type MeasurePart, type PackRow } from "./form";
import { AddLink, Block, PRICE_W, Pills, Price, RemoveButton, Title, Wrong, nameField, priceRow, priceRowName, priceRowPrice } from "./ui";

export type PartProps = {
  form: ChargeForm;
  change: (fn: (f: ChargeForm) => ChargeForm) => void;
  trade: ChargeTrade;
  err: (key: string) => string | undefined;
  /** o que vai para o servidor: fica no bloco principal, para um erro geral levar a tela até ele */
  wire: string;
};

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;

/* ------------------------------ preço fixo e "a partir de" ------------------------------ */

export function FixedPrice({ form, change, err, plain = false }: PartProps & { /** sem a explicação */ plain?: boolean }) {
  const from = form.mode === "from";
  if (form.fixed.on) return null;
  return (
    <Block label="Preço">
      <div className="flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <Title htmlFor="price" hint={from ? "O cliente vê “a partir de” e este valor. O final você combina com ele." : plain ? undefined : "O cliente paga este valor."}>
            {from ? "Valor mínimo" : "Preço"}
          </Title>
        </div>
        <Price id="price" name={PRICE} value={form.fixed.price} onChange={(price) => change((f) => ({ ...f, fixed: { ...f.fixed, price } }))} wrong={Boolean(err(PRICE))} className="w-[130px]" />
      </div>
      <Wrong>{err(PRICE)}</Wrong>
    </Block>
  );
}

/* ------------------------------ por quantidade ------------------------------ */

/** "50 unidades · R$ 1,50 cada" */
function packHint(p: PackRow, withPrice: boolean): string {
  const units = packUnits(p);
  if (!units) return "";
  const cents = withPrice && p.price.trim() ? parseMoney(p.price) : 0;
  const count = plural(units, "unidade", "unidades");
  return cents > 0 && units > 1 ? `${count} · ${money(Math.round(cents / units))} cada` : count;
}

export function Quantities({ form, change, trade, err }: PartProps) {
  const { packs, on } = form.qty;
  const [added, setAdded] = useState<string | null>(null);
  const setPack = (id: string, v: Partial<PackRow>) => change((f) => ({ ...f, qty: { ...f.qty, packs: f.qty.packs.map((p) => (p.id === id ? { ...p, ...v } : p)) } }));
  const add = (name: string) => {
    const id = newId();
    if (!name) setAdded(id);
    change((f) => ({ ...f, qty: { ...f.qty, packs: [...f.qty.packs, { id, name, price: "", ...(name ? {} : { own: true }) }] } }));
  };
  const full = packs.length >= 20;
  return (
    <Block label="Quantidades">
      <Title hint={on ? "O preço de cada uma fica nos grupos abaixo." : undefined}>{isGoods(trade) ? "Quais quantidades você vende?" : "Quais pacotes você tem?"}</Title>
      {packs.map((p) => {
        const hint = packHint(p, !on);
        const wrong = err(nameKey(p.id)) ?? (on ? undefined : err(priceKey(p.id)));
        return (
          <div key={p.id} className="grid gap-1">
            <div className="flex items-center gap-2.5">
              <div className="min-w-0 flex-1">
                {p.own ? (
                  <Input
                    name={nameKey(p.id)}
                    aria-label="Nome da quantidade"
                    value={p.name}
                    onChange={(e) => setPack(p.id, { name: e.target.value })}
                    placeholder={trade === "photo" ? "Ex.: 60 fotos" : "Ex.: 25 unidades"}
                    maxLength={60}
                    autoFocus={p.id === added}
                    aria-invalid={err(nameKey(p.id)) ? true : undefined}
                    className={nameField}
                  />
                ) : (
                  <p className="text-[14.5px] font-semibold text-ink">{p.name}</p>
                )}
                {hint && <p className={cn("text-[12.5px] text-fg-2", p.own && "mt-1 pl-1")}>{hint}</p>}
              </div>
              {!on && <Price name={priceKey(p.id)} value={p.price} onChange={(price) => setPack(p.id, { price })} label={`Preço de ${p.name || "cada quantidade"}`} wrong={Boolean(err(priceKey(p.id)))} className={PRICE_W} />}
              <RemoveButton label={`Tirar ${p.name || "quantidade"}`} disabled={packs.length === 1} onClick={() => change((f) => ({ ...f, qty: dropPack(f.qty, p.id) }))} />
            </div>
            <Wrong>{wrong}</Wrong>
          </div>
        );
      })}
      {!full && (
        <div className="flex flex-wrap gap-1.5 border-t border-line pt-3">
          {[...packChoices(trade, packs), ""].map((name) => (
            <button key={name || "outra"} type="button" onClick={() => add(name)} className="hit-y relative inline-flex h-9 items-center gap-1 rounded-full border-[1.5px] border-dashed border-line-2 px-3 text-[13px] font-semibold text-ink transition-colors hover:border-ink">
              <Plus className="size-3.5" />
              {name || "Outra"}
            </button>
          ))}
        </div>
      )}
    </Block>
  );
}

/* ------------------------------ por kg ou medida ------------------------------ */

/** "1 kg", "100 g", "1 metro" */
export const oneOf = (u: MeasureUnit) => (u === "100g" ? "100 g" : `1 ${UNIT[u].label}`);

/** "de meio em meio kg", "de 250 em 250 g" */
export function stepText(unit: MeasureUnit, step: number): string {
  if (step === 500 && unit !== "100g") return unit === "hora" || unit === "diaria" ? `de meia em meia ${UNIT[unit].label}` : `de meio em meio ${UNIT[unit].label}`;
  if (unit === "kg" && step < 1000) return `de ${step} em ${step} g`;
  if (unit === "100g") return `de ${amountInput(unit, step)} em ${amountInput(unit, step)} g`;
  return `de ${amountInput(unit, step)} em ${amountInput(unit, step)} ${UNIT[unit].label}`;
}

export function MeasureFields({ form, change, trade, err, wire }: PartProps) {
  const m = form.measure;
  const [steps, setSteps] = useState(false);
  // menor pedido sendo digitado (só vale ao sair do campo: no meio de "1500" está "150"); null = mostra o que vale
  const [typedMin, setTypedMin] = useState<string | null>(null);
  const [wrongMin, setWrongMin] = useState("");
  const showMin = () => {
    setTypedMin(null);
    setWrongMin("");
  };
  const set = (v: Partial<MeasurePart>) => change((f) => ({ ...f, measure: { ...f.measure, ...v } }));
  const servable = (trade === "sweets" || trade === "food") && (m.unit === "kg" || m.unit === "l");
  return (
    <Block label="Medida">
      <Title>Qual medida?</Title>
      <Pills
        label="Qual medida?"
        options={unitChoices(trade, m.unit).map((value) => ({ value, text: UNIT[value].label }))}
        value={m.unit}
        onPick={(unit) => {
          showMin();
          change((f) => ({ ...f, measure: changeUnit(f.measure, unit) }));
        }}
      />
      {!m.on && (
        <div className="grid gap-1">
          <div className="flex items-center gap-2.5">
            <label htmlFor="price" className="min-w-0 flex-1 text-[14px] font-semibold text-ink">
              Preço de {oneOf(m.unit)}
            </label>
            <Price id="price" name={PRICE} value={m.price} onChange={(price) => set({ price })} wrong={Boolean(err(PRICE))} className="w-[130px]" />
          </div>
          <Wrong>{err(PRICE)}</Wrong>
        </div>
      )}
      <div className="grid gap-2 border-t border-line pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1 basis-[140px]">
            <p className="text-[14px] font-semibold text-ink">Pedido mínimo</p>
            <button type="button" aria-expanded={steps} onClick={() => setSteps((v) => !v)} className="hit-y relative inline-flex items-center gap-1 text-left text-[12.5px] text-fg-2">
              Aumenta {stepText(m.unit, m.step)}
              <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", steps && "rotate-180")} />
            </button>
          </div>
          <Pills
            label="Pedido mínimo"
            options={minChoices(m).map((value) => ({ value, text: amountText(m.unit, value) }))}
            value={m.min}
            onPick={(min) => {
              showMin();
              set({ min });
            }}
          />
        </div>
        {steps && (
          <div className="grid gap-2 rounded-[16px] bg-sunken/70 p-3">
            <p className="text-[12.5px] font-semibold text-ink">De quanto em quanto o cliente aumenta?</p>
            <Pills label="De quanto em quanto aumenta" options={stepChoices(m).map((value) => ({ value, text: amountText(m.unit, value) }))} value={m.step} onPick={(step) => set({ step })} />
            <label className="flex items-center gap-2 border-t border-line pt-3 text-[13.5px] text-fg-2">
              <span className="min-w-0 flex-1 text-[12.5px] font-semibold text-ink">Outro pedido mínimo</span>
              <Input
                inputMode="decimal"
                value={typedMin ?? amountInput(m.unit, m.min)}
                onChange={(e) => {
                  setTypedMin(e.target.value.replace(/[^\d.,]/g, ""));
                  setWrongMin("");
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  e.currentTarget.blur();
                }}
                // o que não vale volta ao mínimo de antes, e a tela diz por quê
                onBlur={() => {
                  if (typedMin == null) return;
                  const { min, error } = readMinimum(m.unit, typedMin);
                  showMin();
                  if (min) set({ min });
                  if (error) setWrongMin(error);
                }}
                enterKeyHint="done"
                aria-invalid={wrongMin ? true : undefined}
                maxLength={7}
                className="w-20! text-center font-semibold"
              />
              {m.unit === "100g" ? "g" : UNIT[m.unit].label}
            </label>
            <Wrong>{wrongMin}</Wrong>
          </div>
        )}
      </div>
      {(servable || m.serves) && (
        <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
          <label htmlFor="charge-serves" className="min-w-0 text-[14px] font-semibold text-ink">
            {oneOf(m.unit)} serve quantas pessoas?
            <span className="block text-[12.5px] font-normal text-fg-2">Opcional. Ajuda o cliente a escolher</span>
          </label>
          <Input
            id="charge-serves"
            inputMode="numeric"
            maxLength={3}
            value={m.serves ?? ""}
            onChange={(e) => {
              const n = Number(e.target.value.replace(/\D/g, ""));
              set({ serves: n > 0 ? Math.min(n, SERVES_MAX) : undefined });
            }}
            className="w-16! shrink-0 text-center"
          />
        </div>
      )}
      <input type="hidden" name="charge" value={wire} />
    </Block>
  );
}

const FINISH_EX: Partial<Record<ChargeTrade, string>> = { sweets: "Pasta americana", food: "Embalagem especial", fashion: "Forro", retail: "Acabamento", project: "Entrega impressa", install: "Material incluso" };

/** Material ou acabamento: já incluso, por kg ou uma vez só */
export function Finishes({ form, change, trade, err }: PartProps) {
  const { finishes, unit } = form.measure;
  // fotógrafo que cobra por hora não tem material: o que ele soma (álbum, impressas) vai nos adicionais
  if (trade === "photo" && !finishes.length) return null;
  const setRow = (id: string, v: Partial<FinishRow>) => change((f) => ({ ...f, measure: { ...f.measure, finishes: f.measure.finishes.map((x) => (x.id === id ? { ...x, ...v } : x)) } }));
  const how: Record<FinishRow["how"], string> = { included: "já incluso", per: `por ${UNIT[unit].label}`, once: "uma vez só" };
  return (
    <Block label="Material ou acabamento">
      <Title extra="(opcional)">Algum material ou acabamento muda o preço?</Title>
      {finishes.map((x) => (
        <div key={x.id} className="grid gap-1">
          <div className={cn(priceRow, "items-start")}>
            <div className={priceRowName}>
              <Input
                name={nameKey(x.id)}
                aria-label="Nome do material"
                value={x.name}
                onChange={(e) => setRow(x.id, { name: e.target.value })}
                placeholder={`Ex.: ${FINISH_EX[trade] ?? "Material"}`}
                maxLength={60}
                aria-invalid={err(nameKey(x.id)) ? true : undefined}
                className={nameField}
              />
              <span className="hit-y relative mt-1 inline-flex items-center gap-1 rounded pl-1 text-[12.5px] text-fg-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink/30">
                {how[x.how]}
                <ChevronDown className="size-3.5" />
                <select aria-label={`Como ${x.name || "o material"} entra no preço`} value={x.how} onChange={(e) => setRow(x.id, { how: e.target.value as FinishRow["how"] })} className="absolute -inset-y-2 inset-x-0 z-[1] cursor-pointer opacity-0">
                  {(["included", "per", "once"] as const).map((k) => (
                    <option key={k} value={k}>
                      {how[k]}
                    </option>
                  ))}
                </select>
              </span>
            </div>
            {x.how !== "included" && (
              <span className={cn("flex items-center gap-1 text-[15px] text-fg-3", priceRowPrice)}>
                +
                <Price name={priceKey(x.id)} value={x.price} onChange={(price) => setRow(x.id, { price })} label={`Quanto soma ${x.name || "o material"}`} wrong={Boolean(err(priceKey(x.id)))} className={PRICE_W} />
              </span>
            )}
            <span className="grid h-11 place-items-center">
              <RemoveButton label={`Tirar ${x.name || "material"}`} onClick={() => change((f) => ({ ...f, measure: { ...f.measure, finishes: f.measure.finishes.filter((y) => y.id !== x.id) } }))} />
            </span>
          </div>
          <Wrong>{err(nameKey(x.id)) ?? (x.how === "included" ? undefined : err(priceKey(x.id)))}</Wrong>
        </div>
      ))}
      {finishes.length < 20 && (
        <AddLink onClick={() => change((f) => ({ ...f, measure: { ...f.measure, finishes: [...f.measure.finishes, { id: newId(), name: "", how: f.measure.finishes.length ? "per" : "included", price: "" }] } }))}>
          {finishes.length ? "Outro material" : "Colocar um material"}
        </AddLink>
      )}
    </Block>
  );
}
