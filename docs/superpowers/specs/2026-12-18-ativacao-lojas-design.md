# Ativação das lojas

## Por quê

Em 18/12/2026 a produção tinha 3 lojas, 5 produtos e nenhum pedido. O Vitraa já tem os
recursos; o que falta é loja completa e divulgada. Esta entrega faz duas coisas:

- o lojista vê no painel o que falta para a loja estar pronta para vender;
- o admin (Bruno) vê quais lojas estão paradas e o que falta em cada uma, com um botão
  para chamar o lojista no WhatsApp.

## Painel do lojista: "Sua loja pronta para vender"

Substitui o cartão "Complete sua loja" da página inicial do painel (mesmo lugar, mesmo
visual: porcentagem, barra por passo e lista do que falta; some quando tudo está feito).

Passos, nesta ordem:

1. **Envie o logo** (logoUrl).
2. **Coloque uma foto de capa** (coverUrl).
3. **Informe os horários** (algum dia com horário).
4. **Cadastre 5 produtos ou serviços** (produtos disponíveis ≥ 5). Sai da lista na loja com
   "Produtos sob consulta".
5. **Coloque foto em 5 produtos** (produtos disponíveis com foto ≥ 5). Sai da lista na
   loja com "Produtos sob consulta".
6. **Escreva uma descrição** (≥ 20 caracteres).
7. **Crie um cupom** (um cupom que o cliente consiga usar hoje: ativo, no prazo e com unidades).
8. **Divulgue sua loja** → /painel/divulgar. Feito quando o lojista baixou uma peça do kit,
   copiou ou compartilhou o link (evento KIT_SHARE), ou quando a loja já recebeu visita
   pelo QR code.

O WhatsApp não entra: o cadastro da empresa já exige o WhatsApp com DDD.

## Admin: Ativação

Página "Ativação" (/admin/lojas/ativacao), aberta pelo botão "Ativação" no topo da página Lojas do admin (as abas de lá são filtros de status). Só lojas ativas.

- **Resumo no topo:** lojas ativas, prontas (todos os passos), com pedido, paradas.
- **Parada:** nenhum pedido nos últimos 14 dias (ou nunca).
- **Lista**, das menos completas para as mais completas; dentro do mesmo progresso, as
  mais antigas primeiro. Cada linha mostra:
  - loja, cidade e há quantos dias entrou;
  - progresso ("5 de 8") e os passos que faltam;
  - pedidos (total e data do último);
  - botão "Chamar no WhatsApp", com mensagem pronta listando o que falta.
- Filtro "Só paradas".

Mensagem pronta: "Oi, {loja}! Aqui é do Vitraa. Vi que na sua loja ainda falta: {passos}.
Posso te ajudar a completar? Leva poucos minutos." Quando não falta nada, a mensagem fala da
divulgação e do primeiro pedido.

## Abordagens consideradas

- **Escolhida:** calcular os passos na hora, a partir dos dados que já existem, com uma
  função pura compartilhada entre o painel e o admin. O único dado novo é o evento KIT_SHARE.
- Guardar o progresso numa tabela: só valeria com milhares de lojas, e o dado envelhece.
- Lembrete automático por push ou e-mail para o lojista: fica para depois; no piloto, o
  contato humano pelo WhatsApp converte melhor.

## Não-objetivos

- Lembretes automáticos.
- Pontuação ou ranking visível para o lojista.
- Mudar o cadastro da empresa.
