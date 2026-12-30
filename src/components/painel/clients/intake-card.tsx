"use client";

import { useState, useTransition } from "react";
import { ChevronDown, Copy, Link2, Loader2 } from "lucide-react";
import { applyIntake, askIntake, sawIntake, stopIntake } from "@/app/painel/pacientes/[id]/actions";
import { ActionButton } from "@/components/painel/confirm-button";
import { SURFACE } from "@/components/painel/surface";
import { WhatsAppIcon } from "@/components/site/icons";
import { Button, buttonClass } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ABOUT_FIELDS, whenText } from "@/lib/clients/forms";
import type { IntakeView } from "@/lib/clients/intake";
import { INTAKE_QUESTIONS, missingData, otherPerson } from "@/lib/clients/intake-text";
import type { ClientData, IntakeData } from "@/lib/clients/types";
import { localDayKey } from "@/lib/dates";
import { opensWhatsAppApp, whatsappAppLink } from "@/lib/order-whatsapp";
import { runAction } from "@/lib/safe-action";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { Text } from "./timeline";

const card = cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-4 p-5");

type Props = Pick<IntakeView, "link" | "fresh"> & { clientId: string; data: ClientData; today: string; tz: StoreZone };

/** O paciente preenche a própria ficha: pedir, esperar e ver o que veio. Depois do "Ok, vi", as respostas ficam numa linha recolhida */
export function IntakeCard({ fresh, ...p }: Props) {
  if (!fresh) return <AskCard {...p} />;
  const { clientId, data, today, tz } = p;
  const when = whenText(localDayKey(fresh.doneAt, tz), today);
  const a = fresh.answers;
  const apply = a?.held && (
    <ActionButton action={applyIntake.bind(null, clientId, fresh.id)} variant={fresh.seen ? "secondary" : "ink"} size="md" className="h-11">
      Usar na ficha
    </ActionButton>
  );
  const body = a ? <Answers a={a} c={data} /> : <p className="text-[14px] leading-snug text-danger-deep">As respostas não abriram. Fale com o suporte.</p>;
  if (fresh.seen)
    return (
      <>
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-1 text-[14px] text-fg-2 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">Respostas do paciente · {when}</span>
            <ChevronDown className="size-4 shrink-0 text-fg-3 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
          </summary>
          <div className={cn(card, "mt-1")}>
            {body}
            {apply}
          </div>
        </details>
        <AskCard {...p} />
      </>
    );
  const other = a && otherPerson(data, a);
  return (
    <section className={card} aria-label="Respostas do paciente">
      <div>
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">Preencheu {when}</h2>
        {a?.held && (
          <p className="mt-1 text-[14px] leading-snug text-fg-2">
            Ainda não entrou na ficha. {other ? `${other === "birth" ? "O nascimento" : "O sexo"} é outro: confira se é a mesma pessoa.` : "Confira antes de usar."}
          </p>
        )}
      </div>
      {body}
      <div className={cn("grid gap-2", apply && "grid-cols-2")}>
        {apply}
        <ActionButton action={sawIntake.bind(null, clientId, fresh.id)} variant="secondary" size="md" className="h-11">
          Ok, vi
        </ActionButton>
      </div>
    </section>
  );
}

function AskCard({ clientId, data, today, tz, link }: Omit<Props, "fresh">) {
  const [made, setMade] = useState<{ id: string; url: string; whatsapp: string } | null>(null);
  const [pending, start] = useTransition();
  const day = (d: Date) => whenText(localDayKey(d, tz), today);

  if (link) {
    // o código do link só existe na resposta do pedido: ao voltar aqui depois, só dá para cancelar
    const sent = made?.id === link.id ? made : null;
    return (
      <section className={card} aria-label="Link para preencher">
        <div className="flex items-center gap-3">
          <Link2 className="size-5 shrink-0 text-ink" aria-hidden />
          <p className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-ink">
            Link enviado
            <span className="block text-[13.5px] font-normal text-fg-2">Vale até {day(link.expiresAt)}</span>
          </p>
          <ActionButton action={stopIntake.bind(null, clientId, link.id)} variant="secondary" size="md" className="h-11 shrink-0">
            Cancelar
          </ActionButton>
        </div>
        {sent && (
          <div className="grid grid-cols-2 gap-2">
            <a href={sent.whatsapp} target="_blank" rel="noopener noreferrer" className={buttonClass("ink", "md", "h-11")}>
              <WhatsAppIcon className="size-[18px]" /> WhatsApp
            </a>
            <Button
              type="button"
              variant="secondary"
              className="h-11"
              onClick={() =>
                void navigator.clipboard.writeText(sent.url).then(
                  () => toast.success("Link copiado."),
                  () => toast.error("Não deu para copiar. Use o WhatsApp."),
                )
              }
            >
              <Copy className="size-[18px]" aria-hidden /> Copiar link
            </Button>
          </div>
        )}
      </section>
    );
  }

  if (!missingData(data)) return null;
  const ask = () =>
    start(async () => {
      const r = await runAction(() => askIntake(clientId));
      if (!r?.ok) return;
      setMade({ id: new URL(r.url).pathname.split("/")[2], url: r.url, whatsapp: r.whatsapp });
      const app = opensWhatsAppApp(navigator.userAgent) ? whatsappAppLink(r.whatsapp) : null;
      if (app) window.location.href = app;
      else window.open(r.whatsapp, "_blank", "noopener,noreferrer");
    });
  return (
    <section className={card} aria-label="Completar a ficha">
      <p className="text-[15px] font-semibold leading-snug text-ink">
        A ficha está incompleta
        <span className="block text-[13.5px] font-normal text-fg-2">O paciente preenche pelo celular dele.</span>
      </p>
      <Button type="button" variant="secondary" size="lg" disabled={pending} onClick={ask}>
        {pending ? <Loader2 className="size-[18px] animate-spin motion-reduce:animate-none" aria-hidden /> : <WhatsAppIcon className="size-[18px]" />}
        Pedir para preencher
      </Button>
    </section>
  );
}

const br = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");
const sexText = (s: "F" | "M" | null) => (s ? (s === "F" ? "Feminino" : "Masculino") : "");

/** Só o que a pessoa respondeu. O que ela mesma já tinha escrito fica na ficha, e a diferença aparece aqui */
function Answers({ a, c }: { a: IntakeData; c: ClientData }) {
  const rows = [
    { label: "Nascimento", said: br(a.birth), has: br(c.birth) },
    { label: "Sexo", said: sexText(a.sex), has: sexText(c.sex) },
    { label: "Objetivo", said: a.goal, has: c.goal },
    { label: "Responsável", said: a.guardian, has: c.guardian?.name ?? "" },
    ...INTAKE_QUESTIONS.map(({ key }) => ({ label: ABOUT_FIELDS.find((f) => f.key === key)!.label, said: a.about[key], has: c.about[key] })),
  ].filter((r) => r.said);
  return (
    <div className="grid gap-3">
      {rows.map((r) => (
        <div key={r.label}>
          <Text label={r.label} text={r.said} />
          {r.has !== r.said && (r.has || !a.held) && <p className="mt-0.5 whitespace-pre-wrap break-words text-[13px] text-fg-2">{r.has ? `Na ficha: ${r.has}` : "Não está na ficha"}</p>}
        </div>
      ))}
    </div>
  );
}
