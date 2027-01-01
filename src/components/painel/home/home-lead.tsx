import type { HomeLeadData } from "@/lib/home/lead";
import type { HomeCtx } from "@/lib/home/types";
import { ClassesLead } from "./classes-lead";
import { DayAgenda } from "./day-agenda";
import { KitchenLead } from "./kitchen-lead";
import { PeriodAgenda } from "./period-agenda";
import { PiecesLead } from "./pieces-lead";
import { PreorderLead } from "./preorder-lead";
import { QuotesLead } from "./quotes-lead";
import { StockLead } from "./stock-lead";

/** O bloco principal do Início: o que esta profissão resolve primeiro no dia dela */
export function HomeLead({ lead, ctx }: { lead: HomeLeadData; ctx: HomeCtx }) {
  if (!lead.data) return null;
  switch (lead.block) {
    case "agenda":
      return <DayAgenda data={lead.data} ctx={ctx} />;
    case "period":
      return <PeriodAgenda data={lead.data} ctx={ctx} />;
    case "kitchen":
      return <KitchenLead data={lead.data} ctx={ctx} />;
    case "quotes":
      return <QuotesLead data={lead.data} ctx={ctx} />;
    case "classes":
      return <ClassesLead data={lead.data} ctx={ctx} />;
    case "preorder":
      return <PreorderLead data={lead.data} ctx={ctx} />;
    case "pieces":
      return <PiecesLead data={lead.data} ctx={ctx} />;
    case "stock":
      return <StockLead data={lead.data} ctx={ctx} />;
  }
}
