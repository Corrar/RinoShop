import Link from "next/link";
import { Archive, ArchiveRestore, ChevronDown, FileText, Pencil, Ruler, Trash2, UserRound, Utensils } from "lucide-react";
import { archiveClient, removeClient } from "@/app/painel/pacientes/actions";
import { ActionButton } from "@/components/painel/confirm-button";
import { SURFACE } from "@/components/painel/surface";
import { WhatsAppIcon } from "@/components/site/icons";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { ABOUT_FIELDS, whenText } from "@/lib/clients/forms";
import type { IntakeView } from "@/lib/clients/intake";
import type { ReturnSlot } from "@/lib/clients/return-slot";
import { contactOf } from "@/lib/clients/return-text";
import type { ClientFull, RecordOf } from "@/lib/clients/types";
import { helloName } from "@/lib/first-name";
import { phone } from "@/lib/format";
import { ageOn, assess } from "@/lib/nutrition/calc";
import { bmiText, delta, kg, pct } from "@/lib/nutrition/format";
import type { StoreZone } from "@/lib/store-zone";
import { cn, whatsappLink } from "@/lib/utils";
import { IntakeCard } from "./intake-card";
import { NextVisit } from "./next-visit";
import { PlanCard, type PlanCardProps } from "./plan-card";
import { Text, Timeline, type ReportRow } from "./timeline";
import { WeightChart } from "./weight-chart";

export type SheetProps = {
  client: ClientFull;
  /** do mais novo para o mais antigo, com as anuladas */
  assessments: RecordOf<"NUTRI">[];
  plans: RecordOf<"PLAN">[];
  reports: ReportRow[];
  /** registros que a cifra não abriu */
  unread: number;
  /** consulta já marcada ou feita: a ficha não é mais vazia */
  hasVisits: boolean;
  /** o que o próprio paciente preencheu, ou vai preencher */
  intake?: IntakeView;
  next: { slot: string; minutes: number } | null;
  /** quando ainda tem de voltar (null = já marcou, já veio ou não tem retorno) */
  returnOn?: string | null;
  /** horário livre perto do retorno, sem nada marcado ainda */
  suggestion?: ReturnSlot | null;
  /** acompanhamento por mês */
  monthly?: PlanCardProps["plan"];
  /** consultas que sobraram de um pacote encerrado */
  left?: PlanCardProps["left"];
  word?: PlanCardProps["word"];
  today: string;
  tz: StoreZone;
};

const round = "grid size-11 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float transition-transform active:scale-95 [&_svg]:size-[19px]";

export function ClientSheet({ client: c, assessments, plans, reports, unread, hasVisits, intake, next, returnOn = null, suggestion = null, monthly = null, left = null, word, today, tz }: SheetProps) {
  const base = `/painel/pacientes/${c.id}`;
  const age = ageOn(c.data.birth, today);
  const valid = assessments.filter((r) => r.data.voidedAt === null);
  const isEmpty = !c.broken && !unread && !hasVisits && !monthly && !intake?.answered && assessments.length + plans.length + reports.length === 0;
  // criança sem número próprio: quem responde é o responsável
  const contact = c.phone ? { name: c.name, phone: c.phone } : c.data.guardian;
  const chat = contact?.phone ? whatsappLink(contact.phone, `${helloName(contact.name)} Tudo bem?`) : null;
  // no relatório também se cancela o link já enviado: o caminho fica mesmo sem avaliação que valha
  const report = (valid.length > 0 || reports.length > 0) && (
    <ButtonLink href={`${base}/relatorio`} variant="secondary" size="lg">
      <FileText className="size-[18px]" aria-hidden />
      Relatório
    </ButtonLink>
  );
  const about = ABOUT_FIELDS.filter((f) => c.data.about[f.key]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5">
      <header className="flex items-start gap-2.5">
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-[26px] font-bold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[34px]">{c.name}</h1>
          <p className="mt-1.5 text-[14.5px] leading-snug text-fg-2">{[age !== null && (age === 1 ? "1 ano" : `${age} anos`), c.data.goal].filter(Boolean).join(" · ") || (c.broken ? "" : "Complete a ficha quando quiser")}</p>
          {(c.data.pregnant || c.archived) && (
            <p className="mt-2 flex gap-1.5">
              {c.data.pregnant && <Badge tone="lavender">Gestante</Badge>}
              {c.archived && <Badge>Arquivada</Badge>}
            </p>
          )}
        </div>
        {chat && (
          <a href={chat} target="_blank" rel="noopener noreferrer" className={round} aria-label={c.phone ? "Abrir o WhatsApp" : "Abrir o WhatsApp do responsável"}>
            <WhatsAppIcon />
          </a>
        )}
        {!c.broken && (
          <Link href={`${base}/editar`} className={round} aria-label="Editar a ficha">
            <Pencil />
          </Link>
        )}
      </header>

      {(c.broken || unread > 0) && (
        <p role="alert" className="rounded-[18px] bg-danger/10 px-4 py-3 text-[14px] leading-snug text-danger-deep">
          {c.broken ? "Esta ficha não abriu. Nada foi perdido, mas não dá para gravar agora. Fale com o suporte." : `${unread === 1 ? "Um registro não abriu" : `${unread} registros não abriram`} e não aparece aqui. Fale com o suporte.`}
        </p>
      )}

      {intake && !c.broken && !c.archived && <IntakeCard clientId={c.id} data={c.data} today={today} tz={tz} link={intake.link} fresh={intake.fresh} />}

      {c.broken ? (
        report
      ) : (
        <section className={cn(SURFACE, "grid gap-5 p-5 sm:p-6")} aria-label="Evolução">
          <Now assessments={valid} client={c} today={today} />
          {valid.length > 1 && <WeightChart points={valid.map((r) => ({ day: r.day, kg: r.data.weightG / 1000 })).reverse()} today={today} />}
          <div className="grid grid-cols-2 gap-2">
            <ButtonLink href={`${base}/avaliar`} variant="ink" size="lg" className="col-span-2">
              <Ruler className="size-[18px]" aria-hidden />
              Avaliar
            </ButtonLink>
            <ButtonLink href={`${base}/plano`} variant="secondary" size="lg" className={report ? undefined : "col-span-2"}>
              <Utensils className="size-[18px]" aria-hidden />
              Plano
            </ButtonLink>
            {report}
          </div>
        </section>
      )}

      {!c.broken && <PlanCard clientId={c.id} plan={monthly} left={left} word={word} contact={contactOf(c, c.data.guardian)} today={today} archived={c.archived} />}

      <section className={cn(SURFACE, "divide-y divide-line overflow-hidden")} aria-label="Consulta e dados">
        {(next || !c.archived) && (
          <NextVisit clientId={c.id} next={next} returnOn={returnOn} suggestion={suggestion} contact={contactOf(c, c.data.guardian)} today={today} tz={tz} />
        )}
        {(about.length > 0 || c.data.guardian || c.phone) && (
          <details className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
              <UserRound className="size-5 shrink-0" aria-hidden />
              <span className="flex-1">Sobre a pessoa</span>
              <ChevronDown className="size-4 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="grid gap-3 pb-5 pl-[52px] pr-5">
              {c.phone && <Text label="WhatsApp" text={phone(c.phone)!} />}
              {c.data.guardian && <Text label="Responsável" text={[c.data.guardian.name, phone(c.data.guardian.phone)].filter(Boolean).join(" · ")} />}
              {about.map((f) => (
                <Text key={f.key} label={f.label} text={c.data.about[f.key]} />
              ))}
            </div>
          </details>
        )}
      </section>

      {assessments.length + plans.length + reports.length > 0 && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-2.5" aria-labelledby="historico">
          <h2 id="historico" className="px-1 text-[18px] font-semibold tracking-[-0.01em] text-ink">
            Histórico
          </h2>
          <div className={cn(SURFACE, "overflow-hidden")}>
            <Timeline clientId={c.id} who={c.data} assessments={assessments} plans={plans} reports={reports} today={today} tz={tz} />
          </div>
        </section>
      )}

      <div className="flex flex-wrap justify-center gap-2 pt-1">
        <ActionButton action={archiveClient.bind(null, c.id, !c.archived)} className="h-11">
          {c.archived ? <ArchiveRestore className="size-4" aria-hidden /> : <Archive className="size-4" aria-hidden />}
          {c.archived ? "Tirar do arquivo" : "Arquivar"}
        </ActionButton>
        {isEmpty && (
          <ActionButton action={removeClient.bind(null, c.id)} confirm="Apagar esta ficha? Não dá para desfazer." className="h-11">
            <Trash2 className="size-4" aria-hidden />
            Apagar
          </ActionButton>
        )}
      </div>
    </div>
  );
}

/** O número que ela procura primeiro: o peso de agora e quanto mudou desde a última vez */
function Now({ assessments, client, today }: { assessments: RecordOf<"NUTRI">[]; client: ClientFull; today: string }) {
  const [last, before] = assessments;
  if (!last)
    return (
      <div className="py-2 text-center">
        <h2 className="text-[19px] font-semibold tracking-[-0.01em] text-ink">Tudo pronto para a primeira avaliação</h2>
        <p className="mt-1 text-[14.5px] text-fg-2">Com a segunda, a evolução aparece aqui.</p>
      </div>
    );
  const v = assess(last.data, last.day, client.data);
  const change = before ? delta(v.weightKg, before.data.weightG / 1000, "kg") : null;
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-[13.5px] font-medium text-fg-2">Peso atual</h2>
        <p className="mt-1.5 text-[38px] font-bold leading-none tracking-[-0.035em] tabular-nums text-ink">{kg(v.weightKg)}</p>
        <p className="mt-2 text-[13.5px] tabular-nums text-fg-2">
          {change ? (
            <>
              <b className="font-semibold text-ink">{change === "igual" ? "Igual" : change}</b> desde {whenText(before.day, today)}
            </>
          ) : (
            `Avaliação de ${whenText(last.day, today)}`
          )}
        </p>
      </div>
      <dl className="grid shrink-0 gap-1.5 text-right text-[13px] text-fg-2">
        <Small label="IMC" value={bmiText(v)} />
        {v.fatPct !== null && <Small label="Gordura" value={pct(v.fatPct)} />}
      </dl>
    </div>
  );
}

const Small = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-baseline justify-end gap-2">
    <dt>{label}</dt>
    <dd className="text-[17px] font-semibold tabular-nums text-ink">{value}</dd>
  </div>
);
