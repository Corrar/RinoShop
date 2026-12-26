"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Camera, ImagePlus, Loader2, Trash2, X } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { DraftNotice } from "@/components/ui/draft-notice";
import { Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { useFormDraft } from "@/components/ui/use-draft";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { failureMessage } from "@/lib/safe-action";
import { mergeRows, readPhotos, repeatedKeys, rowIssue, shrinkPhoto } from "@/lib/product-photo/client";
import { keepsFrom, nameIndex, placeKey, spotText } from "@/lib/product-photo/names";
import type { PhotoRow } from "@/lib/product-photo/rows";
import { importSection } from "@/lib/product-import";
import { cn } from "@/lib/utils";
import { catalogWord, type StoreKind } from "@/lib/verticals";
import { groupRows, type HeldRow } from "./photo-groups";

type State = { ok: boolean; message: string } | null;
type Step = "pick" | "reading" | "review" | "done";

const MAX_PHOTOS = 5;
/** cada foto tem 75 s no servidor; o navegador espera um pouco mais */
const WAIT_MS = 90_000;
const EMPTY = "Não encontrei produtos nessas fotos. Tente uma foto mais de perto, com os nomes e preços legíveis.";
const FAIL = "Não consegui ler agora. Tente de novo ou use a planilha.";

export function ProductPhoto({
  action,
  existing,
  maxProducts,
  storeSlug,
  kind,
}: {
  action: (rows: PhotoRow[]) => Promise<State>;
  /** produtos que a loja já tem */
  existing: { id: string; name: string; section: string; price: number; priceType: string; shown?: string; keeps?: boolean }[];
  maxProducts: number | null;
  storeSlug: string;
  kind: StoreKind;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("pick");
  const [photos, setPhotos] = useState<string[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [rows, setRows] = useState<PhotoRow[]>([]);
  const [state, setState] = useState<State>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const reading = useRef<AbortController | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // saiu da tela no meio da leitura: para a chamada (e o gasto) no servidor
  useEffect(() => () => reading.current?.abort(), []);

  // a lista corrigida fica no aparelho: o voltar do celular sai sem perguntar, e a câmera pode fechar a aba
  const [answer, setAnswer] = useState<{ ok: boolean } | null>(null);
  const draft = useFormDraft(
    `ler-cardapio:${storeSlug}`,
    { rows },
    { rows: [] },
    { rows: (v) => (setRows(v), setStep(v.length ? "review" : "pick")) },
    answer,
  );
  useUnsavedGuard(rows.length > 0 && !pending);

  // o que salvar vai fazer com cada linha: a mesma regra do servidor
  const index = useMemo(() => nameIndex(existing), [existing]);
  const spots = useMemo(() => new Map(rows.map((r) => [r.key, index.place(r)])), [rows, index]);
  const found = [...spots.values()].flatMap((s) => s.match ?? []);
  const updates = found.filter((p) => !p.keeps).length;
  const creates = rows.length - found.length;
  const room = maxProducts == null ? Infinity : Math.max(0, maxProducts - existing.length);
  const over = Math.max(0, creates - room);
  const repeated = useMemo(() => repeatedKeys([...spots.values()].map(placeKey)), [spots]);
  const issueOf = (r: PhotoRow) => rowIssue(r) ?? (repeated.has(placeKey(spots.get(r.key)!)) ? "Nome repetido" : null);
  const issues = rows.filter((r) => issueOf(r)).length;
  // linha com o campo Seção em edição: só troca de grupo quando a pessoa sai dela
  const [held, setHeld] = useState<HeldRow>(null);
  const groups = useMemo(() => groupRows(rows, held, importSection(kind)), [rows, held, kind]);

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setState(null);
    setPreparing(true);
    const room = MAX_PHOTOS - photos.length;
    const picked = [...files].slice(0, Math.max(0, room));
    const out: string[] = [];
    for (const f of picked) {
      try {
        out.push(await shrinkPhoto(f));
      } catch (e) {
        setState({ ok: false, message: failureMessage(e) });
      }
    }
    setPhotos((p) => [...p, ...out].slice(0, MAX_PHOTOS));
    if (files.length > room) setState({ ok: false, message: `Envie no máximo ${MAX_PHOTOS} fotos por vez.` });
    setPreparing(false);
    if (input.current) input.current.value = "";
  };

  const read = async () => {
    const ctrl = new AbortController();
    reading.current = ctrl;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, WAIT_MS);
    setState(null);
    setStep("reading");
    const r = await readPhotos(photos, ctrl.signal);
    clearTimeout(timer);
    reading.current = null;
    if ("items" in r && (r.items.length || rows.length)) {
      setRows((cur) => mergeRows(cur, r.items));
      setPhotos([]);
      setNotice(
        [
          !r.items.length && EMPTY,
          r.unread > 0 && `${r.unread === 1 ? "Uma foto não pôde ser lida" : `${r.unread} fotos não puderam ser lidas`}. Envie de novo só essa(s).`,
          r.cut && "A lista pode ter ficado incompleta. Envie de novo a última foto, sozinha.",
        ]
          .filter(Boolean)
          .join(" ") || null,
      );
      setStep("review");
      return;
    }
    setStep("pick");
    if ("items" in r) setState({ ok: false, message: EMPTY });
    else if (r.error || timedOut) setState({ ok: false, message: r.error || FAIL });
  };

  const update = (key: string, patch: Partial<PhotoRow>) => {
    setState(null);
    // mexeu na linha: o lojista já conferiu, tira o destaque
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch, unsure: false } : r)));
  };
  const remove = (key: string) => setRows((list) => list.filter((r) => r.key !== key));

  const save = () => {
    draft.clear();
    start(async () => {
      let r: State;
      try {
        r = await action(rows);
      } catch (e) {
        r = { ok: false, message: failureMessage(e) };
      }
      setState(r);
      setAnswer({ ok: r?.ok === true });
      if (r?.ok) {
        setStep("done");
        setPhotos([]);
        setRows([]);
        setNotice(null);
        router.refresh();
      }
    });
  };

  if (step === "done")
    return (
      <Card className="max-w-xl">
        <CardBody className="grid justify-items-start gap-4">
          <FormMessage state={state} />
          <div className="flex flex-wrap gap-2.5">
            <Link href="/painel/produtos" className={buttonClass("primary", "md")}>
              Ver produtos
            </Link>
            <Button type="button" variant="secondary" onClick={() => (setState(null), setStep("pick"))}>
              Cadastrar mais por foto
            </Button>
          </div>
          <p className="text-[13px] text-fg-2">As fotos de cada produto você coloca depois, na edição do produto.</p>
        </CardBody>
      </Card>
    );

  if (step === "reading")
    return (
      <Card className="max-w-xl">
        <CardBody className="grid justify-items-center gap-3 py-12 text-center" aria-live="polite">
          <Loader2 className="size-8 animate-spin text-ink" />
          <p className="text-[17px] font-semibold text-ink">Lendo suas fotos…</p>
          <p className="max-w-xs text-[13.5px] text-fg-2">Pode levar até um minuto. Não feche esta tela.</p>
          <Button type="button" variant="ghost" size="sm" onClick={() => reading.current?.abort()}>
            Cancelar
          </Button>
        </CardBody>
      </Card>
    );

  if (step === "review") {
    const blocked = pending || issues > 0 || rows.length === 0;
    const label = pending ? "Salvando…" : `Salvar ${rows.length} produto(s)`;
    const notes = (
      <>
        {state && <FormMessage state={state} />}
        {over > 0 && (
          <p className="text-[12.5px] text-coral">
            Seu plano permite {maxProducts} produtos: {over} novo(s) vão ficar de fora.
          </p>
        )}
        {issues > 0 && <p className="text-[12.5px] text-coral">Corrija {issues} linha(s) em vermelho para salvar.</p>}
      </>
    );
    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-6">
        {draft.restored && (
          <div className="lg:col-span-2">
            <DraftNotice show title="Lista recuperada" onDiscard={() => (setState(null), setNotice(null), draft.discard())} />
          </div>
        )}
        <Card className="lg:sticky lg:top-6 lg:order-2">
          <CardBody className="grid gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-ink">Confira antes de salvar</h2>
              <span className="text-[13px] tabular-nums text-fg-2">
                {creates} novo(s){updates ? ` · ${updates} atualizado(s)` : ""}
              </span>
            </div>
            <p className="text-[13px] leading-relaxed text-fg-2">
              Corrija o que a leitura errou e remova o que não quer cadastrar. Linhas em amarelo merecem uma olhada. Se você já tem o
              produto, a linha avisa e ele é atualizado, sem duplicar. Se for outro produto, mude o nome.
            </p>
            {notice && (
              <p className="flex gap-2 rounded-[14px] bg-amber-soft p-3 text-[12.5px] leading-relaxed text-ink">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber" />
                {notice}
              </p>
            )}
            <div className="hidden gap-2.5 lg:grid">
              {notes}
              <Button type="button" size="lg" onClick={save} disabled={blocked}>
                {pending && <Loader2 className="size-4 animate-spin" />}
                {label}
              </Button>
            </div>
            <button
              type="button"
              onClick={() => (setState(null), setNotice(null), setStep("pick"))}
              disabled={pending}
              className="inline-flex min-h-11 items-center gap-1.5 justify-self-start text-[13.5px] font-semibold text-ink lg:justify-self-center"
            >
              <ImagePlus className="size-4" /> Adicionar mais fotos
            </button>
          </CardBody>
        </Card>
        <div className="grid gap-5 lg:order-1">
          {groups.map(([section, list]) => (
            <section key={section} className="grid gap-2">
              <h3 className="px-1 text-[12px] font-semibold uppercase tracking-wide text-fg-3">
                {section} <span className="font-medium tabular-nums">· {list.length}</span>
              </h3>
              {list.map((r) => {
                const issue = issueOf(r);
                const spot = spots.get(r.key)!;
                const what = issue ? null : spotText(r, spot);
                return (
                  <div
                    key={r.key}
                    data-row
                    onBlur={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget)) setHeld(null);
                    }}
                    className={cn(
                      "grid gap-2 rounded-[18px] border p-3 sm:grid-cols-[minmax(0,1fr)_150px_170px_44px] sm:items-center",
                      issue ? "border-coral/60 bg-card" : r.unsure ? "border-amber/50 bg-amber-soft" : "border-line bg-card",
                    )}
                  >
                    <div className="flex items-start gap-2 sm:contents">
                      <Input
                        aria-label="Nome"
                        value={r.name}
                        maxLength={80}
                        onChange={(e) => update(r.key, { name: e.target.value })}
                        className="flex-1 font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => remove(r.key)}
                        aria-label={`Remover ${r.name}`}
                        className="grid size-11 shrink-0 place-items-center rounded-[12px] text-fg-3 hover:bg-sunken hover:text-coral sm:col-start-4 sm:row-start-1"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-2 sm:contents">
                      <label className="flex h-11 items-center gap-1.5 rounded-[12px] border border-line-2 bg-card px-3 focus-within:border-ink focus-within:ring-4 focus-within:ring-ink/[.06]">
                        <span className="shrink-0 text-[12.5px] text-fg-3">{keepsFrom(r.priceType, spot.match?.priceType) ? "a partir de" : "R$"}</span>
                        <input
                          aria-label="Preço"
                          inputMode="decimal"
                          value={r.price}
                          placeholder="0,00"
                          onChange={(e) => update(r.key, { price: e.target.value.slice(0, 14) })}
                          className="w-full min-w-0 bg-transparent text-[14px] tabular-nums text-ink outline-none placeholder:text-fg-3"
                        />
                      </label>
                      <Input
                        aria-label="Seção"
                        value={r.section}
                        maxLength={40}
                        onFocus={() => setHeld((h) => (h?.key === r.key ? h : { key: r.key, section: r.section }))}
                        onChange={(e) => update(r.key, { section: e.target.value })}
                      />
                    </div>
                    <Input
                      aria-label="Descrição"
                      value={r.description}
                      maxLength={400}
                      placeholder="Descrição (opcional)"
                      onChange={(e) => update(r.key, { description: e.target.value })}
                      className="sm:col-span-3"
                    />
                    {(issue || r.unsure || what) && (
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] sm:col-span-4">
                        {issue && <span className="font-semibold text-coral">{issue}</span>}
                        {!issue && r.unsure && (
                          <span className="inline-flex items-center gap-1 font-medium text-ink">
                            <AlertTriangle className="size-3.5 text-amber" /> Confira
                          </span>
                        )}
                        {what && <span className={spot.match ? "text-fg-2" : "font-medium text-ink"}>{what}</span>}
                      </p>
                    )}
                  </div>
                );
              })}
            </section>
          ))}
        </div>
        <div data-save-bar className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 grid gap-1.5 rounded-[20px] bg-card p-2.5 shadow-pop lg:hidden">
          <div className="grid gap-1 px-1">{notes}</div>
          <Button type="button" onClick={save} disabled={blocked}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            {label}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-6">
      <Card>
        <CardBody className="grid gap-4">
          {rows.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-sunken px-3 py-2 text-[13px] text-fg-2">
              <span>
                {rows.length} produto(s) esperando sua conferência. As fotos novas entram na mesma lista.
              </span>
              <button type="button" onClick={() => setStep("review")} className="min-h-11 font-semibold text-ink underline underline-offset-2">
                Voltar para a lista
              </button>
            </div>
          )}
          {state && <FormMessage state={state} />}
          <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />
          {photos.length === 0 ? (
            <button
              type="button"
              onClick={() => input.current?.click()}
              disabled={preparing}
              className="grid justify-items-center gap-2 rounded-[18px] border-[1.5px] border-dashed border-line-2 px-4 py-10 text-center transition-colors hover:border-ink hover:bg-sunken/40 lg:py-16"
            >
              <span className="grid size-14 place-items-center rounded-full border-[1.5px] border-ink text-ink">
                {preparing ? <Loader2 className="size-6 animate-spin" /> : <Camera className="size-6" />}
              </span>
              <span className="mt-1 text-[16px] font-semibold text-ink">Tirar ou escolher fotos</span>
              <span className="max-w-xs text-[13px] leading-relaxed text-fg-2">
                Até {MAX_PHOTOS} fotos. Se tiver várias páginas, uma foto por página.
              </span>
            </button>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {photos.map((src, i) => (
                <div key={i} className="relative aspect-[3/4] overflow-hidden rounded-[14px] border border-line bg-sunken">
                  {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (data URL) */}
                  <img src={src} alt={`Foto ${i + 1}`} className="size-full object-cover" />
                  <button
                    type="button"
                    aria-label={`Remover foto ${i + 1}`}
                    onClick={() => setPhotos((p) => p.filter((_, k) => k !== i))}
                    className="absolute right-0 top-0 grid size-11 place-items-center"
                  >
                    <span className="grid size-7 place-items-center rounded-full bg-black/80 text-white">
                      <X className="size-4" />
                    </span>
                  </button>
                </div>
              ))}
              {photos.length < MAX_PHOTOS && (
                <button
                  type="button"
                  onClick={() => input.current?.click()}
                  disabled={preparing}
                  aria-label="Adicionar foto"
                  className="grid aspect-[3/4] place-items-center rounded-[14px] border-[1.5px] border-dashed border-line-2 text-fg-2 transition-colors hover:border-ink hover:text-ink"
                >
                  {preparing ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
                </button>
              )}
            </div>
          )}
          <Button type="button" size="lg" onClick={read} disabled={photos.length === 0 || preparing}>
            Ler {photos.length > 1 ? `${photos.length} fotos` : "foto"}
          </Button>
        </CardBody>
      </Card>
      <Card>
        <CardBody className="grid gap-3">
          <h2 className="text-[16px] font-semibold text-ink">Como funciona</h2>
          <ol className="grid gap-3 text-[13.5px] leading-relaxed text-fg-2">
            {[
              ["Fotografe", `${kind === "food" ? "Cardápio, tabela" : "Tabela de preços"}, quadro na parede, print da lista do WhatsApp ou a prateleira.`],
              ["Confira", "A lista vem pronta. Corrija o que precisar; o que faltar preço fica marcado."],
              ["Salve", `Os produtos entram no ${catalogWord(kind)}. As fotos de cada um você coloca depois.`],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[12px] font-semibold text-on-ink">{i + 1}</span>
                <span>
                  <b className="font-semibold text-ink">{t}.</b> {d}
                </span>
              </li>
            ))}
          </ol>
          <p className="rounded-[14px] bg-sunken p-3 text-[12.5px] leading-relaxed text-fg-2">
            <b className="font-semibold text-ink">Dica:</b> foto de frente, com boa luz e os preços legíveis.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
