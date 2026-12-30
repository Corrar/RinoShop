"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, CircleAlert, WifiOff, X } from "lucide-react";
import { cn } from "@/lib/utils";

type Tone = "error" | "success" | "info" | "offline";
/** `only`: o próximo aviso com `only` toma o lugar deste, em vez de empilhar. `of`: de qual pedido ele fala */
type ToastLink = { href: string; label: string; newTab?: boolean; only?: boolean; of?: string };
/** botão no aviso ("Desfazer") */
type ToastAction = { label: string; run: () => void };
type Toast = { id: number; message: string; tone: Tone; link?: ToastLink | ToastAction };

let seq = 0;
let items: Toast[] = [];
const listeners = new Set<(t: Toast[]) => void>();
const emit = () => listeners.forEach((l) => l(items));

function dismiss(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

const isOnly = (l: Toast["link"]) => Boolean(l && "href" in l && l.only);
/** O aviso novo na pilha: mensagem igual não se repete, e no máximo três na tela */
export function stackToast(list: Toast[], t: Toast): Toast[] {
  const stays = (x: Toast) =>
    x.message !== t.message &&
    // só o último "Desfazer" vale: o de antes pode já ter sido desfeito por outro caminho
    !(t.link && "run" in t.link && x.link && "run" in x.link) &&
    !(isOnly(t.link) && isOnly(x.link));
  return [...list.filter(stays).slice(-2), t];
}

/** A pilha sem o aviso `only` que fala de outro pedido */
export const dropOthers = (list: Toast[], id: string) => list.filter((t) => !(t.link && "href" in t.link && t.link.only && t.link.of !== id));
/** Abriu o pedido `id`: o botão do cliente anterior não pode ficar por cima dele */
export function dismissOthers(id: string) {
  const left = dropOthers(items, id);
  if (left.length === items.length) return;
  items = left;
  emit();
}

export const dropErrors = (list: Toast[]) => list.filter((t) => t.tone !== "error");
/** A pessoa já resolveu o que o aviso vermelho pedia */
export function dismissErrors() {
  if (items.length === (items = dropErrors(items)).length) return;
  emit();
}

/** Mostra um aviso flutuante. Mensagens iguais não se empilham. Com link ou botão, fica mais tempo na tela. */
export function toast(message: string, tone: Tone = "info", link?: ToastLink | ToastAction) {
  if (typeof window === "undefined") return;
  const t = { id: ++seq, message, tone, link };
  items = stackToast(items, t);
  emit();
  window.setTimeout(() => dismiss(t.id), link ? ("href" in link ? 15000 : 8000) : tone === "error" || tone === "offline" ? 7000 : 4000);
}
toast.error = (m: string) => toast(m, "error");
toast.success = (m: string, link?: ToastLink | ToastAction) => toast(m, "success", link);

const ICONS = { error: CircleAlert, success: CheckCircle2, info: CircleAlert, offline: WifiOff };

/** Pilha de avisos (montada uma vez no layout raiz). Também avisa quando a internet cai/volta. */
export function Toaster() {
  const [list, setList] = useState<Toast[]>([]);
  useEffect(() => {
    listeners.add(setList);
    const off = () => toast("Você está sem internet. O que você fizer agora pode não ser salvo.", "offline");
    const on = () => toast.success("Conexão restabelecida.");
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => {
      listeners.delete(setList);
      window.removeEventListener("offline", off);
      window.removeEventListener("online", on);
    };
  }, []);

  return (
    // no alto: embaixo moram a barra do app, a sacola e o botão principal das janelas
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[calc(12px+env(safe-area-inset-top))] z-[100] flex flex-col items-center gap-2 px-4"
    >
      {list.map((t) => {
        const Icon = ICONS[t.tone];
        return (
          <div
            key={t.id}
            role={t.tone === "error" || t.tone === "offline" ? "alert" : "status"}
            className={cn(
              "toast-in pointer-events-auto flex w-full max-w-[440px] items-start gap-2.5 rounded-2xl px-4 py-3 text-[14px] leading-snug text-white shadow-pop",
              t.tone === "success" ? "bg-[#1f7a4a]" : t.tone === "info" ? "theme-ink bg-ink" : "bg-[#C4161F]",
            )}
          >
            <Icon className="mt-px size-[18px] shrink-0" />
            <span className="min-w-0 flex-1 text-pretty [overflow-wrap:anywhere]">
              {t.message}
              {t.link && "href" in t.link && (
                <Link href={t.link.href} {...(t.link.newTab ? { target: "_blank", rel: "noopener" } : {})} onClick={() => dismiss(t.id)} className={cn("w-fit font-semibold outline-white", t.link.newTab ? "mt-2 flex min-h-11 items-center rounded-full border-[1.5px] border-white/80 px-4 hover:bg-white/15" : "mt-1 block underline underline-offset-2")}>
                  {t.link.label}
                </Link>
              )}
            </span>
            {t.link && "run" in t.link && (
              <button
                type="button"
                onClick={() => {
                  dismiss(t.id);
                  if (t.link && "run" in t.link) t.link.run();
                }}
                className="hit-y relative shrink-0 font-semibold underline outline-white underline-offset-2"
              >
                {t.link.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Fechar aviso"
              className="hit relative -m-1 grid outline-white size-7 shrink-0 place-items-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
            >
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
