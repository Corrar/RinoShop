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
import { ArrowLeft, ChevronDown, ChevronUp, GripVertical, Loader2, Undo2 } from "lucide-react";
import { ItemArt } from "@/components/site/item-art";
import { runAction } from "@/lib/safe-action";
import { hiddenByPlan } from "@/lib/menu-order";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { cn } from "@/lib/utils";

export type OrganizerItem = { id: string; name: string; imageUrl: string | null; available: boolean; emoji: string };
export type OrganizerGroup = { section: string; items: OrganizerItem[] };

/** prefixo das seções no arrastar (produto usa o próprio id) */
const SEC = "sec:";
const secId = (section: string) => `${SEC}${section}`;

const flatIds = (groups: OrganizerGroup[]) => groups.flatMap((g) => g.items.map((i) => i.id));

/**
 * Organizar cardápio: seções e produtos com alça para arrastar (dedo, mouse ou teclado).
 * Produto só se move dentro da própria seção; trocar de seção é no formulário do produto.
 * Nada é gravado até "Salvar ordem".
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
  action: (ids: string[]) => Promise<{ ok: boolean; message?: string }>;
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
  const [saved, setSaved] = useState(() => flatIds(initial).join(","));
  const [active, setActive] = useState<UniqueIdentifier | null>(null);
  const [pending, start] = useTransition();
  const dirty = flatIds(groups).join(",") !== saved;
  useUnsavedGuard(dirty);

  const sensors = useSensors(
    // a alça é o único ponto de pega: rolar a lista com o dedo continua normal
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  /** produtos fora da loja pelo limite do plano: hoje (ordem gravada) ou depois de salvar (ordem da tela) */
  const hidden = useMemo(
    () => hiddenByPlan({ raw: storedOrder, shown: flatIds(groups), limit: visibleLimit, dirty }),
    [groups, visibleLimit, dirty, storedOrder],
  );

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
    start(async () => {
      const r = await runAction(() => action(ids));
      if (r?.ok) {
        setSaved(ids.join(","));
        router.push("/painel/produtos?salvo=ordem");
      }
    });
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
          produtos. A sua página mostra nesta mesma ordem (os esgotados vão para o fim da seção). Para trocar um produto de seção, abra o
          produto.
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
          <ol className="grid gap-4" aria-label="Seções do cardápio">
            {groups.map((g, index) => (
              <SectionCard
                key={g.section}
                group={g}
                index={index}
                total={groups.length}
                onMove={(to) => moveSection(index, to)}
                dimmed={active === secId(g.section)}
                activeItem={active}
                hidden={hidden}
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
              <ItemRow item={activeItem} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* barra fixa: salvar fica sempre à mão, mesmo com cardápio longo */}
      <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 px-4 lg:bottom-6 lg:left-auto lg:right-8 lg:w-[420px] lg:px-0">
        <div className="mx-auto flex max-w-[560px] items-center gap-2.5 rounded-full bg-card p-2 pl-5 shadow-float ring-1 ring-line">
          <p className="min-w-0 flex-1 truncate text-[14px] text-fg-2" aria-live="polite">
            {dirty ? "Ordem alterada, ainda não salva" : "Nenhuma mudança"}
          </p>
          {dirty && (
            <button
              type="button"
              onClick={() => setGroups(initial)}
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
            Salvar ordem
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
  dimmed,
  activeItem,
  hidden,
}: {
  group: OrganizerGroup;
  index: number;
  total: number;
  onMove: (to: number) => void;
  dimmed: boolean;
  activeItem: UniqueIdentifier | null;
  hidden: Set<string>;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition } = useSortable({ id: secId(group.section) });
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
        <h2 className="min-w-0 flex-1 truncate text-[18px] font-semibold tracking-[-0.02em] text-ink">
          {group.section}
          <span className="ml-2 text-[14px] font-medium text-fg-3 tabular-nums">{group.items.length}</span>
        </h2>
        {/* setas: alternativa ao arrastar para quem prefere tocar */}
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
      </div>
      <SortableContext items={group.items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <ul className="divide-y divide-line border-t border-line px-2 sm:px-3" aria-label={`Produtos de ${group.section}`}>
          {group.items.map((item) => (
            <SortableItem key={item.id} item={item} dimmed={activeItem === item.id} offStore={hidden.has(item.id)} />
          ))}
        </ul>
      </SortableContext>
    </li>
  );
}

function SortableItem({ item, dimmed, offStore }: { item: OrganizerItem; dimmed: boolean; offStore: boolean }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition } = useSortable({ id: item.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn(dimmed && "opacity-40")} data-item={item.name}>
      <ItemRow
        item={item}
        offStore={offStore}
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

function ItemRow({ item, handle, offStore }: { item: OrganizerItem; handle?: React.ReactNode; offStore?: boolean }) {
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
    </div>
  );
}
