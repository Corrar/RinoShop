"use client";

import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { Columns2, Images } from "lucide-react";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ImageInput } from "@/components/ui/image-input";
import { ButtonLink } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/misc";
import { DraftNotice } from "@/components/ui/draft-notice";
import { useFormDraft } from "@/components/ui/use-draft";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { FormSection, PendingButton, useActionForm, useHiddenInputValue } from "@/components/painel/fields";
import { Shots } from "@/components/painel/guide/shots";
import { OpenedMark } from "@/components/painel/opened-mark";
import { PhotoListInput } from "@/components/painel/photo-list-input";
import { savePortfolioItem } from "@/app/painel/trabalhos/actions";
import { PORTFOLIO_MAX_PHOTOS, type PortfolioKind } from "@/lib/portfolio";
import { takeWorkDraft, type WorkDraft } from "@/lib/store-guide/work-draft";
import { cn } from "@/lib/utils";

export type PortfolioFormItem = {
  id: string;
  kind: PortfolioKind;
  title: string;
  details: string;
  description: string;
  images: string[];
  productId: string | null;
};

const KINDS: { id: PortfolioKind; title: string; text: string; icon: React.ReactNode }[] = [
  { id: "GALLERY", title: "Galeria", text: "De 1 a 10 fotos: um projeto, uma reforma, um bolo, um corte.", icon: <Images /> },
  { id: "BEFORE_AFTER", title: "Antes e depois", text: "Duas fotos que o cliente compara arrastando: lavagem, pintura, conserto.", icon: <Columns2 /> },
];

const PHOTO_TEXT: Record<PortfolioKind, string> = {
  GALLERY: "De 1 a 10 fotos: um ensaio, um casamento, um aniversário.",
  BEFORE_AFTER: "Duas fotos que o cliente compara arrastando: antes e depois da edição.",
};

/** Trabalho novo. Quem veio do "Mostrar este trabalho" do Assistente encontra o cadastro preenchido; os outros, em branco */
export function NewPortfolioForm(props: Omit<ComponentProps<typeof PortfolioForm>, "item" | "start">) {
  const [start, setStart] = useState<WorkDraft | null>(null);
  const looked = useRef(false);
  // antes de pintar: o cadastro vazio não pisca na tela
  useLayoutEffect(() => {
    if (looked.current) return;
    looked.current = true;
    // a aba só existe no navegador, então isto não dá para saber ao montar no servidor
    setStart(takeWorkDraft());
  }, []);
  // chave: os campos só leem o começo uma vez
  return <PortfolioForm key={start?.title ?? ""} {...props} start={start} />;
}

/** Formulário de um trabalho realizado (criar ou editar) */
export function PortfolioForm({
  item,
  start = null,
  opened,
  products,
  health,
  isService,
  serviceKind,
  storeSlug,
}: {
  item?: PortfolioFormItem;
  /** trabalho novo: a ideia que veio do Assistente */
  start?: WorkDraft | null;
  /** trabalho salvo: como ele estava quando a tela abriu (openedMark) */
  opened?: string;
  products: { id: string; name: string }[];
  /** loja de saúde: só galeria */
  health: boolean;
  isService: boolean;
  /** ramo da loja: muda os exemplos */
  serviceKind?: string | null;
  storeSlug: string;
}) {
  const { state, pending, onSubmit, err } = useActionForm(savePortfolioItem);
  const ref = useRef<HTMLFormElement>(null);
  const pair = item?.kind === "BEFORE_AFTER" ? item.images : [];
  const origin = {
    kind: ((item ?? start)?.kind === "BEFORE_AFTER" && !health ? "BEFORE_AFTER" : "GALLERY") as PortfolioKind,
    title: item?.title ?? start?.title ?? "",
    details: item?.details ?? "",
    description: item?.description ?? start?.text ?? "",
    productId: item?.productId ?? "",
    // um antes e depois que virou galeria (loja de saúde, ou troca de tipo) leva as duas fotos junto
    images: item?.images ?? [],
    before: pair[0] ?? "",
    after: pair[1] ?? "",
  };
  const [kind, setKind] = useState(origin.kind);
  const [title, setTitle] = useState(origin.title);
  const [details, setDetails] = useState(origin.details);
  const [description, setDescription] = useState(origin.description);
  const [productId, setProductId] = useState(origin.productId);
  const [images, setImages] = useState(origin.images);
  // o campo de foto só lê o valor inicial: o rascunho troca a chave dele para abrir já com a foto
  const [beforeSeed, setBeforeSeed] = useState({ n: 0, url: origin.before });
  const [afterSeed, setAfterSeed] = useState({ n: 0, url: origin.after });
  const before = useHiddenInputValue(ref, "before", origin.before);
  const after = useHiddenInputValue(ref, "after", origin.after);
  const [uploading, setUploading] = useState(false);
  // o voltar do celular sai sem perguntar: o que foi preenchido fica no rascunho
  const draft = useFormDraft(
    // cada ideia do Assistente tem o seu rascunho: não mistura com o trabalho que a pessoa já tinha começado
    `trabalho:${storeSlug}:${item?.id ?? (start ? `ideia:${start.title}` : "novo")}`,
    { kind, title, details, description, productId, images, before, after },
    origin,
    {
      kind: setKind,
      title: setTitle,
      details: setDetails,
      description: setDescription,
      productId: setProductId,
      images: setImages,
      before: (url) => setBeforeSeed((s) => ({ n: s.n + 1, url })),
      after: (url) => setAfterSeed((s) => ({ n: s.n + 1, url })),
    },
    state,
  );
  useUnsavedGuard((draft.dirty || uploading) && !pending);
  const ba = kind === "BEFORE_AFTER";
  const word = isService ? "serviço" : "produto";
  const photo = serviceKind === "photo";

  return (
    <form
      ref={ref}
      onSubmit={(e) => {
        draft.clear();
        onSubmit(e);
      }}
      className="grid grid-cols-[minmax(0,1fr)] gap-5"
      noValidate
    >
      {item && <input type="hidden" name="id" value={item.id} />}
      <OpenedMark value={opened} />
      <input type="hidden" name="kind" value={kind} />
      <DraftNotice show={draft.restored} onDiscard={draft.discard} />

      <FormSection title="Tipo do trabalho" icon={<Images />}>
        {health ? (
          <p className="text-[13.5px] leading-snug text-fg-2">
            Lojas de saúde usam só a galeria: os conselhos profissionais limitam fotos de antes e depois.
          </p>
        ) : (
          <div role="radiogroup" aria-label="Tipo do trabalho" className="grid gap-3 sm:grid-cols-2">
            {KINDS.map((k) => {
              const on = kind === k.id;
              return (
                <label
                  key={k.id}
                  className={cn(
                    "flex cursor-pointer gap-3 rounded-[20px] border-[1.5px] p-4 transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ink/10",
                    on ? "border-ink" : "border-line-2 hover:border-fg-3",
                  )}
                >
                  <input type="radio" name="kind-choice" checked={on} onChange={() => setKind(k.id)} className="sr-only" />
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] [&_svg]:size-[18px]", on ? "border-ink text-ink" : "border-line-2 text-fg-2")}>
                    {k.icon}
                  </span>
                  <span className="grid gap-0.5">
                    <b className="text-[15px] font-semibold text-ink">{k.title}</b>
                    <span className="text-[12.5px] leading-snug text-fg-2">{serviceKind === "photo" ? PHOTO_TEXT[k.id] : k.text}</span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
        {err("kind") && <p className="text-xs text-danger">{err("kind")?.[0]}</p>}
      </FormSection>

      <FormSection title="Fotos" description={ba ? "As duas fotos ficam quadradas e do mesmo tamanho, para a comparação ficar certinha." : "Fotos boas vendem: luz do dia e o trabalho inteiro aparecendo."}>
        {start && start.shots.length > 0 && <Shots shots={start.shots} className="rounded-[18px] bg-sunken/70 px-4 py-3.5" />}
        {/* os dois tipos ficam montados: olhar o outro não apaga as fotos. O desligado não vai no envio */}
        <div>
          <fieldset disabled={ba} className="min-w-0 scroll-mt-32">
            <div hidden={ba}>
              <PhotoListInput name="images" value={images} onChange={setImages} max={PORTFOLIO_MAX_PHOTOS} onBusy={setUploading} />
            </div>
          </fieldset>
          {!health && (
            <fieldset disabled={!ba} className="min-w-0">
              <div hidden={!ba} className="grid gap-4 sm:grid-cols-2">
                <Field label="Antes">
                  <ImageInput key={beforeSeed.n} name="before" defaultValue={beforeSeed.url} aspect="product" crop label="Foto de antes" />
                </Field>
                <Field label="Depois">
                  <ImageInput key={afterSeed.n} name="after" defaultValue={afterSeed.url} aspect="product" crop label="Foto de depois" />
                </Field>
              </div>
            </fieldset>
          )}
        </div>
        {err("images") && <p className="text-xs text-danger">{err("images")?.[0]}</p>}
      </FormSection>

      <FormSection title="Sobre o trabalho">
        <Field label="Título" error={err("title")}>
          <Input name="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} required placeholder={photo ? "Ex.: Ensaio de 15 anos no parque" : isService ? "Ex.: Polimento do Civic" : "Ex.: Bolo de aniversário da Ana"} />
        </Field>
        <Field label="Detalhes (opcional)" hint={photo ? "Uma linha curta, ex.: 20 fotos · ao ar livre" : "Uma linha curta, ex.: 180 m² · 2025 ou Prazo: 2 dias"} error={err("details")}>
          <Input name="details" value={details} onChange={(e) => setDetails(e.target.value)} maxLength={60} />
        </Field>
        <Field label="Descrição (opcional)" error={err("description")}>
          <Textarea name="description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={400} rows={3} placeholder={photo ? "Conte a ocasião, o lugar e o que foi entregue." : "Conte o que foi feito, o material usado, o resultado."} />
        </Field>
        <Field label={`Ligar a um ${word} (opcional)`} hint={`No trabalho aparece o botão "Ver ${word}", que abre a ficha dele.`} error={err("productId")}>
          <Select name="productId" value={productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="">Nenhum</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
      </FormSection>

      {/* ao lado do botão: no alto da página o motivo ficava fora da tela */}
      <FormMessage state={state} />
      <div className="flex items-center justify-end gap-2">
        <ButtonLink href="/painel/trabalhos" variant="ghost" size="lg">
          Cancelar
        </ButtonLink>
        <PendingButton pending={pending} pendingText="Salvando…" size="lg" variant="ink" disabled={uploading && !ba}>
          {uploading && !ba ? "Enviando fotos…" : "Salvar trabalho"}
        </PendingButton>
      </div>
    </form>
  );
}
