# Funil do primeiro pedido (admin)

## Por quê
A produção tem lojas, visitas e nenhum pedido. Sem saber em que ponto o cliente desiste,
não dá para escolher entre trazer mais gente (divulgação) ou destravar o pedido (sacola e
fechamento). O funil mostra isso com números.

## O que o admin vê — /admin/funil (Insights › Funil)
Período: 7, 30 ou 90 dias (padrão 30), como em Buscas.

1. **Funil** em 4 etapas, com o número de cada uma e quanto passou da anterior:
   1. Visitas às lojas — evento `VIEW` (já existe; 1 por pessoa e loja a cada 30 min).
   2. Puseram na sacola — evento novo `CART_ADD`.
   3. Tentaram enviar — evento novo `CHECKOUT_TRY` (apertou "Enviar pedido").
   4. Pedidos enviados — pedidos gravados (`Order`) no período, qualquer status.
   A maior queda entre duas etapas aparece em destaque ("Onde mais gente desiste").
   A porcentagem fica entre 0% e 100% (as etapas são contadas em separado e podem não bater).
2. **O que travou o envio** — evento novo `CHECKOUT_BLOCK` com o motivo em `refId`:
   campo faltando (nome, telefone, endereço, bairro ou fora da área, pagamento, troco, modo,
   itens), cupom, perguntas do serviço, horário, loja pausada, loja fechada e pedido recusado
   pelo servidor. Loja fechada: o botão de enviar fica desligado, então a trava é gravada quando
   a sacola com itens aparece com a loja fechada (sem contar como tentativa de envio).
3. **Contato direto** — quem chamou no WhatsApp ou no telefone pela loja (`WHATSAPP_CLICK`
   sem ser o "mandar pedido" + `PHONE_CLICK`): gente que comprou por fora do app.
4. **Por loja** — tabela com visitas, sacola, tentativas, pedidos e contatos diretos, ordenada
   por visitas.
5. O período nunca começa antes da primeira sacola medida (o primeiro `CART_ADD` gravado,
   que marca quando a medição entrou no ar): assim as 4 etapas comparam o mesmo intervalo (senão a sacola zerada apontaria uma
   queda falsa). A página avisa quando isso encurta o período escolhido. Abaixo de 1% a
   passagem aparece como "menos de 1%", não "0%".

## Regras de gravação
- `CART_ADD`: na sacola (adicionar item ou "pedir de novo"); 1 por pessoa e loja a cada 30 min.
- `CHECKOUT_TRY`: ao apertar enviar; 1 por pessoa e loja a cada 30 min.
- `CHECKOUT_BLOCK`: em cada trava do envio; 1 por pessoa, loja e motivo a cada 30 min.
- Os três vêm do navegador por `/api/track` (mesmas proteções: mesma origem, limite por IP,
  loja ativa). Não entram nas métricas do lojista.

## Fora do escopo
Funil no painel do lojista, filtro por cidade, visitas à home/busca (não há evento por pessoa),
identificação de visitante entre etapas.

## Abordagens consideradas
- **Eventos no `StoreEvent` (escolhida):** reaproveita a tabela, o índice e o `/api/track`.
- Tabela nova de sessões de compra: liga as etapas por pessoa, mas exige id de visitante e
  migration maior; desproporcional para 3 lojas.
- Ferramenta externa de analytics: dados fora do app e outro serviço para manter.
