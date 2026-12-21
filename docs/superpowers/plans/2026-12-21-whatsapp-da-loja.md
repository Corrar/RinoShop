# WhatsApp da loja — plano de implementação

> Execução: inline (Bruno autorizou seguir sozinho até o merge). TDD em cada tarefa.

**Objetivo:** o lojista conecta o próprio WhatsApp Business; o Vitraa responde o cliente com o link da loja e
manda os avisos de status do pedido pelo número da loja.

**Arquitetura:** módulo `src/lib/whatsapp/` (funções puras + chamadas da Graph API), duas tabelas novas,
webhook em `/api/whatsapp/webhook`, página `/painel/whatsapp`. Tudo desligado sem as variáveis da Meta.

**Spec:** `docs/superpowers/specs/2026-12-21-whatsapp-da-loja-design.md`

## Restrições globais

- Só a API oficial da Meta (Graph API `graph.facebook.com`). Versão por `WHATSAPP_GRAPH_VERSION`, padrão `v23.0`.
- Token da loja sempre cifrado com `sealToken`/`openToken` (`src/lib/oauth.ts`); nunca em log.
- Webhook só processa com `X-Hub-Signature-256` válido (HMAC-SHA256, chave `WHATSAPP_APP_SECRET`, corpo cru,
  `timingSafeEqual`).
- Não guardar texto das mensagens; só número, nome do perfil (até 60) e horários.
- Robô: saudação no máximo 1 vez a cada 12 h por contato; pausa de 2 h depois de o lojista responder.
- Status só dentro da janela de 24 h (com 10 min de folga) desde a última mensagem do cliente.
- Textos em português, curtos, sem emoji em excesso.

## Revisão (o que os testes não pegam com facilidade)

1. Mesma mensagem entregue duas vezes pela Meta → uma resposta só (`lastInboundId`).
2. `wa_id` brasileiro sem o nono dígito vs telefone do pedido com 9 → precisa casar.
3. `phone_number_id` de outra loja num aviso → nada acontece fora daquela loja.
4. Lojista desconecta no meio → avisos de status param sem erro.
5. Token expirado/revogado → loja marcada com erro, painel mostra "reconectar".

---

### Tarefa 1: funções puras (`src/lib/whatsapp/`)

- `config.ts`: `whatsappEnabled()`, `graphBase()`, constantes de tempo.
- `phone.ts`: `waIdsForPhone(phone: string): string[]` (com e sem o 9), `sameWaId(a, b)`.
- `signature.ts`: `validSignature(rawBody: string, header: string | null, secret: string): boolean`.
- `webhook.ts`: `parseWebhook(body: unknown): WebhookEvent[]` (`inbound` | `echo` | `disconnected`).
- `bot.ts`: `botDecision({ contact, now, autoReply, orderRef })` → `"order-ack" | "greeting" | null`;
  `orderRefFromText(text)` → número do pedido de `*Pedido #0052 — …*`; textos `greetingText`, `orderAckText`,
  `statusText`.
- Testes: `tests/unit/whatsapp-*.test.ts`.

### Tarefa 2: modelo de dados

- Prisma: `StoreWhatsApp`, `WhatsAppContact` (spec). Migração SQL em `prisma/migrations/`.
- `src/lib/whatsapp/store.ts`: `getStoreWhatsApp`, `saveConnection`, `disconnectStore`, `recordInbound`,
  `recordEcho`, `contactInWindow(storeId, phone, now)`, `pruneContacts(now)`.
- Testes de banco em `tests/db/whatsapp-store.test.ts`.

### Tarefa 3: Graph API (`src/lib/whatsapp/api.ts`)

- `exchangeCode(code)`, `assetsOf(token)` (confere WABA e número), `subscribeApp(wabaId, token)`,
  `requestSync(phoneNumberId, token)`, `sendText(conn, to, body)`.
- Testes com `fetch` simulado.

### Tarefa 4: webhook

- `src/app/api/whatsapp/webhook/route.ts` (GET verificação, POST assinado → `after(processEvents)`).
- `src/lib/whatsapp/inbound.ts`: `processEvents(events)` usa as tarefas 1–3.
- Teste de banco com assinatura válida/inválida e `fetch` simulado.

### Tarefa 5: avisos de status

- `notifyOrderStatusWhatsApp(orderId)` chamado de `notifyOrderStatus`.
- Teste: dentro da janela manda; fora não; loja com `statusUpdates` desligado não manda.

### Tarefa 6: painel

- `/painel/whatsapp`: cartão conectar (SDK do Facebook, coexistência) → ação `connectWhatsApp`; preferências
  (resposta automática, avisos de status, saudação) → `saveWhatsAppSettings`; `disconnectWhatsApp`.
- CSP: liberar `connect.facebook.net` e quadros do Facebook só no `/painel`.
- Entrada no menu do painel.

### Tarefa 7: limpeza, guia e privacidade

- Cron diário existente apaga contatos com mais de 90 dias.
- `docs/WHATSAPP.md`: passo a passo do Bruno na Meta.
- Política de privacidade: menção ao WhatsApp da loja conectado.

### Tarefa 8: verificação

- Suíte completa, `tsc`, eslint dos arquivos mexidos.
- Playwright (iPhone 13): painel mostra o cartão quando as variáveis existem; webhook assinado localmente gera
  a resposta (com `fetch` da Graph interceptado num servidor falso).
