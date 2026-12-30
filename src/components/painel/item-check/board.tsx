"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ListChecks, Loader2, Undo2 } from "lucide-react";
import { checkMenu, undoItemFix } from "@/app/painel/produtos/check-actions";
import { toast } from "@/components/ui/toast";
import { itemsText } from "@/lib/addons";
import type { ItemCheckView } from "@/lib/item-check/server";
import type { ItemAnswers } from "@/lib/item-check/types";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { productEmoji } from "@/lib/visuals";
import { dark, line } from "../addons/window";
import { SURFACE } from "../surface";
import { CheckCard } from "./card";

type Scan = { state: "running"; total: number; left: number } | { state: "failed"; left: number; limited: boolean } | { state: "done" } | null;

/** Produtos › Conferir. A lista vem do servidor e se atualiza sozinha a cada toque; aqui ficam só as respostas e a espera */
export function ItemCheckBoard({ items: saved, pending, word, place = "Produtos", category, serviceKind }: { items: ItemCheckView[]; /** itens que a conferência ainda não olhou */ pending: number; word: "cardápio" | "catálogo"; /** o nome da área: em roupa, "Peças" */ place?: string; category: { slug: string; icon?: string | null }; serviceKind: string | null }) {
  const router = useRouter();
  // continuam aqui quando o cartão sai: "Desfazer" devolve o item com o que a loja tinha digitado
  const [answers, setAnswers] = useState<Record<string, ItemAnswers>>({});
  const [fixed, setFixed] = useState<{ id: string; name: string }[]>([]);
  const [undoing, setUndoing] = useState<string | null>(null);
  const [scan, setScan] = useState<Scan>(null);
  // a lista na frente da do servidor: o cartão resolvido sai na hora e, durante a leitura, entra o que cada parte achou
  const [found, setFound] = useState<ItemCheckView[] | null>(null);
  const [from, setFrom] = useState(saved);
  if (from !== saved) {
    // lista nova do servidor: vale mais do que a da leitura
    setFrom(saved);
    setFound(null);
    if (scan?.state === "done") setScan(null);
  }
  const items = found ?? saved;
  const top = useRef<HTMLParagraphElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  async function undo(id: string) {
    setUndoing(id);
    try {
      const r = await undoItemFix(id);
      if (r.ok) {
        setFixed((l) => l.filter((x) => x.id !== id));
        toast.success("Pronto, voltou a ser como era.");
      } else toast.error(r.message);
    } catch (e) {
      reportActionFailure(e);
    }
    setUndoing(null);
  }
  function done(item: ItemCheckView, how: "fixed" | "kept") {
    // o botão tocado some com o cartão: o foco vai para a contagem, sem mexer a tela
    top.current?.focus({ preventScroll: true });
    // sai na hora; a lista do servidor chega logo depois
    setFound((l) => (l ?? saved).filter((x) => x.id !== item.id));
    if (how === "kept") return toast.success(`Combinado. “${item.name}” fica como está.`);
    setFixed((l) => [{ id: item.id, name: item.name }, ...l.filter((x) => x.id !== item.id)]);
    toast.success(`“${item.name}” arrumado.`, { label: "Desfazer", run: () => void undo(item.id) });
  }

  const waiting = scan?.state === "running";
  const left = scan?.state === "done" ? 0 : (scan?.left ?? pending);
  const clear = !items.length && !left;

  /** Uma parte por vez, até acabar. O que a pessoa tocar no meio entra entre uma parte e outra */
  async function checkAll() {
    const total = left;
    let rest = left;
    setScan({ state: "running", total, left });
    try {
      while (alive.current) {
        const r = await checkMenu();
        if (!alive.current) return;
        setFound(r.items);
        // parte sem avanço não pode virar volta sem fim
        const stuck = r.failed || (r.pending > 0 && r.pending >= rest);
        if (stuck || !r.pending) {
          setScan(stuck ? { state: "failed", left: r.pending, limited: r.limited } : { state: "done" });
          return router.refresh();
        }
        rest = r.pending;
        setScan({ state: "running", total, left: rest });
      }
    } catch (e) {
      reportActionFailure(e);
      setScan({ state: "failed", left: rest, limited: false });
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5">
      <p ref={top} tabIndex={-1} aria-live="polite" className={cn("px-1 text-[14px] font-medium text-fg-2 outline-none", !items.length && "sr-only")}>
        {items.length ? `${itemsText(items.length)} para ver` : clear ? "Nenhum item para ver" : "Nada até aqui"}
      </p>

      {(left > 0 || waiting) && <ScanCard scan={scan} left={left} word={word} onStart={checkAll} />}

      {items.length > 0 && (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5">
          {items.map((it) => (
            <CheckCard key={it.id} item={it} emoji={productEmoji(it, category, serviceKind)} answers={answers[it.id] ?? {}} onAnswers={(a) => setAnswers((all) => ({ ...all, [it.id]: a }))} onDone={(how) => done(it, how)} onStale={() => router.refresh()} />
          ))}
        </ul>
      )}

      {clear && (
        <div className={cn(SURFACE, "grid justify-items-center gap-1.5 px-6 py-12 text-center")}>
          <span className="grid size-14 place-items-center rounded-full bg-mint-soft text-mint-deep">
            <Check className="size-7" strokeWidth={2.5} aria-hidden />
          </span>
          <h2 className="mt-3 text-[20px] font-semibold tracking-[-0.02em] text-ink">Tudo certo por aqui</h2>
          <p className="max-w-sm text-pretty text-[14.5px] leading-snug text-fg-2">Se algum item puder ficar mais fácil de pedir, o aviso aparece em {place}.</p>
          <Link href="/painel/produtos" className={cn(line, "mt-4")}>
            Voltar para {place}
          </Link>
        </div>
      )}

      {fixed.length > 0 && (
        <section aria-labelledby="arrumados" className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <h2 id="arrumados" className="px-1 text-[14px] font-medium text-fg-2">
            Arrumados agora
          </h2>
          <ul className={cn(SURFACE, "divide-y divide-line px-4 sm:px-5")}>
            {fixed.map((f) => (
              <li key={f.id} className="flex min-h-[60px] items-center gap-3 py-2">
                <Check className="size-[18px] shrink-0 text-mint-deep" strokeWidth={2.5} aria-hidden />
                <Link href={`/painel/produtos/${f.id}`} className="flex min-h-11 min-w-0 flex-1 items-center text-[15px] font-semibold text-ink underline-offset-4 [overflow-wrap:anywhere] hover:underline">
                  {f.name}
                </Link>
                <button type="button" onClick={() => void undo(f.id)} disabled={undoing != null} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-[14px] font-semibold text-ink transition-colors hover:bg-hover disabled:opacity-35 [&_svg]:size-4">
                  {undoing === f.id ? <Loader2 className="animate-spin" /> : <Undo2 />} Desfazer
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** "Conferir o cardápio todo": o convite, a espera e o que fazer quando não deu */
function ScanCard({ scan, left, word, onStart }: { scan: Scan; left: number; word: string; onStart: () => void }) {
  const box = (icon: ReactNode, title: string, text: string, foot: ReactNode) => (
    <section aria-label={`Conferir o ${word}`} className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-4 p-4 sm:p-5")}>
      <div className="flex items-center gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink [&_svg]:size-[18px]">{icon}</span>
        <div className="min-w-0 leading-snug" role="status">
          <p className="text-[16px] font-semibold tracking-[-0.01em] text-ink">{title}</p>
          <p className="mt-0.5 text-pretty text-[14px] text-fg-2">{text}</p>
        </div>
      </div>
      {foot}
    </section>
  );
  if (scan?.state === "running") {
    const seen = scan.total - scan.left;
    return box(
      <Loader2 className="motion-safe:animate-spin motion-safe:[animation-duration:2s]" aria-hidden />,
      `Conferindo o ${word}`,
      `${seen ? `${seen} de ${scan.total} itens vistos.` : "Lendo item por item."} O que puder melhorar entra na lista abaixo.`,
      // anda até o fim da parte que está sendo lida: a barra nunca fica vazia
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-sunken">
        <i className="block h-full rounded-full bg-ink transition-[width] duration-700 ease-soft motion-safe:animate-pulse" style={{ width: `${Math.max(8, Math.round((seen / scan.total) * 100))}%` }} />
      </div>,
    );
  }
  const button = (text: string) => (
    <button type="button" onClick={onStart} className={cn(dark, "justify-self-stretch sm:justify-self-start")}>
      {text}
    </button>
  );
  if (scan?.state === "failed")
    return scan.limited
      ? box(<ListChecks aria-hidden />, "Já olhamos bastante por agora", `Falta ver ${itemsText(left)}. Volte mais tarde para continuar.`, null)
      : box(<ListChecks aria-hidden />, "Não deu para ver tudo agora", `Falta ver ${itemsText(left)}. O que já foi visto está guardado.`, button("Tentar de novo"));
  return box(<ListChecks aria-hidden />, `${itemsText(left)} para olhar com calma`, "A inteligência artificial lê cada um e diz se o jeito de cobrar combina. Nada muda sem o seu toque.", button(`Conferir o ${word} todo`));
}
