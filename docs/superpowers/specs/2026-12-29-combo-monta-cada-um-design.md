# Combo em que o cliente monta cada um

## Por quê
Uma loja cadastrou "Combo 2 açaís" como item comum, com os grupos de adicionais. O cliente monta um só; a loja não sabe o que vai no segundo.
O combo feito ligando produtos já repete as escolhas por unidade, mas numa lista única e comprida, e no pedido as escolhas de cada um saem misturadas.

## O que passa a valer
1. **Item que vem mais de um** (`Product.build`): a loja diz "Vem 2, e o cliente monta cada um". As escolhas do item se repetem por unidade. O preço do item é o do conjunto; adicional pago soma em cada unidade.
2. **Montagem em passos** na ficha, para esse item e para o combo ligado: "Açaí 1", "Açaí 2". Um passo por vez, com o resumo do que já foi montado e "Repetir do Açaí 1".
3. **Pedido separado por unidade** em todo lugar que mostra as escolhas: sacola, WhatsApp, acompanhamento, painel, papel, agenda, e-mail e aviso.
4. **O app percebe sozinho**: nome ou descrição com mais de um ("2 açaís", "combo de dois", "dupla", "kit 3 pizzas") e escolhas no item → sugere ligar, com um toque. No cadastro, no conferente, na revisão da loja e no Assistente.
5. **Grupo repetido** no item ("Sabor" duas vezes): avisa no cadastro e na revisão da loja, e não deixa criar outro ao aplicar um grupo em vários itens.

## Regras
- `build`: `{ units: 2..6, name }` (JSON, null = comum). `name` = nome de cada unidade ("Açaí"), até 30 letras; vazio usa um nome tirado do nome do item, ou "Unidade".
- Só com pelo menos um grupo de escolha ou sabor descrito. Não vale com: itens ligados (`comboItems`, que já repete), kg/medida/quantidade (pack), serviço, sob orçamento, curso, receita. Nesses casos é ignorado na leitura e recusado ou limpo ao salvar.
- Ids: `m{u}-{id}` nas escolhas repetidas. Quem estava com a página aberta ou com o item na sacola antes de ligar escolhe de novo (a sacola já trata escolha que falta).
- Cada escolha gravada leva `unit` (o nome da unidade, "Açaí 1"). O `group` continua como hoje ("Açaí 1: Sabor"). Pedido antigo sem `unit` aparece como sempre apareceu.
- O servidor calcula tudo de novo a partir do produto; nada de `unit` ou preço vem do cliente.
- Limite de escolhas por linha igual na sacola e no servidor, e que caiba 6 unidades.
- Textos sem gênero nas unidades: "Açaí 1", nunca "1º/1ª".
- Nada muda sozinho nos produtos já cadastrados: o app sugere, a loja liga.

## Fora
Combo em que o cliente escolhe qual produto entra em cada vaga (o grupo de escolha por unidade já resolve o comum).

## Abordagens
- **Coluna própria e a mesma conta do combo (escolhida)**: a sacola, o pedido e o estoque já entendem grupos por unidade.
- Exigir que a loja ligue o mesmo produto 2 vezes: já existe, mas a loja não descobre, e não serve quando o tamanho só é vendido no combo. Continua valendo.
- Uma linha da sacola por unidade: quebra preço do combo, estoque e promoções.
