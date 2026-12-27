import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { ActionButton } from "@/components/admin/action-form";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { liftStoreLock, setCourierStore } from "@/app/admin/motoboys/actions";
import type { CaseRow, CheckRow, ClashRow, DealRow, StoreRow } from "@/lib/courier/queries-admin";
import { date, dateTime } from "@/lib/format";
import { initials } from "@/lib/utils";
import { leftText, picturesText, sinceText, WHY_TEXT } from "./texts";
import { ContractButton } from "./contract-button";

/** Lista num cartão só, com título e quantidade: o desenho das listas do admin no celular */
export function Group({ title, count, hint, children }: { title: string; count?: number; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
      <div className="px-1">
        <h2 className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em] text-ink">
          {title}
          {count != null && <span className="rounded-full bg-sunken px-2 py-px text-[12px] font-semibold tabular-nums text-fg-2">{count}</span>}
        </h2>
        {hint && <p className="mt-0.5 text-[12.5px] text-fg-2">{hint}</p>}
      </div>
      <Card className="overflow-hidden">
        <ul className="divide-y divide-line">{children}</ul>
      </Card>
    </section>
  );
}

export const TestBadge = ({ on }: { on: boolean }) => (on ? <Badge>Teste</Badge> : null);

/** Linha que abre uma tela: a pessoa, uma frase e, à direita, o prazo */
export function OpenRow({ href, name, line, badge, side }: { href: string; name: string; line: ReactNode; badge?: ReactNode; side?: ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex min-h-[64px] items-center gap-3 px-4 py-3 transition-colors hover:bg-hover">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-[13px] font-bold text-ink">
          {initials(name)}
        </span>
        <span className="grid min-w-0 flex-1 gap-0.5 leading-tight">
          <span className="flex min-w-0 items-center gap-1.5">
            <b className="truncate text-[14.5px] font-semibold text-ink">{name}</b>
            {badge}
          </span>
          <small className="text-[12.5px] leading-snug text-fg-2">{line}</small>
        </span>
        {side}
        <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden />
      </Link>
    </li>
  );
}

const ofTarget = { COURIER: "Motoboy", STORE: "Loja", JOB: "Vaga" };

/** Caso: quem, o motivo, com quem, e o prazo que está correndo */
export function CaseItem({ c, now, closed }: { c: CaseRow; now: Date; closed?: boolean }) {
  const pause = c.pausedUntil && leftText(c.pausedUntil, now);
  const due = c.defenseDue && leftText(c.defenseDue, now);
  return (
    <OpenRow
      href={`/admin/motoboys/caso/${c.id}`}
      name={c.who ?? "Conta que saiu"}
      badge={<TestBadge on={c.isTest} />}
      line={
        <>
          <span className="block font-medium text-ink">{c.reason}</span>
          {ofTarget[c.target]}
          {c.other ? ` · com ${c.other}` : ""} · {sinceText(c.openedAt, now)}
          {closed && " · encerrado"}
          {!closed && (pause || (due && !c.defended)) && (
            <span className="mt-0.5 block font-medium text-danger-deep">{[pause && `Pausa: ${pause}`, !c.defended && due && `${pause ? "defesa" : "Defesa"}: ${due}`].filter(Boolean).join(" · ")}</span>
          )}
          {!closed && c.defended && <span className="mt-0.5 block font-medium text-mint-deep">Já contou o lado {c.target === "COURIER" ? "dele" : "dela"}</span>}
        </>
      }
    />
  );
}

export function CheckItem({ r, now }: { r: CheckRow; now: Date }) {
  const pictures = picturesText(r.goneAt, now);
  const hurry = r.goneAt !== null && new Date(r.goneAt).getTime() - now.getTime() < 2 * 86_400_000;
  return (
    <OpenRow
      href={`/admin/motoboys/${r.profileId}`}
      name={r.name}
      badge={<TestBadge on={r.isTest} />}
      line={
        <>
          {r.city} · enviou {sinceText(r.sentAt, now)}
          {r.member && <span className="block">Já está na rede: mandou uma mudança</span>}
          {r.why && <span className="block font-medium text-ink">{WHY_TEXT[r.why]}</span>}
          {pictures && <span className={hurry ? "block font-medium text-danger-deep" : "block"}>{pictures}</span>}
        </>
      }
    />
  );
}

const SHOWN = 4;
/** Os mais novos à vista; o resto abre num toque */
export function Deals({ list, title = "Contratos", bare }: { list: DealRow[]; title?: string; bare?: boolean }) {
  if (!list.length) return null;
  const item = (d: DealRow) => <DealItem key={d.id} d={d} bare={bare} />;
  return (
    <Group title={title} count={list.length} hint={list.some((d) => d.canOpen) ? undefined : "O texto só abre com um caso aberto entre os dois."}>
      {list.slice(0, SHOWN).map(item)}
      {list.length > SHOWN && (
        <li>
          <details>
            <summary className="flex min-h-12 cursor-pointer list-none items-center px-4 text-[13.5px] font-semibold text-coral [&::-webkit-details-marker]:hidden">Ver mais {list.length - SHOWN}</summary>
            <ul className="divide-y divide-line border-t border-line">{list.slice(SHOWN).map(item)}</ul>
          </details>
        </li>
      )}
    </Group>
  );
}

/** Loja: pedindo entrada, liberada ou travada por falta de pagamento */
export function StoreItem({ s, now }: { s: StoreRow; now: Date }) {
  return (
    <li className="grid gap-3 px-4 py-3.5 sm:flex sm:items-center sm:justify-between">
      <div className="grid min-w-0 gap-0.5 leading-tight">
        <span className="flex min-w-0 items-center gap-1.5">
          <Link href={`/admin/lojas/${s.storeId}`} className="-my-2 truncate py-2.5 text-[14.5px] font-semibold text-ink hover:underline">
            {s.name}
          </Link>
          <TestBadge on={s.isTest} />
          {s.pauseReason && <Badge tone="danger">Pausada</Badge>}
        </span>
        <small className="text-[12.5px] leading-snug text-fg-2">
          {s.city} · assina: {s.signerName || "não disse"} · {s.allowedAt ? `liberada em ${date(s.allowedAt)}` : `pediu ${sinceText(s.askedAt, now)}`}
          {s.lock && <span className="mt-0.5 block font-medium text-danger-deep">A loja lê: “{s.lock}”</span>}
          {s.pauseReason && (
            <span className="mt-0.5 block">
              {s.pauseReason}
              {s.pausedUntil ? ` · até ${dateTime(s.pausedUntil)}` : ""}
            </span>
          )}
        </small>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {s.lock && (
          <ActionButton action={liftStoreLock} fields={{ id: s.storeId }} variant="primary" size="md" confirm="As queixas até agora deixam de contar. Liberar?" confirmLabel="Liberar" confirmVariant="primary">
            Liberar para contratar
          </ActionButton>
        )}
        {!s.allowedAt ? (
          <ActionButton action={setCourierStore} fields={{ id: s.storeId, on: true }} variant="primary" size="md">
            Liberar loja
          </ActionButton>
        ) : (
          !s.lock && (
            <ActionButton action={setCourierStore} fields={{ id: s.storeId, on: false }} variant="secondary" size="md" confirm="Ela não faz contrato novo. Os fechados seguem até o fim." confirmLabel="Tirar">
              Tirar da rede
            </ActionButton>
          )
        )}
      </div>
    </li>
  );
}

/** CPF que já está em outro cadastro, ou bloqueado. A pessoa só leu "Fale com a gente" */
export function ClashItem({ c, now }: { c: ClashRow; now: Date }) {
  return (
    <li className="grid gap-1.5 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <Link href={`/admin/motoboys/${c.profileId}`} className="-my-2 truncate py-2.5 text-[14.5px] font-semibold text-ink hover:underline">
          {c.name}
        </Link>
        <Badge tone={c.banned ? "danger" : "amber"}>{c.banned ? "CPF bloqueado" : "CPF repetido"}</Badge>
      </div>
      <p className="text-[12.5px] leading-snug text-fg-2">
        Tentou {sinceText(c.at, now)}.{c.banReason && ` Motivo do bloqueio: ${c.banReason}.`}
        {c.otherProfileId && (
          <>
            {" "}
            O CPF está em{" "}
            <Link href={`/admin/motoboys/${c.otherProfileId}`} className="font-semibold text-coral hover:underline">
              {c.otherName}
            </Link>
            .
          </>
        )}
      </p>
    </li>
  );
}

const DEAL_LABEL: Record<string, string> = { ACCEPTED: "Fechado", DONE: "Concluído", CANCELLED: "Desmarcado" };

/** `bare`: a tela já diz de quem é */
export function DealItem({ d, bare }: { d: DealRow; bare?: boolean }) {
  return (
    <li className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-2.5">
      <div className="grid min-w-0 gap-0.5 leading-tight">
        <b className="truncate text-[14px] font-semibold text-ink">
          Nº {d.number}
          {!bare && ` · ${d.store}`}
        </b>
        <small className="text-[12.5px] text-fg-2">
          {DEAL_LABEL[d.status] ?? "Fechado"} · {date(d.at)} · {d.days} {d.days === 1 ? "dia" : "dias"}
        </small>
      </div>
      {d.canOpen && <ContractButton dealId={d.id} />}
    </li>
  );
}
