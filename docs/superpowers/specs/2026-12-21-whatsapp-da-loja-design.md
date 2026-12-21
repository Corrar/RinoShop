# WhatsApp da loja conectado ao Vitraa (design)

## Intenção

O lojista conecta o **próprio WhatsApp Business** ao Vitraa pelo painel, como em plataformas tipo Brendi. Depois disso:

1. Cliente manda mensagem no WhatsApp da loja → o Vitraa responde **em nome da loja**: saudação personalizada,
   aberto/fechado e o link da loja no Vitraa para fazer o pedido.
2. O pedido muda de status no painel (aceito, pronto/saiu, entregue, cancelado) → o cliente recebe a mensagem no
   WhatsApp, **saindo do número da loja**, com o link de acompanhamento.
3. O lojista continua usando o app WhatsApp Business no celular (coexistência). Quando ele responde uma conversa,
   o robô sai dessa conversa por um tempo.

Por quê: hoje o pedido só chega ao WhatsApp se o cliente tocar em enviar, e o cliente só sabe do status pelo
navegador. Com a loja conectada, o WhatsApp vira o canal principal, como o cliente já espera.

## Decisões já tomadas (com o Bruno)

- **Só API oficial da Meta** (WhatsApp Cloud API). Nada de Z-API/Evolution/Baileys (risco de banimento).
- Vitraa entra como **Provedor de Tecnologia (Tech Provider)** com **Cadastro Incorporado (Embedded Signup)** e
  **coexistência** (o número continua no app WhatsApp Business).
- Custo: cada número de loja tem 1.000 mensagens de atendimento grátis por mês (desde 1/10/2026). Mensagens
  dentro da janela de 24 h depois de o cliente escrever são "de atendimento". Fora da janela só com modelo
  (template) de utilidade, pago pelo cartão do lojista na Meta (~US$ 0,0068 por mensagem no Brasil).
- Robô sem IA na primeira versão (respostas prontas). IA fica para depois.

## Objetivos

- Botão **Conectar WhatsApp** no painel (Cadastro Incorporado da Meta, com coexistência).
- Resposta automática com o link da loja, no máximo uma vez a cada 12 h por cliente, e nunca enquanto o
  lojista estiver conversando (pausa de 2 h depois da última mensagem do lojista naquela conversa).
- Quando a mensagem do cliente é o pedido montado pelo Vitraa (`*Pedido #0052 — Loja*`), responder
  confirmando o recebimento, com o link de acompanhamento.
- Avisos de status do pedido pelo WhatsApp **quando a janela de 24 h do cliente estiver aberta**. Como o fluxo
  "Pedir pelo WhatsApp" já faz o cliente mandar a mensagem do pedido, a janela quase sempre estará aberta.
- Painel: ligar/desligar a resposta automática e os avisos de status; editar a saudação; ver se está conectado;
  desconectar.
- Tudo desligado quando as variáveis da Meta não existem (igual ao Instagram opção 2).

## Fora do escopo (agora)

- Modelos (templates) pagos para avisar fora da janela de 24 h (fase seguinte, exige cartão do lojista).
- IA respondendo dúvidas.
- Caixa de entrada de conversas dentro do Vitraa (o lojista conversa pelo próprio app).
- Guardar o conteúdo das mensagens (só guardamos número, nome do perfil e horários: LGPD).

## Anti-objetivos (seria fracasso mesmo funcionando)

- Robô respondendo em cima do lojista ou mandando a mesma saudação a cada mensagem.
- Mensagem de status saindo para o número errado, ou de uma loja para cliente de outra.
- Token de acesso da loja exposto (log, cliente, banco sem cifra).
- Webhook aceitando chamada sem assinatura válida da Meta.

## Abordagens consideradas

1. **Número único do Vitraa avisando os lojistas** (resposta anterior): simples, mas a mensagem sai do Vitraa e
   não atende o cliente final. Não resolve o que o Bruno quer.
2. **Cadastro Incorporado + coexistência, Vitraa como Tech Provider** (escolhida): mensagem sai do número da
   loja, lojista mantém o app, custo da Meta por número da loja (1.000 grátis/mês cada).
3. **Virar Solution Partner da Meta**: permitiria pagar as mensagens pelos lojistas, mas o processo é longo. Pode
   vir depois, sem mudar o código das mensagens.

## Como funciona

### Dados

- `StoreWhatsApp` (1 por loja): `storeId` único, `wabaId`, `phoneNumberId` único, `displayPhone`,
  `businessName`, `accessToken` cifrado (`sealToken`), `coexistence`, `status` (`CONNECTED` | `DISCONNECTED`),
  `lastError`, `autoReply` (padrão ligado), `statusUpdates` (padrão ligado), `greeting` (texto opcional),
  `connectedAt`, `updatedAt`.
- `WhatsAppContact` (cliente da loja): `storeId` + `waId` únicos, `name` (perfil, até 60), `lastInboundAt`,
  `lastInboundId` (não processar o mesmo aviso duas vezes), `lastBotReplyAt`, `pausedUntil` (lojista assumiu).
  Some depois de 90 dias sem mensagem (cron diário que já existe).

### Conectar (painel)

- Página **Painel > WhatsApp**: botão que abre o Cadastro Incorporado (SDK do Facebook, com a configuração do
  Vitraa e o modo coexistência). Ao terminar, o navegador manda `code`, `waba_id` e `phone_number_id` para uma
  ação do servidor, que:
  - troca o `code` pelo token da empresa (servidor, com a chave secreta);
  - confere que o WABA e o número vêm daquele token (pergunta à Graph API) — não confia no navegador;
  - inscreve o app nos avisos do WABA; faz o pedido de sincronização da coexistência;
  - grava `StoreWhatsApp` com o token cifrado.
- Um número só pode estar ligado a uma loja.
- Desconectar: apaga o token e os contatos; o lojista continua com o app normalmente.

### Avisos da Meta (webhook) — `/api/whatsapp/webhook`

- `GET`: verificação (`hub.verify_token`).
- `POST`: confere `X-Hub-Signature-256` (HMAC-SHA256 com a chave secreta do app, corpo cru, comparação em tempo
  constante). Sem assinatura válida: 401 e nada acontece.
- Responde 200 rápido; o processamento roda depois (`after`).
- `messages` (cliente escreveu): acha a loja pelo `phone_number_id`; grava/atualiza o contato; decide a resposta:
  - mensagem com `Pedido #NNNN` de um pedido desta loja → confirma o recebimento com o link de acompanhamento;
  - senão, se `autoReply` ligado, contato não pausado e sem resposta do robô nas últimas 12 h → saudação com
    aberto/fechado e o link da loja.
- `smb_message_echoes` (lojista respondeu pelo app): pausa o robô naquela conversa por 2 h.
- `account_update` com desconexão → marca `DISCONNECTED` e avisa o lojista (push).

### Avisos de status

- No mesmo lugar onde o Vitraa já avisa o status por push (`notifyOrderStatus`), um passo novo
  `notifyOrderStatusWhatsApp(orderId)`: se a loja está conectada com `statusUpdates` ligado e o contato do
  telefone do pedido escreveu nas últimas 24 h (com folga de 10 min), manda o texto do status (o mesmo do push)
  com o link de acompanhamento. Fora da janela, não manda (fase de modelos pagos fica para depois).
- Telefone do pedido → número do WhatsApp: `55` + DDD + número; confere também a forma sem o 9 (contas antigas
  no Brasil têm `wa_id` sem o nono dígito).

### Configuração

Variáveis (Vercel): `WHATSAPP_APP_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_CONFIG_ID` (configuração do Cadastro
Incorporado), `WHATSAPP_VERIFY_TOKEN`, opcional `WHATSAPP_GRAPH_VERSION`. Sem elas, nada aparece e o webhook
responde 404. CSP: liberar o SDK do Facebook só na página do WhatsApp do painel.

## O que fica para o construtor

Nomes internos, textos exatos das mensagens (curtos, tom do Vitraa), layout do cartão no painel seguindo os
cartões do Instagram e do Google Agenda.
