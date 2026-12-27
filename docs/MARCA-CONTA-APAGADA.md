# Código de conta apagada

Quando alguém apaga a conta, o Vitraa guarda por 12 meses um código embaralhado do WhatsApp, do e-mail e, em alguns casos,
do CPF ou CNPJ. O código não mostra os dados. Ele só responde "este dado novo é igual a um que já saiu?".

Código: `src/lib/erased-marks.ts`. Tabela: `ErasedMark` (só o código e a data em que ele some).

## Quando é guardado

| Quem saiu | O que vira código | Para quê |
|---|---|---|
| Cliente com pedido não cancelado | WhatsApp e e-mail, por loja em que comprou | não repetir cupom de primeira compra nem valer como amigo novo na indicação |
| Cliente que usou cupom de uma vez por cliente | WhatsApp e e-mail, por cupom usado | não repetir cupom de uso único |
| Loja suspensa ou recusada | CPF ou CNPJ, WhatsApp, telefone e e-mail, da loja e do dono | a loja não volta com outro cadastro sem uma pessoa olhar |
| Loja em situação normal | nada (se o dono também comprava, vale a parte de cliente) | |

O WhatsApp do cliente é o da conta e o de cada pedido.

A loja vira código quando sai do app, também se foi o admin que excluiu a loja e a conta do dono continua. Suspensão ou recusa
desfeita antes da saída não deixa código.

Não serve para propaganda, busca nem relatório, e as lojas não veem. A tabela não tem nome, conta nem motivo: olhando para
ela não dá para saber de quem é um código.

## O que acontece quando bate

- **Cupom:** é recusado na hora. O pedido segue sem ele.
- **Loja:** o cadastro novo espera uma pessoa da equipe, e o admin recebe um aviso. O sistema não aprova nem recusa sozinho.

## Prazo e faxina

Vale 12 meses, contados da saída. A faxina diária apaga o que venceu, e um código vencido já não conta mesmo antes dela.
Se a pessoa voltar, comprar de novo na mesma loja (ou tiver a loja nova suspensa ou recusada) e apagar a conta, o prazo daquele
código recomeça.

## Trocar o AUTH_SECRET

A chave do código sai do `AUTH_SECRET`. Se ele for trocado, os códigos já guardados param de bater: ninguém é barrado por
engano, mas a proteção recomeça do zero. As linhas antigas somem no prazo delas. Não há como refazer os códigos, porque os
dados já foram apagados. Troque sem medo se a chave vazar.

Quem tiver o banco e a chave juntos consegue testar se um dado tem código. Por isso continua sendo dado pessoal: não copie a
tabela para fora nem mostre os códigos em tela ou registro.

## Como o admin revê

O pedido chega pelo contato da página de privacidade. Antes de tudo, confirme que é mesmo a pessoa (responda ao e-mail da
conta nova ou ao WhatsApp dela).

- **Loja parada:** abra em **Admin › Lojas**. A verificação mostra "Cadastro repetido", sem dizer qual loja era (não dá para
  saber). Confira o documento e o contato e decida: aprovar ou recusar. Aprovar apaga os códigos daqueles dados: ela não para de novo por isso.
- **Loja suspensa:** o WhatsApp, o telefone e o e-mail ficam travados no painel até a loja ser reativada.
- **Loja no ar que troca o contato por um com código:** continua no ar, e o admin recebe um aviso.
- **Cupom recusado por engano** (ex.: o número era de outra pessoa): não há botão para tirar o código. Peça à loja um
  cupom que não seja de primeira compra nem de uso único, ou o desconto combinado direto com ela.
- **"Vocês guardam algo meu?"**: explique com o texto de `/privacidade#codigo`. Não confirme se existe código de alguém sem
  ter certeza de que é a própria pessoa.

## Se mudar o prazo ou os motivos

Mude junto: `/privacidade`, `/excluir-conta`, `src/lib/legal.ts` (textos e `TERMS_VERSION`), `src/lib/help.ts`,
`src/lib/support-inbox/agent.ts`, este arquivo e o formulário da Play (`docs/PUBLICAR-LOJAS.md`). O teste
`tests/unit/erased-texts.test.ts` confere o prazo em todos.
