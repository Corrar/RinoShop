# Agenda da loja no Google Agenda: plano de implementação

> **Para agentes:** sub-skill obrigatória: use superpowers:executing-plans para implementar tarefa a tarefa.

**Objetivo.** A loja assina um link secreto e vê os atendimentos aceitos no Google Agenda; cada pedido com dia e período ganha o botão "Adicionar ao Google Agenda".

**Arquitetura.** Regras puras de iCalendar em `src/lib/calendar-feed.ts`; uma coluna nova (`Store.calendarToken`); uma rota pública protegida pelo token; ações de servidor para criar, trocar e desativar o link; interface no painel.

**Desenho:** `docs/superpowers/specs/2026-12-16-agenda-google-design.md`

## Restrições globais

- Migração aditiva `20270101000100_calendar_feed`: `Store.calendarToken TEXT NULL` com índice único.
- Períodos: manhã 08:00–12:00, tarde 13:00–18:00, noite 18:00–21:00 (hora de São Paulo, gravada em UTC); `ANY` = dia inteiro.
- Entram pedidos com `preferredSlot`, status `ACCEPTED`, `READY` ou `COMPLETED`, com dia de 7 dias atrás em diante.
- Rota: `text/calendar; charset=utf-8`, `Cache-Control: no-store`, `X-Robots-Tag: noindex`, 60 acessos/min por IP, 404 para token inválido.
- Textos em português do Brasil. Não rodar Prettier.

## Foco da revisão

1. Texto do cliente com vírgula, ponto e vírgula, barra invertida ou quebra de linha não pode quebrar o arquivo.
2. Linha longa (nome com acento, muitas respostas) é dobrada em 75 octetos sem cortar um caractere no meio.
3. Token de outra loja, token antigo depois de "gerar novo" e token vazio dão 404.
4. Pedido novo, cancelado ou sem dia não aparece.
5. O link nunca aparece em página pública nem em log.

### Tarefa 1: regras de iCalendar

**Arquivos:** criar `src/lib/calendar-feed.ts`; teste `tests/unit/calendar-feed.test.ts`.

**Produz:**
```ts
export type CalendarOrder = { id: string; number: number | null; preferredSlot: string | null; customerName: string; customerPhone: string; address: string; mode: string | null; items: OrderItem-like[]; updatedAt: Date };
export function icsEscape(text: string): string;
export function icsFold(line: string): string;                       // CRLF + espaço, 75 octetos
export function slotTimes(slot: string): { allDay: true; start: string; end: string } | { allDay: false; start: string; end: string } | null; // AAAAMMDD ou AAAAMMDDTHHMMSSZ
export function eventTitle(o: CalendarOrder): string;                // "#0012 Lavagem completa — Ana" (+N quando há mais itens)
export function eventDescription(o: CalendarOrder, panelUrl: string): string;
export function buildCalendar(storeName: string, orders: CalendarOrder[], panelUrl: string, now?: Date): string;
export function googleCalendarLink(o: CalendarOrder, panelUrl: string): string | null;
export function newCalendarToken(): string;                          // 32 bytes base64url (em arquivo de servidor)
```

- [ ] Testes: escape; dobra com acentos; manhã de 19/12 = `20261219T110000Z`–`20261219T150000Z`; `ANY` = `VALUE=DATE` 19→20; calendário começa com `BEGIN:VCALENDAR` e usa CRLF; link do Google tem `action=TEMPLATE` e `dates=`.
- [ ] Rodar (falha), implementar, rodar (passa), commit.

### Tarefa 2: coluna, rota e ações

**Arquivos:** `prisma/schema.prisma`, migração, `src/app/api/calendario/[token]/agenda.ics/route.ts`, `src/lib/calendar-feed-server.ts` (`calendarOrders(storeId, now)`, `newCalendarToken`), `src/app/painel/loja/actions.ts` (`setCalendarLink(action: "create" | "rotate" | "disable")`), teste `tests/db/calendar-route.test.ts`.

- [ ] Testes de banco: token válido devolve `text/calendar` com o pedido aceito e sem o novo, o cancelado e o de outra loja; token inválido → 404; depois de trocar o token o antigo dá 404.
- [ ] Rodar (falha), implementar, rodar (passa), commit.

### Tarefa 3: painel

**Arquivos:** criar `src/components/painel/calendar-link.tsx`; modificar `store-form.tsx` (dentro de "Seu serviço"), `painel/loja/page.tsx`, `order-dialog.tsx` (botão "Adicionar ao Google Agenda" na caixa "Quando o cliente prefere").

- [ ] Implementar; `tsc` e `eslint` limpos; commit.

### Tarefa 4: verificação e PR

- [ ] `tsc`, `eslint`, `vitest` completos.
- [ ] Playwright (iPhone 13, banco local): criar o link no painel, baixar o arquivo e conferir o evento; abrir um pedido e conferir o link do Google; restaurar os dados.
- [ ] Push e PR em rascunho.
