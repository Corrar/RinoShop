/** Abre o Google Agenda com o dia de trabalho preenchido. Só sai do aparelho se a pessoa tocar, e sem nada do contrato */
export function workCalendarLink(d: { storeName: string; start: string; end: string; address: string }): string {
  const t = (iso: string) => iso.replace(/[-:]|\.\d+/g, "");
  const p = new URLSearchParams({ action: "TEMPLATE", text: `Entregas: ${d.storeName}`, dates: `${t(d.start)}/${t(d.end)}` });
  if (d.address) p.set("location", d.address);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}
