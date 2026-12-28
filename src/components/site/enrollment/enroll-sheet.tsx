"use client";

import { useId, useState } from "react";
import { sendEnrollment } from "@/app/(site)/loja/[slug]/course-actions";
import { useStorePage } from "@/components/site/cart/cart-context";
import { courseFees, courseMonthly, flexText, isFull } from "@/components/site/store/course-text";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";
import type { MenuProduct } from "@/components/site/store/types";
import { track } from "@/components/site/track";
import { offerSeen } from "@/lib/enrollment";
import { EnrollFieldsForm } from "./enroll-fields";
import { enrollClosedText } from "./enroll-form";
import { EnrollSent } from "./enroll-sent";
import { useEnrollSend } from "./use-enroll-send";

/** Folha "Fazer matrícula" de um curso. A aula experimental tem a dela (trial-sheet.tsx) */
export function EnrollSheet({
  product: p,
  classId,
  open,
  onClose,
  onLeave,
}: {
  product: MenuProduct;
  /** null = curso de horário flexível */
  classId: string | null;
  open: boolean;
  onClose: () => void;
  /** tocou em Acompanhar: fecha também a tela do curso, que está embaixo */
  onLeave: () => void;
}) {
  const { productsById } = useStorePage();
  const titleId = useId();
  const { body, ...f } = useEnrollSend({ kind: "ENROLL", product: p, open });
  /** turma que encheu com a folha aberta */
  const [filled, setFilled] = useState<string | null>(null);
  const { store, sent } = f;

  // a página se atualiza sozinha: as vagas são as de agora
  const live = productsById.get(p.id) ?? p;
  const offer = live.course;
  if (!offer) return null;
  const klass = offer.classes.find((k) => k.id === classId) ?? null;
  const classText = klass ? `${klass.name} · ${klass.when}` : "";
  const waitlist = classId !== null && (filled === classId || isFull(klass));

  const submit = () =>
    f.submit({
      target: { storeId: store.id, productId: p.id, classId, waitlist },
      send: sendEnrollment,
      extra: { seen: offerSeen(live.price, offer.course, klass) },
      classText,
      slotText: "",
      what: "matrícula",
      done: (status) => ({ toast: status === "WAITLIST" ? `Você está na lista de espera de ${p.name}.` : `Pedido de matrícula enviado para ${store.name}.` }),
      onRefused: (r) => {
        if (r.full) setFilled(classId);
      },
    });

  return (
    <Sheet open={open} onClose={onClose} labelledBy={titleId} busy={f.locked}>
      <SheetHeader title={sent ? "Pedido enviado!" : waitlist ? "Lista de espera" : "Fazer matrícula"} titleId={titleId} eyebrow={store.name} onClose={onClose} busy={f.locked} />
      <div ref={body} className="flex min-h-0 flex-1 flex-col">
        {sent ? (
          <EnrollSent sent={sent} storeName={store.name} onNavigate={onLeave} onWhatsApp={() => track({ storeId: store.id, type: "WHATSAPP_CLICK", source: store.source, refId: "enroll" })} />
        ) : (
          <EnrollFieldsForm
            values={f.values}
            errors={f.errors}
            failure={f.failure}
            summary={{ course: p.name, detail: classText || (flexText(offer.course) ?? ""), price: courseMonthly(live.price), fees: courseFees(offer.course) }}
            waitlist={waitlist}
            closedText={enrollClosedText(store)}
            sending={f.sending}
            onChange={f.change}
            onMinor={f.onMinor}
            onSubmit={() => void submit()}
          />
        )}
      </div>
    </Sheet>
  );
}
