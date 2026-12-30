import "server-only";
import { loadClassesLead, type ClassesLeadData } from "./classes-lead";
import { loadDayAgenda, type DayAgendaData } from "./day-agenda";
import { loadHourStep } from "./hour-step";
import { loadPiecesLead, type PiecesLeadData } from "./pieces-lead";
import { loadPreorderLead, type PreorderLeadData } from "./preorder-lead";
import { loadQuotesLead, type LeadStep, type QuotesLeadData } from "./quotes-lead";
import { loadStockLead, type StockLeadData } from "./stock-lead";
import { NO_LEAD, type HomeCtx, type Lead } from "./types";

export type HomeLeadData =
  | ({ block: "agenda" } & Lead<DayAgendaData>)
  | ({ block: "step" } & Lead<LeadStep>)
  | ({ block: "quotes" } & Lead<QuotesLeadData>)
  | ({ block: "classes" } & Lead<ClassesLeadData>)
  | ({ block: "preorder" } & Lead<PreorderLeadData>)
  | ({ block: "pieces" } & Lead<PiecesLeadData>)
  | ({ block: "stock" } & Lead<StockLeadData>)
  | ({ block: null } & Lead<never>);

/** O bloco principal do grupo da loja. Cozinha e garagem não têm: seguem com os pedidos e os contatos */
export async function loadLead(ctx: HomeCtx): Promise<HomeLeadData> {
  switch (ctx.home.group) {
    case "timed":
      if (!ctx.day) return { block: "step", ...(await loadHourStep(ctx)) };
    // falls through
    case "clients":
      return { block: "agenda", ...(await loadDayAgenda(ctx)) };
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
