# Agenda da loja no Google Agenda — desenho

Data: 16/12/2026. Aprovado pelo Bruno ("Fazer Google Agenda", jeito simples por link).

## Por quê

O prestador já vive no Google Agenda (ou na agenda do iPhone). Se os atendimentos aceitos no Vitraa aparecerem
lá, ele não precisa abrir o painel para saber o que tem no sábado de manhã.

## O que entra

1. **Link secreto da agenda.** No painel ("Minha loja" → "Seu serviço"), a loja cria um link. Ela cola esse link
   uma vez no Google Agenda ("Do URL"), no iPhone ou no Outlook. O link devolve um arquivo de agenda (iCalendar).
2. **O que aparece na agenda.** Cada pedido aceito que tem dia e período:
   - título: `#0012 Lavagem completa — Ana`;
   - horário: o período inteiro (manhã 8h–12h, tarde 13h–18h, noite 18h–21h); "qualquer horário" vira evento
     de dia inteiro;
   - descrição: itens, respostas do cliente, observações, WhatsApp do cliente, endereço (quando o atendimento é
     no endereço dele) e o link do painel.
   - Entram os pedidos de 7 dias atrás em diante. Pedido novo (ainda não aceito) e cancelado não entram.
3. **Botão "Adicionar ao Google Agenda"** no detalhe de cada pedido com dia e período: abre o Google Agenda com o
   evento preenchido. Serve para quem não quer assinar o link.
4. **Controle.** A loja pode gerar um link novo (o antigo para de funcionar) ou desativar.

## Fora do escopo

- Conectar a conta Google do lojista (exige verificação do app pelo Google). Fica para depois.
- Compromissos do Google bloquearem vagas no Vitraa.
- Lembretes automáticos ao cliente.

## Anti-objetivos

- Vazar dados de clientes: o link é um segredo longo e aleatório, sem cache, com limite de acessos, e não entra
  em sitemap nem em páginas públicas.
- Prometer tempo real: o Google atualiza agendas assinadas com atraso de horas. O painel diz isso.

## Abordagens

1. **Agenda assinada por link (escolhida).** Sem aprovação do Google; funciona em qualquer agenda. Custo: atraso
   de atualização do lado do Google.
2. **Conectar a conta Google (OAuth com acesso à agenda).** Evento na hora, mas o Google exige verificação do
   app, que leva semanas; até lá aparece "app não verificado".
3. **Só o botão por pedido.** Mais simples ainda, mas o lojista teria que clicar em cada pedido.

## Decisões de construção (do Claude)

- `Store.calendarToken` (texto, único, nulo = desativado), 32 bytes aleatórios em base64url.
- Rota `GET /calendario/[token]/agenda.ics` (fora de `/api/`, que o robots.txt proíbe e o Google Agenda respeita): `text/calendar; charset=utf-8`, `Cache-Control: no-store`,
  `X-Robots-Tag: noindex`, limite de 60 acessos por minuto por IP; token inválido → 404.
- Horários gravados em UTC (São Paulo é UTC−3 fixo, sem horário de verão).
- Texto do evento escapado e linhas dobradas em 75 octetos (RFC 5545).
- Regras puras em `src/lib/calendar-feed.ts`, com testes.
