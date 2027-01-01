"use client";

import { useId, useRef, useState } from "react";
import { Check, ChevronDown, ImageIcon, Pencil, Plus, Trash2, TriangleAlert, X } from "lucide-react";
import { Input, Select, Textarea } from "@/components/ui/field";
import { MAX_OPTION_GROUPS } from "@/lib/cart";
import { UNIT, amountText } from "@/lib/measure";
import { withGroupsText } from "@/lib/product-photo/groups";
import type { PhotoPriceType, PhotoRow } from "@/lib/product-photo/rows";
import { cn } from "@/lib/utils";
import { Box } from "../addons/items-sheet";
import { Window, dark } from "../addons/window";
import { MoneyInput } from "../fields";
import type { HeldRow } from "../photo-groups";
import { SURFACE } from "../surface";
import type { Change, Move } from "./group-cards";
import { confirm, couldBeAddon, editRow, groupLabel, pickPrice, pricedByHand, removeRow, rowPrice, toGroup, type Work } from "./work";

/** O que a tela sabe de cada linha */
export type RowInfo = { /** impede salvar */ issue: string | null; /** só pede para olhar */ note?: string; /** o que salvar vai fazer, quando o item já existe */ what: string | null; /** o preço de hoje na loja, quando ele muda */ was?: string; /** a loja já vende "a partir de" */ from: boolean };

/** Uma seção do cardápio, fechada até a pessoa querer conferir */
export function Section({ name, rows, work, info, open, onToggle, editing, onEdit, onHold, onRename, onChange, onMove, disabled }: { name: string; rows: PhotoRow[]; work: Work; info: ReadonlyMap<string, RowInfo>; open: boolean; onToggle: () => void; editing: string | null; onEdit: (key: string | null) => void; onHold: (h: HeldRow) => void; onRename: (to: string) => void; onChange: Change; onMove: Move; disabled: boolean }) {
  const [renaming, setRenaming] = useState(false);
  const wrong = rows.filter((r) => info.get(r.key)?.issue).length;
  const notes = rows.filter((r) => !info.get(r.key)?.issue && info.get(r.key)?.note).length;
  const body = useId();
  return (
    <section aria-label={name} data-section={name} className={cn(SURFACE, "overflow-hidden")}>
      <div className="flex items-center">
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={open ? body : undefined} className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 py-3 pl-4 pr-3 text-left">
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">{name}</span>
            <span className="mt-0.5 block text-[13.5px] leading-snug text-fg-2">
              {rows.length === 1 ? "1 item" : `${rows.length} itens`}
              {wrong > 0 && <span className="font-semibold text-danger"> · {wrong === 1 ? "falta 1" : `faltam ${wrong}`}</span>}
              {notes > 0 && <span className="font-semibold text-amber-deep"> · {notes} para olhar</span>}
            </span>
          </span>
          <ChevronDown aria-hidden className={cn("size-5 shrink-0 text-fg-3 transition-transform duration-200", open && "rotate-180")} />
        </button>
        {open && (
          <button type="button" disabled={disabled} onClick={() => setRenaming(true)} aria-label={`Mudar o nome da seção ${name}`} className="mr-2 grid size-11 shrink-0 place-items-center rounded-full text-fg-2 transition-colors hover:bg-sunken hover:text-ink">
            <Pencil className="size-[18px]" />
          </button>
        )}
      </div>
      {open && (
        <ul id={body} className="divide-y divide-line border-t border-line">
          {rows.map((r) => (
            <Row key={r.key} row={r} work={work} info={info.get(r.key)!} open={editing === r.key} onEdit={(on) => onEdit(on ? r.key : null)} onHold={onHold} onChange={onChange} onMove={onMove} disabled={disabled} />
          ))}
        </ul>
      )}
      {renaming && (
        <RenameWindow
          name={name}
          onClose={() => setRenaming(false)}
          onSave={(to) => {
            setRenaming(false);
            onRename(to);
          }}
        />
      )}
    </section>
  );
}

function Row({ row: r, work, info, open, onEdit, onHold, onChange, onMove, disabled }: { row: PhotoRow; work: Work; info: RowInfo; open: boolean; onEdit: (on: boolean) => void; onHold: (h: HeldRow) => void; onChange: Change; onMove: Move; disabled: boolean }) {
  const price = rowPrice(r, info.from);
  const extras = extraTexts(r);
  const withText = withGroupsText(r.groups, work.groups);
  // a foto mostra dois preços: escolhe aqui mesmo, sem digitar
  const two = r.alt && r.price && r.alt !== r.price ? [r.price, r.alt] : null;
  return (
    <li data-row={r.name} data-key={r.key} className={cn("scroll-mt-24", info.issue ? "bg-danger/5" : info.note && "bg-amber-soft")}>
      <button type="button" onClick={() => onEdit(!open)} aria-expanded={open} className="grid min-h-[56px] w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-3 text-left">
        <span className="min-w-0">
          <span className="block text-[15.5px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{r.name.trim() || <span className="text-fg-3">Sem nome</span>}</span>
          {r.description && !open && <span className="line-clamp-2 text-[13px] leading-snug text-fg-2">{r.description}</span>}
          {work.pics[r.key] && (
            <span className="flex items-center gap-1 text-[13px] leading-snug text-fg-2">
              <ImageIcon className="size-3.5 shrink-0" aria-hidden /> com foto
            </span>
          )}
          {(withText || extras.length > 0) && !open && <span className="block text-[13px] leading-snug text-fg-2">{[withText, ...extras.map((e) => e.text)].filter(Boolean).join(" · ")}</span>}
        </span>
        <span className="max-w-[130px] pt-px text-right text-[15px] font-semibold leading-snug tabular-nums text-ink">
          {(info.was ?? price.before) && <s className="block text-[13.5px] font-normal text-fg-3">{info.was ?? price.before}</s>}
          <span className={cn(info.issue && price.text === "Sem preço" && "text-danger-deep")}>{price.text}</span>
        </span>
      </button>
      {(info.issue || info.note || info.what) && (
        <div className="-mt-1.5 grid gap-1 px-4 pb-2.5 text-[13px] leading-snug">
          {info.issue && <p className="font-semibold text-danger-deep">{info.issue}</p>}
          {!info.issue && info.note && (
            <p className="flex items-center justify-between gap-2 font-medium text-amber-deep">
              <span className="flex min-w-0 items-center gap-1.5">
                <TriangleAlert className="size-4 shrink-0" aria-hidden /> {info.note}
              </span>
              {two ? (
                <span role="group" aria-label={`Preço de ${r.name}`} className="flex shrink-0 gap-1.5">
                  {two.map((v) => (
                    <button key={v} type="button" disabled={disabled} onClick={() => onChange((w) => pickPrice(w, r.key, v))} className="inline-flex h-11 items-center rounded-full border-[1.5px] border-line-2 bg-card px-3 text-[14px] font-semibold tabular-nums text-ink transition-colors hover:border-ink">
                      {rowPrice({ ...r, price: v, promo: undefined }).text}
                    </button>
                  ))}
                </span>
              ) : (
                <button type="button" disabled={disabled} onClick={() => onChange((w) => confirm(w, r.key))} className="hit relative min-h-9 shrink-0 rounded-full px-2 font-semibold text-ink underline underline-offset-2">
                  Está certo
                </button>
              )}
            </p>
          )}
          {info.what && <p className="text-fg-2">{info.what}</p>}
        </div>
      )}
      {open && <Editor row={r} work={work} info={info} onDone={() => onEdit(false)} onHold={onHold} onChange={onChange} onMove={onMove} disabled={disabled} />}
    </li>
  );
}

/** Detalhes que a foto mostrou e a pessoa pode tirar */
function extraTexts(r: PhotoRow): { key: "serves" | "leadDays" | "measure"; text: string }[] {
  return [
    ...(r.measure ? [{ key: "measure" as const, text: `Vendido por ${UNIT[r.measure.unit].label}${r.measure.min ? `, mínimo ${amountText(r.measure.unit, r.measure.min)}` : ""}` }] : []),
    ...(r.serves ? [{ key: "serves" as const, text: r.serves === 1 ? "Serve 1 pessoa" : `Serve até ${r.serves} pessoas` }] : []),
    ...(r.leadDays ? [{ key: "leadDays" as const, text: `Encomenda: ${r.leadDays} ${r.leadDays === 1 ? "dia" : "dias"}` }] : []),
  ];
}

const label = "text-[13px] font-medium text-fg-2";
const big = "text-[16px]!";
const action = "inline-flex h-11 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-semibold transition-colors disabled:opacity-30 [&_svg]:size-[17px]";

function Editor({ row: r, work, info, onDone, onHold, onChange, onMove, disabled }: { row: PhotoRow; work: Work; info: RowInfo; onDone: () => void; onHold: (h: HeldRow) => void; onChange: Change; onMove: Move; disabled: boolean }) {
  const [moving, setMoving] = useState(false);
  const priced = useRef(false);
  const id = useId();
  const set = (patch: Partial<PhotoRow>) => onChange((w) => editRow(w, r.key, patch));
  const full = (r.groups?.length ?? 0) >= MAX_OPTION_GROUPS;
  const sections = [...new Set(work.items.map((x) => x.section.trim()).filter(Boolean))];
  // deixou de responder "dois preços na foto" para digitar aqui: a pergunta sai quando a pessoa sai do campo
  const donePrice = () => {
    if (priced.current) onChange((w) => pricedByHand(w, { row: r.key }));
    priced.current = false;
  };
  return (
    <div
      className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t border-line bg-card px-4 pb-3 pt-3"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) onHold(null);
      }}
    >
      <label className="grid gap-1.5">
        <span className={label}>Nome</span>
        <Input value={r.name} maxLength={80} disabled={disabled} placeholder="Escreva o nome" aria-invalid={/nome|Nome/.test(info.issue ?? "") || undefined} onChange={(e) => set({ name: e.target.value })} className={big} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1.5">
          <span className={label}>Tipo de preço</span>
          <Select value={r.priceType} disabled={disabled} onChange={(e) => set(typeChange(r, e.target.value as PhotoPriceType))} className={big}>
            <option value="FIXED">Fixo</option>
            <option value="FROM">A partir de</option>
            <option value="QUOTE">Sob consulta</option>
          </Select>
        </label>
        {r.priceType !== "QUOTE" && (
          <label className="grid gap-1.5">
            <span className={label}>Preço{r.measure ? ` ${UNIT[r.measure.unit].short}` : ""}</span>
            <MoneyInput
              aria-label="Preço"
              value={r.price}
              maxLength={14}
              disabled={disabled}
              aria-invalid={info.issue?.includes("reço") || undefined}
              onChange={(e) => {
                priced.current = true;
                set({ price: e.target.value, alt: undefined });
              }}
              onBlur={donePrice}
              className="[&_input]:text-[16px]! [&_input]:tabular-nums"
            />
          </label>
        )}
      </div>
      {r.promo != null && r.priceType !== "QUOTE" && (
        <div className="flex items-end gap-2">
          <label className="grid flex-1 gap-1.5">
            <span className={label}>Preço na promoção</span>
            <MoneyInput aria-label="Preço na promoção" value={r.promo} maxLength={14} disabled={disabled} onChange={(e) => set({ promo: e.target.value })} className="[&_input]:text-[16px]! [&_input]:tabular-nums" />
          </label>
          <button type="button" disabled={disabled} onClick={() => set({ promo: undefined })} className={cn(action, "text-fg-2 hover:bg-sunken")}>
            <X /> Sem promoção
          </button>
        </div>
      )}
      <label className="grid gap-1.5">
        <span className={label}>Seção</span>
        <Input
          value={r.section}
          maxLength={40}
          list={`${id}-secoes`}
          disabled={disabled}
          onFocus={() => onHold({ key: r.key, section: r.section })}
          onChange={(e) => set({ section: e.target.value })}
          className={big}
        />
        <datalist id={`${id}-secoes`}>
          {sections.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </label>
      <label className="grid gap-1.5">
        <span className={label}>Descrição (se quiser)</span>
        <Textarea value={r.description} maxLength={400} rows={2} disabled={disabled} onChange={(e) => set({ description: e.target.value })} className={cn(big, "min-h-[68px]! leading-snug!")} />
      </label>
      {work.groups.length > 0 && (
        <fieldset className="grid gap-1.5">
          <legend className={cn(label, "pb-1.5")}>Adicionais deste item</legend>
          <div className="flex flex-wrap gap-2">
            {work.groups.map((g) => {
              const on = r.groups?.includes(g.key) ?? false;
              return (
                <button
                  key={g.key}
                  type="button"
                  aria-pressed={on}
                  disabled={disabled || (!on && full)}
                  onClick={() => set({ groups: on ? r.groups!.filter((k) => k !== g.key) : [...(r.groups ?? []), g.key] })}
                  className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full border-[1.5px] px-3.5 py-1.5 text-left text-[14px] font-semibold leading-tight transition-colors disabled:opacity-40", on ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink")}
                >
                  {on ? <Check className="size-4 shrink-0" strokeWidth={2.6} /> : <Plus className="size-4 shrink-0" />} {groupLabel(work, g)}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      {extraTexts(r).length > 0 && (
        <div className="flex flex-wrap gap-2">
          {extraTexts(r).map((e) => (
            <button key={e.key} type="button" disabled={disabled} onClick={() => set({ [e.key]: undefined })} aria-label={`Tirar: ${e.text}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-sunken pl-3.5 pr-2.5 text-[13.5px] font-medium text-ink">
              {e.text} <X className="size-4 text-fg-3" />
            </button>
          ))}
        </div>
      )}
      <div className="-mx-2 flex flex-wrap items-center">
        {couldBeAddon(r) && (
          <button type="button" disabled={disabled} onClick={() => setMoving(true)} className={cn(action, "text-ink hover:bg-sunken")}>
            <Plus /> É um adicional
          </button>
        )}
        <button type="button" disabled={disabled} onClick={() => onMove(`“${r.name || "Item"}” saiu.`, (w) => removeRow(w, r.key))} className={cn(action, "text-danger-deep hover:bg-danger/10")}>
          <Trash2 /> Tirar
        </button>
        <button type="button" onClick={onDone} className="ml-auto mr-2 h-11 rounded-full bg-ink px-5 text-[14.5px] font-semibold text-on-ink transition-opacity hover:opacity-90">
          Pronto
        </button>
      </div>
      {moving && <AddonWindow row={r} work={work} onMove={onMove} onClose={() => setMoving(false)} />}
    </div>
  );
}

/** Sob consulta entra sem preço nem promoção; o preço que estava escrito volta se a pessoa trocar de ideia */
const typeChange = (r: PhotoRow, priceType: PhotoPriceType): Partial<PhotoRow> => (priceType === "QUOTE" ? { priceType, promo: undefined, alt: undefined } : { priceType, price: r.price });

/** "É um adicional": em qual grupo entra, e se a seção inteira vai junto */
function AddonWindow({ row: r, work, onMove, onClose }: { row: PhotoRow; work: Work; onMove: Move; onClose: () => void }) {
  const mates = work.items.filter((x) => x.section === r.section && couldBeAddon(x));
  const [all, setAll] = useState(false);
  const [to, setTo] = useState<string>(work.groups[0]?.key ?? "new");
  const [name, setName] = useState("Adicionais");
  const [wrong, setWrong] = useState<string | null>(null);
  const keys = all ? mates.map((x) => x.key) : [r.key];
  const go = () => {
    if (to === "new" && !name.trim()) return setWrong("Dê um nome ao grupo.");
    const where = to === "new" ? { name: name.trim() } : { group: to };
    const { left } = toGroup(work, keys, where);
    if (left.length === keys.length) return setWrong(`Esse grupo já tem “${left[0]}” com outro preço. Escolha outro grupo.`);
    onClose();
    const group = to === "new" ? name.trim() : work.groups.find((g) => g.key === to)?.name;
    onMove(`${keys.length - left.length === 1 ? `“${r.name}” agora está` : `${keys.length - left.length} itens agora estão`} em “${group}”.${left.length ? ` ${left.length === 1 ? "1 ficou" : `${left.length} ficaram`}: já há um com outro preço.` : ""}`, (w) => toGroup(w, keys, where).work);
  };
  const radio = (value: string, text: string) => (
    <label key={value} className="flex min-h-[52px] cursor-pointer items-center gap-3 px-4 py-2">
      <input type="radio" name="grupo-do-adicional" checked={to === value} onChange={() => (setWrong(null), setTo(value))} className="peer sr-only" />
      <span aria-hidden className={cn("grid size-[22px] shrink-0 place-items-center rounded-full border-[1.5px] peer-focus-visible:ring-2 peer-focus-visible:ring-ink peer-focus-visible:ring-offset-2", to === value ? "border-ink bg-ink text-on-ink" : "border-line-2")}>
        {to === value && <Check className="size-3.5" strokeWidth={3} />}
      </span>
      <span className="text-[15px] font-medium text-ink [overflow-wrap:anywhere]">{text}</span>
    </label>
  );
  return (
    <Window
      title="Em qual grupo ele entra?"
      note={`“${r.name}” deixa de ser um item e vira escolha do cliente.`}
      onClose={onClose}
      footer={
        <button type="button" onClick={go} className={cn(dark, "flex-1")}>
          {keys.length > 1 ? `Levar os ${keys.length}` : "Pronto"}
        </button>
      }
    >
      <fieldset className="divide-y divide-line overflow-hidden rounded-[20px] bg-card shadow-float">
        <legend className="sr-only">Grupo</legend>
        {work.groups.map((g) => radio(g.key, groupLabel(work, g)))}
        {radio("new", "Grupo novo")}
        {to === "new" && (
          <label className="grid gap-1.5 px-4 py-3">
            <span className={label}>Nome do grupo</span>
            <Input value={name} maxLength={40} onChange={(e) => (setWrong(null), setName(e.target.value))} className={big} />
          </label>
        )}
      </fieldset>
      {mates.length > 1 && (
        <label className="flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[20px] bg-card px-4 py-2 shadow-float">
          <input type="checkbox" checked={all} onChange={(e) => (setWrong(null), setAll(e.target.checked))} className="peer sr-only" />
          <Box on={all} />
          <span className="text-[15px] font-medium text-ink">
            Levar junto os {mates.length} de “{r.section}”
          </span>
        </label>
      )}
      {wrong && (
        <p role="alert" className="px-1 text-[13.5px] font-medium text-danger">
          {wrong}
        </p>
      )}
    </Window>
  );
}

function RenameWindow({ name, onSave, onClose }: { name: string; onSave: (to: string) => void; onClose: () => void }) {
  const [value, setValue] = useState(name);
  return (
    <Window title="Nome da seção" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(value);
        }}
        className="grid gap-3"
      >
        <Input aria-label="Nome da seção" value={value} maxLength={40} onChange={(e) => setValue(e.target.value)} className={big} />
        <button type="submit" disabled={!value.trim()} className={dark}>
          Pronto
        </button>
      </form>
    </Window>
  );
}
