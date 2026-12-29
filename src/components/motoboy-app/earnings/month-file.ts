import { ENTRY_KINDS, type EarningsView } from "@/lib/courier/earnings-text";
import { dayText } from "@/lib/courier/rules";

/* A planilha do mês sai do que já está na tela: nada vai para o servidor */

const value = (cents: number) => `${cents < 0 ? "-" : ""}${Math.floor(Math.abs(cents) / 100)},${String(Math.abs(cents) % 100).padStart(2, "0")}`;
/** texto livre: aspas quando precisa, e nada que a planilha leia como fórmula */
const cell = (s: string) => {
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function monthFile(v: EarningsView): { name: string; text: string } {
  const rows = [...v.lines].reverse().map((l) => {
    const out = l.type === "ENTRY" && l.kind !== "INCOME";
    const what = l.type === "ENTRY" ? ENTRY_KINDS[l.kind] : "Recebido";
    const detail = l.type === "ENTRY" ? l.note : `${l.store}, ${l.cancelFee ? "desmarcado em cima da hora, dia" : "trabalho de"} ${dayText(l.workDay)}`;
    return [dayText(l.day), what, cell(detail), value(out ? -l.cents : l.cents)];
  });
  const table = [
    [`Resumo de ${v.range.label}`],
    ["Recebido", value(v.receivedCents)],
    ["Por fora", value(v.incomeCents)],
    ["Gastos", value(-v.expenseCents)],
    ["Sobrou", value(v.profitCents)],
    ["Entregas feitas pelo app", String(v.deliveries)],
    [],
    ["Dia", "Tipo", "Detalhe", "Valor (R$)"],
    ...rows,
  ];
  return { name: `vitraa-entrega-${v.range.from.slice(0, 7)}.csv`, text: `\uFEFF${table.map((r) => r.join(";")).join("\r\n")}\r\n` };
}

/** Compartilhar do celular; sem isso, baixa o arquivo. false = a pessoa fechou sem escolher */
export async function sendMonthFile(v: EarningsView): Promise<"shared" | "saved" | "closed"> {
  const { name, text } = monthFile(v);
  const file = new File([text], name, { type: "text/csv" });
  if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `Resumo de ${v.range.label}` });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "closed";
    }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "saved";
}
