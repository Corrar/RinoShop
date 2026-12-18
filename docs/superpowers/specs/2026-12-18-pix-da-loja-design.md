# Pix da loja dentro do pedido

## Por quê
Chegar mais perto do iFood ("pagar pelo app") sem mudar as regras do Vitraa: grátis, sem
intermediador, o dinheiro vai direto para a loja. O Vitraa nunca segura dinheiro nem cobra taxa.

## O que o cliente e o lojista veem
- **Lojista (Minha loja):** campo opcional "Chave Pix para receber pelo app". Aceita e-mail,
  CPF, CNPJ, telefone ou chave aleatória (mesma validação da chave do admin, `normalizePixKey`).
  Vazio = recurso desligado, tudo como hoje.
- **Sacola:** com a chave cadastrada, a opção Pix ganha a linha "pelo app" e a dica
  "Você paga aqui no app quando a loja aceitar. O dinheiro vai direto para a loja."
  Sem chave, o Pix continua "na entrega" como hoje.
- **Acompanhamento do pedido (cliente):**
  - aguardando aceite: "O código Pix aparece aqui quando a loja aceitar o pedido";
  - aceito/pronto/entregue e ainda não pago: cartão "Pague com Pix" com QR, copia-e-cola
    (botão copiar), valor e nome da loja, e o botão "Já paguei";
  - depois do "Já paguei": "Você avisou que pagou. A loja confere e confirma.";
  - loja confirmou: "Pagamento confirmado pela loja";
  - cancelado com Pix avisado/confirmado: "Se você já pagou o Pix, a loja devolve o valor."
- **Painel (pedido):** selo "Pix pelo app", "Cliente avisou que pagou" ou "Pix recebido";
  botão "Confirmar Pix recebido" (e "Desfazer"). O "Já paguei" do cliente manda um aviso
  (push) para a loja conferir o banco. Ao cancelar pedido com Pix avisado/recebido, o diálogo
  lembra de devolver o valor.

## Regras
1. **Quando o QR aparece:** só depois do aceite (ACCEPTED, READY ou COMPLETED), nunca em NEW nem
   CANCELLED. Assim ninguém paga um pedido que a loja vai recusar (sem estorno automático).
2. **Valor fechado:** o QR leva o valor exato (`total`) quando nada está "a combinar": nenhum item
   com `priceType` FROM/QUOTE e, na entrega, `deliveryCharged` conhecido. Senão o código vai
   **sem valor** e o texto diz "Digite o valor combinado com a loja".
3. **Chave congelada no pedido:** `Order.pixKey` guarda a chave normalizada da loja no momento do
   pedido, só quando a forma é Pix e a loja tem chave. É isso que marca o pedido como "Pix pelo
   app"; trocar a chave depois não muda pedidos já feitos.
4. **BR Code estático** (o mesmo gerador já usado nos pagamentos do Vitraa): recebedor = nome da
   loja, cidade = cidade da loja, identificador `PED<número>`.
5. **"Já paguei"** grava `pixClaimedAt` uma vez só e avisa a loja. Não confirma nada.
6. **"Pix recebido"** é só da loja dona do pedido: grava/limpa `paidAt`. Só vale para pedido
   com `pixKey`.
7. O QR é gerado no aparelho do cliente (import dinâmico de `qrcode`); a resposta da API leva só
   o copia-e-cola, que muda junto com o status (a tela já se atualiza sozinha).

## Fora do escopo
Confirmação automática, estorno, intermediador de pagamento, push para o cliente quando a loja
confirma (a tela atualiza sozinha), relatórios de Pix.

## Anti-objetivos
O Vitraa recebendo ou repassando dinheiro; QR antes do aceite; cobrar taxa.

## Abordagens consideradas
- **Pix estático com a chave da loja (escolhida):** zero custo, zero cadastro em terceiros,
  confirmação manual pela loja (que já confere o banco hoje no Pix na entrega).
- **Intermediador com split (Mercado Pago):** confirmação automática, mas taxa por venda e conta
  de cada loja no intermediador. Bruno não quer cobrar nada agora.
- **QR antes do aceite (como o iFood):** mais rápido, mas exige estorno quando a loja recusa ou
  não atende; sem intermediador o estorno é manual e gera atrito. Fica para depois.

## Decisões minhas (autonomia autorizada)
Todas as regras acima; nomes de campo; textos.
