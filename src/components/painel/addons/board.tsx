"use client";

import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowDownUp, ArrowLeft, ArrowUp, Copy, Layers2, ListChecks, Loader2, Pencil, Plus, Search, Trash2, Undo2, Unlink, X } from "lucide-react";
import { changeOwn, createGroup, deleteGroup, duplicateGroup, mergeGroups, removeChoice, restoreGroup, saveChoice, saveGroup, setChoiceOff, setGroupItems, sortGroups, type AddonResult } from "@/app/painel/produtos/adicionais/actions";
import type { AddonExample } from "@/lib/addon-examples";
import { itemsText, namesText, oddPrice, offBlocks, ruleText, sameName, type AddonChoice, type AddonGroupInput, type RepeatSet } from "@/lib/addons";
import type { AddonView, OwnChange } from "@/lib/addons-server";
import { money } from "@/lib/format";
import { reportActionFailure } from "@/lib/safe-action";
import { cn, normalize } from "@/lib/utils";
import { BackLink } from "@/components/ui/back-link";
import { toast } from "@/components/ui/toast";
import { useFormDraft } from "@/components/ui/use-draft";
import { SURFACE } from "../surface";
import { GroupCard, type CardActions } from "./group-card";
import { EditGroupSheet, NewGroupSheet, draftOf, emptyDraft, type GroupDraft } from "./group-sheet";
import { ItemsSheet, hasOwn, type BoardItem, type Marks } from "./items-sheet";
import { Action, Actions, AskWindow, Window, dark, line } from "./window";

type Patch = (all: AddonView[]) => AddonView[];
type Done = Extract<AddonResult, { ok: true }>;
type More = { label: string; go: () => void };
type Snack = { text: string; undo?: () => void; /** oferta ou caminho de volta, embaixo do texto */ more?: More; id: number };
type Ask = { title?: string; text: string; yes: string };
type Run = { /** quem chamou mostra o erro */ quiet?: boolean; /** já perguntou, ou é um "Desfazer" */ sure?: boolean; /** o "sim" da pergunta do servidor */ yes?: string };

const inputOf = (g: AddonView): AddonGroupInput => ({ name: g.name, min: g.min, max: g.max, choices: g.choices.map(({ id, name, price, minutes }) => ({ id, name, price, minutes })) });
const edit = (id: string, fn: (g: AddonView) => AddonView): Patch => (all) => all.map((g) => (g.id === id ? fn(g) : g));
/** Conteúdo novo: o servidor soma 1 na versão; a tela também, senão dois toques seguidos pareceriam outro aparelho */
const bump = (id: string, fn: (g: AddonView) => AddonView) => edit(id, (g) => ({ ...fn(g), rev: g.rev + 1 }));
const withChoice = (choiceId: string, over: Partial<AddonChoice>) => (g: AddonView) => ({ ...g, choices: g.choices.map((c) => (c.id === choiceId ? { ...c, ...over } : c)) });
const hasText = (d: GroupDraft | null) => !!d && (d.name.trim() !== "" || d.rows.some((r) => r.name.trim() || r.price.trim()));
/** "Bacon, Cheddar, Ovo e mais 2" */
const some = (names: string[], n: number) => (names.length > n + 1 ? `${names.slice(0, n).join(", ")} e mais ${names.length - n}` : names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : names.join(""));

/**
 * Painel › Produtos › Adicionais. Cada toque grava na hora: a tela muda antes da resposta e volta sozinha se der
 * errado (useOptimistic sobre o que veio do servidor), e o aviso no pé da tela deixa desfazer.
 */
export function AddonsBoard({ groups: stored, products, repeats, examples, withMinutes, sampleItem, place = "Produtos", notice }: { /** o nome da área: em roupa, "Peças" */ place?: string; /** produtos que parecem adicionais (convert.tsx) */ notice?: ReactNode; groups: AddonView[]; products: BoardItem[]; repeats: RepeatSet[]; examples: AddonExample[]; withMinutes: boolean; /** nome de um item, para o exemplo da página vazia */ sampleItem: string }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [groups, patch] = useOptimistic(stored, (all: AddonView[], p: Patch) => p(all));
  const [snack, setSnack] = useState<Snack | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const answer = useRef<((yes: boolean) => void) | null>(null);
  // grupo novo em rascunho (null = nada digitado): fechar sem querer, ligação ou aba recarregada não perdem
  const [draft, setDraft] = useState<GroupDraft | null>(null);
  useFormDraft("adicionais:novo", { draft }, { draft: null as GroupDraft | null }, { draft: setDraft });
  const [opened, setOpened] = useState("");
  const [creating, setCreating] = useState(false);
  // marcas de "em quais itens vale" fechadas sem salvar
  const [marks, setMarks] = useState<Record<string, Marks | null>>({});
  // apagou deixando cópias nesta visita: não oferecer na hora para juntar de novo
  const [kept, setKept] = useState<string[]>([]);
  const [picking, setPicking] = useState<{ group: AddonView; fresh?: boolean } | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [sorting, setSorting] = useState(false);
  const [q, setQ] = useState("");
  const [onlyOff, setOnlyOff] = useState(false);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const byId = (id: string | null) => groups.find((g) => g.id === id);

  // dois aparelhos: quem volta para esta aba vê o que mudou no outro
  useEffect(() => {
    const onShow = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [router]);

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = (text: string, undo?: () => void, more?: More) => {
    clearTimeout(timer.current);
    setSnack((s) => ({ text, undo, more, id: (s?.id ?? 0) + 1 }));
    timer.current = setTimeout(() => setSnack(null), more ? 12_000 : undo ? 7000 : 4000);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Pergunta numa janela e espera a resposta */
  const confirm = (q: Ask) =>
    new Promise<boolean>((resolve) => {
      answer.current?.(false);
      answer.current = resolve;
      setAsk(q);
    });

  /**
   * Muda a tela, grava e, se der errado, avisa (a tela volta sozinha). Quando a mudança tira item de venda ou deixa de
   * graça, o servidor responde CONFIRM em qualquer ação: a tela pergunta e, no "sim", manda de novo com `sure`.
   */
  const run = (p: Patch | null, call: (sure: boolean) => Promise<AddonResult>, done?: (r: Done) => void, opt: Run = {}): Promise<AddonResult | null> =>
    new Promise((resolve) =>
      start(async () => {
        if (p) patch(p);
        try {
          const r = await call(opt.sure === true);
          if (!r.ok && r.code === "CONFIRM" && !opt.sure) {
            void confirm({ text: r.message, yes: opt.yes ?? "Mudar assim mesmo" }).then(async (yes) => resolve(yes ? await run(p, call, done, { ...opt, sure: true }) : r));
            return;
          }
          if (r.ok) done?.(r);
          else {
            if (!opt.quiet) toast.error(r.message);
            if (r.code === "CHANGED") router.refresh();
          }
          resolve(r);
        } catch (e) {
          reportActionFailure(e);
          resolve(null);
        }
      }),
    );

  /** A mesma escolha nos grupos que são só de um item: o que muda no da loja não chega neles, então oferece */
  const sameInOwn = (name: string, now: { off?: boolean; price?: number }): More | undefined => {
    const hits = products.flatMap((p) => p.own.flatMap((o) => o.choices.filter((c) => sameName(c.name, name)).map((c) => ({ p, o, c }))));
    const list = hits.filter(({ c }) => (now.off != null ? !!c.off !== now.off : c.price !== now.price));
    if (!list.length) return undefined;
    const names = [...new Set(list.map(({ p }) => p.name))];
    const send = (back: boolean): OwnChange[] =>
      list.map(({ p, o, c }) => ({ productId: p.id, groupId: o.id, choiceId: c.id, ...(now.off != null ? { off: back ? !!c.off : now.off } : { price: back ? c.price : now.price }) }));
    return {
      label: `Fazer o mesmo em ${namesText(names)}`,
      go: () => void run(null, (sure) => changeOwn(send(false), sure), (r) => say(r.message, () => void run(null, () => changeOwn(send(true), true), () => say("Desfeito.")))),
    };
  };

  const setOff = (g: AddonView, c: AddonChoice, off: boolean, sure = false) =>
    void run(
      edit(g.id, withChoice(c.id, { off: off || undefined })),
      (yes) => setChoiceOff(g.id, c.id, off, yes),
      (r) => say(r.message, () => setOff(g, c, !off, true), sameInOwn(c.name, { off })),
      { sure, yes: `Acabou ${c.name} mesmo` },
    );

  const actions: CardActions = {
    async saveChoice(g, c) {
      const old = g.choices.find((x) => x.id === c.id);
      const where = g.productIds.length ? ` em ${itemsText(g.productIds.length)}` : "";
      // campo apagado sem querer e vírgula esquecida: os dois erros que custam dinheiro
      if (old && old.price > 0 && c.price === 0 && !(await confirm({ title: `Deixar ${old.name} de graça?`, text: `Hoje custa ${money(old.price)}. O cliente vai levar sem pagar${where}.`, yes: "Deixar de graça" }))) return "";
      if (c.price && oddPrice(c.price, g.choices.map((x) => x.price)) && !(await confirm({ title: `${money(c.price)} mesmo?`, text: `É bem mais que os outros de “${g.name}”${old?.price ? `, e hoje custa ${money(old.price)}` : ""}. Se faltou a vírgula, cancele e digite de novo.`, yes: "É isso mesmo" }))) return "";
      const r = await run(
        bump(g.id, old ? withChoice(c.id, c) : (x) => ({ ...x, choices: [...x.choices, { id: c.id, name: c.name ?? "", price: c.price ?? 0 }] })),
        (sure) => saveChoice(g.id, c, sure),
        (ok) => {
          if (!old) return say(`${c.name?.trim()} entrou em “${g.name}”. ${ok.message}`);
          const text = c.price != null ? `${old.name} agora ${c.price ? `custa ${money(c.price)}` : "é grátis"}.` : c.name != null ? `“${old.name}” agora é “${c.name}”.` : `Tempo de ${old.name} mudado.`;
          const back = { id: old.id, name: old.name, price: old.price, minutes: old.minutes ?? 0 };
          say(`${text} ${ok.message}`, () => void run(bump(g.id, withChoice(old.id, old)), () => saveChoice(g.id, back, true), () => say("Desfeito.")), c.price != null ? sameInOwn(old.name, { price: c.price }) : undefined);
        },
        { quiet: !old },
      );
      return !r ? "Não foi possível gravar. Tente de novo." : r.ok ? null : r.code === "CONFIRM" ? "" : r.message;
    },
    removeChoice(g, c) {
      void run(
        bump(g.id, (x) => ({ ...x, choices: x.choices.filter((y) => y.id !== c.id) })),
        (sure) => removeChoice(g.id, c.id, sure),
        // volta no mesmo lugar e com o mesmo id: quem já tinha na sacola não perde
        (r) => say(`${c.name} saiu de “${g.name}”.`, () => void run(bump(g.id, (x) => ({ ...x, choices: g.choices })), () => saveGroup(g.id, r.group!.rev, inputOf(g), true), () => (c.off ? setOff(g, c, true, true) : say("Desfeito.")))),
        { yes: `Apagar ${c.name} mesmo` },
      );
    },
    moveChoice(g, c, d) {
      const from = g.choices.findIndex((x) => x.id === c.id);
      const to = from + d;
      if (to < 0 || to >= g.choices.length) return;
      const choices = [...g.choices];
      [choices[from], choices[to]] = [choices[to], choices[from]];
      const next = { ...g, choices };
      void run(bump(g.id, () => next), (sure) => saveGroup(g.id, g.rev, inputOf(next), sure));
    },
    async setOff(g, c, off) {
      const n = g.productIds.length;
      const blocks = off && n > 0 && offBlocks(g, c.id);
      if (blocks && !(await confirm({ text: `O cliente é obrigado a escolher em “${g.name}”. Sem ${c.name}, ${n === 1 ? "1 item não vai poder ser pedido" : `${n} itens não vão poder ser pedidos`} até você ligar uma escolha de novo.`, yes: `Acabou ${c.name} mesmo` }))) return;
      setOff(g, c, off, blocks);
    },
    openItems: (group) => setPicking({ group }),
    openMenu: (g) => setMenu(g.id),
  };

  const create = async (input: AddonGroupInput) =>
    run(
      null,
      () => createGroup(input),
      (r) => {
        setCreating(false);
        setDraft(null);
        setToggled((t) => ({ ...t, [r.group!.id]: true }));
        if (products.length) setPicking({ group: r.group!, fresh: true });
        else say(`“${r.group!.name}” criado. Cadastre seus itens e marque em quais ele vale.`);
      },
      { quiet: true },
    );
  const saveItems = async (g: AddonView, add: string[], remove: string[], swap: string[]) => {
    const r = await run(
      edit(g.id, (x) => ({ ...x, productIds: [...x.productIds.filter((id) => !remove.includes(id)), ...add] })),
      (sure) => setGroupItems(g.id, add, remove, { sure, swap }),
      // `places`: volta ao mesmo lugar da ordem, e a lista só do item que saiu volta também
      (ok) => say(ok.message, () => void run(edit(g.id, (x) => ({ ...x, productIds: g.productIds })), () => setGroupItems(g.id, remove, add, { sure: true, places: ok.places }), () => say("Desfeito."))),
    );
    return r?.ok === true;
  };
  const move = (i: number, d: -1 | 1) => {
    const order = [...groups];
    [order[i], order[i + d]] = [order[i + d], order[i]];
    void run(() => order, () => sortGroups(order.map((g) => g.id)));
  };
  const openNew = (d: GroupDraft = draft ?? emptyDraft()) => {
    setDraft(d);
    setOpened(d === draft ? "" : JSON.stringify(d));
    setCreating(true);
  };
  const closeNew = () => {
    setCreating(false);
    // só olhou: não fica rascunho
    if (!hasText(draft) || JSON.stringify(draft) === opened) setDraft(null);
  };
  const closeItems = (g: AddonView, left: Marks | null) => {
    setPicking(null);
    setMarks((m) => ({ ...m, [g.id]: left }));
    if (left) say(`O que você marcou em “${g.name}” ainda não foi salvo.`, undefined, { label: "Continuar marcando", go: () => setPicking({ group: g }) });
  };

  /* busca e filtro: no balcão, achar o bacon tem que ser rápido */
  const total = groups.reduce((n, g) => n + g.choices.length, 0);
  const offCount = groups.reduce((n, g) => n + g.choices.filter((c) => c.off).length, 0);
  const nq = normalize(q);
  const filtering = nq !== "" || (onlyOff && offCount > 0);
  const shown = useMemo(
    () =>
      groups.flatMap((g): { g: AddonView; show: ReadonlySet<string> | null }[] => {
        if (!filtering) return [{ g, show: null }];
        const whole = nq !== "" && normalize(g.name).includes(nq);
        const hit = g.choices.filter((c) => (whole || normalize(c.name).includes(nq)) && (!onlyOff || c.off));
        return hit.length ? [{ g, show: new Set(hit.map((c) => c.id)) }] : [];
      }),
    [groups, filtering, nq, onlyOff],
  );
  const wide = total <= 24;
  const isOpen = (g: AddonView, i: number) => toggled[g.id] ?? (wide || i === 0);
  const fresh = examples.filter((e) => ![...groups, ...repeats].some((g) => normalize(g.name) === normalize(e.name)));
  const empty = groups.length === 0;
  const sets = repeats.filter((s) => !(s.copies && kept.some((n) => sameName(n, s.name))));
  const ownOf = (g: AddonView) => products.filter((p) => !g.productIds.includes(p.id) && hasOwn(p, g)).map((p) => p.name);

  const menuGroup = byId(menu);
  const renameGroup = byId(renaming);
  const deleteGroupView = byId(deleting);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 pb-24 sm:gap-6">
      <header className="grid gap-4">
        <BackLink href="/painel/produtos" className="inline-flex w-fit items-center gap-1.5 text-[14px] font-medium text-fg-2 hover:text-ink">
          <ArrowLeft className="size-4" /> {place}
        </BackLink>
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-4">
          <div className="grid max-w-xl gap-1.5">
            <h1 className="text-[30px] font-bold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[38px]">Adicionais</h1>
            <p className="text-[15px] leading-snug text-fg-2">Cadastre uma vez e use em vários itens. Mudou o preço ou acabou? Muda em todos de uma vez.</p>
          </div>
          {!empty && (
            <div className="flex w-full gap-2.5 sm:w-auto">
              {groups.length > 1 && (
                <button type="button" onClick={() => setSorting(true)} className={line}>
                  <ArrowDownUp /> Ordem
                </button>
              )}
              <button type="button" onClick={() => openNew()} className={cn(dark, "flex-1 sm:flex-none")}>
                <Plus /> Novo grupo
              </button>
            </div>
          )}
        </div>
      </header>

      {notice}

      {!creating && hasText(draft) && (
        <section aria-label="Grupo não terminado" className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-3 p-4 sm:flex sm:items-center sm:px-5")}>
          <p className="min-w-0 flex-1 text-[14.5px] leading-snug text-fg-2 [overflow-wrap:anywhere]">
            Você começou {draft!.name.trim() ? <b className="font-semibold text-ink">“{draft!.name.trim()}”</b> : "um grupo"} e não terminou.
          </p>
          <div className="flex gap-2.5">
            <button type="button" onClick={() => openNew()} className={cn(dark, "h-11! flex-1")}>
              Continuar
            </button>
            <button type="button" onClick={() => setDraft(null)} className={cn(line, "h-11!")}>
              Descartar
            </button>
          </div>
        </section>
      )}

      {sets.length > 0 && <Repeats sets={sets} onMerge={(s) => run(null, () => mergeGroups(s.key), (r) => (setToggled((t) => ({ ...t, [r.group!.id]: true })), say(r.message)))} />}

      {empty ? (
        <Empty examples={fresh} explain={repeats.length === 0} sampleItem={sampleItem} onNew={() => openNew()} onUse={(e) => openNew(draftOf(e))} />
      ) : (
        <>
          {(total > 12 || offCount > 0) && (
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1 sm:max-w-[360px]">
                <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-3" aria-hidden />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Buscar adicional"
                  aria-label="Buscar adicional"
                  autoComplete="off"
                  className="h-12 w-full rounded-full bg-card pl-11 pr-11 text-[16px] text-ink shadow-float outline-none placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink"
                />
                {q && (
                  <button type="button" onClick={() => setQ("")} aria-label="Limpar busca" className="hit absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg">
                    <X className="size-4" />
                  </button>
                )}
              </div>
              {offCount > 0 && (
                <button
                  type="button"
                  aria-pressed={onlyOff}
                  onClick={() => setOnlyOff(!onlyOff)}
                  className={cn("inline-flex h-12 shrink-0 items-center gap-2 rounded-full px-4 text-[14px] font-semibold transition-colors", onlyOff ? "bg-ink text-on-ink" : "bg-card text-ink shadow-float")}
                >
                  Acabou <span className={cn("tabular-nums", onlyOff ? "text-on-ink/60" : "text-fg-3")}>{offCount}</span>
                </button>
              )}
            </div>
          )}
          {shown.length === 0 && <p className={cn(SURFACE, "px-6 py-10 text-center text-[15px] text-fg-2")}>Nenhum adicional com “{q.trim()}”.</p>}
          <ul className="grid grid-cols-[minmax(0,1fr)] items-start gap-4" aria-label="Grupos de adicionais">
            {shown.map(({ g, show }, i) => (
              <GroupCard key={g.id} group={g} own={ownOf(g)} show={show} open={filtering || isOpen(g, i)} onToggle={() => setToggled((t) => ({ ...t, [g.id]: !isOpen(g, i) }))} withMinutes={withMinutes} actions={actions} />
            ))}
          </ul>
          {!filtering && fresh.length > 0 && (
            <section className="grid grid-cols-[minmax(0,1fr)] gap-2.5" aria-label="Modelos prontos">
              <h2 className="px-1 text-[14px] font-medium text-fg-2">Criar a partir de um modelo</h2>
              <div className="flex flex-wrap gap-2">
                {fresh.map((e) => (
                  <button key={e.name} type="button" onClick={() => openNew(draftOf(e))} className="inline-flex h-11 items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-4 text-[14px] font-semibold text-ink transition-colors hover:border-ink">
                    <Plus className="size-4" /> {e.name}
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {creating && draft && <NewGroupSheet draft={draft} onDraft={setDraft} onSend={create} onClose={closeNew} withMinutes={withMinutes} hasProducts={products.length > 0} />}
      {picking && <ItemsSheet key={picking.group.id} groups={groups} group={picking.group} fresh={picking.fresh} products={products} marks={marks[picking.group.id] ?? undefined} onSave={(a, r, s) => saveItems(picking.group, a, r, s)} onClose={(left) => closeItems(picking.group, left)} />}
      {renameGroup && (
        <EditGroupSheet
          group={renameGroup}
          onClose={() => setRenaming(null)}
          onSend={(input) =>
            run(
              null,
              (sure) => saveGroup(renameGroup.id, renameGroup.rev, input, sure),
              (r) => {
                setRenaming(null);
                say(r.message, () => void run(bump(renameGroup.id, (x) => ({ ...x, name: renameGroup.name, min: renameGroup.min, max: renameGroup.max })), () => saveGroup(renameGroup.id, r.group!.rev, inputOf(renameGroup), true), () => say("Desfeito.")));
              },
              { quiet: true },
            )
          }
        />
      )}
      {menuGroup && (
        <Window title={menuGroup.name} onClose={() => setMenu(null)}>
          <Actions>
            <Action icon={<Pencil />} label="Mudar nome e regra" hint={ruleText(menuGroup, menuGroup.choices.length)} onClick={() => (setMenu(null), setRenaming(menuGroup.id))} />
            <Action icon={<ListChecks />} label="Em quais itens vale" hint={menuGroup.productIds.length ? `Em ${itemsText(menuGroup.productIds.length)}` : "Em nenhum ainda"} onClick={() => (setMenu(null), setPicking({ group: menuGroup }))} />
            <Action icon={<Copy />} label="Duplicar" hint="Para criar outro parecido" onClick={() => (setMenu(null), void run(null, () => duplicateGroup(menuGroup.id), (r) => (setToggled((t) => ({ ...t, [r.group!.id]: true })), setRenaming(r.group!.id), say(r.message))))} />
            {groups.length > 1 && <Action icon={<ArrowDownUp />} label="Mudar a ordem dos grupos" onClick={() => (setMenu(null), setSorting(true))} />}
            <Action icon={<Trash2 />} label="Apagar grupo" danger onClick={() => (setMenu(null), setDeleting(menuGroup.id))} />
          </Actions>
        </Window>
      )}
      {deleteGroupView && (
        <DeleteSheet
          group={deleteGroupView}
          onClose={() => setDeleting(null)}
          onDelete={(how) => {
            setDeleting(null);
            if (how === "keep") setKept((k) => [...k, deleteGroupView.name]);
            void run(
              (all) => all.filter((g) => g.id !== deleteGroupView.id),
              (sure) => deleteGroup(deleteGroupView.id, how, sure),
              (r) => say(r.message, () => void run(null, () => restoreGroup(r.deleted!), (back) => say(back.message))),
              { yes: "Apagar assim mesmo" },
            );
          }}
        />
      )}
      {sorting && (
        <Window title="Ordem dos grupos" note="É a ordem desta página e do cadastro dos itens." onClose={() => setSorting(false)}>
          <ol className="divide-y divide-line overflow-hidden rounded-[22px] bg-card shadow-float">
            {groups.map((g, i) => (
              <li key={g.id} className="flex min-h-[56px] items-center gap-2 py-1.5 pl-4 pr-2">
                <span className="min-w-0 flex-1 truncate text-[15.5px] font-medium text-ink">{g.name}</span>
                {([-1, 1] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={d < 0 ? i === 0 : i === groups.length - 1}
                    onClick={() => move(i, d)}
                    aria-label={`${d < 0 ? "Subir" : "Descer"} ${g.name}`}
                    className="grid size-11 shrink-0 place-items-center rounded-full bg-sunken text-ink transition-colors hover:bg-raised disabled:bg-transparent disabled:opacity-25 [&_svg]:size-[18px]"
                  >
                    {d < 0 ? <ArrowUp /> : <ArrowDown />}
                  </button>
                ))}
              </li>
            ))}
          </ol>
        </Window>
      )}
      {ask && (
        <AskWindow
          {...ask}
          onAnswer={(yes) => {
            setAsk(null);
            answer.current?.(yes);
            answer.current = null;
          }}
        />
      )}

      {/* aviso discreto no pé da tela, acima da barra de abas */}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(max(10px,env(safe-area-inset-bottom))+78px)] z-[65] flex justify-center px-4 lg:bottom-6 lg:pl-[260px]">
        {snack && (
          <div key={snack.id} className="theme-ink pointer-events-auto flex min-h-12 w-full max-w-[460px] flex-wrap items-center gap-x-2 rounded-[18px] bg-ink py-1.5 pl-4 pr-1.5 text-[14px] leading-snug text-on-ink shadow-pop transition-[opacity,translate] duration-200 starting:translate-y-2 starting:opacity-0">
            <span className="min-w-0 flex-1 py-1 [overflow-wrap:anywhere]">{snack.text}</span>
            {snack.undo && (
              <button
                type="button"
                onClick={() => {
                  setSnack(null);
                  snack.undo?.();
                }}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-[14px] font-semibold text-on-ink transition-colors hover:bg-white/15"
              >
                <Undo2 className="size-4" /> Desfazer
              </button>
            )}
            {snack.more && (
              <button
                type="button"
                onClick={() => {
                  setSnack(null);
                  snack.more?.go();
                }}
                className="mb-1 mr-2.5 min-h-10 basis-full rounded-full bg-white/15 px-4 py-2 text-[14px] font-semibold leading-snug text-on-ink transition-colors hover:bg-white/25"
              >
                {snack.more.label}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Mesmo grupo escrito em vários itens: só a loja decide juntar */
function Repeats({ sets, onMerge }: { sets: RepeatSet[]; onMerge: (s: RepeatSet) => Promise<unknown> }) {
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const shown = all ? sets : sets.slice(0, 2);
  const typed = sets.some((s) => !s.copies);
  return (
    <section aria-label="Grupos repetidos" className={cn(SURFACE, "overflow-hidden")}>
      <div className="flex items-start gap-3.5 p-4 sm:p-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink">
          <Layers2 className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink">{typed ? "Você digitou o mesmo grupo em mais de um item" : "Tem cópias do mesmo grupo nos itens"}</h2>
          <p className="mt-1 text-[14px] leading-snug text-fg-2">Junte num só e passe a mudar o preço uma vez. Para o cliente não muda nada.</p>
        </div>
      </div>
      <ul className="divide-y divide-line border-t border-line">
        {shown.map((s) => (
          <li key={s.key} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
            <div className="min-w-0 flex-1 leading-snug">
              <p className="text-[15.5px] font-semibold text-ink [overflow-wrap:anywhere]">
                {s.name} <span className="font-medium text-fg-2">em {itemsText(s.items.length)}</span>
              </p>
              <p className="mt-0.5 text-[13px] text-fg-2">{some(s.choices.map((c) => c.name), 3)}</p>
              <p className="text-[13px] text-fg-3">{some(s.items.map((i) => i.name), 2)}</p>
            </div>
            <button
              type="button"
              disabled={busy != null}
              onClick={async () => {
                setBusy(s.key);
                await onMerge(s);
                setBusy(null);
              }}
              aria-label={`Juntar num só: ${s.name}`}
              className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 text-[14px] font-semibold text-on-ink transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy === s.key && <Loader2 className="size-4 animate-spin" />} Juntar num só
            </button>
          </li>
        ))}
      </ul>
      {sets.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className="flex h-12 w-full items-center justify-center border-t border-line text-[14px] font-semibold text-fg-2 transition-colors hover:bg-hover hover:text-ink">
          Ver mais {sets.length - shown.length}
        </button>
      )}
    </section>
  );
}

function DeleteSheet({ group: g, onDelete, onClose }: { group: AddonView; onDelete: (how: "remove" | "keep") => void; onClose: () => void }) {
  const n = g.productIds.length;
  return (
    <Window title={`Apagar “${g.name}”?`} note={n ? `Ele está em ${itemsText(n)}. O que fazer com ${n === 1 ? "esse item" : "esses itens"}?` : "Nenhum item usa este grupo."} onClose={onClose}>
      <Actions>
        <Action icon={<Trash2 />} danger label={n ? (n === 1 ? "Apagar e tirar do item" : `Apagar e tirar dos ${n} itens`) : "Apagar grupo"} hint={n ? "O cliente não escolhe mais esses adicionais" : undefined} onClick={() => onDelete("remove")} />
        {n > 0 && <Action icon={<Unlink />} label="Apagar daqui e deixar uma cópia" hint={n === 1 ? "O item continua igual e passa a ser mudado sozinho" : `Os ${n} itens continuam iguais, mas cada um é mudado separado`} onClick={() => onDelete("keep")} />}
      </Actions>
      <button type="button" onClick={onClose} className={line}>
        Cancelar
      </button>
    </Window>
  );
}

/** Loja sem grupo nenhum: uma frase, um exemplo e os modelos do ramo */
function Empty({ examples, explain, sampleItem, onNew, onUse }: { examples: AddonExample[]; /** quem já tem grupos nos itens sabe o que é */ explain: boolean; sampleItem: string; onNew: () => void; onUse: (e: AddonExample) => void }) {
  const main = examples[0];
  return (
    <>
      {main && explain && (
        <section className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-4 p-5 sm:grid-cols-2 sm:items-center sm:gap-8 sm:p-7")}>
          <div>
            <h2 className="text-[20px] font-semibold leading-tight tracking-[-0.02em] text-ink">É o que o cliente escolhe junto com o item</h2>
            <p className="mt-1.5 text-[14.5px] leading-relaxed text-fg-2">
              Por exemplo, em “{sampleItem}” ele marca o que quer a mais e o preço soma sozinho.
            </p>
            <button type="button" onClick={onNew} className={cn(dark, "mt-4 hidden! sm:inline-flex!")}>
              <Plus /> Criar do zero
            </button>
          </div>
          {/* desenho do que o cliente vê; não é para tocar */}
          <div aria-hidden className="rounded-[20px] border border-line-2 bg-bg p-3.5">
            <p className="text-[14.5px] font-semibold text-ink">{main.name}</p>
            <p className="text-[12.5px] text-fg-3">{ruleText(main, main.choices.length)}</p>
            <ul className="mt-1.5 divide-y divide-line">
              {main.choices.slice(0, 3).map((c, i) => (
                <li key={c.name} className="flex items-center gap-2 py-2 text-[14px]">
                  <span className="min-w-0 flex-1 truncate text-fg">{c.name}</span>
                  <span className="shrink-0 text-[13px] text-fg-2">{c.price ? `+ ${money(c.price)}` : "grátis"}</span>
                  <span className={cn("grid size-6 shrink-0 place-items-center rounded-full border-[1.5px]", i === 0 ? "border-coral bg-coral text-white" : "border-line-2 text-fg-3")}>{i === 0 ? <span className="text-[12px] font-bold">1</span> : <Plus className="size-3.5" />}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
      <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
        {main && <h2 className="px-1 text-[18px] font-semibold tracking-[-0.01em] text-ink">Comece por um modelo</h2>}
        <ul className={cn(SURFACE, "divide-y divide-line overflow-hidden")}>
          {examples.map((e) => (
            <li key={e.name}>
              <button type="button" onClick={() => onUse(e)} className="flex min-h-[68px] w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-hover active:bg-hover sm:px-5">
                <span className="min-w-0 flex-1 leading-snug">
                  <span className="block text-[16px] font-semibold text-ink">{e.name}</span>
                  <span className="mt-0.5 block text-[13.5px] text-fg-2">{some(e.choices.map((c) => c.name), 4)}</span>
                </span>
                <span className="inline-flex h-9 shrink-0 items-center rounded-full border-[1.5px] border-ink px-3.5 text-[13.5px] font-semibold text-ink">Usar</span>
              </button>
            </li>
          ))}
        </ul>
        {main && <p className="px-1 text-[13.5px] text-fg-2">Você confere os preços antes de salvar.</p>}
        <button type="button" onClick={onNew} className={cn(line, explain && main && "sm:hidden!", "sm:justify-self-start")}>
          <Plus /> Criar do zero
        </button>
      </section>
    </>
  );
}
