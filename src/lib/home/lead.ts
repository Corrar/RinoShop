import "server-only";
import { loadClassesLead, type ClassesLeadData } from "./classes-lead";
import { loadDayAgenda, type DayAgendaData } from "./day-agenda";
import { loadKitchenLead, type KitchenLeadData } from "./kitchen-lead";
import { loadPeriodAgenda, type PeriodAgendaData } from "./period-agenda";
import { loadPiecesLead, type PiecesLeadData } from "./pieces-lead";
import { loadPreorderLead, type PreorderLeadData } from "./preorder-lead";
import { loadQuotesLead, type QuotesLeadData } from "./quotes-lead";
import { loadStockLead, type StockLeadData } from "./stock-lead";
import { NO_LEAD, type HomeCtx, type Lead } from "./types";

export type HomeLeadData =
  | ({ block: "agenda" } & Lead<DayAgendaData>)
  | ({ block: "period" } & Lead<PeriodAgendaData>)
  | ({ block: "kitchen" } & Lead<KitchenLeadData>)
  | ({ block: "quotes" } & Lead<QuotesLeadData>)
  | ({ block: "classes" } & Lead<ClassesLeadData>)
  | ({ block: "preorder" } & Lead<PreorderLeadData>)
  | ({ block: "pieces" } & Lead<PiecesLeadData>)
  | ({ block: "stock" } & Lead<StockLeadData>)
  | ({ block: null } & Lead<never>);

/** O bloco principal do grupo da loja. A garagem não tem: segue com os contatos */
export async function loadLead(ctx: HomeCtx): Promise<HomeLeadData> {
  switch (ctx.home.group) {
    case "timed":
    case "clients":
      return { block: "agenda", ...(await loadDayAgenda(ctx)) };
    case "period":
      return { block: "period", ...(await loadPeriodAgenda(ctx)) };
    case "kitchen":
      return { block: "kitchen", ...(await loadKitchenLead(ctx)) };
    case "quotes":
      return { block: "quotes", ...(await loadQuotesLead(ctx)) };
    case "classes":
      return { block: "classes", ...(await loadClassesLead(ctx)) };
    case "preorder":
      return { block: "preorder", ...(await loadPreorderLead(ctx)) };
    case "fashion":
      return { block: "pieces", ...(await loadPiecesLead(ctx)) };
    case "shop":
      return { block: "stock", ...(await loadStockLead(ctx)) };
    default:
      return { block: null, ...NO_LEAD };
  }
}
