"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, ChevronUp, Layers2, ListPlus, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MAX_ADDON_GROUPS, canShare, itemsText, ruleText, sameName, shortGroups, type SentGroup } from "@/lib/addons";
import { MAX_OPTION_GROUPS, MAX_OPTION_PRICE, parseOptionGroups, type OptionChoice, type OptionGroup } from "@/lib/cart";
import { money } from "@/lib/format";
import { typedMoneyError } from "@/lib/typed-money";
import { cn } from "@/lib/utils";
import {
  asOption, blankGroup, editable, fromPreset, loosen, moveGroup, namedChoices, repeatedGroups, serialize, settle, timesText, toDraft, toggleLink,
  type DraftChoice, type DraftGroup, type LibraryGroup, type Preset,
} from "./addon-draft";
import { GroupFields } from "./addon-fields";
import { Action, Actions, Window } from "./addons/window";
import { TwoWay, Wrong } from "./charge/ui";
import type { useSharedEdit } from "./shared-edit";

/** grupos da loja à vista; o restante abre com um toque */
const SHOWN = 5;
const fold = (s: string) => s.trim().toLocaleLowerCase("pt-BR");
const optionsText = (n: number) => (n === 1 ? "1 opção" : `${n} opções`);
const about = (g: Pick<OptionGroup, "min" | "max" | "choices">) => `${ruleText(g, g.choices.length)} · ${optionsText(g.choices.length)}`;
const chip = "min-h-9 rounded-full border-[1.5px] border-line-2 px-3.5 py-1 text-[13px] font-semibold text-fg-2 transition-colors hover:border-ink hover:text-ink";

/**
 * Opções e adicionais do item. Os grupos da loja são caixas de marcar; os que só existem neste item ficam embaixo,
 * abertos para editar. Tudo vai no campo escondido "options"; mudar um grupo da loja é outra gravação, com botão próprio.
 */
export function ProductOptionsEditor({
  initial,
  saved = [],
  library = [],
  productId,
  presets = [],
  suggestions = [],
  withMinutes = false,
  priced,
  onChange,
  edit: sharedEdit,
}: {
  /** o que a tela mostra ao abrir (do banco ou do rascunho) */
  initial: readonly SentGroup[];
  /** as opções gravadas no item: de onde vem o "acabou" de cada uma */
  saved?: readonly OptionGroup[];
  /** grupos da loja, na ordem dela */
  library?: readonly LibraryGroup[];
  productId?: string;
  /** botões prontos do ramo da loja */
  presets?: readonly Preset[];
  /** lidas no nome ou na descrição do produto: um toque cria o grupo com as opções da loja */
  suggestions?: readonly Preset[];
  /** serviço com duração; cada opção pode somar tempo (porte grande, pelo longo) */
  withMinutes?: boolean;
  /** nome da escolha que muda o preço ("Sabor"), feita junto dele */
  priced?: string;
  /** a prévia do formulário acompanha */
  onChange?: (groups: SentGroup[]) => void;
  /** grupo da loja sendo mudado em todos os itens (o estado é do formulário) */
  edit?: ReturnType<typeof useSharedEdit>;
}) {
  const [draft, setDraft] = useState<DraftGroup[]>(() => toDraft(initial, saved));
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [fresh, setFresh] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [sorting, setSorting] = useState(false);
  // grupo da loja marcado num item que já tem outro de mesmo nome: só dele ou da loja também
  const [twin, setTwin] = useState<{ lib: LibraryGroup; own: string; shared: boolean } | null>(null);
  const { shared, saving } = sharedEdit ?? { shared: null, saving: false };
  const edit = (next: typeof shared) => sharedEdit?.setShared(next);

  const groups = settle(draft, saved, library);
  const active = groups.filter((g) => !g.out);
  const own = active.filter((g) => !g.lib || !library.some((l) => l.id === g.lib));
  const sent = serialize(groups);
  // apagado da loja em outro aparelho: sobrou a cópia, que o servidor mantém
  const viewOf = (g: DraftGroup) => {
    const left = g.lib && own.includes(g) ? saved.find((s) => s.id === g.lib) : undefined;
    return { left, view: left ? toDraft([left], saved)[0] : g };
  };
  const repeated = repeatedGroups(active.map((g) => viewOf(g).view), library, priced);
  const full = active.length >= MAX_OPTION_GROUPS;
  const change = (next: DraftGroup[]) => {
    setDraft(next);
    onChange?.(serialize(next));
  };
  const toggleOpen = (id: string, on = !open.has(id)) =>
    setOpen((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const add = (g: DraftGroup) => {
    if (full) return;
    change([...groups, g]);
    setFresh(g.id);
    toggleOpen(g.id, true);
  };

  const wasOff = new Set(saved.flatMap((g) => g.choices.filter((c) => c.off).map((c) => c.id)));
  const isSaved = new Set(saved.map((g) => g.id));
  const offOf = (c: DraftChoice) => c.off ?? wasOff.has(c.id);

  const names = new Set([...library, ...active].map((g) => fold(g.name)));
  const missing = suggestions.filter((p) => !names.has(fold(p.label)));
  const ready = presets.filter((p) => !names.has(fold(p.label)) && !missing.some((m) => fold(m.label) === fold(p.label)));
  const sample = presets.find((p) => p.min === 0) ?? presets[0];
  const first = sample?.choices[0];
  const canKeep = library.length < MAX_ADDON_GROUPS;
  const linked = (id: string) => active.some((g) => g.lib === id);
  // os marcados nunca ficam escondidos atrás do "ver todos"
  const shown = all || library.length <= SHOWN + 1 ? library : library.filter((l, i) => i < SHOWN || linked(l.id));
  const nameOf = (g: DraftGroup) => (g.lib ? (library.find((l) => l.id === g.lib) ?? saved.find((s) => s.id === g.lib))?.name : g.name.trim()) || "Grupo sem nome";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {/* o servidor completa o grupo da loja pela tabela; o nome vai só para a mensagem de erro */}
      <input type="hidden" name="options" value={JSON.stringify(sent.map((g) => (g.lib ? { ...g, name: library.find((l) => l.id === g.lib)?.name } : g)))} />

      {library.length > 0 && (
        <div role="group" aria-label="Grupos da sua loja" className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <p className="text-[12.5px] font-medium text-fg-2">Da sua loja: marque o que vale neste item</p>
          {shown.map((l) => {
            const on = linked(l.id);
            const count = itemsText(l.productIds.length);
            const here = l.productIds.includes(productId ?? "");
            const others = l.productIds.some((id) => id !== productId);
            return (
              <LibraryRow
                key={l.id}
                group={l}
                on={on}
                disabled={!on && full && !groups.some((g) => g.id === l.id && !g.lib)}
                copy={own.some((g) => g.id === l.id)}
                open={open.has(`loja:${l.id}`) || shared?.group.id === l.id}
                onToggle={() => {
                  const mine = !on && own.find((g) => !g.lib && g.id !== l.id && sameName(g.name, l.name));
                  if (mine) return setTwin({ lib: l, own: mine.id, shared: false });
                  const other = !on && library.find((x) => x.id !== l.id && linked(x.id) && sameName(x.name, l.name));
                  if (other) return setTwin({ lib: l, own: other.id, shared: true });
                  if (shared?.group.id === l.id) edit(null);
                  change(toggleLink(groups, l.id, !on));
                }}
                onOpen={() => {
                  if (shared?.group.id === l.id) edit(null);
                  toggleOpen(`loja:${l.id}`, !open.has(`loja:${l.id}`) && shared?.group.id !== l.id);
                }}
              >
                {shared?.group.id === l.id ? (
                  <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5">
                    {others && (
                      <p role="status" className="rounded-[14px] bg-amber-soft px-3 py-2.5 text-[13px] leading-snug text-fg">
                        <b className="font-semibold text-ink">Muda em {count}{here ? "" : " e neste"}.</b> Quer diferente só aqui?{" "}
                        <button
                          type="button"
                          onClick={() => {
                            change(loosen(groups, shared.group));
                            edit(null);
                            setOpen(new Set([l.id]));
                          }}
                          className="hit-y relative font-semibold text-ink underline underline-offset-4"
                        >
                          Mudar só neste
                        </button>
                      </p>
                    )}
                    <GroupFields group={shared.group} onChange={(group) => edit({ ...shared, group, error: null })} withMinutes={withMinutes} />
                    <Wrong>{shared.error}</Wrong>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" disabled={saving} onClick={() => sharedEdit?.save()}>
                        {saving ? "Salvando…" : others ? `Salvar em ${count}` : "Salvar grupo"}
                      </Button>
                      <Button type="button" size="sm" variant="secondary" disabled={saving} onClick={() => edit(null)}>
                        Cancelar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <ChoiceList choices={l.choices} />
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      {on && sharedEdit && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={saving}
                          onClick={() => {
                            const group = editable(l);
                            edit({ rev: l.rev, from: JSON.stringify(group), group, error: null });
                          }}
                        >
                          Mudar nome, preço ou regra
                        </Button>
                      )}
                      <Link href="/painel/produtos/adicionais" className="hit-y relative text-[13px] font-semibold text-ink underline-offset-4 hover:underline">
                        Marcar o que acabou
                      </Link>
                    </div>
                  </>
                )}
              </LibraryRow>
            );
          })}
          {twin && (
            <Window title={twin.shared ? `Este item já usa outro “${twin.lib.name}” da loja` : `Este item já tem “${twin.lib.name}” só dele`} note="O cliente veria duas listas iguais. Qual fica?" onClose={() => setTwin(null)}>
              <Actions>
                <Action
                  icon={<Layers2 />}
                  label={twin.shared ? "Trocar por esta lista" : "Trocar pela lista da loja"}
                  hint={twin.shared ? "A outra sai só deste item, quando você salvar" : "A lista só deste item sai quando você salvar"}
                  onClick={() => {
                    change(toggleLink(groups, twin.lib.id, true, twin.own));
                    setTwin(null);
                  }}
                />
                <Action icon={<Unlink />} label="Deixar como está" hint={twin.shared ? "O item continua com a que já usa" : "O item continua com a lista só dele"} onClick={() => setTwin(null)} />
              </Actions>
            </Window>
          )}
          {shown.length < library.length && (
            <button type="button" onClick={() => setAll(true)} className="hit-y relative justify-self-start text-[13px] font-semibold text-ink underline-offset-4 hover:underline">
              Ver todos os {library.length} grupos
            </button>
          )}
        </div>
      )}

      {own.length > 0 && (
        <div role="group" aria-label="Grupos só deste item" className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {library.length > 0 && <p className="text-[12.5px] font-medium text-fg-2">Só deste item</p>}
          {own.map((g) => {
            const { left, view } = viewOf(g);
            const real = parseOptionGroups(serialize([view]))[0];
            const wrong = view.choices.some((c) => typedMoneyError(c.price, MAX_OPTION_PRICE));
            const isOpen = open.has(g.id) || wrong;
            const off = namedChoices(view).filter(offOf);
            const short = real && shortGroups([{ ...real, choices: real.choices.map((c) => ({ ...c, off: off.some((o) => o.id === c.id) || undefined })) }]).length > 0;
            const put = (next: DraftGroup) => change(groups.map((x) => (x.id === g.id ? next : x)));
            return (
              <section key={g.id} aria-label={nameOf(view)} className="rounded-[18px] border-[1.5px] border-line-2">
                <Header
                  name={nameOf(view)}
                  text={real ? about(real) : "Falta o nome do grupo ou uma opção"}
                  warn={!real ? "Sem isso ele não é salvo." : short ? "Acabou tudo: o item sai de venda até voltar." : off.length ? `Acabou: ${off.map((c) => c.name.trim()).join(", ")}` : null}
                  open={isOpen}
                  onOpen={() => toggleOpen(g.id, !isOpen)}
                />
                {/* fechado continua montado: nada do que foi digitado se perde */}
                <div hidden={!isOpen} className={isOpen ? "grid grid-cols-[minmax(0,1fr)] gap-4 border-t border-line p-3.5" : undefined}>
                  <GroupFields
                    group={view}
                    onChange={(next) => put({ ...next, ...(left ? { loose: true as const } : {}) })}
                    withMinutes={withMinutes}
                    sampleName={sample?.label}
                    sampleChoice={typeof first === "object" ? first.name : first}
                    isOff={isSaved.has(g.id) ? offOf : undefined}
                    focusName={fresh === g.id && !g.name}
                  />
                  {canKeep && !left && canShare(real ?? { id: g.id, name: "", min: 0, max: 1, choices: [] }) && (
                    <div className="grid gap-2">
                      <p className="text-[12.5px] font-medium text-fg-2">Só neste item ou guardar para usar em outros?</p>
                      <TwoWay
                        label="Só neste item ou guardar para usar em outros?"
                        value={Boolean(g.share)}
                        onPick={(share) => put({ ...g, share })}
                        options={[
                          { value: false, text: "Só neste item" },
                          { value: true, text: "Usar em outros" },
                        ]}
                      />
                      {g.share && <p className="text-[12.5px] leading-snug text-fg-2">Ao salvar, ele entra nos adicionais da loja. Nos outros itens é só marcar, e o preço muda num lugar só.</p>}
                    </div>
                  )}
                  <button type="button" onClick={() => change(groups.filter((x) => x.id !== g.id))} className="hit-y relative justify-self-start text-[13px] font-semibold text-danger underline-offset-4 hover:underline">
                    Tirar deste item
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {repeated.map((r) => (
        <div key={r.name} role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-[18px] bg-amber-soft p-3.5">
          <p className="min-w-0 flex-[1_1_200px] text-[13px] leading-snug text-fg">
            <b className="font-semibold text-ink">
              {r.name} aparece {r.times} vezes.
            </b>{" "}
            O cliente responde {timesText(r.times)}.{r.price && " Uma delas é a do preço."} Tire um ou troque o nome.
          </p>
          <Button type="button" variant="ink" onClick={() => change(library.some((l) => l.id === r.drop) ? toggleLink(groups, r.drop, false) : groups.filter((g) => g.id !== r.drop))} className="h-11! px-4! font-semibold!">
            {r.label}
          </Button>
        </div>
      ))}

      {full ? (
        <p className="text-[12.5px] text-fg-2">Este item já tem {MAX_OPTION_GROUPS} grupos, que é o máximo. Tire um para pôr outro.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {missing.map((p) => (
            <button key={p.label} type="button" onClick={() => add(fromPreset(p, false))} className="inline-flex h-11 items-center gap-1.5 rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink transition-colors hover:bg-ink/90">
              <ListPlus className="size-4" /> Usar estas opções
              {missing.length > 1 && ` de ${p.label.toLowerCase()}`}
            </button>
          ))}
          <button type="button" onClick={() => add(blankGroup(canKeep))} className="inline-flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink">
            <ListPlus className="size-4" /> Criar novo
          </button>
          {/* o que o cliente paga a mais costuma valer em vários itens; tamanho e sabor são de cada um */}
          {ready.map((p) => (
            <button key={p.label} type="button" onClick={() => add(fromPreset(p, canKeep && p.min === 0))} className={chip}>
              + {p.label}
            </button>
          ))}
        </div>
      )}

      {active.length > 1 && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-1 border-t border-line pt-3">
          <button type="button" aria-expanded={sorting} onClick={() => setSorting((v) => !v)} className="hit-y relative flex items-center gap-1.5 justify-self-start text-[13px] font-semibold text-ink">
            Ordem em que o cliente vê <ChevronDown className={cn("size-4 text-fg-3 transition-transform", sorting && "rotate-180")} />
          </button>
          {sorting && (
            <ol className="grid grid-cols-[minmax(0,1fr)]">
              {active.map((g, i) => (
                <li key={g.lib ?? g.id} className="flex h-11 items-center gap-1 text-[14px] text-ink">
                  <span className="min-w-0 flex-1 truncate">
                    {i + 1}. {nameOf(g)}
                  </span>
                  <Arrow label={`Subir ${nameOf(g)}`} disabled={i === 0} onClick={() => change(moveGroup(groups, g.id, -1))}>
                    <ChevronUp />
                  </Arrow>
                  <Arrow label={`Descer ${nameOf(g)}`} disabled={i === active.length - 1} onClick={() => change(moveGroup(groups, g.id, 1))}>
                    <ChevronDown />
                  </Arrow>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}

/** "Adicionais ✓ · 11 opções": marcar põe no item; a seta mostra o que tem dentro */
function LibraryRow({ group: g, on, disabled, copy, open, onToggle, onOpen, children }: { group: LibraryGroup; on: boolean; disabled: boolean; /** o item tem uma cópia só dele deste grupo */ copy: boolean; open: boolean; onToggle: () => void; onOpen: () => void; children: React.ReactNode }) {
  const off = g.choices.filter((c) => c.off);
  const short = shortGroups([asOption(g)]).length > 0;
  return (
    <section aria-label={g.name} className={cn("rounded-[18px] border-[1.5px] transition-colors", on ? "border-ink" : "border-line-2")}>
      <div className="flex items-center">
        <label className={cn("flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-[16px] py-3 pl-3.5 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ink/10", disabled && "cursor-default opacity-50")}>
          <input type="checkbox" checked={on} disabled={disabled} onChange={onToggle} className="sr-only" />
          <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-[8px] border-[1.5px] transition-colors", on ? "border-ink bg-ink text-on-ink" : "border-fg-3 text-transparent")}>
            <Check className="size-4" strokeWidth={3} />
          </span>
          <span className="min-w-0 flex-1">
            <b className="block truncate text-[14.5px] font-semibold text-ink">{g.name}</b>
            <span className="block text-[12.5px] leading-snug text-fg-2">{about(asOption(g))}</span>
            {copy && !on ? (
              <span className="block text-[12.5px] leading-snug text-fg-2">Este item usa uma cópia só dele. Marcar troca pela da loja.</span>
            ) : off.length > 0 ? (
              <span className="block text-[12.5px] font-medium leading-snug text-amber-deep">{short && on ? "Acabou tudo: o item sai de venda até voltar." : `Acabou: ${off.map((c) => c.name).join(", ")}`}</span>
            ) : null}
          </span>
        </label>
        <OpenButton name={g.name} open={open} onClick={onOpen} />
      </div>
      {open && <div className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t border-line p-3.5">{children}</div>}
    </section>
  );
}

function Header({ name, text, warn, open, onOpen }: { name: string; text: string; warn: string | null; open: boolean; onOpen: () => void }) {
  return (
    <div className="flex items-center">
      <div className="min-w-0 flex-1 py-3 pl-3.5">
        <b className="block truncate text-[14.5px] font-semibold text-ink">{name}</b>
        <span className="block text-[12.5px] leading-snug text-fg-2">{text}</span>
        {warn && <span className="block text-[12.5px] font-medium leading-snug text-amber-deep">{warn}</span>}
      </div>
      <OpenButton name={name} open={open} onClick={onOpen} />
    </div>
  );
}

const OpenButton = ({ name, open, onClick }: { name: string; open: boolean; onClick: () => void }) => (
  <button type="button" aria-expanded={open} aria-label={`${open ? "Fechar" : "Ver o que tem em"} ${name}`} onClick={onClick} className="grid size-12 shrink-0 place-items-center rounded-full text-fg-3 transition-colors hover:text-ink">
    <ChevronDown className={cn("size-5 transition-transform", open && "rotate-180")} />
  </button>
);

function ChoiceList({ choices }: { choices: readonly Pick<OptionChoice, "id" | "name" | "price" | "off">[] }) {
  return (
    <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5 text-[13.5px]">
      {choices.map((c) => (
        <li key={c.id} className="flex items-baseline gap-3">
          <span className={cn("min-w-0 flex-1 truncate", c.off ? "text-fg-3" : "text-ink")}>{c.name}</span>
          {c.off ? <span className="shrink-0 text-[12.5px] font-medium text-amber-deep">Acabou</span> : <span className="shrink-0 tabular-nums text-fg-2">{c.price ? `+ ${money(c.price)}` : "Grátis"}</span>}
        </li>
      ))}
    </ul>
  );
}

const Arrow = ({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled: boolean; children: React.ReactNode }) => (
  <button type="button" aria-label={label} onClick={onClick} disabled={disabled} className="grid size-11 place-items-center rounded-full text-fg-2 transition-colors hover:bg-sunken hover:text-ink disabled:opacity-30 [&_svg]:size-5">
    {children}
  </button>
);
