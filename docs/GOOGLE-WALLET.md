# Cartão fidelidade na Carteira do Google: como ligar em produção

O código já está no app, mas o botão **"Adicionar à Carteira do Google"** fica **escondido** até as
3 variáveis abaixo existirem na Vercel. Sem elas nada é enviado ao Google.

Com as 3 variáveis e **sem** `GOOGLE_WALLET_PUBLIC=1`, o recurso fica em **modo de demonstração**: só quem é
**admin** do Vitraa vê o botão (para testar). Os clientes só passam a ver depois que o Google aprovar a
publicação e a variável `GOOGLE_WALLET_PUBLIC` for criada com o valor `1` (passo 6). A pergunta sobre a
Carteira na página /ajuda também só aparece a partir daí.

## O que o recurso faz

- Na página da loja e no Perfil, o cliente logado toca em **Adicionar à Carteira do Google**
  (só aparece no Android e no computador; no iPhone fica escondido, porque lá não existe a Carteira do Google).
- O cartão vai para a Carteira com a cor, o logo e o nome do cartão da loja, os selos ("5 de 8"),
  quanto falta, os prêmios guardados e uma **faixa de selos** (imagem) igual à do app.
- O desenho: a cor do cartão é escurecida no mesmo tom quando o texto branco do Google ficaria difícil de ler, a
  frente mostra **Selos** e **Prêmio**, e os detalhes mostram o progresso, a regra e os atalhos para o Vitraa.
  Mudou o desenho da faixa no código? Troque `DESIGN` em `src/lib/wallet-stamps.ts`: os cartões salvos se atualizam
  quando o cliente ganha selo, abre a página da loja ou o lojista muda algo.
- Depois de salvo, o botão vira **"Salvo na Carteira do Google"**. Quem confirma é o próprio Google (campo
  `hasUsers` do cartão); se o cliente tirar o cartão da Carteira, o botão de adicionar volta.
- A cada selo novo a Carteira atualiza e mostra um aviso ("Novo selo! Faltam 2 pedidos para ganhar …").
  Prêmio liberado também avisa. No máximo 3 avisos por cartão a cada 24 horas; passou disso, o cartão
  atualiza sem aviso.
- **Perto da loja:** o cartão leva o ponto da loja no mapa, e o Google mostra o cartão na tela do celular de quem
  passa perto. A distância, o tempo e o texto são do Google. O cliente precisa ter dado à Carteira a localização
  "o tempo todo", exata, e as notificações. O lojista confere e marca o ponto em Painel › Cartão fidelidade.
  Loja sem endereço público ou com o programa pausado não manda o ponto.
- Lojista mudou a regra, a cor, o logo ou pausou o programa: os cartões salvos mudam junto.
- Loja removida ou conta excluída: o cartão fica inativo na Carteira.
- Para o Google vai só o **primeiro nome** do cliente. A faixa de selos não tem dado pessoal.
- Se o Google estiver fora do ar, o pedido, o selo e o prêmio funcionam do mesmo jeito; o erro aparece no
  painel de erros do admin com a mensagem começando por **"Google Wallet:"**.

## Passo 1: conta de emissor (Google Pay & Wallet Console)

1. Entre em <https://pay.google.com/business/console> com a conta Google do Vitraa.
2. Crie o perfil da empresa (nome **Vitraa**, site `https://vitraa.com.br`), se ainda não existir.
3. No menu, abra **Google Wallet API** e aceite os termos.
4. Anote o **Issuer ID** (um número comprido). Ele vai na variável `GOOGLE_WALLET_ISSUER_ID`.

## Passo 2: conta de serviço (Google Cloud)

No Google Cloud Console, no mesmo projeto do "Entrar com Google":

1. "APIs e serviços" → "Biblioteca" → procure **Google Wallet API** → **Ativar**.
2. "IAM e administrador" → "Contas de serviço" → **Criar conta de serviço** (nome: `vitraa-wallet`).
   Não precisa dar nenhum papel do Cloud a ela.
3. Abra a conta criada → aba **Chaves** → "Adicionar chave" → "Criar nova chave" → **JSON**.
   O arquivo baixa no computador. **Não mande esse arquivo para ninguém, nem no chat.**

## Passo 3: dar acesso da conta de serviço ao emissor

1. Volte ao Google Pay & Wallet Console → **Usuários** (ou "Users").
2. Convide o e-mail da conta de serviço (termina em `@...iam.gserviceaccount.com`) com acesso de
   **Desenvolvedor** (Developer).

## Passo 4: as 3 variáveis na Vercel

Vercel → projeto Vitraa → Settings → Environment Variables (ambiente **Production**):

| Variável | O que colocar |
| --- | --- |
| `GOOGLE_WALLET_ISSUER_ID` | o Issuer ID do passo 1 |
| `GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL` | o campo `client_email` do arquivo JSON |
| `GOOGLE_WALLET_PRIVATE_KEY` | o campo `private_key` do arquivo JSON, inteiro (de `-----BEGIN PRIVATE KEY-----` até `-----END PRIVATE KEY-----`). Pode colar com as quebras de linha ou com `\n` no lugar delas: os dois jeitos funcionam |

Marque as três como **Sensitive**. Depois faça um novo deploy (as variáveis só valem em deploy novo).
Apague o arquivo JSON do computador quando terminar.

## Passo 5: testar no modo de demonstração

Enquanto o Google não aprova a publicação, a conta fica em **modo de demonstração**: só as contas Google
cadastradas como usuárias do emissor (passo 3) ou como contas de teste no console conseguem salvar o cartão.

1. No celular Android, entre no Vitraa com a sua conta de **admin** (é a única que vê o botão nesta fase) e
   que também é usuária do emissor no console da Carteira.
2. Abra uma loja com cartão fidelidade ligado e toque em **Adicionar à Carteira do Google**.
3. A página do Google abre: salve o cartão. Ele mostra "[TEST ONLY]" no modo de demonstração; é normal.
4. Confira:
   - o cartão aparece na Carteira com a cor, o logo, o nome do cartão e "0 de N" selos;
   - faça um pedido de teste e conclua no painel: o cartão passa para "1 de N", a faixa de selos muda e
     chega o aviso de selo novo;
   - no admin, o painel de erros não tem nada começando com "Google Wallet:".

Se o botão mostrar "Não deu para falar com a Carteira do Google agora", veja o erro no painel de erros do
admin: normalmente é o passo 3 (conta de serviço sem acesso ao emissor) ou a chave colada pela metade.

## Passo 6: pedir a publicação

1. No Google Pay & Wallet Console → **Google Wallet API** → **Request publishing access** (pedir acesso
   de publicação).
2. O Google pede prints do fluxo. Mande: a página da loja com o botão, a página do Google de salvar e o
   cartão na Carteira.
3. O botão já é o **selo oficial "Adicionar a Carteira do Google"** em português do Brasil, baixado das
   diretrizes de marca da Google Wallet API (`public/wallet/adicionar-a-carteira-do-google.svg`). Não mude
   a cor, o texto nem a proporção do arquivo.
4. Depois de aprovado, crie na Vercel (Production) a variável `GOOGLE_WALLET_PUBLIC` com o valor `1` e faça
   um novo deploy: aí todo cliente com Android vê o botão e consegue salvar o cartão.

## O que conferir depois de ligar

- A faixa de selos precisa abrir sem login: `https://vitraa.com.br/api/wallet/stamps/...png`. Se a proteção
  contra robôs da Vercel (modo de desafio) estiver ligada, o Google pode não conseguir baixar a imagem:
  confira o cartão na Carteira depois de ligar o desafio.
- Para desligar o recurso, apague qualquer uma das 3 variáveis e faça deploy: o botão some e nada mais é
  enviado ao Google (os cartões já salvos continuam na Carteira, mas param de atualizar).
- Trocar a chave: crie uma chave nova na conta de serviço, troque `GOOGLE_WALLET_PRIVATE_KEY`, faça deploy
  e só então apague a chave antiga no Google Cloud.
