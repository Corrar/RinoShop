"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Input } from "@/components/ui/field";
import { MAX_FLAVOR_CHOICES } from "@/lib/cart";
import { flavorWord, type ChargeTrade } from "@/lib/charge-mode";
import { flavorName, flavorTalk, itemsKey, nameKey, newId, priceKey, splitNames, splitReady, tierKey, turnFlavors, type ChargeForm, type FlavorRow, type PriceList, type TierRow } from "./form";
import { oneOf, type PartProps } from "./price-fields";
import { AddLink, Block, PRICE_W, Price, RemoveButton, Title, TwoWay, Wrong, nameField, priceRow, priceRowName, priceRowPrice } from "./ui";
import { cn } from "@/lib/utils";

const FLAVOR_EX: Record<string, string> = { sabor: "Brigadeiro", tamanho: "Grande", tecido: "Algodão", material: "Porcelanato", modelo: "Liso", porte: "Médio", tipo: "Completo" };

const listOf = (f: ChargeForm) => (f.mode === "measure" ? f.measure : f.fixed);
const withList = (f: ChargeForm, v: Partial<PriceList>): ChargeForm => (f.mode === "measure" ? { ...f, measure: { ...f.measure, ...v } } : { ...f, fixed: { ...f.fixed, ...v } });

/** "O preço muda pelo sabor?" (a palavra é a do grupo da loja; sem ele, a do ramo) */
export function FlavorPrices(props: PartProps) {
  const { form, change, trade, wire } = props;
  const on = form.mode === "qty" ? form.qty.on : listOf(form).on;
  const title = flavorName(form, trade);
  const word = form.title != null ? flavorTalk(title).word : flavorWord(trade, form.mode === "measure" ? form.measure.unit : null);
  const ask = `O preço muda ${word === "opção" ? "pela" : "pelo"} ${word}?`;
  return (
    <Block label={ask}>
      <Title>{ask}</Title>
      <TwoWay
        label={ask}
        value={on}
        onPick={(v) => v !== on && change((f) => turnFlavors(f, v))}
        options={[
          { value: false, text: "Não, é um só" },
          { value: true, text: "Sim, muda" },
        ]}
      />
      {on && (
        <>
          {form.mode === "qty" ? <Tiers {...props} title={title} /> : <Rows {...props} title={title} trade={trade} />}
          <label className="flex items-center justify-between gap-3 border-t border-line pt-3 text-[13px] text-fg-2">
            O cliente escolhe por
            <Input value={form.title ?? title} onChange={(e) => change((f) => ({ ...f, title: e.target.value }))} onBlur={(e) => !e.target.value.trim() && change((f) => ({ ...f, title: null }))} maxLength={40} className="w-40! font-semibold" />
          </label>
        </>
      )}
      {form.mode !== "measure" && <input type="hidden" name="charge" value={wire} />}
    </Block>
  );
}

/** Um preço para cada sabor */
function Rows({ form, change, err, title }: PartProps & { title: string; trade: ChargeTrade }) {
  const { rows } = listOf(form);
  const talk = flavorTalk(title);
  const [added, setAdded] = useState<string | null>(null);
  const setRows = (fn: (rows: FlavorRow[]) => FlavorRow[]) => change((f) => withList(f, { rows: fn(listOf(f).rows) }));
  return (
    <>
      <p className="border-t border-line pt-3 text-[13px] text-fg-2">
        {form.mode === "measure" ? `Coloque o preço de ${oneOf(form.measure.unit)} de cada ${talk.word}` : form.mode === "from" ? `Coloque o valor mínimo de cada ${talk.word}` : `Coloque o preço de cada ${talk.word}`}
      </p>
      {rows.map((r) => (
        <div key={r.id} className="grid gap-1">
          <div className={priceRow}>
            <Input
              name={nameKey(r.id)}
              aria-label={`Nome: ${talk.word}`}
              value={r.name}
              onChange={(e) => setRows((all) => all.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)))}
              placeholder={`Ex.: ${FLAVOR_EX[talk.word] ?? "Tradicional"}`}
              maxLength={60}
              autoFocus={r.id === added}
              aria-invalid={err(nameKey(r.id)) ? true : undefined}
              className={cn(nameField, priceRowName)}
            />
            <Price name={priceKey(r.id)} value={r.price} onChange={(price) => setRows((all) => all.map((x) => (x.id === r.id ? { ...x, price } : x)))} label={`Preço de ${r.name || `cada ${talk.word}`}`} wrong={Boolean(err(priceKey(r.id)))} className={cn(PRICE_W, priceRowPrice)} />
            <RemoveButton label={`Tirar ${r.name || talk.word}`} disabled={rows.length === 1} onClick={() => setRows((all) => all.filter((x) => x.id !== r.id))} />
          </div>
          <Wrong>{err(nameKey(r.id)) ?? err(priceKey(r.id))}</Wrong>
        </div>
      ))}
      {rows.length < MAX_FLAVOR_CHOICES && (
        <AddLink
          onClick={() => {
            const id = newId();
            setAdded(id);
            setRows((all) => [...all, { id, name: "", price: "" }]);
          }}
        >
          {talk.other}
        </AddLink>
      )}
    </>
  );
}

/** Grupos de sabores que dividem o mesmo preço em cada quantidade */
function Tiers({ form, change, err, title }: PartProps & { title: string }) {
  const { tiers, packs } = form.qty;
  const talk = flavorTalk(title);
  // grupo sem sabor nenhum já abre para preencher
  const [open, setOpen] = useState<string[]>([]);
  // abriu ou fechou um grupo: o cursor vai junto, senão quem usa teclado ou leitor de tela volta ao começo da página
  const [focus, setFocus] = useState<{ key: string; on: "name" | "edit" } | null>(null);
  const extra = tiers.reduce((n, t) => n + t.items.length, 0) - MAX_FLAVOR_CHOICES;
  const setTier = (key: string, fn: (t: TierRow) => TierRow) => change((f) => ({ ...f, qty: { ...f.qty, tiers: f.qty.tiers.map((t) => (t.key === key ? fn(t) : t)) } }));
  return (
    <>
      <p className="border-t border-line pt-3 text-[13px] leading-snug text-fg-2">Junte {talk.word === "opção" ? "as opções" : `os ${talk.many}`} que têm o mesmo preço. Assim você digita uma vez só.</p>
      {tiers.map((t, i) => {
        const editing = open.includes(t.key) || !t.items.length;
        const name = t.name.trim() || (tiers.length > 1 ? `Grupo ${i + 1}` : "Todos");
        return (
          <fieldset key={t.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5 rounded-[18px] bg-sunken/70 p-3">
            <legend className="sr-only">{name}</legend>
            {editing ? (
              <TierEditor
                tier={t}
                talk={talk}
                autoFocus={focus?.on === "name" && focus.key === t.key}
                wrong={err(itemsKey(t.key))}
                onChange={(fn) => {
                  // com o primeiro sabor o grupo já não está vazio: continua aberto até "Pronto"
                  setOpen((o) => (o.includes(t.key) ? o : [...o, t.key]));
                  setTier(t.key, fn);
                }}
                onDone={() => {
                  setOpen((o) => o.filter((k) => k !== t.key));
                  setFocus({ key: t.key, on: "edit" });
                }}
                onRemove={tiers.length > 1 ? () => change((f) => ({ ...f, qty: { ...f.qty, tiers: f.qty.tiers.filter((x) => x.key !== t.key) } })) : undefined}
              />
            ) : (
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-semibold text-ink">{name}</p>
                  <p className="text-[12.5px] text-fg-2">{t.items.map((x) => x.name).join(", ")}</p>
                </div>
                <button
                  type="button"
                  aria-label={`Editar ${name}`}
                  autoFocus={focus?.on === "edit" && focus.key === t.key}
                  onClick={() => {
                    setOpen((o) => [...o, t.key]);
                    setFocus({ key: t.key, on: "name" });
                  }}
                  className="hit relative text-[13px] font-semibold text-ink underline underline-offset-4"
                >
                  Editar
                </button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              {packs.map((p) => {
                const key = tierKey(t.key, p.id);
                return (
                  <label key={p.id} className="grid min-w-0 content-start gap-1">
                    <span className="truncate text-[12.5px] text-fg-2">{p.name || "Quantidade"}</span>
                    <Price name={key} value={t.prices[p.id] ?? ""} onChange={(v) => setTier(t.key, (x) => ({ ...x, prices: { ...x.prices, [p.id]: v } }))} wrong={Boolean(err(key))} />
                    <Wrong>{err(key)}</Wrong>
                  </label>
                );
              })}
            </div>
            {!editing && <Wrong>{err(itemsKey(t.key))}</Wrong>}
          </fieldset>
        );
      })}
      {extra > 0 && (
        <Wrong>
          {`São até ${MAX_FLAVOR_CHOICES} ${talk.many} por item, somando os grupos. Tire ${extra}.`}
        </Wrong>
      )}
      <AddLink
        onClick={() => {
          const key = newId();
          setFocus({ key, on: "name" });
          change((f) => ({ ...f, qty: { ...f.qty, tiers: [...f.qty.tiers, { key, name: "", prices: {}, items: [] }] } }));
        }}
      >
        Outro grupo de {talk.many}
      </AddLink>
    </>
  );
}

function TierEditor({ tier, talk, wrong, autoFocus, onChange, onDone, onRemove }: { tier: TierRow; talk: ReturnType<typeof flavorTalk>; wrong?: string; autoFocus?: boolean; onChange: (fn: (t: TierRow) => TierRow) => void; onDone: () => void; onRemove?: () => void }) {
  const [text, setText] = useState("");
  const add = (typed: string) => {
    const names = splitNames(typed);
    setText("");
    if (names.length) onChange((t) => ({ ...t, items: [...t.items, ...names.map((name) => ({ id: newId(), name }))] }));
  };
  return (
    <div className="grid gap-2.5">
      <label className="grid gap-1">
        <span className="text-[12.5px] text-fg-2">Nome do grupo (opcional)</span>
        <Input value={tier.name} onChange={(e) => onChange((t) => ({ ...t, name: e.target.value }))} placeholder="Ex.: Tradicional" maxLength={40} autoFocus={autoFocus} className="font-semibold" />
      </label>
      {tier.items.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {tier.items.map((i) => (
            <li key={i.id} className="inline-flex min-h-9 items-center gap-1 rounded-full bg-card py-1 pl-3.5 pr-1.5 text-[13px] font-semibold text-ink">
              {i.name}
              <button type="button" aria-label={`Tirar ${i.name}`} onClick={() => onChange((t) => ({ ...t, items: t.items.filter((x) => x.id !== i.id) }))} className="grid size-7 place-items-center rounded-full text-fg-3 hover:text-ink">
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-1">
        <label className="grid gap-1">
          <span className="text-[12.5px] text-fg-2">Escreva {talk.word === "opção" ? "as opções" : `os ${talk.many}`}, separando por vírgula</span>
          <Input
            name={itemsKey(tier.key)}
            value={text}
            onChange={(e) => (splitReady(e.target.value) ? add(e.target.value) : setText(e.target.value))}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              add(text);
            }}
            onBlur={() => add(text)}
            placeholder={`Ex.: ${talk.word === "sabor" ? "Brigadeiro, beijinho" : (FLAVOR_EX[talk.word] ?? "Tradicional")}`}
            enterKeyHint="done"
            aria-invalid={wrong ? true : undefined}
          />
        </label>
        <Wrong>{wrong}</Wrong>
      </div>
      <div className="flex items-center justify-between">
        {/* o que está escrito sem vírgula entra junto; sem o preventDefault, sair do campo mexeria a tela e o toque se perderia */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            add(text);
            onDone();
          }}
          disabled={!tier.items.length && !splitNames(text).length}
          className="hit relative text-[13px] font-semibold text-ink underline underline-offset-4 disabled:opacity-40"
        >
          Pronto
        </button>
        {onRemove && (
          <button type="button" onClick={onRemove} className="hit relative text-[13px] font-semibold text-danger">
            Tirar este grupo
          </button>
        )}
      </div>
    </div>
  );
}
