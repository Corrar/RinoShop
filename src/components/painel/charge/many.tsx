"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { BUILD_MAX, BUILD_MIN, BUILD_NAME_MAX, unitNames, type Build } from "@/lib/build";
import { money } from "@/lib/format";
import { manyOf } from "@/lib/item-check/many";
import { buildWire, type BuildForm } from "./build";
import { Block, Stepper, SwitchRow, Title } from "./ui";

/** "Vem mais de um?": o cliente monta cada um. Fica junto das opções, porque são elas que se repetem */
export function Many({
  value,
  food,
  item,
  why,
  guess,
  price,
  top,
  care,
  onTurn,
  onDismiss,
  onChange,
}: {
  value: BuildForm;
  /** comida se monta; roupa e loja comum, se escolhe */
  food: boolean;
  /** nome do item: de onde sai o nome das unidades quando o campo está em branco */
  item: string;
  /** por que não vale neste item (whyNoBuild); null = vale */
  why: string | null;
  /** o que o nome do item diz, enquanto a loja não respondeu */
  guess: Build | null;
  /** preço do item, em centavos; 0 = ainda não há */
  price: number;
  /** o preço muda no tamanho ou no sabor: de quanto a quanto fica com todos (dearest) */
  top: { name: string; low: number; total: number } | null;
  /** o que muda além das escolhas, se ligar (buildCare); null = nada; ausente = ainda falta preço para saber */
  care?: string | null;
  onTurn: (on: boolean) => void;
  onDismiss: () => void;
  onChange: (v: BuildForm) => void;
}) {
  const sent = why ? null : buildWire(value);
  const field = <input type="hidden" name="build" value={sent ? JSON.stringify(sent) : ""} />;
  if (why)
    return (
      <>
        {field}
        {value.on && (
          <p role="status" className="rounded-[18px] bg-amber-soft p-3.5 text-[13px] leading-snug text-fg">
            <b className="font-semibold text-ink">“Vem mais de um” sai deste item ao salvar.</b> {why}
          </p>
        )}
      </>
    );
  if (guess && !value.on)
    return (
      <Block id="montar" label="Vem mais de um?">
        {field}
        <div role="status">
          <Title hint={care ? `${care} Confira antes de salvar.` : `Assim você sabe o que vai em cada um.${care === null ? " O preço não muda." : ""}`}>
            Vêm {guess.units} {manyOf(guess.name)}? Deixe o cliente montar cada um.
          </Title>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="ink" onClick={() => onTurn(true)} className="h-11! px-5! font-semibold!">
            Montar cada um
          </Button>
          <Button type="button" variant="secondary" onClick={onDismiss} className="h-11! px-5! font-semibold!">
            Agora não
          </Button>
        </div>
      </Block>
    );
  return (
    <Block id="montar" label="Vem mais de um?">
      {field}
      <SwitchRow title="Vem mais de um?" hint={food ? "Ex.: 2 açaís. O cliente monta cada um." : "Ex.: kit com 3 camisetas. O cliente escolhe cada uma."} on={value.on} onChange={onTurn} />
      {value.on && (
        <>
          <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
            <p className="text-[14px] font-semibold text-ink">Quantos vêm</p>
            <Stepper label="Quantos vêm" value={value.units} min={BUILD_MIN} max={BUILD_MAX} onChange={(units) => onChange({ ...value, units })} />
          </div>
          <label className="grid gap-1.5 text-[14px] font-semibold text-ink">
            Nome de cada um
            <Input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} placeholder={food ? "Ex.: Açaí" : "Ex.: Camiseta"} maxLength={BUILD_NAME_MAX} enterKeyHint="done" className="text-[16px] font-normal" />
          </label>
          <div className="grid gap-1 rounded-[14px] bg-sunken p-3 text-[13px] leading-snug text-fg-2">
            <p>
              O cliente monta: <b className="font-semibold text-ink [overflow-wrap:anywhere]">{unitNames({ units: value.units, name: value.name }, item).join(", ")}</b>
            </p>
            <p>
              {price > 0 ? (
                <>
                  <b className="font-semibold text-ink">{money(price)}</b> é o preço do conjunto, não de cada um.
                </>
              ) : top ? (
                <>
                  O preço soma o de cada um: <b className="font-semibold text-ink">{top.total > top.low ? `de ${money(top.low)} a ${money(top.total)}` : money(top.low)}</b>.
                </>
              ) : (
                "O preço do item é o do conjunto, não de cada um."
              )}
              {price > 0 && top && (
                <>
                  {" "}
                  Com {top.name || "as escolhas mais caras"} em cada um, sai por <b className="font-semibold text-ink">{money(top.total)}</b>.
                </>
              )}
            </p>
          </div>
        </>
      )}
    </Block>
  );
}
