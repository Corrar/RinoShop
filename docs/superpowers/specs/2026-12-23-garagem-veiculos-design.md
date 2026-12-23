# Garagem: loja que vende carros, motos e caminhões

## Pedido
"Deixe o app também para garagista, onde o garagista coloca os carros que tem, os detalhes, formas de
pagamento, contato para negociar, se aceita troca e se já foi vendido ou ainda não. Permite colocar várias
fotos do mesmo carro."

## Caminhos pensados
1. **Usar o produto comum** com campos a mais. Descartado: produto entra na sacola, tem estoque, combo e
   entrega. Carro é negociado, não vai para a sacola.
2. **Usar "Trabalhos realizados"** (já aceita várias fotos). Descartado: não tem preço, km, situação nem busca.
3. **Modelo próprio `Vehicle`** + chave `Store.sellsVehicles`. Escolhido: não mexe em nenhuma outra loja e
   a garagem pode continuar vendendo produtos e serviços ao lado.

## Como fica
- **Ligar:** Painel › Como aparece › "Vendo carros, motos ou caminhões", ou no cadastro (ramo Automotivo; a
  pesquisa "garagem de carros" já liga sozinha). Sem a chave, nada muda na loja.
- **Painel › Veículos:** lista com capa, situação e contatos recebidos; um toque para Reservado, Vendido ou voltar
  a vender. O formulário começa com as formas de pagamento, troca e contato do último veículo.
- **Ficha:** tipo, marca, modelo, versão, ano, km, preço (vazio = "A combinar"), combustível, câmbio, cor,
  opcionais, descrição, até 20 fotos, pagamento + condição, troca + observação, contato próprio (opcional).
- **Página da loja:** seção Veículos com ordenar e procurar; janela com as fotos, a ficha, "Negociar no WhatsApp"
  (mensagem com o carro e o link), "Propor troca" e Ligar. Link `?veiculo=<id>` com prévia de foto e preço.
- **Vendido:** sai da busca na hora; na loja fica no fim com a faixa "Vendido", sem preço e sem contato, por 30 dias.
- **Busca:** o veículo aparece nos itens, com foto, e abre direto na ficha.

## Fora desta entrega
Página única com os carros de todas as garagens, simulação de financiamento, consulta FIPE, limite por plano.
