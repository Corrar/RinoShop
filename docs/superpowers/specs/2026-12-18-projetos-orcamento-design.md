# Projetos e consultoria — portfólio primeiro e "Pedir orçamento"

## Por quê
Arquiteto, engenheiro e designer de interiores não vendem item com preço: mostram o que já
fizeram e recebem pedidos de orçamento. Hoje a vitrine deles parece uma loja: botão
"Adicionar", sacola e "Como vai pagar?", o que não combina com quem pede um projeto.

## O que muda
1. **Ramo "Projetos e consultoria"** (`ServiceKind = "project"`), escolhido no painel.
   - Serviços sugeridos (sob orçamento, menos a visita): Projeto arquitetônico, Projeto de
     interiores, Regularização na prefeitura, Laudo técnico, Visita técnica (preço fixo, 1h30).
   - Opção pronta: **Tipo de imóvel** (Casa, Apartamento, Comercial, Rural).
   - Perguntas prontas: "Tamanho do espaço (m²)" (texto), "Bairro e cidade da obra" (texto,
     obrigatória), "Prazo desejado" (escolha: Sem pressa, Até 3 meses, Até 1 mês).
2. **Portfólio primeiro** (já acontece em loja de serviço); no ramo projetos o título vira
   "Projetos realizados".
3. **Linguagem de orçamento** em todo serviço sob orçamento (QUOTE), em qualquer loja de serviço:
   o cartão mostra "Sob orçamento"; a ficha, "Adicionar ao orçamento" (o item vai para a sacola,
   ainda não é o envio); a barra, "Ver orçamento"; o envio, "Pedir orçamento".
4. **Pedido só de orçamento não pergunta pagamento**: quando todos os itens da sacola são sob
   orçamento, a sacola se chama "Pedido de orçamento", some o bloco "Pagamento" e o envio é
   "Pedir orçamento" (curto para caber no celular). O servidor aceita pagamento vazio só nesse
   caso; com qualquer item de preço, o pagamento continua obrigatório. Adicional pago num item
   sob orçamento (ex.: urgência) não muda isso: o valor do pedido todo continua a combinar.
   Entra mesmo com a loja fechada (a loja responde quando abrir); a pausa bloqueia. Quadro,
   impressão e acompanhamento mostram "A combinar".
5. **Botão no topo da loja**: no ramo projetos, um "Pedir orçamento" ao lado do WhatsApp leva
   à lista de serviços. Só aparece com algum serviço sob orçamento disponível e com a loja
   recebendo pedidos.

## Não-objetivos
- Anexar planta ou foto do terreno no pedido (fica para depois: precisa de upload do cliente).
- Proposta com valor dentro do app (a loja responde pelo WhatsApp como hoje).

## Abordagens
- **A (escolhida)**: reaproveitar sacola e pedido com o preço "sob orçamento" que já existe,
  mudando textos e tirando o pagamento quando não faz sentido. Pedido cai no quadro, com push,
  acompanhamento e histórico, sem tabela nova.
- B: formulário próprio "Pedir orçamento" que abre o WhatsApp (como "Produtos sob consulta").
  Mais simples, mas o lojista perde o quadro, o aviso e o histórico do pedido.
- C: modelo novo "Lead/Orçamento". Separação limpa, mas duplica quadro, avisos e acompanhamento.

## Regras finas (decisões minhas)
- "Só orçamento" = toda linha com priceType QUOTE (a taxa de deslocamento não muda isso).
- Pagamento vazio vindo de sacola com item de preço é recusado ("Escolha a forma de pagamento.").
- O texto do WhatsApp mostra "Pagamento: a combinar" no pedido só de orçamento.
