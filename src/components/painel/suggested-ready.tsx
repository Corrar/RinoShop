"use client";

import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Clock, Loader2, Plus, Wrench, X } from "lucide-react";
import { addReadyItems } from "@/app/painel/produtos/ready-actions";
import { READY_EXTRA_MAX, collectReady, pickAll, rowKey, slotKey, type ExtraRow } from "@/app/painel/produtos/ready-input";
import { MoneyInput, OptionCard } from "@/components/painel/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { GlassTabs } from "@/components/ui/glass";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { centsToInput, elapsedText } from "@/lib/format";
import type { ReadyMenu, ReadyRow } from "@/lib/ready-items";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

/** Cabeçalho dos começos: página própria (com voltar) ou dentro de Produtos */
export function StartHead({ title, sub, page }: { title: string; sub: string; page?: boolean }) {
  const H = page ? "h1" : "h2";
  return (
    <header className="flex items-start gap-3">
      {page && (
        <Link href="/painel/produtos" aria-label="Voltar" className="hit relative grid size-9 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float">
          <ArrowLeft className="size-[18px]" />
        </Link>
      )}
      <div className="min-w-0 pt-0.5">
        <H className="text-balance text-[21px] font-bold leading-tight tracking-[-0.02em] text-ink">{title}</H>
        <p className="mt-1 text-[13px] leading-snug text-fg-2">{sub}</p>
      </div>
    </header>
  );
}

/** Lista pronta: marca o que faz, confere o preço na linha e coloca tudo na loja de uma vez */
export function SuggestedReady({
  menus,
  first,
  serviceStore,
  page,
  aside,
}: {
  menus: ReadyMenu[];
  first: ReadyMenu["key"];
  /** a loja já conta como de serviços (categoria ou chave ligada) */
  serviceStore: boolean;
  page?: boolean;
  /** outro caminho, logo embaixo do título */
  aside?: ReactNode;
}) {
  const router = useRouter();
  const [tab, setTab] = useState(first);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(menus.flatMap((m) => m.picked.map((id) => rowKey(m.key, id)))));
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(menus.flatMap((m) => m.rows.flatMap((r) => r.slots.map((s, i) => [slotKey(m.key, r.id, i), s.example === null ? "" : centsToInput(s.example)])))),
  );
  const [extras, setExtras] = useState<ExtraRow[]>([]);
  const [turnOn, setTurnOn] = useState(false);
  const [error, setError] = useState<{ message: string; field: string | null } | null>(null);
  const [touched, setTouched] = useState(false);
  const [pending, start] = useTransition();
  useUnsavedGuard(touched && !pending);

  const menu = menus.find((m) => m.key === tab) ?? menus[0];
  // advogado, arquiteto: tudo sob orçamento, sem preço para conferir
  const priced = menu.rows.some((r) => r.slots.length > 0);
  const written = extras.filter((x) => x.name.trim() || x.price.trim());
  const count = picked.size + written.length;
  const hasService = [...picked].some((k) => k.startsWith("services/")) || written.some((x) => x.menu === "services");
  const onlyServices = hasService && ![...picked].some((k) => k.startsWith("items/")) && !written.some((x) => x.menu === "items");
  const noun = onlyServices ? (count === 1 ? "serviço" : "serviços") : count === 1 ? "item" : "itens";

  const change = () => {
    setTouched(true);
    setError(null);
  };
  const toggle = (key: string) => {
    change();
    setPicked((p) => {
      const next = new Set(p);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };
  const editExtra = (id: string, v: Partial<ExtraRow>) => {
    change();
    setExtras((list) => list.map((x) => (x.id === id ? { ...x, ...v } : x)));
  };

  function save() {
    const got = collectReady(menus, picked, prices, extras);
    if ("error" in got) {
      setError({ message: got.error, field: got.field });
      // o campo pode estar na outra aba: abre a dela antes de levar a tela até ele
      const own = menus.find((m) => got.field.startsWith(`${m.key}/`))?.key ?? extras.find((x) => got.field.startsWith(`${x.id}/`))?.menu;
      if (own) setTab(own);
      window.setTimeout(() => document.getElementById(got.field)?.focus(), 60);
      return;
    }
    setError(null);
    start(async () => {
      try {
        const r = await addReadyItems({ ...got.input, turnOnServices: hasService && turnOn });
        if (!r.ok) setError({ message: r.message, field: null });
        else router.push("/painel/produtos?salvo=prontos");
      } catch (e) {
        // falha de rede ou versão nova: aviso na tela, sem perder o que foi marcado
        reportActionFailure(e);
      }
    });
  }

  const price = (r: ReadyRow, i: number, className?: string) => {
    const id = slotKey(menu.key, r.id, i);
    return (
      <MoneyInput
        id={id}
        aria-label={`Preço de ${r.name}${r.slots[i].label ? `, ${r.slots[i].label}` : ""}`}
        aria-invalid={error?.field === id || undefined}
        value={prices[id]}
        onChange={(e) => {
          change();
          setPrices((p) => ({ ...p, [id]: e.target.value }));
        }}
        className={className}
      />
    );
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <StartHead page={page} title={menu.title} sub={`Marque o que você ${menu.key === "services" ? "faz" : "vende"}${priced ? " e acerte o preço" : ""}. Depois dá para mudar tudo.`} />
      {aside}
      {menus.length > 1 && (
        <GlassTabs
          kind="radio"
          label="Lista pronta de"
          value={menu.key}
          onSelect={(k) => setTab(k as ReadyMenu["key"])}
          items={menus.map((m) => ({ key: m.key, label: m.key === "services" ? "Presto serviços" : "Vendo produtos" }))}
          className="justify-self-start"
        />
      )}

      {menu.rows.length > 1 && (
        <button
          type="button"
          onClick={() => {
            change();
            setPicked((p) => pickAll(menu, p));
          }}
          className="-my-1 min-h-11 justify-self-end px-2 text-[14px] font-semibold text-ink underline underline-offset-4"
        >
          {menu.rows.every((r) => picked.has(rowKey(menu.key, r.id))) ? "Desmarcar todos" : "Marcar todos"}
        </button>
      )}

      <ul className="grid grid-cols-[minmax(0,1fr)] divide-y divide-line rounded-[24px] bg-card px-4 py-1 shadow-float">
        {menu.rows.map((r) => {
          const key = rowKey(menu.key, r.id);
          const on = picked.has(key);
          const many = r.slots.length > 1;
          const info = [r.minutes && elapsedText(r.minutes), r.how, r.back && `volta em ${r.back} dias`].filter(Boolean).join(" · ");
          return (
            <li key={key} className="grid grid-cols-[minmax(0,1fr)] gap-3 py-3">
              <div className="flex min-h-11 items-center gap-3">
                <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(key)} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left">
                  <span className={cn("grid size-6 shrink-0 place-items-center rounded-[8px] border-[1.5px]", on ? "border-ink bg-ink text-on-ink" : "border-line-2 text-transparent")}>
                    <Check className="size-4" strokeWidth={3} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-[14.5px] font-semibold", on ? "text-ink" : "text-fg-2")}>{r.name}</span>
                    {info && (
                      <span className="flex items-center gap-1 text-[12.5px] leading-snug text-fg-2">
                        {r.minutes && <Clock className="size-3.5 shrink-0" />}
                        {info}
                      </span>
                    )}
                  </span>
                </button>
                {on && r.slots.length === 1 && price(r, 0, "w-[112px] shrink-0")}
              </div>
              {on && (many || r.comes) && (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 pl-9">
                  {many &&
                    r.slots.map((s, i) => (
                      <div key={i} className="flex items-center justify-between gap-3">
                        <span className="min-w-0 text-[13.5px] leading-snug text-fg-2">{s.label}</span>
                        {price(r, i, "w-[112px] shrink-0")}
                      </div>
                    ))}
                  {r.slots.some((s) => s.example === null) && <p className="text-[12.5px] leading-snug text-fg-2">Coloque o seu preço. Em branco, a duração não aparece.</p>}
                  {r.comes && <p className="text-[12.5px] leading-snug text-fg-2">{r.comes}. Dá para trocar depois.</p>}
                </div>
              )}
            </li>
          );
        })}
        {extras
          .filter((x) => x.menu === menu.key)
          .map((x) => (
            <li key={x.id} className="flex items-center gap-2 py-3">
              <Input
                id={`${x.id}/nome`}
                autoFocus
                value={x.name}
                maxLength={80}
                onChange={(e) => editExtra(x.id, { name: e.target.value })}
                aria-label="Nome do item"
                aria-invalid={error?.field === `${x.id}/nome` || undefined}
                placeholder={menu.key === "services" ? "Nome do serviço" : "Nome do produto"}
                className="flex-1"
              />
              <MoneyInput
                id={`${x.id}/preco`}
                value={x.price}
                onChange={(e) => editExtra(x.id, { price: e.target.value })}
                aria-label={`Preço de ${x.name.trim() || "item novo"}`}
                aria-invalid={error?.field === `${x.id}/preco` || undefined}
                className="w-[112px] shrink-0"
              />
              <button
                type="button"
                aria-label={`Tirar ${x.name.trim() || "item novo"}`}
                onClick={() => {
                  change();
                  setExtras((list) => list.filter((y) => y.id !== x.id));
                }}
                className="-mr-1.5 grid size-11 shrink-0 place-items-center rounded-full text-fg-3 hover:text-ink"
              >
                <X className="size-[18px]" />
              </button>
            </li>
          ))}
      </ul>

      {priced && <p className="px-1 text-[12.5px] leading-snug text-fg-2">Os preços são só exemplos. Confira cada um antes de colocar na loja.</p>}
      {extras.length < READY_EXTRA_MAX && (
        <button
          type="button"
          onClick={() => setExtras((list) => [...list, { id: `novo${Date.now()}`, menu: menu.key, name: "", price: "" }])}
          className="flex min-h-11 items-center gap-1.5 justify-self-start px-1 text-left text-[14px] font-semibold text-ink"
        >
          <Plus className="size-[18px] shrink-0" /> {menu.key === "services" ? "Outro serviço que não está na lista" : "Outro produto que não está na lista"}
        </button>
      )}

      {hasService && !serviceStore && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <OptionCard
            name="turnOnServices"
            checked={turnOn}
            onChange={(v) => {
              change();
              setTurnOn(v);
            }}
            icon={<Wrench />}
            title="Minha loja presta serviços"
            text={`O cliente escolhe o serviço sem quantidade e diz o melhor dia e horário. Vale para a loja toda, no ramo ${menus.find((m) => m.kindLabel)?.kindLabel}. Dá para mudar em Minha loja.`}
          />
          {!turnOn && <p className="px-1 text-[12.5px] leading-snug text-fg-2">Desligado, os serviços entram como itens comuns: sem dia e horário, e com quantidade.</p>}
        </div>
      )}

      <div data-save-bar className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 grid gap-2 rounded-[28px] bg-card p-2.5 shadow-pop lg:bottom-4">
        {error && (
          <p role="alert" className="px-2 text-[13px] font-medium leading-snug text-danger-deep">
            {error.message}
          </p>
        )}
        <Button type="button" size="lg" disabled={pending || count === 0} onClick={save} className="w-full">
          {pending && <Loader2 className="size-4 animate-spin" />}
          {pending ? "Colocando…" : count ? `Colocar ${count} ${noun} na loja` : menu.key === "services" ? "Marque o que você faz" : "Marque o que você vende"}
        </Button>
      </div>
    </div>
  );
}
