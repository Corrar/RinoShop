"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Camera, ImagePlus, Loader2, Trash2, X } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { failureMessage } from "@/lib/safe-action";
import { readPhotos, rowIssue, shrinkPhoto } from "@/lib/product-photo/client";
import type { PhotoRow } from "@/lib/product-photo/rows";
import { cn, normalize } from "@/lib/utils";

type State = { ok: boolean; message: string } | null;
type Step = "pick" | "reading" | "review" | "done";

const MAX_PHOTOS = 5;
/** o servidor desiste em 80 s; o navegador espera um pouco mais */
const WAIT_MS = 90_000;
const EMPTY = "Não encontrei produtos nessas fotos. Tente uma foto mais de perto, com os nomes e preços legíveis.";
const FAIL = "Não consegui ler agora. Tente de novo ou use a planilha.";

export function ProductPhoto({
  action,
  existingNames,
  maxProducts,
}: {
  action: (rows: PhotoRow[]) => Promise<State>;
  existingNames: string[];
  maxProducts: number | null;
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

  const existing = useMemo(() => new Set(existingNames.map(normalize)), [existingNames]);
  const updates = rows.filter((r) => existing.has(normalize(r.name))).length;
  const creates = rows.length - updates;
  const room = maxProducts == null ? Infinity : Math.max(0, maxProducts - existingNames.length);
  const over = Math.max(0, creates - room);
  const issues = rows.filter((r) => rowIssue(r)).length;
  const groups = useMemo(() => {
    const map = new Map<string, PhotoRow[]>();
    for (const r of rows) {
      const k = r.section.trim() || "Cardápio";
      map.set(k, [...(map.get(k) ?? []), r]);
    }
    return [...map];
  }, [rows]);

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
    if ("items" in r && r.items.length) {
      setRows(r.items);
      setStep("review");
      return;
    }
    setStep("pick");
    if ("items" in r) setState({ ok: false, message: EMPTY });
    else if (r.error || timedOut) setState({ ok: false, message: r.error || FAIL });
  };

  const update = (key: string, patch: Partial<PhotoRow>) => {
    setState(null);
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };
  const remove = (key: string) => setRows((list) => list.filter((r) => r.key !== key));

  const save = () =>
    start(async () => {
      try {
        const r = await action(rows);
        setState(r);
        if (r?.ok) {
          setStep("done");
          setPhotos([]);
          setRows([]);
          router.refresh();
        }
      } catch (e) {
        setState({ ok: false, message: failureMessage(e) });
      }
    });

  if (step === "done")
    return (
      <Card>
        <CardBody className="grid justify-items-start gap-4">
          <FormMessage state={state} />
          <div className="flex flex-wrap gap-2.5">
            <Link href="/painel/produtos" className={buttonClass("primary", "md")}>
              Ver produtos
            </Link>
            <Button type="button" variant="secondary" onClick={() => (setState(null), setStep("pick"))}>
              Ler outras fotos
            </Button>
          </div>
          <p className="text-[13px] text-fg-2">As fotos de cada produto você coloca depois, na edição do produto.</p>
        </CardBody>
      </Card>
    );

  if (step === "reading")
    return (
      <Card>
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

  if (step === "review")
    return (
      <div className="grid gap-4">
        <Card>
          <CardBody className="grid gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-ink">Confira antes de salvar</h2>
              <span className="text-[13px] text-fg-2">
                {creates} novo(s){updates ? ` · ${updates} atualizado(s)` : ""}
              </span>
            </div>
            <p className="text-[13px] leading-relaxed text-fg-2">
              Corrija o que a leitura errou e remova o que não quer cadastrar. Linhas em amarelo merecem uma olhada. Produto com nome
              igual a um que você já tem só tem o preço atualizado.
            </p>
            <button
              type="button"
              onClick={() => (setState(null), setStep("pick"))}
              className="justify-self-start text-[13px] font-semibold text-ink underline underline-offset-2"
            >
              Ler outras fotos
            </button>
          </CardBody>
        </Card>
        {groups.map(([section, list]) => (
          <section key={section} className="grid gap-2">
            <h3 className="px-1 text-[12px] font-semibold uppercase tracking-wide text-fg-3">{section}</h3>
            {list.map((r) => {
              const issue = rowIssue(r);
              const upd = existing.has(normalize(r.name));
              return (
                <div
                  key={r.key}
                  data-row
                  className={cn(
                    "grid gap-2 rounded-[16px] border bg-card p-3",
                    issue ? "border-coral/60" : r.unsure ? "border-amber/50 bg-[#FFF8E6]" : "border-line",
                  )}
                >
                  <div className="flex items-start gap-2">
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
                      className="grid size-11 shrink-0 place-items-center rounded-[12px] text-fg-3 hover:bg-sunken hover:text-coral"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-2">
                    <label className="flex h-11 items-center gap-1.5 rounded-[12px] border border-line-2 bg-card px-3 focus-within:border-ink">
                      <span className="shrink-0 text-[12.5px] text-fg-3">{r.priceType === "FROM" ? "a partir de" : "R$"}</span>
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
                      onChange={(e) => update(r.key, { section: e.target.value })}
                    />
                  </div>
                  <Input
                    aria-label="Descrição"
                    value={r.description}
                    maxLength={400}
                    placeholder="Descrição (opcional)"
                    onChange={(e) => update(r.key, { description: e.target.value })}
                  />
                  {(issue || r.unsure || upd) && (
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                      {issue && <span className="font-semibold text-coral">{issue}</span>}
                      {!issue && r.unsure && (
                        <span className="inline-flex items-center gap-1 font-medium text-ink">
                          <AlertTriangle className="size-3.5 text-amber" /> Confira
                        </span>
                      )}
                      {upd && <span className="text-fg-2">Já existe: atualiza o preço</span>}
                    </p>
                  )}
                </div>
              );
            })}
          </section>
        ))}
        <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 grid gap-1.5 rounded-[20px] bg-card p-2.5 shadow-pop lg:bottom-4">
          {state && <FormMessage state={state} />}
          {over > 0 && (
            <p className="px-1 text-[12px] text-coral">
              Seu plano permite {maxProducts} produtos: {over} novo(s) vão ficar de fora.
            </p>
          )}
          {issues > 0 && <p className="px-1 text-[12px] text-coral">Corrija {issues} linha(s) em vermelho para salvar.</p>}
          <Button type="button" onClick={save} disabled={pending || issues > 0 || rows.length === 0}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            {pending ? "Salvando…" : `Salvar ${rows.length} produto(s)`}
          </Button>
        </div>
      </div>
    );

  return (
    <Card>
      <CardBody className="grid gap-4">
        {state && <FormMessage state={state} />}
        <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />
        {photos.length === 0 ? (
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={preparing}
            className="grid justify-items-center gap-2 rounded-[18px] border-[1.5px] border-dashed border-line-2 px-4 py-10 text-center hover:border-ink"
          >
            {preparing ? <Loader2 className="size-7 animate-spin text-ink" /> : <Camera className="size-7 text-ink" />}
            <span className="text-[15.5px] font-semibold text-ink">Tirar ou escolher fotos</span>
            <span className="max-w-xs text-[13px] text-fg-2">Até {MAX_PHOTOS} fotos. Um cardápio de várias páginas: uma foto por página.</span>
          </button>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {photos.map((src, i) => (
              <div key={i} className="relative aspect-[3/4] overflow-hidden rounded-[12px] border border-line bg-sunken">
                {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (data URL) */}
                <img src={src} alt={`Foto ${i + 1}`} className="size-full object-cover" />
                <button
                  type="button"
                  aria-label={`Remover foto ${i + 1}`}
                  onClick={() => setPhotos((p) => p.filter((_, k) => k !== i))}
                  className="absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-ink/80 text-white"
                >
                  <X className="size-4" />
                </button>
              </div>
            ))}
            {photos.length < MAX_PHOTOS && (
              <button
                type="button"
                onClick={() => input.current?.click()}
                disabled={preparing}
                aria-label="Adicionar foto"
                className="grid aspect-[3/4] place-items-center rounded-[12px] border-[1.5px] border-dashed border-line-2 text-fg-2 hover:border-ink"
              >
                {preparing ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
              </button>
            )}
          </div>
        )}
        <div className="rounded-[14px] bg-sunken p-3 text-[12.5px] leading-relaxed text-fg-2">
          <b className="font-semibold text-ink">Dicas:</b> foto de frente, com boa luz e os preços legíveis. Vale cardápio, tabela,
          quadro na parede, print da lista do WhatsApp ou foto da prateleira (aí você completa os preços).
        </div>
        <Button type="button" size="lg" onClick={read} disabled={photos.length === 0 || preparing}>
          Ler {photos.length > 1 ? `${photos.length} fotos` : "foto"}
        </Button>
      </CardBody>
    </Card>
  );
}
