import type { Metadata } from "next";
import Link from "next/link";
import type { CourierStatus } from "@prisma/client";
import { Bike, Bot, ChevronRight, Search, Smartphone, Store } from "lucide-react";
import { Kpi, Pager, Meter, qs, sp } from "@/components/admin/bits";
import { QueueLive } from "@/components/admin/courier/live";
import { CaseItem, CheckItem, ClashItem, Group, OpenRow, StoreItem } from "@/components/admin/courier/rows";
import { VIEW_TONE } from "@/components/admin/courier/texts";
import { ChipLinks, UnderlineTabs } from "@/components/painel/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { requireAdmin } from "@/lib/auth";
import { adminNumbers, adminPeople, adminQueue, adminStores, networkSettings, type AdminNumbers } from "@/lib/courier/queries-admin";
import { dayText } from "@/lib/courier/rules";
import { localDayKey } from "@/lib/dates";
import { number, percent } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Motoboys" };

const MODE = { OFF: ["Rede desligada", "neutral"], SIGNUP: ["Só cadastro", "amber"], ON: ["Rede ligada", "mint"] } as const;
const TABS = [["", "Fila"], ["todos", "Todos"], ["lojas", "Lojas"], ["numeros", "Números"]] as const;
const STATUS: { key: CourierStatus | ""; label: string }[] = [
  { key: "", label: "Todos" }, { key: "APPROVED", label: "Na rede" }, { key: "PENDING", label: "Em conferência" }, { key: "FIX", label: "Falta corrigir" }, { key: "PAUSED", label: "Pausados" },
  { key: "REJECTED", label: "Não aprovados" }, { key: "REMOVED", label: "Fora da rede" }, { key: "DRAFT", label: "Rascunhos" },
];

export default async function CouriersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const params = await searchParams;
  const tab = TABS.find(([k]) => k === sp(params.aba))?.[0] ?? "";
  const now = new Date();
  const [net, queue] = await Promise.all([networkSettings(), adminQueue(now)]);
  const waiting = Object.values(queue).reduce<number>((n, list) => n + (Array.isArray(list) ? list.length : 0), 0);
  const [mode, tone] = MODE[net.mode];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <PageHeader
        eyebrow="Operação"
        emoji="🛵"
        title="Motoboys"
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/motoboy/exemplo/entregas" className="press inline-flex h-11 items-center gap-2 rounded-full bg-card px-4 text-[13px] font-semibold text-ink shadow-float">
              <Smartphone className="size-4" aria-hidden /> Ver o app do motoboy
            </Link>
            <Link href="/admin/configuracoes#motoboys" className="press inline-flex h-11 items-center gap-2 rounded-full bg-card px-4 text-[13px] font-semibold text-ink shadow-float">
              <Badge tone={tone}>{mode}</Badge>
              {net.signupPaused && net.mode !== "OFF" ? "Cadastros pausados" : "Ajustar"}
              <ChevronRight className="size-4 text-fg-3" aria-hidden />
            </Link>
          </div>
        }
      />
      <UnderlineTabs items={TABS.map(([key, label]) => ({ label, href: `/admin/motoboys${qs({ aba: key })}`, active: key === tab, count: key === "" ? waiting : undefined }))} />
      {tab === "" && <Queue q={queue} now={now} empty={waiting === 0} />}
      {tab === "todos" && <People q={sp(params.q) ?? ""} status={sp(params.situacao) ?? ""} page={Number(sp(params.pagina)) || 1} now={now} />}
      {tab === "lojas" && <Stores now={now} />}
      {tab === "numeros" && <Numbers now={now} test={sp(params.teste) === "1"} />}
    </div>
  );
}

function Queue({ q, now, empty }: { q: Awaited<ReturnType<typeof adminQueue>>; now: Date; empty: boolean }) {
  return (
    <>
      <QueueLive />
      {empty && <EmptyState icon={<Bike />} title="Nada esperando você" description="Aqui só aparece o que precisa de uma pessoa: cadastro que o agente não decidiu, relato e loja com pendência." />}
      {q.withAgent > 0 && (
        <p className="-mb-2 flex items-center gap-2 px-1 text-[13px] text-fg-2">
          <Bot className="size-4 shrink-0" aria-hidden /> {q.withAgent === 1 ? "1 cadastro está" : `${q.withAgent} cadastros estão`} com o agente agora.
        </p>
      )}
      {q.urgent.length > 0 && (
        <Group title="Urgente" count={q.urgent.length}>
          {q.urgent.map((c) => <CaseItem key={c.id} c={c} now={now} />)}
        </Group>
      )}
      {q.toCheck.length > 0 && (
        <Group title="Conferir" count={q.toCheck.length} hint="Quem espera há mais tempo vem primeiro.">
          {q.toCheck.map((r) => <CheckItem key={r.profileId} r={r} now={now} />)}
        </Group>
      )}
      {q.reviews.length > 0 && (
        <Group title="Defesas e novas análises" count={q.reviews.length}>
          {q.reviews.map((c) => <CaseItem key={c.id} c={c} now={now} />)}
        </Group>
      )}
      {q.reports.length > 0 && (
        <Group title="Outros relatos" count={q.reports.length}>
          {q.reports.map((c) => <CaseItem key={c.id} c={c} now={now} />)}
        </Group>
      )}
      {q.stores.length > 0 && (
        <Group title="Lojas pedindo entrada" count={q.stores.length}>
          {q.stores.map((s) => <StoreItem key={s.storeId} s={s} now={now} />)}
        </Group>
      )}
      {q.locked.length > 0 && (
        <Group title="Lojas travadas" count={q.locked.length} hint="Motoboy disse que não recebeu.">
          {q.locked.map((s) => <StoreItem key={s.storeId} s={s} now={now} />)}
        </Group>
      )}
      {q.clashes.length > 0 && (
        <Group title="CPF que não passou" count={q.clashes.length} hint="A pessoa só leu “Fale com a gente”.">
          {q.clashes.map((c) => <ClashItem key={c.profileId} c={c} now={now} />)}
        </Group>
      )}
    </>
  );
}

async function People({ q, status, page, now }: { q: string; status: string; page: number; now: Date }) {
  const one = STATUS.find((s) => s.key && s.key === status)?.key || undefined;
  const at = Math.max(1, Math.trunc(page));
  const { rows, more } = await adminPeople({ q, status: one || undefined, page: at - 1 }, now);
  const href = (more: { situacao?: string; pagina?: number }) => `/admin/motoboys${qs({ aba: "todos", q, situacao: one, ...more })}`;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <form method="get" className="flex gap-2">
        <input type="hidden" name="aba" value="todos" />
        {one && <input type="hidden" name="situacao" value={one} />}
        <Input name="q" defaultValue={q} placeholder="Nome, WhatsApp ou placa" aria-label="Buscar motoboy" className="flex-1" />
        <Button type="submit" size="icon" className="!size-11 shrink-0" aria-label="Buscar">
          <Search className="size-4" />
        </Button>
      </form>
      <ChipLinks className="py-1" items={STATUS.map((s) => ({ label: s.label, href: href({ situacao: s.key || undefined }), active: (one ?? "") === s.key }))} />
      {rows.length === 0 ? (
        <EmptyState icon={<Bike />} title="Ninguém encontrado" />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {rows.map((p) => (
              <OpenRow
                key={p.profileId}
                href={`/admin/motoboys/${p.profileId}`}
                name={p.name}
                line={`${p.isTest ? "Teste · " : ""}${p.city}${p.checkedAt ? ` · conferido em ${dayText(localDayKey(new Date(p.checkedAt)))}` : ""}${p.waiting && p.key !== "PENDING" ? " · mandou uma mudança" : ""}`}
                side={<Badge tone={VIEW_TONE[p.key] ?? "neutral"}>{p.title}</Badge>}
              />
            ))}
          </ul>
        </Card>
      )}
      <Pager page={at} pages={more ? at + 1 : at} hrefFor={(n) => href({ pagina: n })} />
    </div>
  );
}

async function Stores({ now }: { now: Date }) {
  const list = await adminStores(now);
  if (!list.length) return <EmptyState icon={<Store />} title="Nenhuma loja liberada" description="Loja sem pendência entra na hora em que pede. As outras aparecem na Fila." />;
  return (
    <Group title="Lojas na rede" count={list.length}>
      {list.map((s) => <StoreItem key={s.storeId} s={s} now={now} />)}
    </Group>
  );
}

async function Numbers({ now, test }: { now: Date; test: boolean }) {
  const n = await adminNumbers(now, test);
  const most = Math.max(1, ...n.cities.map((c) => c.people));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section aria-label="Últimos 30 dias" className="grid grid-cols-2 content-start gap-3 sm:grid-cols-3">
        <Kpi label="Vagas preenchidas" value={`${number(n.filled)} de ${number(n.jobs)}`} hint={n.jobs ? percent(n.filled / n.jobs) : "30 dias"} />
        <Kpi label="Dias trabalhados" value={number(n.days)} hint="30 dias" />
        <Kpi label="Faltas" value={number(n.absences)} hint="30 dias" />
        <Kpi label="“Não recebi”" value={number(n.unpaid)} hint="30 dias" />
        <Kpi label="Dias para conferir" value={n.daysToCheck === null ? "—" : String(n.daysToCheck).replace(".", ",")} hint={`${number(n.decided)} em 90 dias`} />
      </section>
      <Auto days={n.auto} />
      <Card>
        <CardBody className="grid gap-3">
          <h2 className="text-[16px] font-semibold text-ink">Na rede, por cidade</h2>
          {n.cities.length === 0 && <p className="text-[13px] text-fg-2">Ninguém ainda.</p>}
          {n.cities.map((c) => (
            <div key={c.slug} className="grid gap-1.5">
              <div className="flex justify-between text-[13.5px]">
                <span className="text-fg-2">{c.name}</span>
                <b className="font-semibold tabular-nums text-ink">{number(c.people)}</b>
              </div>
              <Meter value={c.people / most} />
            </div>
          ))}
        </CardBody>
      </Card>
      <Link href={`/admin/motoboys${qs({ aba: "numeros", teste: test ? undefined : "1" })}`} className="inline-flex min-h-11 w-fit items-center text-[13px] font-semibold text-coral hover:underline">
        {test ? "Ver os números de verdade" : "Ver só as contas de teste"}
      </Link>
    </div>
  );
}

/** O que o agente decidiu sozinho, dia a dia: o dono acompanha sem abrir cadastro por cadastro */
function Auto({ days }: { days: AdminNumbers["auto"] }) {
  const th = "pb-1.5 text-right text-[12px] font-medium text-fg-2";
  const td = (v: number, strong?: boolean) => <td className={cn("py-2 text-right tabular-nums", v ? (strong ? "font-semibold text-ink" : "text-ink") : "text-fg-3")}>{number(v)}</td>;
  return (
    <Card>
      <CardBody className="grid gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">Agente, por dia</h2>
          <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">O que ele decidiu sozinho e o que passou para uma pessoa.</p>
        </div>
        <table className="w-full text-[13.5px]">
          <thead>
            <tr>
              <th scope="col" className="pb-1.5 text-left text-[12px] font-medium text-fg-2">Dia</th>
              <th scope="col" className={th}>Aprovou</th>
              <th scope="col" className={th}>Correção</th>
              <th scope="col" className={th}>Pessoa</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {days.toReversed().map((d, i) => (
              <tr key={d.day}>
                <th scope="row" className="py-2 text-left font-normal text-fg-2">{i ? dayText(d.day).slice(0, 5) : "Hoje"}</th>
                {td(d.approved, true)}
                {td(d.fixes)}
                {td(d.person)}
              </tr>
            ))}
          </tbody>
        </table>
      </CardBody>
    </Card>
  );
}
