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

### Mapa do Google com a rota (opcional)

Sem estas chaves o mapa continua funcionando com o OpenStreetMap, sem a linha do
caminho. Siga a ordem: **a cota e o alerta vêm antes de ligar**.

O Vitraa para sozinho em 300 rotas e 300 mapas por dia (9.000 por mês), mas esse
limite só conta o que passa pelo Vitraa. A chave do navegador é pública por
natureza (todo site com mapa do Google entrega a sua), então quem segura o total é
a cota no console do Google.

Os nomes abaixo são os da documentação em inglês; no seu console podem aparecer
traduzidos.

1. **Projeto:** no [Google Cloud](https://console.cloud.google.com/projectselector2/home/dashboard),
   **Create Project**. Use um só para o mapa, separado do login.
2. **Faturamento:** ligue uma conta de cobrança ao projeto em
   [Billing](https://console.cloud.google.com/project/_/billing).
3. **APIs:** na [lista de APIs de mapas](https://console.cloud.google.com/project/_/google/maps-apis/api-list),
   abra **Maps JavaScript API** e clique em **Enable**. Repita com **Routes API**.
4. **Cota:** em [Google Maps Platform → Quotas](https://console.cloud.google.com/project/_/google/maps-apis/quotas),
   escolha a API, marque a cota **por dia** (não a por minuto), **Edit**, valor
   **300**, **Submit request**. Faça nas duas APIs e confira se o valor mudou.
   Se não houver cota por dia na lista, pare aqui e não ligue as chaves.
5. **Alerta de gasto:** em [Billing → Budgets & alerts](https://console.cloud.google.com/billing/budgets),
   **Create budget**, do tipo só alerta, mensal, neste projeto, com avisos por
   e-mail em 50%, 90% e 100%. O alerta avisa, mas **não corta** o gasto.
6. **Chave do navegador:** em [Keys & Credentials](https://console.cloud.google.com/projectselector/google/maps-apis/credentials),
   **Create credentials → API key**. Em **API restrictions**, só **Maps JavaScript
   API**. Em **application restriction**, **Websites**: `https://vitraa.com.br` e
   `https://*.vitraa.com.br`.
7. **Chave do servidor:** crie outra, só com **Routes API**. Ela é secreta: nunca vai
   ao navegador, a uma conversa nem ao repositório. A restrição **Websites** não serve
   para ela, porque quem chama é o servidor.
8. **Vercel:** só agora crie as duas variáveis em **Production** e faça **Redeploy**.
   O mapa só liga com as duas.

| Variável | Valor | Tipo na Vercel |
|---|---|---|
| `GOOGLE_MAPS_BROWSER_KEY` | chave do passo 6 | *Config* |
| `GOOGLE_ROUTES_KEY` | chave do passo 7 | *Secret* (o antigo *Sensitive*) |

**Custo:** o Google dá 10.000 usos grátis por mês em cada um dos dois serviços. Com
300 por dia o mês fica dentro da parte grátis; dá para aumentar depois, sabendo que
passa a poder custar. O dia do Google vira à meia-noite do Pacífico, não à de
Brasília. Quando a cota acaba, o mapa volta ao OpenStreetMap ou fica sem a linha até
o dia seguinte.

**Desligar:** apague as duas variáveis e faça **Redeploy**.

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
| Local › **Local exato** | GPS do "Usar minha localização" no endereço de entrega, enviado ao servidor e ao OpenStreetMap (Nominatim) e descartado. **Posição de quem entrega**: só se a pessoa permitir e ligar, em um pedido por vez, a caminho e com o app aberto (nunca em segundo plano). Fica guardada só a última, com a hora, até ela parar de compartilhar ou a entrega acabar; a que sobrar sai em até 2 dias. Quem vê é o cliente do pedido (ou quem tiver o link dele) e a loja. **Rota no mapa** (só com as chaves do Google ligadas): a posição de quem entrega, com permissão, vai ao Google Maps (Routes API) para calcular o trajeto; a posição usada só para isso e o trajeto não são guardados | Funcionalidade do app | Opcional |
| Informações pessoais › Nome | conta e pedidos | Funcionalidade, gerenciamento da conta, comunicação | Sim |
| Informações pessoais › E-mail, Telefone | conta e pedidos; depois da exclusão, só um código por 12 meses | Funcionalidade, gerenciamento da conta, comunicação, **prevenção de fraude, segurança e conformidade** | Sim (telefone no pedido) |
| Informações pessoais › Endereço | endereço de entrega (rua, número, cidade e UF vão ao OpenStreetMap/Nominatim, sem o bairro e sem os campos de nome, telefone, complemento e referência, para mostrar a entrega no mapa de quem entrega; com as chaves do Google ligadas, os mesmos campos da entrega vão ao Google Maps para traçar a rota); endereço da loja (lojista) | Funcionalidade | Só na entrega / lojista |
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
  OpenStreetMap/Nominatim (localização, endereços e mapas), Anthropic (IA: atendimento
  por e-mail, verificação de lojas, fotos de cardápio, enquadramento de imagens,
  conferência do ramo no cadastro), BrasilAPI/Minha Receita (CNPJ).

- **Google Maps** (só com as chaves ligadas): recebe o endereço da entrega, o
  ponto (ou endereço) da loja, a posição exata de quem entrega e, direto do aparelho de quem abre o mapa (quem entrega
  e o cliente), o endereço IP, dados do navegador e a região mostrada. Pelos termos
  dele (cláusula 4.4), o Google pode guardar e usar esses dados nos próprios produtos,
  então não é só um prestador: declare Local exato e Endereço também como
  **compartilhados**, finalidade **Funcionalidade do app**.
- Os termos do Google Maps Platform (cláusula 3.2.2) exigem que os termos de uso do
  app avisem que há conteúdo do Google Maps e apontem os
  [Termos Adicionais](https://maps.google.com/help/terms_maps/) e a
  [Política de Privacidade](https://policies.google.com/privacy) dele. Está em
  `/termos`, item 2: não tire de lá enquanto o mapa do Google existir no app.

**Anúncios:** o app **contém anúncios** (os "Destaques" pagos pelas lojas; veja
a resposta do questionário em `docs/play-store/README.md`). Não há redes de
anúncios, venda de dados nem rastreamento entre apps.
