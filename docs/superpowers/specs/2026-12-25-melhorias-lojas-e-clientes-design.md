# Melhorias para lojas e clientes (25/12)

Pedido: "Pode aplicar todas as melhorias" (a lista de 8 oferecida antes).

**Por quê (produção, 25/12):** só 1 das 8 lojas ativas tem avisos ligados; 4 lojas não têm produto (~121 visitas);
10 de 19 travas na sacola foram nome ou telefone; 14 de 24 buscas não acharam nada; só 2 clientes têm conta.

## A. Avisos do lojista
1. **Cartão grande "Ligar avisos" no topo do início do painel**, quando a loja está no ar, recebe pedido e o dono não
   tem aparelho inscrito. Um toque pede a permissão e inscreve o aparelho. iPhone sem instalar e permissão bloqueada
   mostram o passo a passo no próprio cartão. Ele substitui a linha "Avisos de pedido desligados" do "Para resolver".
2. **E-mail na hora do pedido** ao dono quando o push não chegou a ninguém da loja (dono ou atendente). Leva itens, total
   e o botão para o pedido; nunca telefone nem endereço do cliente. No máximo 20 por loja por hora.
3. **Lembrete semanal por e-mail** para o dono sem aparelho: números da semana e até 3 passos que faltam. Quem tem
   aparelho segue no push (nunca os dois). Todo e-mail traz o link "Não quero mais receber": uma página com botão
   (abrir o link não desliga nada, porque antivírus de e-mail abre links). Coluna `Store.weeklyEmail`.

## B. Cliente
4. **Sacola:** "Seus dados" sobe para logo depois de "Como você quer receber?", antes de cupom. Acima do botão de enviar,
   uma linha tocável diz o que falta ("Falta: seu nome e WhatsApp") e leva ao campo. Vem da mesma validação do envio.
5. **Loja sem produtos:** o estado vazio vira um convite com botão grande do WhatsApp (sem WhatsApp, telefone; sem os
   dois, só o texto). Conta como WHATSAPP_CLICK.
8. **Convite para conta** depois do pedido sem conta: na tela "Pedido enviado!" e no acompanhamento. Leva a
   `/cadastro?motivo=pedido&next=/pedido/<id>/guardar?t=…`; nome e telefone são preenchidos no navegador a partir da
   sacola (nunca pela URL). Loja com cartão fidelidade mantém o convite do selo, sem duplicar.

## C. Crescer
6. **"Quero essa loja no Vitraa"** quando a busca não acha nada (sem filtro ligado) e na categoria vazia. Um pedido por
   pessoa, termo e cidade (`StoreRequest`, hash do IP como em `SearchLog`). Ruído e palavrão não entram.
   **Também quando há loja na tela, mas nenhuma do ramo** (texto "Não achou o que procurava?", embaixo dos resultados):
   categoria que mistura ramos (Serviços e Outros: "chaveiro" traz o engenheiro) ou tipo de loja que só tem o item
   ("pizzaria" traz a pastelaria que vende pizza). Na dúvida, o botão não aparece. Regra em `fitsQuery` (`src/lib/search.ts`).
7. **Lista no admin (Buscas): "Lojas que a cidade pede"**: por termo e cidade, quantas pessoas distintas pediram ou
   buscaram sem achar, com texto de convite pronto para copiar. `SearchLog.citySlug` passa a guardar a cidade.
   Mesma retenção das buscas: 90 dias com o código do visitante, 365 no total.

## Fora
Pagamento pelo app, pedidos pelo WhatsApp do lojista, mudar dados de loja em produção.
