"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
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
import { ArrowDownToLine, ArrowLeft, Check, ChevronDown, ChevronUp, FolderPlus, GripVertical, Loader2, Pencil, Plus, Star, Trash2, Undo2, X } from "lucide-react";
import { ItemArt } from "@/components/site/item-art";
import { runAction } from "@/lib/safe-action";
import { catalogWord, itemsTitle, type StoreKind } from "@/lib/verticals";
import { SECTION_MAX, addSection, cleanSectionName, hiddenByPlan, moveItems, removeEmptySection, renameSection, sectionChanges } from "@/lib/menu-order";
import { DRAG_HELP, SEC, menuAnnouncements, secId } from "@/lib/menu-announce";
import { menuFromDraft, menuToDraft } from "@/lib/menu-draft";
import { HIGHLIGHTS_MAX } from "@/lib/store-menu";
import { DraftNotice } from "@/components/ui/draft-notice";
import { useFormDraft } from "@/components/ui/use-draft";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { useModal } from "@/components/ui/use-modal";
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

/** o leitor de tela dizia "sortable" na alça */
const MOVABLE = { roleDescription: "alça de mover" };

/** Em loja de roupa o painel fala em peças */
const PRODUCTS = {
  intro: "Sua loja mostra as seções e os produtos nesta ordem.",
  bring: "Traga produtos de outra seção",
  star: "Toque na estrela de um produto para ele aparecer em grade, com foto grande, no topo da loja",
  plan: (n: number) => `Seu plano mostra ${n} produtos na loja. Os que ficarem depois deles nesta ordem não aparecem para o cliente: estão marcados com “Fora da loja”.`,
  merge: "os produtos desta vão para lá",
  empty: "Ela aparece na loja quando tiver produtos. Traga de outra seção ou cadastre um novo.",
  add: "Cadastrar produto",
  many: "produtos",
  newSection: "Depois de criar, traga produtos de outra seção ou cadastre um novo nela.",
  pick: "Escolha os produtos",
  leave: "Eles saem da seção onde estão.",
  some: (n: number) => (n === 1 ? "Trazer 1 produto" : `Trazer ${n} produtos`),
};
type Words = typeof PRODUCTS;
const PIECES: Words = {
  intro: "Sua loja mostra as seções e as peças nesta ordem.",
  bring: "Traga peças de outra seção",
  star: "Toque na estrela de uma peça para ela aparecer com foto grande no topo da loja",
  plan: (n) => `Seu plano mostra ${n} peças na loja. As que ficarem depois delas nesta ordem não aparecem para o cliente: estão marcadas com “Fora da loja”.`,
  merge: "as peças desta vão para lá",
  empty: "Ela aparece na loja quando tiver peças. Traga de outra seção ou cadastre uma nova.",
  add: "Cadastrar peça",
  many: "peças",
  newSection: "Depois de criar, traga peças de outra seção ou cadastre uma nova nela.",
  pick: "Escolha as peças",
  leave: "Elas saem da seção onde estão.",
  some: (n) => (n === 1 ? "Trazer 1 peça" : `Trazer ${n} peças`),
};

const flatIds = (groups: OrganizerGroup[]) => groups.flatMap((g) => g.items.map((i) => i.id));
const featuredOf = (groups: OrganizerGroup[]) => groups.flatMap((g) => g.items.filter((i) => i.featured && !i.rx).map((i) => i.id));

/**
 * Organizar cardápio: seções e produtos com alça para arrastar (dedo, mouse ou teclado), seção
 * com nome editável (nome de outra seção junta as duas), estrela para marcar os destaques da
 * loja, seção nova e "Trazer produtos" para trocar produtos de seção. O arrasto só move dentro
 * da própria seção (evita troca sem querer). Nada é gravado até "Salvar".
 */
export function MenuOrganizer({
  initial,
  action,
  storeSlug,
  publicHref,
  visibleLimit = null,
  storedOrder,
  inApp = false,
  kind,
  sectionExamples,
}: {
  initial: OrganizerGroup[];
  action: (ids: string[], edits?: MenuEditsInput) => Promise<{ ok: boolean; message?: string }>;
  storeSlug: string;
  /** endereço da loja no app; null enquanto ela não está no ar */
  publicHref: string | null;
  /** plano com menos vagas que produtos: só os primeiros desta ordem aparecem na loja */
  visibleLimit?: number | null;
  /** ids na ordem gravada (a da vitrine), que pode intercalar seções */
  storedOrder: string[];
  /** app da Play Store: sem convite para trocar de plano */
  inApp?: boolean;
  kind: StoreKind;
  /** nomes de seção do ramo da loja, para o campo de seção nova */
  sectionExamples: string;
}) {
  const router = useRouter();
  const words = kind === "fashion" ? PIECES : PRODUCTS;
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
  // o voltar do celular sai sem perguntar: a arrumação fica no rascunho
  const [answer, setAnswer] = useState<{ ok: boolean } | null>(null);
  const draft = useFormDraft(
    `organizar:${storeSlug}`,
    { groups: menuToDraft(groups), featured: [...featured].sort() },
    { groups: menuToDraft(initial), featured: featuredOf(initial).sort() },
    { groups: (v) => setGroups(menuFromDraft(initial, v)), featured: setFeatured },
    answer,
  );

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
  const accessibility = useMemo(
    () => ({ announcements: menuAnnouncements(groups), screenReaderInstructions: { draggable: DRAG_HELP } }),
    [groups],
  );

  function toggleFeatured(id: string) {
    setFeatured((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
  }

  function rename(from: string, to: string) {
    setGroups((g) => renameSection(g, from, to));
  }

  /** onde o formulário de seção nova está aberto: no topo da lista ou no fim */
  const [creating, setCreating] = useState<"start" | "end" | null>(null);
  /** seção recém-criada: rola até ela e destaca por um instante */
  const [fresh, setFresh] = useState<string | null>(null);
  /** seção que vai receber produtos (janela "Trazer produtos") */
  const [picking, setPicking] = useState<string | null>(null);

  function createSection(name: string, at: "start" | "end") {
    setGroups((g) => addSection(g, name, at));
    setFresh(cleanSectionName(name));
    setCreating(null);
  }

  useEffect(() => {
    if (!fresh) return;
    document.querySelector(`[data-section="${globalThis.CSS.escape(fresh)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    const t = setTimeout(() => setFresh(null), 2400);
    return () => clearTimeout(t);
  }, [fresh]);

  const emptyCount = groups.filter((g) => g.items.length === 0).length;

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
    draft.clear();
    start(async () => {
      const r = await runAction(() => action(ids, edits));
      setAnswer({ ok: r?.ok === true });
      // o aviso de "salvo" aparece na lista de produtos, para onde a tela volta
      if (r?.ok) {
        setSavedOk(true);
        router.push("/painel/produtos?salvo=ordem");
      }
    });
  }

  const activeGroup = active && String(active).startsWith(SEC) ? groups.find((g) => secId(g.section) === active) : null;
  const activeItem = active && !activeGroup ? groups.flatMap((g) => g.items).find((i) => i.id === active) : null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 pb-28 sm:gap-6">
      <header className="grid gap-4">
        <Link href="/painel/produtos" className="inline-flex w-fit items-center gap-1.5 text-[14px] font-medium text-fg-2 hover:text-ink">
          <ArrowLeft className="size-4" /> {itemsTitle(kind)}
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div className="grid gap-1.5">
            <h1 className="text-[30px] font-bold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[38px]">Organizar {catalogWord(kind)}</h1>
            <p className="text-[15px] leading-snug text-fg-2">{words.intro}</p>
          </div>
          <button
            type="button"
            onClick={() => setCreating("start")}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-ink pl-4 pr-5 text-[15px] font-semibold text-on-ink transition-opacity hover:opacity-90"
          >
            <Plus className="size-[18px]" strokeWidth={2.4} /> Nova seção
          </button>
        </div>
        {/* dicas curtas: o que cada controle faz, sem parágrafo para ler */}
        <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1 text-[13px] font-medium text-fg-2 sm:mx-0 sm:flex-wrap sm:px-0" aria-label="Como organizar">
          <li className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-card px-3 py-1.5 shadow-float">
            <GripVertical className="size-4 text-fg-3" aria-hidden /> Arraste para mudar a ordem
          </li>
          <li className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-card px-3 py-1.5 shadow-float">
            <Pencil className="size-3.5 text-fg-3" aria-hidden /> Toque no nome para renomear
          </li>
          <li className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-card px-3 py-1.5 shadow-float">
            <ArrowDownToLine className="size-3.5 text-fg-3" aria-hidden /> {words.bring}
          </li>
        </ul>
        <p className="flex items-start gap-2.5 rounded-[18px] bg-card px-4 py-3 text-[14px] leading-snug text-fg-2 shadow-float">
          <Star className="mt-0.5 size-[18px] shrink-0 fill-[#F5A524] text-[#F5A524]" aria-hidden />
          <span>
            <b className="font-semibold text-ink">
              {featured.length === 0 ? "Nenhum destaque" : featured.length === 1 ? "1 destaque" : `${featured.length} destaques`}
            </b>
            {" · "}{words.star} (até {HIGHLIGHTS_MAX}).
          </span>
        </p>
        {visibleLimit != null && (
          <p className="rounded-[18px] bg-amber-soft px-4 py-3 text-[14px] leading-snug text-amber-deep">
            {words.plan(visibleLimit)}{" "}
            {!inApp && (
              <Link href="/painel/plano" className="font-semibold underline underline-offset-2">
                Ver planos
              </Link>
            )}
          </p>
        )}
      </header>

      <DraftNotice show={draft.restored} onDiscard={draft.discard} />

      {/* id fixo: sem ele a instrução para leitor de tela muda de id entre o servidor e o navegador */}
      <DndContext id="organizar" accessibility={accessibility} sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActive(null)}>
        <SortableContext items={groups.map((g) => secId(g.section))} strategy={verticalListSortingStrategy}>
          <ol className="grid grid-cols-[minmax(0,1fr)] gap-4" aria-label={`Seções do ${catalogWord(kind)}`}>
            {creating === "start" && (
              <NewSectionForm words={words} names={sectionNames} examples={sectionExamples} onCreate={(name) => createSection(name, "start")} onCancel={() => setCreating(null)} />
            )}
            {groups.map((g, index) => (
              <SectionCard
                key={g.section}
                words={words}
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
                fresh={fresh === g.section}
                canPick={groups.some((o) => o.section !== g.section && o.items.length > 0)}
                onPick={() => setPicking(g.section)}
                onRemove={() => setGroups((gs) => removeEmptySection(gs, g.section))}
              />
            ))}
            {creating === "end" ? (
              <NewSectionForm words={words} names={sectionNames} examples={sectionExamples} onCreate={(name) => createSection(name, "end")} onCancel={() => setCreating(null)} />
            ) : (
              <li>
                <button
                  type="button"
                  onClick={() => setCreating("end")}
                  className="flex w-full items-center justify-center gap-2 rounded-[28px] border-[1.5px] border-dashed border-line-2 py-5 text-[15px] font-semibold text-fg-2 transition-colors hover:border-ink hover:text-ink"
                >
                  <FolderPlus className="size-5" /> Nova seção no fim
                </button>
              </li>
            )}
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

      {picking && (
        <MovePicker
          words={words}
          target={picking}
          groups={groups}
          onClose={() => setPicking(null)}
          onMove={(ids) => {
            setGroups((gs) => moveItems(gs, ids, picking));
            setPicking(null);
          }}
        />
      )}

      {/* barra fixa: salvar fica sempre à mão, mesmo com cardápio longo; no celular, logo acima da barra de abas flutuante */}
      <div className="fixed inset-x-0 bottom-[calc(max(10px,env(safe-area-inset-bottom))+78px)] z-40 px-3 lg:bottom-6 lg:left-auto lg:right-8 lg:w-[420px] lg:px-0">
        <div className="mx-auto flex max-w-[520px] items-center gap-2 rounded-full bg-card p-1.5 pl-5 shadow-[0_10px_30px_-12px_rgba(20,20,20,0.35)] ring-1 ring-line">
          <p className="min-w-0 flex-1 truncate text-[14px] text-fg-2" aria-live="polite">
            {dirty ? (
              <b className="font-semibold text-ink">Falta salvar</b>
            ) : emptyCount > 0 ? (
              emptyCount === 1 ? "1 seção vazia" : `${emptyCount} seções vazias`
            ) : (
              "Tudo salvo"
            )}
          </p>
          {dirty && (
            <button
              type="button"
              onClick={draft.discard}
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
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-ink px-5 text-[15px] font-semibold text-on-ink transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {pending && <Loader2 className="size-4 animate-spin" />}
            Salvar
          </button>
        </div>
      </div>

      {publicHref && (
        <p className="text-[13px] text-fg-3">
          Quer ver como ficou?{" "}
          <Link href={publicHref} target="_blank" className="font-medium text-ink underline underline-offset-2">
            Abrir minha loja
          </Link>{" "}
          (salve antes).
        </p>
      )}
    </div>
  );
}

function SectionCard({
  words,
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
  fresh,
  canPick,
  onPick,
  onRemove,
}: {
  words: Words;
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
  fresh: boolean;
  /** há produtos em outras seções para trazer */
  canPick: boolean;
  onPick: () => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition } = useSortable({ id: secId(group.section), attributes: MOVABLE });
  const empty = group.items.length === 0;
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
      className={cn("rounded-[28px] bg-card shadow-float transition-shadow duration-500", dimmed && "opacity-40", fresh && "ring-2 ring-ink")}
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
            <button type="submit" disabled={!clean} aria-label="Salvar nome" className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-on-ink disabled:opacity-30">
              <Check className="size-[18px]" />
            </button>
            <button type="button" onClick={() => setEditing(false)} aria-label="Cancelar" className="grid size-10 shrink-0 place-items-center rounded-full text-fg-2 hover:bg-sunken">
              <X className="size-[18px]" />
            </button>
          </form>
        ) : (
          <>
            <h2 className="min-w-0 flex-1">
              {/* o nome é o botão de renomear: um controle a menos na linha */}
              <button
                type="button"
                onClick={() => {
                  setDraft(group.section);
                  setEditing(true);
                }}
                aria-label={`Renomear a seção ${group.section}`}
                className="hit-y group relative flex max-w-full items-center gap-2 rounded-[12px] py-1 pr-2 text-left"
              >
                <span className="truncate text-[18px] font-semibold tracking-[-0.02em] text-ink">{group.section}</span>
                <span className="shrink-0 text-[14px] font-medium text-fg-3 tabular-nums">{group.items.length}</span>
                <Pencil className="size-[15px] shrink-0 text-fg-3 transition-colors group-hover:text-ink" aria-hidden />
              </button>
            </h2>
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
          className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink transition-colors hover:bg-line disabled:bg-transparent disabled:opacity-25"
        >
          <ChevronUp className="size-[18px]" />
        </button>
        <button
          type="button"
          onClick={() => onMove(index + 1)}
          disabled={index === total - 1}
          aria-label={`Descer a seção ${group.section}`}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink transition-colors hover:bg-line disabled:bg-transparent disabled:opacity-25"
        >
          <ChevronDown className="size-[18px]" />
        </button>
        </>
        )}
      </div>
      {editing && merges && (
        <p className="-mt-1 px-4 pb-2.5 text-[13px] text-fg-2">
          Já existe a seção &quot;{clean}&quot;: {words.merge} e as duas viram uma só.
        </p>
      )}
      {empty ? (
        <div className="mx-3 mb-3 grid justify-items-center gap-1 rounded-[22px] border-[1.5px] border-dashed border-line-2 px-4 py-5 text-center">
          <p className="text-[15px] font-semibold text-ink">Seção vazia</p>
          <p className="max-w-xs text-[13.5px] leading-snug text-fg-2">{words.empty}</p>
          <div className="mt-2.5 flex flex-wrap justify-center gap-2">
            {canPick && (
              <button
                type="button"
                onClick={onPick}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[14px] font-semibold text-on-ink transition-opacity hover:opacity-90"
              >
                <ArrowDownToLine className="size-4" /> Trazer {words.many}
              </button>
            )}
            <Link
              href={`/painel/produtos/novo?secao=${encodeURIComponent(group.section)}`}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-4 text-[14px] font-semibold text-ink transition-colors hover:border-ink"
            >
              <Plus className="size-4" /> {words.add}
            </Link>
          </div>
          <button
            type="button"
            onClick={onRemove}
            className="mt-1.5 inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-fg-3 hover:bg-sunken hover:text-ink"
          >
            <Trash2 className="size-3.5" /> Remover seção
          </button>
        </div>
      ) : (
      <SortableContext items={group.items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <ul className="divide-y divide-line border-t border-line px-2 sm:px-3" aria-label={`${words === PIECES ? "Peças" : "Produtos"} de ${group.section}`}>
          {group.items.map((item) => (
            <SortableItem
              key={item.id}
              item={item}
              dimmed={activeItem === item.id}
              sectionMoving={activeItem != null && String(activeItem).startsWith(SEC)}
              offStore={hidden.has(item.id)}
              star={featured.has(item.id)}
              starOverflow={overflow.has(item.id)}
              onStar={() => onToggleFeatured(item.id)}
            />
          ))}
        </ul>
      </SortableContext>
      )}
      {!empty && canPick && (
        <button
          type="button"
          onClick={onPick}
          className="flex w-full items-center justify-center gap-1.5 rounded-b-[28px] border-t border-line py-3 text-[14px] font-semibold text-fg-2 transition-colors hover:bg-sunken/60 hover:text-ink"
        >
          <ArrowDownToLine className="size-4" /> Trazer {words.many} para cá
        </button>
      )}
    </li>
  );
}

/** Formulário curto de seção nova (no topo ou no fim da lista) */
function NewSectionForm({ words, names, examples, onCreate, onCancel }: { words: Words; names: string[]; examples: string; onCreate: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const clean = cleanSectionName(name);
  const exists = clean != null && names.includes(clean);
  return (
    <li className="rounded-[28px] bg-card p-4 shadow-float ring-2 ring-ink sm:p-5">
      <form
        className="grid grid-cols-1 gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (clean && !exists) onCreate(clean);
        }}
      >
        <label htmlFor="nova-secao" className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
          Nome da nova seção
        </label>
        <div className="flex items-center gap-2">
          <input
            id="nova-secao"
            autoFocus
            value={name}
            maxLength={SECTION_MAX}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && onCancel()}
            placeholder={`Ex.: ${examples}`}
            aria-describedby="nova-secao-dica"
            className="h-12 min-w-0 flex-1 rounded-[16px] bg-sunken px-4 text-[16px] font-medium text-ink outline-none placeholder:text-fg-3 focus:shadow-[0_0_0_1.5px_var(--color-ink)]"
          />
          <button
            type="submit"
            disabled={!clean || exists}
            className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-full bg-ink px-5 text-[15px] font-semibold text-on-ink disabled:opacity-30"
          >
            <Check className="size-[18px]" /> Criar
          </button>
          <button type="button" onClick={onCancel} aria-label="Cancelar" className="grid size-11 shrink-0 place-items-center rounded-full text-fg-2 hover:bg-sunken">
            <X className="size-5" />
          </button>
        </div>
        <p id="nova-secao-dica" className={cn("text-[13px] leading-snug", exists ? "font-medium text-danger-deep" : "text-fg-2")}>
          {exists ? `Já existe a seção "${clean}".` : words.newSection}
        </p>
      </form>
    </li>
  );
}

/** Janela para escolher produtos de outras seções e trazer para `target` */
function MovePicker({
  words,
  target,
  groups,
  onClose,
  onMove,
}: {
  words: Words;
  target: string;
  groups: OrganizerGroup[];
  onClose: () => void;
  onMove: (ids: string[]) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useModal(box, onClose);
  useBackToClose(true, onClose);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  const others = groups.filter((g) => g.section !== target && g.items.length > 0);
  const ids = others.flatMap((g) => g.items.map((i) => i.id));
  function toggle(id: string) {
    setChosen((c) => {
      const n = new Set(c);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  // no corpo da página: o conteúdo do painel cria camadas próprias e a barra de abas ficaria por cima
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6">
      <button type="button" aria-label="Fechar" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="trazer-titulo"
        tabIndex={-1}
        className="relative flex max-h-[85dvh] w-full max-w-[520px] flex-col rounded-t-[28px] bg-bg outline-none sm:rounded-[28px]"
      >
        <div className="flex items-start gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0 flex-1">
            <h2 id="trazer-titulo" className="text-[20px] font-bold leading-tight tracking-[-0.02em] text-ink">
              Trazer para &quot;{target}&quot;
            </h2>
            <p className="mt-1 text-[14px] text-fg-2">{words.pick}. {words.leave}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float">
            <X className="size-5" />
          </button>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto overscroll-contain px-4 pb-4">
          {others.map((g) => (
            <section key={g.section} aria-label={g.section}>
              <h3 className="px-2 pb-1.5 text-[13px] font-semibold uppercase tracking-[0.04em] text-fg-3">{g.section}</h3>
              <ul className="divide-y divide-line rounded-[22px] bg-card px-2 shadow-float">
                {g.items.map((item) => {
                  const on = chosen.has(item.id);
                  return (
                    <li key={item.id}>
                      <label className="flex cursor-pointer items-center gap-3 px-1.5 py-2">
                        <input type="checkbox" checked={on} onChange={() => toggle(item.id)} className="peer sr-only" />
                        <span
                          aria-hidden
                          className={cn(
                            "grid size-6 shrink-0 place-items-center rounded-[8px] border-[1.5px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ink peer-focus-visible:ring-offset-2",
                            on ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card",
                          )}
                        >
                          {on && <Check className="size-4" strokeWidth={3} />}
                        </span>
                        <ItemArt name={item.name} imageUrl={item.imageUrl} emoji={item.emoji} dim={!item.available} rounded="rounded-[10px]" className="size-10 shrink-0" />
                        <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink">{item.name}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        <div className="flex items-center gap-2 border-t border-line px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
          <button
            type="button"
            onClick={() => setChosen(chosen.size === ids.length ? new Set() : new Set(ids))}
            className="h-12 shrink-0 rounded-full px-4 text-[14px] font-semibold text-fg-2 hover:bg-sunken hover:text-ink"
          >
            {chosen.size === ids.length ? "Limpar" : "Todos"}
          </button>
          <button
            type="button"
            disabled={chosen.size === 0}
            onClick={() => onMove(ids.filter((id) => chosen.has(id)))}
            className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[15px] font-semibold text-on-ink transition-opacity hover:opacity-90 disabled:opacity-30"
          >
            <ArrowDownToLine className="size-[18px]" />
            {chosen.size === 0 ? words.pick : words.some(chosen.size)}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function SortableItem({
  item,
  dimmed,
  sectionMoving,
  offStore,
  star,
  starOverflow,
  onStar,
}: {
  item: OrganizerItem;
  dimmed: boolean;
  /** uma seção está sendo levada: a seta do teclado pula de seção em seção, sem parar nos produtos */
  sectionMoving: boolean;
  offStore: boolean;
  star: boolean;
  starOverflow: boolean;
  onStar: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition } = useSortable({ id: item.id, attributes: MOVABLE, disabled: { droppable: sectionMoving } });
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
        <span className="shrink-0 rounded-full bg-amber-soft px-2 py-0.5 text-[12px] font-medium text-amber-deep">Fora da loja</span>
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
