"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { SendEnrollResult } from "@/app/(site)/loja/[slug]/course-actions";
import { useAccountId } from "@/components/site/account-context";
import { useStorePage } from "@/components/site/cart/cart-context";
import type { MenuProduct } from "@/components/site/store/types";
import { toast } from "@/components/ui/toast";
import { enrollHref, enrollRequestMessage, type EnrollKind } from "@/lib/enrollment";
import { reloadIfNewVersion } from "@/lib/safe-action";
import { whatsappLink } from "@/lib/utils";
import { dropEnrollKey, enrollSendKey, setEnrollDraft, useEnrollDraft } from "./enroll-draft";
import { checkEnroll, enrollPayload, enrollValues, ENROLL_FORM_FIELDS, firstEnrollError, switchMinor, type EnrollFormErrors, type EnrollFormField, type EnrollTarget } from "./enroll-form";
import type { SentEnrollment } from "./enroll-sent";
import { rememberEnrollment } from "./my-enrollments";

/** Com a internet lenta, a folha só fica presa por este tempo; o envio continua */
const SEND_LOCK_MS = 20_000;
const LOST = "Não deu para confirmar o envio. Confira a internet e envie de novo: o pedido não chega repetido.";

export type Refused = Extract<SendEnrollResult, { ok: false }>;
type Request = {
  target: EnrollTarget;
  send: (raw: unknown) => Promise<SendEnrollResult>;
  /** vai junto, fora da chave de envio: reenviar o que já chegou devolve o mesmo pedido, mesmo com o valor mudado */
  extra?: object;
  classText: string;
  /** dia da aula, na mensagem do WhatsApp ("" = matrícula) */
  slotText: string;
  /** "aulas" ou "matrícula", para o aviso fora da folha */
  what: string;
  done: (status: string) => { sent?: Partial<SentEnrollment>; toast: string };
  /** true = a tela já mostrou o motivo no lugar certo */
  onRefused?: (r: Refused) => boolean | void;
};

/** Os dados de quem pede e o envio, iguais na matrícula e na experimental. Fechar e abrir não perde o que foi digitado */
export function useEnrollSend({ kind, product: p, open }: { kind: EnrollKind; product: MenuProduct; open: boolean }) {
  const { store, customer, setCustomer } = useStorePage();
  const accountId = useAccountId();
  const router = useRouter();
  const draft = useEnrollDraft(p.id);
  const values = enrollValues(draft, customer);
  const [errors, setErrors] = useState<EnrollFormErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [locked, setLocked] = useState(false);
  const [sent, setSent] = useState<SentEnrollment | null>(null);
  const [jump, setJump] = useState<{ field: EnrollFormField } | null>(null);
  const body = useRef<HTMLDivElement>(null);

  // abrir de novo começa limpo (limpar ao fechar piscaria o formulário na saída)
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSent(null);
      setFailure(null);
      setErrors({});
    }
  }

  // a resposta pode chegar com a folha já fechada, ou com a pessoa em outra página
  const onScreen = useRef(false);
  useEffect(() => {
    onScreen.current = open;
    return () => void (onScreen.current = false);
  }, [open]);

  // depois de desenhar: durante o envio os campos ficam desligados e não aceitam o foco
  useEffect(() => {
    const el = jump && body.current?.querySelector<HTMLElement>(`[data-field="${jump.field}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.querySelector<HTMLElement>("textarea, input")?.focus({ preventScroll: true });
  }, [jump]);

  function change(field: EnrollFormField, value: string) {
    if (field === "phone") setCustomer({ phone: value });
    else setEnrollDraft(p.id, { [field]: value });
    setFailure(null);
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  }

  function reject(message: string, fields: EnrollFormErrors, what: string) {
    const first = firstEnrollError(fields);
    setErrors(fields);
    setFailure(first ? null : message);
    if (first) setJump({ field: first });
    if (!onScreen.current) toast.error(`O pedido de ${what} não foi enviado. Abra o curso de novo: seus dados continuam lá.`);
  }

  // dois toques no mesmo instante: o segundo chega antes de a tela desligar o botão
  const busy = useRef(false);
  async function submit(q: Request) {
    if (busy.current) return;
    const found = checkEnroll(values);
    if (firstEnrollError(found)) return reject("", found, q.what);
    busy.current = true;
    setErrors({});
    setFailure(null);
    setSending(true);
    setLocked(true);
    const slow = window.setTimeout(() => {
      setLocked(false);
      if (onScreen.current) toast("A internet está lenta, mas o envio continua. Se fechar, avisamos por aqui quando chegar.");
    }, SEND_LOCK_MS);
    const send = () => q.send({ ...enrollPayload(q.target, values, enrollSendKey(q.target, values)), ...q.extra });
    let reloading = false;
    try {
      let res = await send();
      if (!res.ok && res.newKey) {
        // a chave guardada é de um envio de outra conta neste aparelho: este é outro pedido
        dropEnrollKey(q.target);
        res = await send();
      }
      if (!res.ok) {
        if (res.changed || res.full) router.refresh();
        if (q.onRefused?.(res)) return;
        const known = res.errors ?? {};
        return reject(res.message, Object.fromEntries(ENROLL_FORM_FIELDS.flatMap((k) => (known[k] ? [[k, known[k]]] : []))), q.what);
      }

      const { id, token, status, linked } = res;
      dropEnrollKey(q.target);
      setEnrollDraft(p.id, null);
      const name = values.minor ? values.guardianName.trim() : values.studentName.trim();
      if (!customer.name.trim()) setCustomer({ name });
      rememberEnrollment({ id, token, kind, storeName: store.name, courseName: p.name, brandColor: store.brandColor, tz: store.tz, linked, accountId });
      const href = enrollHref(id, token);
      const message = enrollRequestMessage({
        id,
        storeName: store.name,
        kind,
        status,
        courseName: p.name,
        classText: q.classText,
        studentName: values.studentName.trim(),
        guardianName: values.guardianName.trim(),
        slotText: q.slotText,
        origin: window.location.origin,
      });
      const done = q.done(status);
      if (onScreen.current) setSent({ href, whatsapp: whatsappLink(store.whatsapp, message), status, ...done.sent });
      else toast.success(done.toast, { href, label: "Acompanhar" });
    } catch (e) {
      // o que foi digitado está guardado na aba, e o curso abre de novo sozinho
      reloading = reloadIfNewVersion(e, onScreen.current ? "produto" : undefined, p.id);
      if (!reloading) reject(LOST, {}, q.what);
    } finally {
      window.clearTimeout(slow);
      if (!reloading) {
        busy.current = false;
        setLocked(false);
        setSending(false);
      }
    }
  }

  const onMinor = (minor: boolean) => {
    setEnrollDraft(p.id, switchMinor(draft, minor, customer));
    setFailure(null);
    setErrors({});
  };
  return { store, customer, draft, values, errors, failure, setFailure, sending, locked, sent, body, change, onMinor, submit };
}
