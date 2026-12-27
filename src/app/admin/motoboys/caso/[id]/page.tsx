import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft, ChevronRight, MessageCircle } from "lucide-react";
import { CaseDecision, type CaseChoice } from "@/components/admin/courier/case-decision";
import { CaseItem, Deals, Group, TestBadge } from "@/components/admin/courier/rows";
import { courierRecordText, leftText, sinceText, storeRecordText, VIEW_TONE } from "@/components/admin/courier/texts";
import { BackLink } from "@/components/ui/back-link";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth";
import { adminCase, type AdminCase } from "@/lib/courier/queries-admin";
import { dateTime, money } from "@/lib/format";
import { closedCases } from "@/lib/queries/admin";
import { whatsappLink } from "@/lib/utils";

export const metadata: Metadata = { title: "Caso" };

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const now = new Date();
  const c = await adminCase(id, now);
  if (!c) notFound();
  const closed = await closedCases(c.others.map((o) => o.id));
  const his = c.target === "COURIER" ? "dele" : "dela";
  const due = c.defenseDue ? leftText(c.defenseDue, now) : "";
  const pause = c.pausedUntil ? leftText(c.pausedUntil, now) : "";
  // relato sobre a loja vem do motoboy, e o contrário; pedido de nova análise vem da própria pessoa
  const told = c.openedBy === "STORE" ? (c.store?.name ?? "A loja") : c.openedBy === "COURIER" ? (c.courier?.name ?? "O motoboy") : "O app";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <BackLink href="/admin/motoboys" className="press -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 text-[13px] font-medium text-fg-2 hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Motoboys
      </BackLink>
      <header>
        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[28px]">{c.reason}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {c.closed ? <Badge tone="mint">Encerrado</Badge> : c.urgent && <Badge tone="danger">Urgente</Badge>}
          {!c.closed && pause && <Badge tone="amber">Pausa: {pause}</Badge>}
          <TestBadge on={c.isTest} />
          <span className="text-[13px] text-fg-2">
            {c.who ?? "Conta que saiu"} · {sinceText(c.openedAt, now)}
          </span>
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          <Card className="divide-y divide-line px-4 sm:px-5">
            <Speech who={told} when={dateTime(c.openedAt)} text={c.details} empty={c.appeal ? "Não escreveu nada novo." : "Não escreveu detalhes."} />
            {!c.appeal && (
              <Speech
                who={c.who ?? "Conta que saiu"}
                text={c.defense}
                empty={c.closed ? `Não contou o lado ${his}.` : due ? `Ainda não contou o lado ${his}. Faltam ${due}.` : c.defenseDue ? "O prazo passou sem resposta." : `O Vitraa ainda não pediu o lado ${his}.`}
              />
            )}
            {c.closed && <Speech who="Vitraa" when={c.closedAt ? dateTime(c.closedAt) : ""} text={c.resolution} empty="Sem texto." />}
          </Card>
          {!c.closed && <CaseDecision caseId={c.id} profileId={c.courier?.id ?? null} choices={choicesFor(c, due)} />}
          {c.day && <Day d={c.day} />}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          <section className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
            <h2 className="px-1 text-[17px] font-semibold tracking-[-0.01em] text-ink">{c.appeal ? "Quem pediu" : "Os dois lados"}</h2>
            <Card className="divide-y divide-line px-4">
              {c.courier && (
                <Side
                  href={`/admin/motoboys/${c.courier.id}`} name={c.courier.name} role="Motoboy" badge={<Badge tone={VIEW_TONE[c.courier.key] ?? "neutral"}>{c.courier.title}</Badge>}
                  line={courierRecordText(c.courier.record)} wa={whatsappLink(c.courier.phone)}
                />
              )}
              {c.store && (
                <Side
                  href={`/admin/lojas/${c.store.id}`} name={c.store.name} role="Loja" badge={c.store.paused ? <Badge tone="danger">Pausada</Badge> : !c.store.allowed ? <Badge>Fora da rede</Badge> : null}
                  line={storeRecordText(c.store.record)} wa={whatsappLink(c.store.whatsapp)}
                />
              )}
              {!c.courier && !c.store && <p className="py-4 text-[13.5px] text-fg-2">As duas contas saíram do Vitraa.</p>}
            </Card>
          </section>
          <Deals list={c.deals} bare={Boolean(c.courier && c.store)} title={c.courier && c.store ? "Contratos entre os dois" : "Contratos"} />
          {c.others.length > 0 && (
            <Group title="Outros casos" count={c.others.length}>
              {c.others.map((o) => <CaseItem key={o.id} c={o} now={now} closed={closed.has(o.id)} />)}
            </Group>
          )}
        </div>
      </div>
    </div>
  );
}

function choicesFor(c: AdminCase, due: string): CaseChoice[] {
  const store = c.target !== "COURIER";
  const [who, his] = store ? ["ela", "dela"] : ["ele", "dele"];
  if (c.appeal) {
    const back: CaseChoice[] = store
      ? c.store?.paused ? [{ key: "RESTORE", title: "Devolver à rede", text: "A loja volta a contratar.", button: "Devolver à rede" }] : []
      : c.courier?.key === "REMOVED" ? [{ key: "RESTORE", title: "Devolver à rede", text: "Ele volta a receber convites.", button: "Devolver à rede" }]
      : c.courier?.key === "REJECTED" ? [{ key: "REOPEN", title: "Reabrir o cadastro", text: "Ele manda de novo o que você pedir, e você confere.", button: "Reabrir o cadastro" }] : [];
    return [...back, { key: "CLOSE", title: "Manter a decisão", text: "Nada muda. O pedido é encerrado.", button: "Encerrar pedido" }];
  }
  return [
    { key: "CLOSE", title: "Encerrar", text: c.pausedUntil ? "Segue na rede, e a pausa acaba agora." : "Segue na rede.", button: "Encerrar caso" },
    c.canRemove
      ? { key: "REMOVE", title: "Tirar da rede", text: store ? "Não contrata mais. Os dias combinados são desmarcados." : "Os dias combinados são desmarcados.", button: "Tirar da rede", danger: true }
      : { key: "ASK", title: due ? "Manter a pausa" : `Pausar e ouvir ${store ? "a loja" : "o motoboy"}`, text: due ? `Faltam ${due} para ${who} contar o lado ${his}. Depois dá para tirar da rede.` : `${store ? "Ela" : "Ele"} tem 5 dias para contar o lado ${his}. Depois dá para tirar da rede.`, button: due ? "Manter a pausa" : "Pausar e ouvir" },
  ];
}

function Speech({ who, when, text, empty }: { who: string; when?: string; text: string; empty: string }) {
  return (
    <section className="grid gap-1 py-3.5">
      <h2 className="flex items-baseline justify-between gap-3 text-[13px] font-semibold text-ink">
        <span className="min-w-0 truncate">{who}</span>
        {when && <small className="shrink-0 text-[12px] font-normal text-fg-3">{when}</small>}
      </h2>
      <p className={text ? "whitespace-pre-line text-[14.5px] leading-relaxed text-ink [overflow-wrap:anywhere]" : "text-[13.5px] text-fg-2"}>{text || empty}</p>
    </section>
  );
}

function Side({ href, name, role, badge, line, wa }: { href: string; name: string; role: string; badge: ReactNode; line: string; wa: string | null }) {
  return (
    <div className="flex items-center gap-2 py-3">
      <Link href={href} className="group grid min-h-11 min-w-0 flex-1 content-center gap-0.5 leading-tight">
        <span className="flex min-w-0 items-center gap-1.5">
          <b className="truncate text-[14.5px] font-semibold text-ink group-hover:underline">{name}</b>
          {badge}
          <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden />
        </span>
        <small className="text-[12.5px] leading-snug text-fg-2">
          {role} · {line}
        </small>
      </Link>
      {wa && (
        <a href={wa} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${name}`} className={buttonClass("secondary", "icon", "!size-11 shrink-0")}>
          <MessageCircle className="size-[18px]" aria-hidden />
        </a>
      )}
    </div>
  );
}

/** O que o app registrou no dia do caso, em ordem */
function Day({ d }: { d: NonNullable<AdminCase["day"]> }) {
  const side = { STORE: "pela loja", COURIER: "pelo motoboy" };
  // no mesmo dia, só a hora do fim
  const [startDay, endAll] = [dateTime(d.startsAt).split(", ")[0], dateTime(d.endsAt)];
  const facts: [string, string | null][] = [
    ["Combinado", `${dateTime(d.startsAt)} até ${endAll.replace(`${startDay}, `, "")}`],
    ["Chegou", d.arrivedAt && dateTime(d.arrivedAt)],
    ["Conferido na porta", d.doorOkAt && dateTime(d.doorOkAt)],
    ["Terminou", d.endedAt && dateTime(d.endedAt)],
    ["Loja disse que não veio", d.noShowAt && dateTime(d.noShowAt)],
    ["Resposta do motoboy", d.noShowReply],
    ["Valor do dia", d.totalCents === null ? null : money(d.totalCents)],
    ["Loja disse que pagou", d.paidAt && dateTime(d.paidAt)],
    ["Motoboy recebeu", d.receivedAt && dateTime(d.receivedAt)],
    ["Motoboy disse que não recebeu", d.unpaidAt && dateTime(d.unpaidAt)],
    ["Resposta da loja", d.unpaidReply],
    ["Desmarcado", d.cancelledAt && `${dateTime(d.cancelledAt)}${d.cancelledBy ? `, ${side[d.cancelledBy]}` : ""}`],
    ["Motivo", d.cancelledAt ? d.cancelReason : null],
  ];
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
      <h2 className="px-1 text-[17px] font-semibold tracking-[-0.01em] text-ink">O dia, contrato nº {d.number}</h2>
      <Card className="px-4 sm:px-5">
        <dl className="divide-y divide-line">
          {facts.map(
            ([label, value]) =>
              value && (
                <div key={label} className="flex min-h-11 items-center justify-between gap-4 py-2">
                  <dt className="shrink-0 text-[13px] text-fg-2">{label}</dt>
                  <dd className="min-w-0 text-right text-[13.5px] font-medium text-ink [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ),
          )}
        </dl>
      </Card>
    </section>
  );
}
