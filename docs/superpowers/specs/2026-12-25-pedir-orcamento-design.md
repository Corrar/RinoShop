# Pedir orçamento no app

## Pedido
"Sim, pode criar o pedir orçamento no app": formulário "O que você precisa?", foto no pedido e resposta com
preço no app, com Aceitar ou Recusar.

**Por quê (produção, 25/12):** quatro lojas sem nada cadastrado somam 122 visitas em 14 dias e só oferecem o botão
do WhatsApp. O cliente explica tudo do zero e o Vitraa não guarda nada: não dá para saber o que virou venda.

## Caminhos pensados
1. **Usar o pedido comum (`Order`) sem itens.** Descartado: pedido tem total, pagamento, entrega, estoque, selo e
   avaliação. Um pedido sem preço entraria nos números de venda e no cartão fidelidade.
2. **Só melhorar a mensagem do WhatsApp.** Descartado: a loja continua sem registro e o cliente sem resposta no app.
3. **Modelo próprio `Quote`.** Escolhido: não mexe em pedido, vendas nem relatórios.

## Como fica

### Cliente
- **Onde aparece:** loja de serviço e loja sem nada cadastrado. Não aparece em loja de saúde/farmácia (o pedido
  traria dado de saúde), em loja que não está no ar nem em loja que pausou os pedidos.
- **Formulário:** o que você precisa (obrigatório), para quando (opcional), até 3 fotos (opcional), nome e WhatsApp.
  Nome e telefone vêm preenchidos como na sacola. Não precisa de conta. Vale com a loja fechada.
- **Depois de enviar:** página própria, aberta só por quem tem o link com segredo ou pela conta que pediu. Mostra a
  situação, o botão de aviso no celular e "Mandar também no WhatsApp", com o resumo pronto.
- **Quando a loja responde:** preço (ou faixa), prazo e recado, com **Aceitar** e **Recusar**. Ao aceitar, o WhatsApp
  da loja abre com a mensagem pronta para combinar. Não há pagamento no app.
- Antes de decidir, o cliente pode cancelar.

### Loja
- **Aviso** no celular do dono e dos atendentes; se não chegar a nenhum aparelho, e-mail ao dono (sem telefone).
- **Painel › Orçamentos**, com contador dos que esperam resposta: pedido, fotos, nome, WhatsApp e o formulário da
  resposta (preço, preço até, prazo, recado). Também dá para recusar com motivo.
- Pode corrigir a resposta enquanto o cliente não decidir. O cliente que aceita ou recusa avisa a loja.

## Situações
`NEW` (esperando a loja) → `ANSWERED` → `ACCEPTED` ou `DECLINED` (cliente). `REFUSED` (loja) e `CANCELLED` (cliente)
encerram. Cada troca confere a situação anterior no próprio UPDATE: dois toques juntos não valem os dois. O cliente
aceita a resposta que viu: se a loja corrigiu o preço nesse meio-tempo, o app mostra o preço novo e pede de novo.

## Privacidade e abuso
- As fotos podem mostrar a casa de alguém: só o cliente e a loja abrem, por rota que confere quem pede. Nunca ficam em
  endereço público, na busca ou em prévia de link.
- Foto sem os dados de localização da câmera.
- Limite de envios por aparelho e por loja. O mesmo envio repetido não cria dois.
- Excluir a conta apaga os orçamentos e as fotos dela. Orçamento encerrado ou parado sai depois de um prazo.

## Fora desta entrega
Pagamento pelo app, conversa dentro do app, orçamento para várias lojas de uma vez, transformar em pedido.

## Decisões tomadas na construção
- **Quem oferece:** `acceptsQuotes` (`src/lib/quote.ts`), a mesma regra na página e no servidor. Salão e banho e tosa com
  todos os preços fechados ficam só com o agendamento. Garagem sem produtos e "sob consulta" ficam fora.
- **Fotos** na tabela `QuotePhoto` (bytes), nunca em `Upload` nem no Blob, que são públicos. Saem só por
  `/api/orcamento/[id]/foto/[photoId]`; quem não pode recebe 404.
- **Link do cliente nunca vai para a loja** (nem na mensagem do WhatsApp nem no painel): com ele a loja aceitaria no
  lugar da pessoa. A loja recebe o link do painel; o cliente sem conta acha a resposta em Pedidos, no mesmo aparelho.
- **Painel em `/painel/pedidos/orcamentos`:** o aviso do atendente troca `/painel/pedidos` por `/equipe/<loja>`.
- **Prazo de guarda:** 90 dias sem mudança; aceito, 1 ano. Lembrete único à loja depois de 12 h, no cron da manhã.
- O desenho de 18/12 (`2026-12-18-projetos-orcamento-design.md`) tinha descartado modelo próprio, foto e proposta no
  app; este substitui aquela decisão. O item "sob orçamento" do catálogo continua entrando pela sacola como pedido.
