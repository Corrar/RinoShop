"use client";

import { useEffect, useId, useRef, useState } from "react";
import { sendQuote } from "@/app/(site)/loja/[slug]/quote-actions";
import { useAccountId } from "@/components/site/account-context";
import { useStorePage } from "@/components/site/cart/cart-context";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";
import { track } from "@/components/site/track";
import { toast } from "@/components/ui/toast";
import { quoteHref, quoteRequestMessage } from "@/lib/quote";
import { isNewVersionError, reloadForNewVersion } from "@/lib/safe-action";
import { whatsappLink } from "@/lib/utils";
import { rememberQuote } from "./my-quotes";
import { deliverQuote, setQuoteDraft, useQuoteDraft } from "./quote-draft";
import { QuoteFieldsForm } from "./quote-fields";
import { firstQuoteError, QUOTE_OPEN_PARAM, quoteClosedText, quoteErrors, quoteFormData, quoteHint, quotePlaceholder, wishPlaceholder, type QuoteErrors, type QuoteField, type QuoteFields } from "./quote-form";
import { QuotePhotoField, useQuotePhotos } from "./quote-photo-field";
import { QuoteSent, type SentQuote } from "./quote-sent";

/** Com a internet lenta, a folha só fica presa por este tempo; o envio continua */
const SEND_LOCK_MS = 20_000;
const LOST = "Não deu para confirmar o envio. Confira a internet e toque em Enviar pedido de novo: ele não chega repetido.";

/** Folha "Pedir orçamento". Fica sempre montada: fechar e abrir não perde o que foi digitado nem as fotos. */
export function QuoteSheet() {
  const { store, customer, setCustomer, quoteOpen, closeQuote } = useStorePage();
  const accountId = useAccountId();
  const titleId = useId();
  const draft = useQuoteDraft(store.id);
  const photos = useQuotePhotos();
  const [errors, setErrors] = useState<QuoteErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [locked, setLocked] = useState(false);
  const [sent, setSent] = useState<SentQuote | null>(null);
  const [jump, setJump] = useState<{ field: QuoteField } | null>(null);
  const body = useRef<HTMLDivElement>(null);

  // abrir de novo depois de enviar começa outro pedido (limpar ao fechar piscaria o formulário na saída)
  const [wasOpen, setWasOpen] = useState(quoteOpen);
  if (quoteOpen !== wasOpen) {
    setWasOpen(quoteOpen);
    if (quoteOpen) setSent(null);
  }

  // a resposta pode chegar com a folha já fechada, ou com a pessoa em outra página
  const onScreen = useRef(false);
  useEffect(() => {
    onScreen.current = quoteOpen;
    return () => void (onScreen.current = false);
  }, [quoteOpen]);

  // depois de desenhar: durante o envio os campos ficam desligados e não aceitam o foco
  useEffect(() => {
    const el = jump && body.current?.querySelector<HTMLElement>(`[data-field="${jump.field}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.querySelector<HTMLElement>("textarea, input")?.focus({ preventScroll: true });
  }, [jump]);

  const values: QuoteFields = { text: draft.text, wishDate: draft.wishDate, name: customer.name, phone: customer.phone };

  function change(field: QuoteField, value: string) {
    if (field === "text" || field === "wishDate") setQuoteDraft(store.id, { [field]: value });
    else setCustomer({ [field]: value });
    setFailure(null);
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  }

  function reject(message: string, fields: QuoteErrors = {}) {
    const first = firstQuoteError(fields);
    setErrors(fields);
    setFailure(first ? null : message);
    if (first) setJump({ field: first });
    if (!onScreen.current) toast.error("O pedido de orçamento não foi enviado. Abra Pedir orçamento de novo: seu texto continua lá.");
  }

  async function submit() {
    if (sending) return;
    const found = quoteErrors(values);
    if (firstQuoteError(found)) return reject("", found);
    setErrors({});
    setFailure(null);
    setSent(null);
    setSending(true);
    setLocked(true);
    const slow = window.setTimeout(() => {
      setLocked(false);
      if (onScreen.current) toast("A internet está lenta, mas o envio continua. Se fechar, avisamos por aqui quando chegar.");
    }, SEND_LOCK_MS);
    let reloading = false;
    try {
      const blobs = photos.photos.map((p) => p.blob);
      const res = await deliverQuote(store.id, (key) => quoteFormData(store.id, key, values, blobs), sendQuote);
      if (!res.ok) return reject(res.message, res.errors);

      const { id, token, before, outdated, linked } = res;
      // o que a loja tem de verdade: num reenvio, pode ser o texto antigo
      rememberQuote({ id, token, storeName: store.name, text: before?.text ?? values.text.trim(), brandColor: store.brandColor, tz: store.tz, linked, accountId });
      // o que a pessoa mudou ainda não foi para a loja: fica para enviar como outro pedido
      if (!outdated) {
        setQuoteDraft(store.id, null);
        photos.clear();
      }
      const href = quoteHref(id, token);
      const message = quoteRequestMessage({
        id,
        storeName: store.name,
        customerName: values.name.trim(),
        text: values.text.trim(),
        wishDate: values.wishDate.trim(),
        photos: before?.photos ?? blobs.length,
        origin: window.location.origin,
      });
      if (onScreen.current) setSent({ href, whatsapp: whatsappLink(store.whatsapp, message), outdated, linked });
      else toast.success(outdated ? `${store.name} já tinha recebido seu pedido anterior.` : `Pedido de orçamento enviado para ${store.name}.`, { href, label: "Acompanhar" });
    } catch (e) {
      console.error(e);
      if (isNewVersionError(e)) {
        reloading = true;
        // o texto está guardado na aba; as fotos não sobrevivem ao recarregamento. O formulário abre de novo sozinho
        if (photos.photos.length) setQuoteDraft(store.id, { photosLost: true });
        if (onScreen.current) {
          const url = new URL(window.location.href);
          url.searchParams.set(QUOTE_OPEN_PARAM, "1");
          window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
        }
        reloadForNewVersion();
        return;
      }
      reject(LOST);
    } finally {
      window.clearTimeout(slow);
      if (!reloading) {
        setLocked(false);
        setSending(false);
      }
    }
  }

  return (
    <Sheet open={quoteOpen} onClose={closeQuote} labelledBy={titleId} busy={locked}>
      <SheetHeader title={sent ? "Pedido enviado!" : "Pedir orçamento"} titleId={titleId} eyebrow={store.name} onClose={closeQuote} busy={locked} />
      <div ref={body} className="flex min-h-0 flex-1 flex-col">
        {sent ? (
          <QuoteSent
            sent={sent}
            storeName={store.name}
            onNavigate={closeQuote}
            onWhatsApp={() => track({ storeId: store.id, type: "WHATSAPP_CLICK", source: store.source, refId: "quote" })}
            onResend={() => void submit()}
          />
        ) : (
          <QuoteFieldsForm
            values={values}
            errors={errors}
            failure={failure}
            placeholder={quotePlaceholder(store.kind, store.serviceKind)}
            hint={quoteHint(store.kind, store.serviceKind)}
            wishPlaceholder={wishPlaceholder(store.kind, store.serviceKind)}
            closedText={quoteClosedText(store)}
            sending={sending}
            preparing={photos.preparing}
            photos={<QuotePhotoField state={photos} lost={draft.photosLost} />}
            onChange={change}
            onSubmit={() => void submit()}
          />
        )}
      </div>
    </Sheet>
  );
}
