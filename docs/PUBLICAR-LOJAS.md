# Entrar com Google/Apple e publicar o Vitraa nas lojas

O código já está pronto. O que falta são contas e chaves que só o dono do Vitraa
pode criar. Os botões "Continuar com a Apple" e "Continuar com o Google" ficam
**escondidos** até as variáveis de cada um existirem na Vercel, então nada
quebra se você fizer só uma parte.

## 1. Entrar com o Google (grátis, ~15 min)

1. Acesse console.cloud.google.com, crie o projeto "Vitraa".
2. **APIs e serviços → Tela de consentimento OAuth**: tipo *Externo*, nome
   "Vitraa", e-mail de suporte, logo, domínio `vitraa.com.br`, links de
   `https://vitraa.com.br/privacidade` e `https://vitraa.com.br/termos`.
   Escopos: só `openid`, `email` e `profile` (não exigem verificação do Google).
   Clique em **Publicar app** (sai do modo "teste").
3. **Credenciais → Criar credenciais → ID do cliente OAuth → Aplicativo da Web**.
   - Origens JavaScript: `https://vitraa.com.br`
   - URI de redirecionamento: `https://vitraa.com.br/api/auth/google/callback`
4. Copie o *ID do cliente* e a *Chave secreta* para a Vercel (passo 3).

## 2. Entrar com a Apple (exige Apple Developer Program, US$ 99/ano)

Obrigatório para ir para a App Store: a Apple exige "Entrar com a Apple" em todo
app que oferece login com Google (diretriz 4.8).

1. Inscreva-se em developer.apple.com/programs (como pessoa física ou com CNPJ;
   com CNPJ precisa de número D-U-N-S, que é grátis mas demora alguns dias).
2. **Certificates, IDs & Profiles → Identifiers → App IDs → +**:
   `br.com.vitraa.app`, marque **Sign in with Apple** (habilite como primário).
3. **Identifiers → Services IDs → +**: `br.com.vitraa.web` (este é o
   `APPLE_CLIENT_ID`). Marque Sign in with Apple → Configure:
   - Primary App ID: `br.com.vitraa.app`
   - Domains: `vitraa.com.br`
   - Return URLs: `https://vitraa.com.br/api/auth/apple/callback`

   Ainda no Services ID, em **Server-to-Server Notification Endpoint**, coloque
   `https://vitraa.com.br/api/apple/notificacoes`. Por ali a Apple avisa quando a
   pessoa tira a permissão do Vitraa nos Ajustes do iPhone ou apaga o Apple ID: o
   Vitraa desliga a conta Apple dela e encerra as sessões (a conta e os pedidos
   ficam; ela pode entrar de novo).
4. **Keys → +**: nome "Vitraa SIWA", marque Sign in with Apple → Configure →
   `br.com.vitraa.app`. Baixe o arquivo `AuthKey_XXXXXXXXXX.p8` (**só dá para
   baixar uma vez**; guarde num lugar seguro). Anote o *Key ID*.
5. O *Team ID* aparece no canto superior direito da conta (10 caracteres).

Quando o cliente apaga a conta no Perfil, o Vitraa avisa a Apple e revoga o
acesso, como a App Store exige.

6. **E-mail oculto ("Ocultar meu e-mail")**: quem escolhe esconder o e-mail chega
   com um endereço `@privaterelay.appleid.com`. A Apple só repassa os e-mails do
   Vitraa (confirmação de pedido, troca de senha) se o remetente estiver
   cadastrado: **Certificates, IDs & Profiles → Services → Sign in with Apple
   for Email Communication → Configure → +** e cadastre o domínio
   `vitraa.com.br` e o endereço que envia os e-mails (o mesmo remetente
   configurado no Resend). A Apple confere o SPF do domínio, que o Resend já
   publica.
7. Coloque os 4 valores na Vercel (passo 3). Quem cola a chave é você: o
   conteúdo do `.p8` nunca deve ir para conversa, e-mail ou repositório. Com as 4
   variáveis o botão "Continuar com a Apple" aparece sozinho nas telas de entrar
   e de cadastro. Sem elas, ele fica escondido.

## 3. Variáveis na Vercel

Vercel → projeto → Settings → Environment Variables → **Production**. Marque
como *Sensitive*:

| Variável | Valor |
|---|---|
| `GOOGLE_CLIENT_ID` | ID do cliente do passo 1 |
| `GOOGLE_CLIENT_SECRET` | chave secreta do passo 1 |
| `APPLE_CLIENT_ID` | `br.com.vitraa.web` |
| `APPLE_TEAM_ID` | Team ID |
| `APPLE_KEY_ID` | Key ID |
| `APPLE_PRIVATE_KEY` | o conteúdo inteiro do `.p8` (de `-----BEGIN` a `END-----`) |

Depois, **Redeploy** a última produção. Os botões aparecem em `/entrar` e
`/cadastro`.

### Rota no mapa da entrega: Geoapify (opcional)

O mapa não precisa de chave: vem do OpenStreetMap e, no app de quem entrega, do
[OpenFreeMap](https://openfreemap.org/). A linha do caminho pelas ruas vem
da [Geoapify](https://www.geoapify.com/), com uma chave só. Sem a chave, o mapa
aparece sem a linha.

1. Abra [My projects](https://myprojects.geoapify.com/) e crie a conta (e-mail, Google
   ou GitHub). O plano grátis não pede cartão.
2. Clique em **Create project** e dê um nome. A primeira chave já vem criada, na aba
   **API keys**.
3. Não preencha **Allowed HTTP referrers** nem **Allowed origins**: quem usa a chave é
   o servidor, não o navegador.
4. Na Vercel, crie a variável em **Production**, do tipo *Secret* (o antigo
   *Sensitive*), e faça **Redeploy**.

| Variável | Valor |
|---|---|
| `GEOAPIFY_KEY` | a chave do passo 2. É secreta: nunca vai ao navegador, a uma conversa nem ao repositório |

**Limite:** o plano grátis dá 3.000 créditos por dia, e cada rota ou endereço gasta 1.
O Vitraa para sozinho em 2.500 por dia. Quando acaba, o mapa fica sem a linha até o dia
seguinte. A Geoapify não corta na hora: se o uso passar sempre do plano, ela avisa por
e-mail e pode bloquear a conta, então use um e-mail que alguém leia.

**Crédito:** no plano grátis, "Powered by Geoapify" com link é obrigatório perto do
mapa, junto com os créditos do próprio mapa. Não tire da tela.

**Desligar:** apague a variável e faça **Redeploy**.

## 4. Play Store (Android) — conta de desenvolvedor US$ 25, uma vez

O Vitraa já é um PWA completo (ícones, tela de abertura, offline), então o app
Android é uma *Trusted Web Activity*: um invólucro que abre o site em tela cheia,
sem barra do navegador, e se atualiza sozinho a cada deploy.

1. Crie a conta em play.google.com/console. Contas pessoais novas precisam de
   um **teste fechado com 12 testadores por 14 dias** antes da produção; contas
   de empresa (CNPJ) não. Guia e mensagem de convite: `docs/play-store/TESTADORES.md`.
2. Em pwabuilder.com, digite `https://vitraa.com.br` → **Package for stores →
   Android → Google Play**. Em *Options*:
   - **Package ID:** `br.com.vitraa.app`
   - **App name:** `Vitraa` · **Short name:** `Vitraa`
   - **Start URL / Launch URL:** `/?app=android` (é assim que o site sabe que
     abriu pelo app; ver "Modo app Android" abaixo)
   - **Signing key:** *Create new*. Baixe o pacote, que traz o `.aab`, a chave
     de assinatura e um arquivo com as senhas. **Guarde a chave e as senhas**
     num lugar seguro (sem elas não dá para publicar atualizações do invólucro).
3. No Play Console: crie o app, envie o `.aab`, ative **Assinatura de apps do
   Google Play**. Em *Integridade do app → Assinatura do app*, copie a impressão
   digital **SHA-256** da chave de assinatura do app.
4. Na Vercel, adicione:
   - `ANDROID_PACKAGE_NAME` = `br.com.vitraa.app`
   - `ANDROID_CERT_SHA256` = a impressão SHA-256 (se tiver também a da chave de
     upload, separe as duas por vírgula)

   Redeploy e confira `https://vitraa.com.br/.well-known/assetlinks.json`. Sem
   isso o app abre com a barra de endereço no topo.
5. Preencha a ficha com os textos e imagens de `docs/play-store/README.md`
   (ícone, gráfico 1024 x 500, 6 capturas 1080 x 1920, descrições, questionários),
   a **Segurança dos dados** (abaixo) e o link da política:
   `https://vitraa.com.br/privacidade`.
6. Em **Países/regiões**, marque **somente Brasil** (o app fica fora da União
   Europeia e do Reino Unido, onde a Play exige mais dados de quem publica).

O login com Google e Apple funciona normalmente dentro da TWA, porque ela usa o
Chrome do aparelho.

### Modo app Android (regra de pagamentos da Play)

A Play exige o faturamento dela para venda de bens ou serviços **digitais** dentro
do app. Os pedidos dos clientes são bens físicos e serviços presenciais, então
seguem normais. Mas o **plano** e os **destaques** do lojista são serviços
digitais pagos por PIX. Por isso, quando o Vitraa abre pelo app Android:

- as telas de plano, destaques e pagamento mostram "Contratação indisponível no
  app", **sem link nem instrução para pagar por fora** (isso também é proibido);
- as ações de assinar, comprar destaque e gerar novo PIX recusam o pedido
  (voltar para um plano grátis continua liberado: não é compra);
- o menu e a barra de abas não mostram Destaques nem o selo de pagamento
  pendente, e o Início troca o atalho de Destaques por Divulgar;
- a tela Plano mostra só o plano atual e o uso, sem lista de planos, preços,
  pagamentos ou aviso de lançamento; o cadastro de empresa não mostra o preço;
- o lojista continua vendo o plano atual, os limites e os números dos destaques.

Como o site sabe: o endereço de abertura do app tem `?app=android` (passo 2) e o
Chrome avisa que veio do app na primeira abertura. O site guarda um cookie de
sessão. Se o mesmo cookie aparecer numa aba comum do Chrome, ele é apagado e o
site volta ao normal. Para conferir: abra `https://vitraa.com.br/?app=android` no
celular, vá em Painel → Plano e veja o aviso, sem preços; depois abra o site sem o
`?app=android` numa aba nova.

## 5. iPhone sem App Store: o app instalado pelo Safari (já funciona)

Não precisa de conta da Apple. No iPhone, o Vitraa vira app pelo Safari (ou pelo
Chrome no iOS 16.4+): **Compartilhar → Adicionar à Tela de Início**. A página
`/baixar` ensina o passo a passo. Instalado, o app tem:

- ícone próprio e abre em tela cheia, sem a barra do navegador;
- tela de abertura vermelha com o logotipo (para mudar a arte, edite
  `scripts/gen-apple-splash.mjs` e rode `node scripts/gen-apple-splash.mjs`);
- notificações de pedido (iOS 16.4 ou mais novo, só no app instalado; o app pede
  a permissão na hora certa e avisa quem ainda está no Safari);
- espaço da barra de cima e do traço de baixo do iPhone respeitado (safe area);
- campos sem o zoom automático do iPhone ao tocar.

## 6. App Store (iPhone) — usa a mesma conta do passo 2

A Apple **não aceita** um app que é só o site embrulhado (diretriz 4.2), e o
Google **bloqueia** login dentro de WebView embutido no iPhone. O caminho
recomendado:

1. Um app **Capacitor** (`br.com.vitraa.app`) que abre o Vitraa e acrescenta
   recursos nativos: notificações push nativas, compartilhar, abrir WhatsApp e
   mapas, tela de abertura e ícone próprios.
2. O login com Google/Apple abre o navegador do sistema (`ASWebAuthenticationSession`)
   e volta para o app por *universal link*. Para isso, na Vercel:
   - `IOS_BUNDLE_ID` = `br.com.vitraa.app` (usa o `APPLE_TEAM_ID`)

   e confira `https://vitraa.com.br/.well-known/apple-app-site-association`.
3. Compilar e enviar para a App Store exige **um Mac com Xcode** ou um serviço
   de build em nuvem com macOS (ex.: Codemagic, Ionic Appflow, GitHub Actions
   com runner macOS).
4. Já atendido pelo Vitraa (a revisão da Apple confere):
   - Entrar com a Apple ao lado do Google ✔
   - Apagar a conta dentro do app (Perfil → Segurança; lojista também em
     Minha conta, no painel), revogando a Apple ✔
   - Política de privacidade e termos públicos ✔
   - Contato de suporte ✔
   - Pagamento por PIX/entrega fora da App Store é permitido para bens
     físicos e serviços do mundo real (diretriz 3.1.3(e)) ✔
5. Em App Store Connect, crie uma **conta de demonstração** de cliente para o
   revisor (nunca a do admin) e preencha os **Rótulos de privacidade**.

## Segurança dos dados / Rótulos de privacidade

Confere com o código e com `/privacidade`. Se mudar o que o app coleta, mude os
três juntos. Use os nomes das categorias do formulário da Play (na Apple, os
rótulos equivalentes).

**Perguntas gerais**

- Coleta ou compartilha dados: **sim**. Criptografados em trânsito: **sim** (HTTPS).
- Pessoa pode pedir a exclusão dos dados: **sim**.
- **URL para excluir a conta** (campo obrigatório, apps com criação de conta):
  `https://vitraa.com.br/excluir-conta`. A página abre sem login, cita o Vitraa,
  mostra o passo a passo no app e no site (cliente e lojista), o pedido por
  e-mail para quem não consegue entrar (atendimento@vitraa.com.br, até 15 dias)
  o que é apagado e o que fica guardado. Pedido por e-mail: o admin exclui em
  **Admin › Usuários › Excluir conta**.
- Fica algum dado depois da exclusão: **sim**, e a página da URL acima diz isso.
  Se o formulário ou o revisor perguntar o motivo: **segurança, prevenção de
  fraude e obrigação legal**. São os pedidos no caixa da loja (sem nome, telefone
  e endereço), os contratos da rede de motoboys no prazo deles e, por 12 meses, um
  código embaralhado do WhatsApp, e-mail e CPF/CNPJ que não mostra os dados
  (`docs/MARCA-CONTA-APAGADA.md`).

**Dados coletados** (todos vinculados à conta quando a pessoa está logada; nenhum
usado para publicidade nem rastreamento entre apps; nenhum vendido)

| Categoria da Play | O que é | Finalidade | Obrigatório? |
|---|---|---|---|
| Local › **Local exato** | GPS do "Usar minha localização" no endereço de entrega, enviado ao servidor e ao OpenStreetMap (Nominatim) e descartado. **Posição de quem entrega**: só se a pessoa permitir e ligar (a escolha vale para as próximas entregas, até ela desligar), em um pedido por vez, a caminho e com o app aberto (nunca em segundo plano). Fica guardada só a última, com a hora, até ela parar de compartilhar ou a entrega acabar; a que sobrar sai em até 2 dias. Quem vê é o cliente do pedido (ou quem tiver o link dele) e a loja. **Rota no mapa** (só com a chave da Geoapify ligada): a posição de quem entrega, com permissão, vai à Geoapify para calcular o trajeto; a posição usada só para isso e o trajeto não são guardados | Funcionalidade do app | Opcional |
| Informações pessoais › Nome | conta e pedidos | Funcionalidade, gerenciamento da conta, comunicação | Sim |
| Informações pessoais › E-mail, Telefone | conta e pedidos; depois da exclusão, só um código por 12 meses | Funcionalidade, gerenciamento da conta, comunicação, **prevenção de fraude, segurança e conformidade** | Sim (telefone no pedido) |
| Informações pessoais › Endereço | endereço de entrega (rua, número, cidade e UF vão ao OpenStreetMap/Nominatim, sem o bairro e sem os campos de nome, telefone, complemento e referência, para mostrar no mapa um pedido oferecido a quem entrega; com a chave da Geoapify ligada, os mesmos campos vão a ela para traçar a rota); endereço da loja (lojista) | Funcionalidade | Só na entrega / lojista |
| Informações pessoais › Outras informações | CPF/CNPJ e razão social do lojista (de loja suspensa ou recusada, um código por 12 meses depois da exclusão) | Prevenção de fraude, segurança | Só lojista |
| Fotos e vídeos › Fotos | fotos de produtos, logo, capa, banner e de cardápio (lojista); foto na avaliação e no pedido de orçamento (cliente) | Funcionalidade | Opcional |
| Mensagens › Outras mensagens no app | mensagens ao atendimento por e-mail | Suporte | Opcional |
| Atividade no app › Interações no app | cliques em WhatsApp, cupons, favoritas, destaques; páginas vistas (Vercel Analytics) | Análise, funcionalidade | Sim |
| Atividade no app › Histórico de pesquisa no app | buscas (ligadas à conta quando logado) | Funcionalidade, análise | Sim |
| Atividade no app › Outros conteúdos gerados pelo usuário | avaliações com comentário, observações e respostas do pedido, texto do pedido de orçamento | Funcionalidade | Opcional |
| Informações financeiras › Histórico de compras | pedidos (itens, valores, forma de pagamento e, se ela mudar na entrega, a de antes, quando e quem mudou) | Funcionalidade | Sim |
| Informações financeiras › Outras informações financeiras | anotações de gastos e ganhos de quem entrega (tipo, valor, dia e observação). Não é compartilhado: só a própria pessoa vê. Sai quando ela apaga a anotação ou a conta | Funcionalidade | Opcional |
| Informações e desempenho do app › Registros de falhas e Diagnóstico | erros do app (30 dias), Speed Insights | Análise | Sim |
| IDs do dispositivo ou outros IDs | endereço das notificações (push) do navegador | Funcionalidade (avisos) | Opcional |

**Compartilhamento** (a Play não conta como "compartilhar" o envio a prestadores
que tratam os dados em nome do Vitraa, mas deixe isso claro na política):

- A **loja do pedido** recebe nome, WhatsApp, endereço, itens, respostas e
  observações: é a finalidade do app (o usuário escolhe a loja). Declare como
  compartilhado em Nome, Telefone, Endereço, Histórico de compras, Fotos (pedido
  de orçamento) e Outros conteúdos gerados pelo usuário, finalidade **Funcionalidade do app**.
- A **posição de quem entrega** aparece para o cliente do pedido (ou quem tiver o
  link dele) e para a loja. Declare como compartilhado em Local exato, finalidade
  **Funcionalidade do app**. No formulário, o Local exato é **coletado** e **não**
  é "processado de forma temporária", porque a última posição fica no banco.
- Prestadores (tratamento em nome do Vitraa): Vercel (hospedagem, fotos,
  analytics), Neon (banco), Resend (e-mails), Google e Apple (login, avisos),
  OpenStreetMap/Nominatim (localização, endereços e mapas), OpenFreeMap (mapa do app de
  quem entrega; Hyperknot Software, da Hungria), Geoapify (rota da entrega;
  KEPTAGO LTD, do Chipre, com
  [acordo de tratamento de dados](https://www.geoapify.com/data-processing-agreement/)), Anthropic (IA: atendimento
  por e-mail, verificação de lojas, fotos de cardápio, enquadramento de imagens,
  conferência do ramo no cadastro), BrasilAPI/Minha Receita (CNPJ).

**Anúncios:** o app **contém anúncios** (os "Destaques" pagos pelas lojas; veja
a resposta do questionário em `docs/play-store/README.md`). Não há redes de
anúncios, venda de dados nem rastreamento entre apps.
