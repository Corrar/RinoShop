import { WhatsAppIcon } from "@/components/site/icons";
import { elapsedText, number } from "@/lib/format";
import type { QuotesLeadData } from "@/lib/home/quotes-lead";
import type { HomeCtx } from "@/lib/home/types";
import { orderPanelUrl } from "@/lib/order-details";
import { quotePanelUrl } from "@/lib/quote";
import { ActRow } from "./act-row";
import { DayTile, LEAD_CARD, LEAD_LINK, LeadBody, LeadGo, LeadPart, LeadRow, LeadStepCard, NameTile } from "./lead-parts";

/** Orçamentos para responder, próximos trabalhos marcados e quem ainda não respondeu */
export function QuotesLead({ data: d }: { data: QuotesLeadData; ctx: HomeCtx }) {
  if (d.step) return <LeadStepCard {...d.step} />;
  return (
    <div className={LEAD_CARD}>
      {d.toAnswer.length > 0 && (
        <LeadPart id="orcamentos" title={d.total === 1 ? "1 orçamento para responder" : `${number(d.total)} orçamentos para responder`} more={d.total > d.toAnswer.length ? { href: "/painel/pedidos/orcamentos", label: "Ver todos" } : null}>
          {d.toAnswer.map((q) => (
            <LeadRow key={q.id} href={quotePanelUrl(q.id)} tile={<NameTile name={q.name} />} name={q.name} note={q.text} wait={`há ${elapsedText(q.minutes)}`} answer="Responder" />
          ))}
        </LeadPart>
      )}
      {d.jobs.length > 0 && (
        <LeadPart id="trabalhos" title={d.jobsTitle}>
          {d.jobs.map((j) => {
            const note = [j.when, j.service].filter(Boolean).join(" · ");
            return (
              <ActRow key={j.id} act={j.act ?? null} href={orderPanelUrl(j.id)} name={j.name} text={note} link={LEAD_LINK}>
                <LeadBody tile={<DayTile day={j.day} />} name={j.name} note={note} tight={Boolean(j.act?.tap)}>
                  {!j.act?.tap && <LeadGo />}
                </LeadBody>
              </ActRow>
            );
          })}
        </LeadPart>
      )}
      {d.waiting.length > 0 && (
        <LeadPart id="esperando-cliente" title="Esperando o cliente" more={d.waitingTotal > d.waiting.length ? { href: "/painel/pedidos/orcamentos", label: "Ver todos" } : null}>
          {d.waiting.map((q) => (
            <LeadRow
              key={q.id}
              href={quotePanelUrl(q.id)}
              tile={<NameTile name={q.name} />}
              name={q.name}
              note={`há ${elapsedText(q.minutes)}`}
              side={
                q.chat && (
                  <a
                    href={q.chat}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Lembrar ${q.name} no WhatsApp`}
                    className="mr-4 inline-flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-line-2 text-[14px] font-semibold text-ink transition-colors hover:border-ink min-[400px]:w-auto min-[400px]:px-4 sm:mr-5"
                  >
                    <WhatsAppIcon className="text-[#25D366]" /> <span className="hidden min-[400px]:inline">Lembrar</span>
                  </a>
                )
              }
            />
          ))}
        </LeadPart>
      )}
    </div>
  );
}
