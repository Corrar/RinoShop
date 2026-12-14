import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { TZ_OFFSET_MS } from "@/lib/dates";
import { exportTransactions, type TxFilters } from "@/lib/queries/admin";
import { TRANSACTION_STATUS_LABEL, TRANSACTION_TYPE_LABEL, type TransactionStatus, type TransactionType } from "@/lib/constants";

/** Escapa um campo CSV (separador ;, padrão do Excel em pt-BR) */
function field(v: string | number | null | undefined) {
  let s = v == null ? "" : String(v);
  // texto que começa com = + - @ (ou tab/CR) vira fórmula no Excel: neutraliza com apóstrofo
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const reais = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
/** horário de Rinópolis (UTC-3), o mesmo da tela; a coluna diz o fuso */
const iso = (d: Date | null) => (d ? new Date(d.getTime() - TZ_OFFSET_MS).toISOString().replace("T", " ").slice(0, 19) : "");

export async function GET(request: NextRequest) {
  // o proxy já barra quem não está logado; aqui garantimos o papel ADMIN
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return new Response("Não autorizado", { status: user ? 403 : 401 });
  }

  const q = request.nextUrl.searchParams;
  const get = (k: string) => q.get(k) || undefined;
  const filters: TxFilters = {
    periodo: get("periodo") ?? "90d",
    de: get("de"),
    ate: get("ate"),
    tipo: get("tipo"),
    status: get("status"),
    metodo: get("metodo"),
    loja: get("loja"),
  };
  const rows = await exportTransactions(filters);

  const header = ["id", "data_competencia_brt", "criado_em_brt", "pago_em_brt", "tipo", "status", "metodo", "loja", "descricao", "valor_rs", "taxa_rs", "liquido_rs", "id_externo"];
  const lines = rows.map((t) =>
    [
      t.id,
      iso(t.paidAt ?? t.createdAt),
      iso(t.createdAt),
      iso(t.paidAt),
      TRANSACTION_TYPE_LABEL[t.type as TransactionType] ?? t.type,
      TRANSACTION_STATUS_LABEL[t.status as TransactionStatus] ?? t.status,
      t.method,
      t.store?.name ?? "",
      t.description,
      reais(t.amount),
      reais(t.fee),
      reais(t.amount - t.fee),
      t.externalId ?? "",
    ]
      .map(field)
      .join(";"),
  );
  // BOM para o Excel abrir acentos corretamente
  const csv = "﻿" + [header.join(";"), ...lines].join("\r\n");
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="vitraa-receitas-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
