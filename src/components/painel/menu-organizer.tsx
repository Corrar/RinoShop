"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowLeft, Check, ChevronDown, ChevronUp, GripVertical, Loader2, Pencil, Star, Undo2, X } from "lucide-react";
import { ItemArt } from "@/components/site/item-art";
import { runAction } from "@/lib/safe-action";
import { SECTION_MAX, cleanSectionName, hiddenByPlan, renameSection, sectionChanges } from "@/lib/menu-order";
import { HIGHLIGHTS_MAX } from "@/lib/store-menu";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { cn } from "@/lib/utils";

export type OrganizerItem = {
  id: string;
  name: string;
  imageUrl: string | null;
  available: boolean;
  emoji: string;
  /** destaque da loja: aparece na grade do topo do cardápio */
  featured: boolean;
  /** remédio com receita: nunca vira destaque (Anvisa) */
  rx: boolean;
};
type MenuEditsInput = { sections?: Record<string, string>; featured?: string[] };
export type OrganizerGroup = { section: string; items: OrganizerItem[] };

/** prefixo das seções no arrastar (produto usa o próprio id) */
const SEC = "sec:";
const secId = (section: string) => `${SEC}${section}`;

const flatIds = (groups: OrganizerGroup[]) => groups.flatMap((g) => g.items.map((i) => i.id));
const featuredOf = (groups: OrganizerGroup[]) => groups.flatMap((g) => g.items.filter((i) => i.featured && !i.rx).map((i) => i.id));

/**
 * Organizar cardápio: seções e produtos com alça para arrastar (dedo, mouse ou teclado), seção
 * com nome editável (nome de outra seção junta as duas) e estrela para marcar os destaques da
 * loja. Produto só se move dentro da própria seção; trocar um produto de seção é no formulário
 * dele. Nada é gravado até "Salvar".
 */
export function MenuOrganizer({
  initial,
  action,
  storeSlug,
  visibleLimit = null,
  storedOrder,
  inApp = false,
}: {
  initial: OrganizerGroup[];
  action: (ids: string[], edits?: MenuEditsInput) => Promise<{ ok: boolean; message?: string }>;
  storeSlug: string;
  /** plano com menos vagas que produtos: só os primeiros desta ordem aparecem na loja */
  visibleLimit?: number | null;
  /** ids na ordem gravada (a da vitrine), que pode intercalar seções */
  storedOrder: string[];
  /** app da Play Store: sem convite para trocar de plano */
  inApp?: boolean;
}) {
  const router = useRouter();
  const [groups, setGroups] = useState(initial);
  const [featured, setFeatured] = useState<string[]>(() => featuredOf(initial));
  const [active, setActive] = useState<UniqueIdentifier | null>(null);
  const [pending, start] = useTransition();
  const renamed = useMemo(() => sectionChanges(initial, groups), [initial, groups]);
  const initialFeatured = useMemo(() => featuredOf(initial).sort().join(","), [initial]);
  const featuredDirty = [...featured].sort().join(",") !== initialFeatured;
  const orderDirty = flatIds(groups).join(",") !== flatIds(initial).join(",");
  const dirty = orderDirty || featuredDirty || Object.keys(renamed).length > 0;
  // depois de salvar a tela sai sozinha: o aviso de "mudanças não salvas" não pode travar a saída
  const [savedOk, setSavedOk] = useState(false);
  useUnsavedGuard(dirty && !savedOk);

  const sensors = useSensors(
    // a alça é o único ponto de pega: rolar a lista com o dedo continua normal
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  /** produtos fora da loja pelo limite do plano: hoje (ordem gravada) ou depois de salvar (ordem da tela) */
  const hidden = useMemo(
    () => hiddenByPlan({ raw: storedOrder, shown: flatIds(groups), limit: visibleLimit, dirty: orderDirty }),
    [groups, visibleLimit, orderDirty, storedOrder],
  );
  const featuredSet = useMemo(() => new Set(featured), [featured]);
  /** destaques na ordem da tela: a grade da loja mostra os primeiros */
  const featuredInOrder = flatIds(groups).filter((id) => featuredSet.has(id));
  const overflow = new Set(featuredInOrder.slice(HIGHLIGHTS_MAX));
  const sectionNames = groups.map((g) => g.section);

  function toggleFeatured(id: string) {
    setFeatured((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
  }

  function rename(from: string, to: string) {
    setGroups((g) => renameSection(g, from, to));
  }

  const sectionOfItem = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of groups) for (const i of g.items) m.set(i.id, g.section);
    return m;
  }, [groups]);

  /** seção de um alvo do arrastar: a própria seção, ou a seção do produto sob o dedo */
  const targetSection = (id: UniqueIdentifier) => {
    const s = String(id);
    return s.startsWith(SEC) ? s.slice(SEC.length) : sectionOfItem.get(s);
  };

  /**
   * Alvos possíveis: seção arrastada só mira seções; produto só mira produtos da mesma seção.
   * Sem isso, o "mais perto" de um produto costuma ser a própria seção (um alvo enorme) e nada muda.
   */
  const collision: CollisionDetection = (args) => {
    const id = String(args.active.id);
    const isSection = id.startsWith(SEC);
    const section = isSection ? null : sectionOfItem.get(id);
    return closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter((c) =>
        isSection ? String(c.id).startsWith(SEC) : sectionOfItem.get(String(c.id)) === section,
      ),
    });
  };

  function moveSection(from: number, to: number) {
    if (to < 0 || to >= groups.length || from === to) return;
    setGroups((g) => arrayMove(g, from, to));
  }

  function onDragStart(e: DragStartEvent) {
    setActive(e.active.id);
  }

  function onDragEnd(e: DragEndEvent) {
    setActive(null);
    const { active: a, over } = e;
    if (!over || a.id === over.id) return;
    const activeId = String(a.id);
    if (activeId.startsWith(SEC)) {
      const to = targetSection(over.id);
      const from = groups.findIndex((g) => secId(g.section) === activeId);
      const toIndex = groups.findIndex((g) => g.section === to);
      if (from >= 0 && toIndex >= 0) moveSection(from, toIndex);
      return;
    }
    const section = sectionOfItem.get(activeId);
    // produto solto em outra seção: não troca de seção por arrasto (evita mudança sem querer)
    if (!section || String(over.id).startsWith(SEC) || sectionOfItem.get(String(over.id)) !== section) return;
    setGroups((gs) =>
      gs.map((g) => {
        if (g.section !== section) return g;
        const from = g.items.findIndex((i) => i.id === activeId);
        const to = g.items.findIndex((i) => i.id === String(over.id));
        return from < 0 || to < 0 ? g : { ...g, items: arrayMove(g.items, from, to) };
      }),
    );
  }

  function save() {
    const ids = flatIds(groups);
    const edits: MenuEditsInput = {
      ...(Object.keys(renamed).length ? { sections: renamed } : {}),
      ...(featuredDirty ? { featured } : {}),
    };
    start(async () => {
      const r = await runAction(() => action(ids, edits));
      // o aviso de "salvo" aparece na lista de produtos, para onde a tela volta
      if (r?.ok) {
        setSavedOk(true);
        router.push("/painel/produtos?salvo=ordem");
      }
    });
  }

  function undo() {
    setGroups(initial);
    setFeatured(featuredOf(initial));
  }

  const activeGroup = active && String(active).startsWith(SEC) ? groups.find((g) => secId(g.section) === active) : null;
  const activeItem = active && !activeGroup ? groups.flatMap((g) => g.items).find((i) => i.id === active) : null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 pb-28 sm:gap-6">
      <header className="grid gap-2">
        <Link href="/painel/produtos" className="inline-flex w-fit items-center gap-1.5 text-[14px] font-medium text-fg-2 hover:text-ink">
          <ArrowLeft className="size-4" /> Produtos
        </Link>
        <h1 className="text-[30px] font-bold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[38px]">Organizar cardápio</h1>
        <p className="max-w-2xl text-[15px] leading-snug text-fg-2">
          Arraste pela alça <GripVertical className="inline size-4 align-[-3px] text-fg-3" aria-hidden /> para mudar a ordem das seções e dos
          produtos. A sua página mostra nesta mesma ordem (os esgotados vão para o fim da seção). Toque no lápis{" "}
          <Pencil className="inline size-3.5 align-[-2px] text-fg-3" aria-hidden /> para renomear uma seção (com o nome de outra, as duas viram
          uma só). Para trocar um produto de seção, abra o produto.
        </p>
        <p className="flex items-start gap-2.5 rounded-[18px] bg-card px-4 py-3 text-[14px] leading-snug text-fg-2 shadow-float">
          <Star className="mt-0.5 size-[18px] shrink-0 fill-[#F5A524] text-[#F5A524]" aria-hidden />
          <span>
            <b className="font-semibold text-ink">
              {featured.length === 0 ? "Nenhum destaque" : featured.length === 1 ? "1 destaque" : `${featured.length} destaques`}
            </b>
            {" · "}Toque na estrela dos produtos que você quer mostrar primeiro. Eles aparecem em grade, com foto grande, no topo da sua loja
            (até {HIGHLIGHTS_MAX}, nesta ordem).
          </span>
        </p>
        {visibleLimit != null && (
          <p className="rounded-[18px] bg-[#FFF5D6] px-4 py-3 text-[14px] leading-snug text-[#6B4E00]">
            Seu plano mostra {visibleLimit} produtos na loja. Os que ficarem depois deles nesta ordem não aparecem para o cliente:
            estão marcados com &quot;Fora da loja&quot;.{" "}
            {!inApp && (
              <Link href="/painel/plano" className="font-semibold underline underline-offset-2">
                Ver planos
              </Link>
            )}
          </p>
        )}
      </header>

      <DndContext sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActive(null)}>
        <SortableContext items={groups.map((g) => secId(g.section))} strategy={verticalListSortingStrategy}>
          <ol className="grid grid-cols-[minmax(0,1fr)] gap-4" aria-label="Seções do cardápio">
            {groups.map((g, index) => (
              <SectionCard
                key={g.section}
                group={g}
                index={index}
                total={groups.length}
                onMove={(to) => moveSection(index, to)}
                onRename={(to) => rename(g.section, to)}
                otherNames={sectionNames.filter((n) => n !== g.section)}
                dimmed={active === secId(g.section)}
                activeItem={active}
                hidden={hidden}
                featured={featuredSet}
                overflow={overflow}
                onToggleFeatured={toggleFeatured}
              />
            ))}
          </ol>
        </SortableContext>
        <DragOverlay>
          {activeGroup ? (
            <div className="flex items-center gap-3 rounded-[22px] bg-card px-4 py-3.5 shadow-2xl ring-2 ring-ink">
              <GripVertical className="size-5 text-ink" />
              <span className="text-[17px] font-semibold text-ink">{activeGroup.section}</span>
              <span className="text-[14px] text-fg-3 tabular-nums">{activeGroup.items.length}</span>
            </div>
          ) : activeItem ? (
            <div className="rounded-[18px] bg-card px-3 shadow-2xl ring-2 ring-ink">
              <ItemRow item={activeItem} star={featuredSet.has(activeItem.id)} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* barra fixa: salvar fica sempre à mão, mesmo com cardápio longo */}
      <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 px-4 lg:bottom-6 lg:left-auto lg:right-8 lg:w-[420px] lg:px-0">
        <div className="mx-auto flex max-w-[560px] items-center gap-2.5 rounded-full bg-card p-2 pl-5 shadow-float ring-1 ring-line">
          <p className="min-w-0 flex-1 truncate text-[14px] text-fg-2" aria-live="polite">
            {dirty ? "Mudanças ainda não salvas" : "Nenhuma mudança"}
          </p>
          {dirty && (
            <button
              type="button"
              onClick={undo}
              disabled={pending}
              aria-label="Desfazer mudanças"
              className="grid size-11 shrink-0 place-items-center rounded-full text-fg-2 hover:bg-sunken hover:text-ink"
            >
              <Undo2 className="size-5" />
            </button>
          )}
          <button
            type="button"
            onClick={save}
            disabled={!dirty || pending}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-ink px-5 text-[15px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {pending && <Loader2 className="size-4 animate-spin" />}
            Salvar
          </button>
        </div>
      </div>

      <p className="text-[13px] text-fg-3">
        Quer ver como ficou?{" "}
        <Link href={`/loja/${storeSlug}`} target="_blank" className="font-medium text-ink underline underline-offset-2">
          Abrir minha loja
        </Link>{" "}
        (salve antes).
      </p>
    </div>
  );
}

function SectionCard({
  group,
  index,
  total,
  onMove,
  onRename,
  otherNames,
  dimmed,
  activeItem,
  hidden,
  featured,
  overflow,
  onToggleFeatured,
}: {
  group: OrganizerGroup;
  index: number;
  total: number;
  onMove: (to: number) => void;
  onRename: (to: string) => void;
  otherNames: string[];
  dimmed: boolean;
  activeItem: UniqueIdentifier | null;
  hidden: Set<string>;
  featured: Set<string>;
  overflow: Set<string>;
  onToggleFeatured: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition } = useSortable({ id: secId(group.section) });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(group.section);
  const clean = cleanSectionName(draft);
  const merges = clean != null && otherNames.includes(clean);
  function commit() {
    if (clean) onRename(clean);
    setEditing(false);
  }
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("rounded-[28px] bg-card shadow-float", dimmed && "opacity-40")}
      data-section={group.section}
    >
      <div className="flex items-center gap-2 py-2.5 pl-2 pr-3 sm:pl-3">
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Mover a seção ${group.section}`}
          className="grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-full text-fg-2 hover:bg-sunken hover:text-ink active:cursor-grabbing"
        >
          <GripVertical className="size-5" />
        </button>
        {editing ? (
          <form
            className="flex min-w-0 flex-1 items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              commit();
            }}
          >
            <input
              autoFocus
              value={draft}
              maxLength={SECTION_MAX}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
              aria-label={`Novo nome da seção ${group.section}`}
              className="h-11 min-w-0 flex-1 rounded-[14px] bg-sunken px-3 text-[16px] font-semibold text-ink outline-none focus:shadow-[0_0_0_1.5px_var(--color-ink)]"
            />
            <button type="submit" disabled={!clean} aria-label="Salvar nome" className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-white disabled:opacity-30">
              <Check className="size-[18px]" />
            </button>
            <button type="button" onClick={() => setEditing(false)} aria-label="Cancelar" className="grid size-10 shrink-0 place-items-center rounded-full text-fg-2 hover:bg-sunken">
              <X className="size-[18px]" />
            </button>
          </form>
        ) : (
          <>
            <h2 className="min-w-0 flex-1 truncate text-[18px] font-semibold tracking-[-0.02em] text-ink">
              {group.section}
              <span className="ml-2 text-[14px] font-medium text-fg-3 tabular-nums">{group.items.length}</span>
            </h2>
            <button
              type="button"
              onClick={() => {
                setDraft(group.section);
                setEditing(true);
              }}
              aria-label={`Renomear a seção ${group.section}`}
              className="grid size-10 shrink-0 place-items-center rounded-full text-fg-2 hover:bg-sunken hover:text-ink"
            >
              <Pencil className="size-[17px]" />
            </button>
          </>
        )}
        {/* setas: alternativa ao arrastar para quem prefere tocar */}
        {!editing && (
        <>
        <button
          type="button"
          onClick={() => onMove(index - 1)}
          disabled={index === 0}
          aria-label={`Subir a seção ${group.section}`}
          className="grid size-10 place-items-center rounded-full border-[1.5px] border-line-2 text-ink disabled:opacity-30"
        >
          <ChevronUp className="size-[18px]" />
        </button>
        <button
          type="button"
          onClick={() => onMove(index + 1)}
          disabled={index === total - 1}
          aria-label={`Descer a seção ${group.section}`}
          className="grid size-10 place-items-center rounded-full border-[1.5px] border-line-2 text-ink disabled:opacity-30"
        >
          <ChevronDown className="size-[18px]" />
        </button>
        </>
        )}
      </div>
      {editing && merges && (
        <p className="-mt-1 px-4 pb-2.5 text-[13px] text-fg-2">
          Já existe a seção &quot;{clean}&quot;: os produtos desta vão para lá e as duas viram uma só.
        </p>
      )}
      <SortableContext items={group.items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <ul className="divide-y divide-line border-t border-line px-2 sm:px-3" aria-label={`Produtos de ${group.section}`}>
          {group.items.map((item) => (
            <SortableItem
              key={item.id}
              item={item}
              dimmed={activeItem === item.id}
              offStore={hidden.has(item.id)}
              star={featured.has(item.id)}
              starOverflow={overflow.has(item.id)}
              onStar={() => onToggleFeatured(item.id)}
            />
          ))}
        </ul>
      </SortableContext>
    </li>
  );
}

function SortableItem({
  item,
  dimmed,
  offStore,
  star,
  starOverflow,
  onStar,
}: {
  item: OrganizerItem;
  dimmed: boolean;
  offStore: boolean;
  star: boolean;
  starOverflow: boolean;
  onStar: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition } = useSortable({ id: item.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn(dimmed && "opacity-40")} data-item={item.name}>
      <ItemRow
        item={item}
        offStore={offStore}
        star={star}
        starOverflow={starOverflow}
        onStar={onStar}
        handle={
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Mover ${item.name}`}
            className="grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-full text-fg-3 hover:bg-sunken hover:text-ink active:cursor-grabbing"
          >
            <GripVertical className="size-5" />
          </button>
        }
      />
    </li>
  );
}

function ItemRow({
  item,
  handle,
  offStore,
  star = false,
  starOverflow = false,
  onStar,
}: {
  item: OrganizerItem;
  handle?: React.ReactNode;
  offStore?: boolean;
  star?: boolean;
  starOverflow?: boolean;
  onStar?: () => void;
}) {
  return (
    <div className="flex items-center gap-2.5 py-2">
      {handle ?? (
        <span className="grid size-11 shrink-0 place-items-center text-ink">
          <GripVertical className="size-5" />
        </span>
      )}
      <ItemArt name={item.name} imageUrl={item.imageUrl} emoji={item.emoji} dim={!item.available} rounded="rounded-[12px]" className="size-11 shrink-0" />
      <span className={cn("min-w-0 flex-1 truncate text-[15px] font-medium", item.available ? "text-ink" : "text-fg-2")}>{item.name}</span>
      {offStore ? (
        <span className="shrink-0 rounded-full bg-[#FFF5D6] px-2 py-0.5 text-[12px] font-medium text-[#6B4E00]">Fora da loja</span>
      ) : (
        !item.available && <span className="shrink-0 text-[12.5px] text-fg-3">Esgotado</span>
      )}
      {starOverflow && <span className="shrink-0 text-[12px] text-fg-3">Fora da grade</span>}
      {onStar && (
        <button
          type="button"
          onClick={onStar}
          disabled={item.rx}
          aria-pressed={star}
          aria-label={item.rx ? `${item.name}: remédio com receita não pode ser destaque` : star ? `Tirar ${item.name} dos destaques` : `Marcar ${item.name} como destaque`}
          title={item.rx ? "Remédio com receita não pode ser destaque" : undefined}
          className="grid size-11 shrink-0 place-items-center rounded-full transition-transform active:scale-90 disabled:opacity-25"
        >
          <Star className={cn("size-[21px]", star ? "fill-[#F5A524] text-[#F5A524]" : "text-fg-3")} strokeWidth={star ? 1.8 : 2} />
        </button>
      )}
    </div>
  );
}
