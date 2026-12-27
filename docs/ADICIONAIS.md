# Adicionais da loja

Um grupo ("Adicionais", "Escolha o pão", "Molhos") é cadastrado uma vez e vale em quantos itens a loja quiser.
Mudou o preço ou acabou, muda em todos. Tela: **Painel › Produtos › Adicionais**.

## Como a loja usa

1. **Novo grupo** (ou um modelo do ramo): nome, o que o cliente pode escolher e quanto cada um soma no preço.
2. **Quantos o cliente escolhe?** Um obrigatório (o pão), um se quiser, ou vários ("quantos quiser" ou "até um número").
3. **Em quais itens vale**: marcar um por um ou a seção inteira.

No dia a dia, na mesma tela:

- **Acabou**: a chave Tem/Acabou. O cliente deixa de ver na hora, em todos os itens. Quem já tinha na sacola é avisado.
- **Preço**: tocar no valor e digitar. Apagar o valor pergunta antes de deixar de graça.
- **Desfazer** aparece no pé da tela depois de cada mudança, também ao apagar um grupo.

## O que o app pergunta antes

- Acabou a última opção de um grupo obrigatório: os itens dele param de vender até uma voltar. Eles aparecem no Início e em
  Produtos, no filtro "Não dá para pedir".
- O item passaria a custar R$ 0,00, porque o valor dele estava nas opções.
- O item já tem um grupo de mesmo nome só dele: trocar pela lista da loja ou deixar como está. Nunca ficam os dois.

## No cadastro do item

Em "Opções e adicionais", os grupos da loja são caixas de marcar. Mudar um deles ali pergunta se vale em todos os itens ou
só neste. **Criar novo** faz um grupo só do item, que pode ser guardado para usar em outros.

## Atendente

Em `/equipe/<loja>/produtos`, aba Adicionais: marca o que acabou e o que voltou. Preço e grupos são só do dono.

## Para quem mexe no código

- `AddonGroup` guarda o grupo; cada item tem uma cópia dele em `Product.options`, com `lib` = id do grupo. Salvar o grupo
  reescreve as cópias na mesma transação (`lib/addons-server.ts`), então pedido e sacola continuam lendo só o item.
- `off` = acabou. Só `saleOptions` (`lib/addons.ts`) tira do cliente; não filtre em outro lugar.
- `was` = ids antigos de uma escolha que virou da loja: sacola aberta antes disso continua valendo.
- Toda mudança passa por `apply`, que responde `CONFIRM` quando um item sairia de venda ou de graça.
