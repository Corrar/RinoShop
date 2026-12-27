import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft, Bot, ChevronDown, Clock3 } from "lucide-react";
import { CheckSheet } from "@/components/admin/courier/check-sheet";
import { CorrectButton } from "@/components/admin/courier/correct-form";
import { CaseItem, Deals, Group, TestBadge } from "@/components/admin/courier/rows";
import { ShowCpf } from "@/components/admin/courier/show-cpf";
import { agentRead, courierRecordText, eventText, nameDiffers, picturesText, sinceText, VIEW_TONE, whyText, WHY_TEXT } from "@/components/admin/courier/texts";
import { UndoButton } from "@/components/admin/courier/undo-form";
import { BackLink } from "@/components/ui/back-link";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Card, CardBody } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth";
import { neededRows } from "@/lib/courier/check";
import { adminCourier, type AdminCourier } from "@/lib/courier/queries-admin";
import { dayText, ITEM_LABEL, itemState, STATE_LABEL } from "@/lib/courier/rules";
import type { ItemKey, ItemState } from "@/lib/courier/types";
import { closedCases } from "@/lib/queries/admin";
import { dateTime, phone } from "@/lib/format";
import { cn, initials, whatsappLink } from "@/lib/utils";

export const metadata: Metadata = { title: "Motoboy" };

const STATE_TONE: Record<ItemState, BadgeTone> = { CHECKED: "mint", DECLARED: "amber", NO: "neutral", UNKNOWN: "neutral" };
const SUMMARY = "flex min-h-[56px] cursor-pointer list-none items-center justify-between px-4 text-[16px] font-semibold text-ink sm:px-5 [&::-webkit-details-marker]:hidden";
const tel = (digits: string) => phone(digits) ?? "";
const day = (key: string) => (key ? dayText(key) : "");

export default async function CourierPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const now = new Date();
  const c = await adminCourier(id, now);
  if (!c) notFound();
  const closed = await closedCases(c.cases.map((x) => x.id));
  const pictures = c.sentAt ? picturesText(c.goneAt, now) : "";
  const photo = c.files.some((f) => f.kind === "PHOTO");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <BackLink href="/admin/motoboys" className="press -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 text-[13px] font-medium text-fg-2 hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Motoboys
      </BackLink>
      <header className="flex items-center gap-3.5">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/motoboy/${c.id}/arquivo/PHOTO`} alt="" className="size-16 shrink-0 rounded-full bg-sunken object-cover sm:size-20" />
        ) : (
          <span aria-hidden className="grid size-16 shrink-0 place-items-center rounded-full bg-sunken text-[18px] font-bold text-ink sm:size-20">
            {initials(c.publicName || c.name || "?")}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-ink [overflow-wrap:anywhere] sm:text-[28px]">{c.publicName || c.name || "Sem nome"}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Badge tone={VIEW_TONE[c.key] ?? "neutral"}>{c.title}</Badge>
            {c.sentAt && c.member && <Badge tone="amber">Mandou uma mudança</Badge>}
            <TestBadge on={c.isTest} />
            <span className="text-[13px] text-fg-2">{c.city}</span>
          </div>
        </div>
      </header>

      {c.sentAt && (
        <p className="-mt-1 flex items-center gap-2 text-[13px] text-fg-2">
          <Clock3 className="size-4 shrink-0" aria-hidden />
          Enviou {sinceText(c.sentAt, now)}.{pictures && ` ${pictures}.`}
        </p>
      )}
      {!c.sentAt && c.key !== "APPROVED" && c.text && <p className="-mt-1 text-[13.5px] leading-snug text-fg-2">Ele lê: “{c.text}”</p>}

      {nameDiffers(c.publicName, c.name) && <p className="-mt-1 text-[13.5px] leading-snug text-fg-2">Nome nas lojas diferente do da CNH: {c.name}. Pode ser apelido ou nome social.</p>}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          {c.turn && <WithWhom c={c} />}
          {c.sentAt && <CheckSheet key={c.sentAt} c={checkData(c, c.sentAt)} />}
          {/* mandar uma mudança não tira do dono o caminho de desfazer */}
          {c.sentAt && c.canUndo && <Agent c={c} />}
          {c.cases.length > 0 && (
            <Group title="Casos" count={c.cases.length}>
              {c.cases.map((x) => <CaseItem key={x.id} c={x} now={now} closed={closed.has(x.id)} />)}
            </Group>
          )}
          <Deals list={c.deals} />
          {!c.sentAt && !c.cases.length && !c.deals.length && <Items c={c} />}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          {!c.sentAt && <Agent c={c} />}
          <Person c={c} />
          {/* primeiro envio: ainda não há nada conferido para mostrar */}
          {(c.member || !c.sentAt) && (c.sentAt || c.cases.length > 0 || c.deals.length > 0) && <Items c={c} />}
          <History c={c} />
        </div>
      </div>
    </div>
  );
}

/** Com quem está a conferência e, se é com uma pessoa, por que o agente não decidiu e o que ele chegou a ler */
function WithWhom({ c }: { c: AdminCourier }) {
  if (c.turn!.by === "AGENT")
    return (
      <Card className="p-4">
        <p className="flex items-start gap-2.5 text-[13.5px] leading-snug text-fg-2">
          <Bot className="mt-px size-[18px] shrink-0 text-ink" aria-hidden />
          <span><b className="font-semibold text-ink">Está com o agente.</b> Costuma levar poucos minutos. Se quiser, confira você mesmo: vale a primeira decisão.</span>
        </p>
      </Card>
    );
  const said = c.events.find((e) => e.kind === "AUTO_PERSON" && (e.data as { sent?: string } | null)?.sent === c.sentAt);
  const why = said ? whyText(said.data) : c.turn!.why ? `${WHY_TEXT[c.turn!.why]}.` : c.isTest ? "Conta de teste: o agente não lê." : "";
  if (!why) return null;
  return (
    <Card className="grid gap-2.5 p-4">
      <p className="flex items-start gap-2.5 text-[13.5px] leading-snug text-ink">
        <Bot className="mt-px size-[18px] shrink-0" aria-hidden />
        <span className="min-w-0 [overflow-wrap:anywhere]"><b className="font-semibold">Por que veio para você:</b> {why}</span>
      </p>
      <ReadList data={said?.data} />
    </Card>
  );
}

function ReadList({ data }: { data: unknown }) {
  const r = agentRead(data);
  if (!r) return null;
  const rows = [["Bateu", r.ok, "text-mint-deep"], ["Não bateu", r.bad, "text-danger-deep"], ["Não deu para ler", r.unseen, "text-fg-2"]].filter(([, text]) => text);
  if (!rows.length && !r.note) return null;
  return (
    <dl className="grid gap-1.5 border-t border-line pt-2.5 text-[13px] leading-snug">
      {rows.map(([label, text, tone]) => (
        <div key={label} className="flex gap-3">
          <dt className={cn("w-[104px] shrink-0 font-semibold", tone)}>{label}</dt>
          <dd className="min-w-0 text-ink first-letter:uppercase">{text}</dd>
        </div>
      ))}
      {r.note && <div className="text-fg-2"><dt className="sr-only">Atenção</dt><dd>{r.note}</dd></div>}
    </dl>
  );
}

/** A última decisão do agente sobre esta pessoa, com o caminho para desfazer */
function Agent({ c }: { c: AdminCourier }) {
  const last = c.events.find((e) => ["CHECK", "REJECTED", "CHECK_UNDONE"].includes(e.kind));
  const mine = (last?.data as { origin?: string } | null)?.origin === "AGENT" ? last! : null;
  if (!mine && !c.canUndo) return null;
  const t = mine && eventText(mine);
  return (
    <Card>
      <CardBody className="grid grid-cols-[minmax(0,1fr)] gap-3 !p-4 sm:!p-5">
        <div>
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
            <Bot className="size-[18px]" aria-hidden /> {t ? `Agente: ${t.title.toLowerCase()}` : "Entrou pelo agente"}
          </h2>
          {mine && <p className="mt-0.5 text-[12.5px] text-fg-2">{dateTime(mine.at)}</p>}
          {t?.detail && t.detail !== c.text && <p className="mt-1.5 text-[13.5px] leading-snug text-ink">Ele lê: “{t.detail}”</p>}
        </div>
        <ReadList data={mine?.data} />
        {c.canUndo && <UndoButton profileId={c.id} />}
      </CardBody>
    </Card>
  );
}

/** Só o que a ficha mostra: nada do cadastro passa inteiro para o navegador */
function checkData(c: AdminCourier, seen: string) {
  const kinds = c.files.map((f) => f.kind);
  return {
    id: c.id, seen, member: c.member, name: c.name, birth: day(c.birth), hasCpf: c.hasCpf, phone: tel(c.phone), phoneHref: whatsappLink(c.phone), phoneCode: c.phoneCode,
    // numa CNH nova, a validade antiga não serve de sugestão
    cnhExpires: c.member ? "" : c.cnhExpires,
    bike: c.bike,
    // a foto que já está no ar só serve para comparar
    files: c.files.map((f) => ({ kind: f.kind, pdf: f.type === "application/pdf", readable: f.readable })),
    need: neededRows(c, kinds), plateChanged: c.bike !== null && itemState(c.items, "plate") === "DECLARED", missing: c.missing,
  };
}

const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-h-11 items-center justify-between gap-4 py-1.5">
    <dt className="shrink-0 text-[13px] text-fg-2">{label}</dt>
    <dd className="min-w-0 text-right text-[13.5px] font-medium text-ink [overflow-wrap:anywhere]">{children}</dd>
  </div>
);

function Person({ c }: { c: AdminCourier }) {
  const wa = whatsappLink(c.phone);
  return (
    <Card>
      {/* com a ficha aberta, os dados ficam guardados: os que importam já estão em cada passo */}
      <details open={!c.sentAt} className="group">
        <summary className={SUMMARY}>
          Dados <ChevronDown className="size-5 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <dl className="divide-y divide-line border-t border-line px-4 sm:px-5">
          <Line label="Nome">{c.name || "—"}</Line>
          {c.hasCpf && <Line label="CPF"><ShowCpf profileId={c.id} /></Line>}
          {c.birth && <Line label="Nascimento">{day(c.birth)}</Line>}
          <Line label="WhatsApp">
            {wa ? (
              <a href={wa} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-coral hover:underline">
                {tel(c.phone)}
              </a>
            ) : (
              "—"
            )}
          </Line>
          <Line label="E-mail">{c.email}</Line>
          <Line label="Trabalha em">{[c.city, ...c.alsoCities].join(", ")}</Line>
          {c.cnhExpires && <Line label="CNH até">{day(c.cnhExpires)}</Line>}
          {c.meiCnpj && <Line label="CNPJ do MEI">{c.meiCnpj}</Line>}
          <Line label="Moto">{c.bike ? [c.bike.model, c.bike.color, c.bike.year, c.bike.plate].filter(Boolean).join(", ") : "Não tem"}</Line>
          <Line label="Bag">{c.hasBag ? "Tem" : "Não tem"}</Line>
          {c.invitedBy && <Line label="Convite de">{c.invitedBy}</Line>}
          <Line label="Na rede">{courierRecordText(c.record)}</Line>
        </dl>
        {(c.status === "APPROVED" || c.status === "PAUSED") && (
          <div className="px-4 pb-4 pt-1 sm:px-5">
            <CorrectButton profileId={c.id} name={c.name} publicName={c.publicName} />
          </div>
        )}
      </details>
    </Card>
  );
}

function Items({ c }: { c: AdminCourier }) {
  const keys = (Object.keys(ITEM_LABEL) as ItemKey[]).filter((k) => c.bike || (k !== "plate" && k !== "inspection" && k !== "redPlate"));
  return (
    <Card>
      <CardBody className="grid grid-cols-[minmax(0,1fr)] gap-2 !p-4 sm:!p-5">
        <h2 className="text-[16px] font-semibold text-ink">O que já foi conferido</h2>
        <ul className="divide-y divide-line">
          {keys.map((k) => {
            const s = itemState(c.items, k);
            return (
              <li key={k} className="flex min-h-10 items-center justify-between gap-3 text-[13.5px] text-ink">
                {ITEM_LABEL[k][0].toUpperCase() + ITEM_LABEL[k].slice(1)}
                <Badge tone={STATE_TONE[s]}>{STATE_LABEL[s]}</Badge>
              </li>
            );
          })}
        </ul>
        {c.missing && <p className="text-[12.5px] leading-snug text-fg-2">A loja lê “{c.missing}” antes de contratar. Isso não impede ninguém.</p>}
      </CardBody>
    </Card>
  );
}

function History({ c }: { c: AdminCourier }) {
  if (!c.events.length) return null;
  return (
    <Card>
      <details className="group">
        <summary className={SUMMARY}>
          Histórico
          <ChevronDown className="size-5 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <ol className="divide-y divide-line border-t border-line px-4 sm:px-5">
          {c.events.map((e, i) => {
            const t = eventText(e);
            return (
              <li key={i} className="grid gap-0.5 py-2.5 leading-snug">
                <b className="text-[13.5px] font-semibold text-ink">{t.title}</b>
                {t.detail && <span className="text-[13px] text-fg-2">{t.detail}</span>}
                <small className="text-[12px] text-fg-3">
                  {dateTime(e.at)}
                  {e.by ? ` · ${e.by}` : (e.data as { origin?: string } | null)?.origin === "AGENT" || e.kind.startsWith("AUTO_") ? " · Agente" : ""}
                </small>
              </li>
            );
          })}
        </ol>
      </details>
    </Card>
  );
}
