# Cartão fidelidade com a cara da loja e no Google Wallet

Data: 17/12/2026 · Aprovado por Bruno ("Pode seguir") no desenho proposto na conversa.
Revisão 2 (17/12/2026): Bruno pediu "design melhor e personalizável podendo definir qual a
recompensa do cartão e quantidade de selos" — entram estilos de cartão e o tipo de recompensa
(produto grátis, % ou R$). Mockup: `cartao-fidelidade-design-v2.png` enviado na conversa.
Revisão 3 (17/12/2026): Bruno mandou a página da Carteira do Google e pediu "esse nível de
design". Linguagem visual nova: cor chapada, formas redondas grandes e suaves, muito respiro,
tipografia leve (Inter Display média/regular), sem texturas nem picote. Mockup v3:
`cartao-fidelidade-design-v3.png`. Os 4 estilos passam a se chamar Cor, Foto, Escuro e Claro.

## Por quê

Hoje todo cartão fidelidade do Vitraa é igual: vermelho Vitraa, com a etiqueta do logo
do Vitraa como prêmio. O lojista quer que o cartão seja **da loja dele** (a doceria, o
açaí, o pet shop), e o cliente quer o cartão **na Carteira do celular**, junto dos cartões
do banco e das passagens, para lembrar da loja e ver quantos selos faltam sem abrir o app.

Sucesso: o cliente reconhece a loja ao olhar o cartão (cor e logo dela) e, no Android,
toca "Adicionar à Carteira do Google" e vê os selos atualizarem sozinhos a cada pedido.

## Objetivos

1. **Cartão personalizado por loja**, sem trabalho obrigatório para o lojista: por padrão
   usa a cor da marca (`Store.brandColor`) e o logo (`Store.logoUrl`) que a loja já cadastrou.
2. **Ajuste opcional no Painel › Fidelidade**, com prévia ao vivo: estilo do cartão, cor,
   ícone do selo, nome do cartão, **quantidade de selos** e **qual é a recompensa**.
3. **Recompensa à escolha da loja**: um produto grátis do cardápio, desconto em % (como hoje)
   ou desconto em R$.
4. **Google Wallet**: botão "Adicionar à Carteira do Google" para o cliente; o cartão no
   celular se atualiza quando ganha selo, quando usa o prêmio e quando o prêmio volta
   (pedido cancelado).

## Fora do escopo (desta entrega)

- **Apple Wallet.** Exige Apple Developer Program (US$ 99/ano), que ainda não existe
  (nenhuma variável `APPLE_*` na Vercel). Entra numa próxima entrega, quando a conta existir.
  O desenho deixa o caminho aberto (botão por plataforma), mas nada da Apple é construído agora.
- **Selo no balcão** (lojista escaneando o cartão para compra feita na loja física). Decidido
  fora: os selos continuam só nos pedidos concluídos pelo app, com as regras atuais.
- Mudar as regras de ganhar selo (1 selo por pedido concluído no app, no máximo 1 por dia,
  pedido mínimo, dono não ganha, máximo de 3 prêmios guardados, prêmio não soma com cupom,
  cancelamento devolve o prêmio). A meta continua de 3 a 30 selos, só fica mais visível.

## Não pode acontecer (anti-objetivos)

- Cartão ilegível: texto branco em cor clara ou texto escuro em cor escura.
- O botão do Wallet aparecer sem as chaves configuradas, ou falhar e travar a tela, o pedido
  ou a concessão do selo. **O Wallet nunca bloqueia o fluxo do pedido**: sincronização é
  "melhor esforço", em segundo plano, com erro registrado (ErrorLog) e não propagado.
- Dados pessoais além do necessário no cartão do celular: só o primeiro nome do cliente.
- Alguém conseguir o cartão de outra pessoa (o link de salvar exige login e ser o dono do cartão).

## Como está hoje (para quem vai construir)

- Regras puras: `src/lib/loyalty.ts`. Servidor: `src/lib/loyalty-server.ts` — os selos e
  prêmios mudam em `awardStamp`, `spendReward`, `refundReward` e `applyLowerGoal` (este último
  em massa, quando o lojista baixa a meta).
- Visual: `src/components/site/loyalty/stamp-card.tsx` (`StampRow` com `tone` "red"/"light",
  `StoreLoyaltyCard`, `BrandTag`). Usado na página da loja, no Perfil, na sacola
  (`checkout-fields.tsx`) e no painel (`loyalty-form.tsx`, `painel/fidelidade/page.tsx`).
- Modelos: `Store.loyalty*` e `LoyaltyCard` em `prisma/schema.prisma`. Migrations rodam no
  build da Vercel (`vercel-build` → `scripts/migrate.mjs`).
- `jose` já está nas dependências (assinatura RS256 de JWT), sem precisar de biblioteca do Google.

## Abordagens consideradas

1. **Só cor e logo automáticos** (sem opções no painel). Menos trabalho, mas o lojista não
   consegue nem ajustar uma cor que fica feia no cartão. Descartada.
2. **Automático + ajuste opcional no painel (escolhida).** Funciona sozinho para quem não
   mexe; quem quer ajusta cor, ícone e nome com prévia.
3. **Editor livre** (imagem de fundo, fontes, layout). Mais risco de cartão ilegível e de
   conteúdo impróprio; muito trabalho para pouco ganho agora. Descartada.

Wallet: Google primeiro (conta de emissor grátis); Apple quando houver a conta paga.
Implementação do Google pela API REST + JWT assinado com `jose` (sem SDK do Google).

## O que se vê

### Cartão da loja (página da loja, Perfil, prévia do painel)

Formato de cartão de crédito (proporção ~1,58:1), cantos bem arredondados (~30 px em 560 px
de largura), sem sombra pesada, no estilo dos cartões da Carteira do Google.

```
┌──────────────────────────────────────────┐
│ (logo)  Doceria da Ana            vitraa │  ← nome (peso médio) + nome do cartão (regular)
│         Clube da Doceria          ◜‾‾‾◝  │  ← círculos grandes e translúcidos ao fundo
│                                          │
│ (●)(●)(●)(●)(●)( 6 )( 7 )[🎁]             │  ← selos: cheio = círculo sólido com ícone;
│                                          │     vazio = anel fino com o número
│ Prêmio                              5/8  │  ← contador grande e leve, como número de cartão
│ 1 Bolo de pote de ninho                  │
└──────────────────────────────────────────┘
```

Sem barra de progresso nem picote: os selos já mostram o progresso.

**Quatro estilos** (o lojista escolhe; padrão "Cor"):

| Estilo | Fundo | Selos cheios | Uso típico |
|---|---|---|---|
| Cor | cor chapada do cartão com 2 círculos grandes em branco translúcido | branco (ou tinta) com o ícone na cor do cartão | padrão, qualquer loja |
| Foto | cor do cartão à esquerda, foto de capa da loja à direita, fundida por degradê; selos em 2 linhas na parte da cor | como em Cor | loja com capa bonita |
| Escuro | grafite (#202124) com um círculo grande na cor do cartão | cor do cartão | açaí, hamburgueria, barbearia |
| Claro | branco, borda fina, círculos suaves na cor do cartão | cor do cartão (escurecida se clara demais) | visual limpo |

- "Foto" sem foto de capa cai em "Cor". A foto de capa já passa pelo recorte/enquadramento
  que existe hoje.
- Contraste numa função pura testada. No **Cor** e no **Foto** segue a regra que o cartão já usa
  ("no vermelho, texto pequeno vai em tinta; branco só no título grande"):
  - **título grande** (nome da loja, negrito ≥ 19 px): branco se o branco der ≥ 3:1, senão tinta;
  - **texto pequeno e números**: branco ou tinta (#121211), o que der mais contraste;
  - **selos cheios**: branco se o branco der ≥ 2,5:1 com o fundo, senão tinta; o ícone dentro
    do selo vai na cor do fundo;
  - assim o vermelho padrão (#EE5641) continua com título branco e texto pequeno em tinta.
  - Nos estilos de fundo fixo (Escuro, Claro) o texto é sempre tinta ou branco do próprio
    estilo; só os selos, a barra e o chip do prêmio usam a cor, escurecida até ≥ 2:1 com o fundo
    quando ela for clara demais. *(decisão minha)*
  - o aviso de "pouco contraste" no painel aparece no Cor/Foto quando nem branco nem tinta
    chegam a 4,5:1 no texto pequeno.
- Selos: círculo sólido com o ícone escolhido (sem girar; a animação ao carimbar continua). Ícone "logo" = miniatura redonda do logo da loja; sem logo, cai em "check".
  Vazios: tracejados com o número.
- Último espaço: o prêmio (ícone de presente, quadrado arredondado), no lugar da etiqueta do Vitraa.
- Grade de selos: até 8 numa linha; de 9 a 16 em 2 linhas; de 17 a 30 em 3 linhas, com o mesmo
  número por linha (os selos diminuem para caber). No estilo Foto, uma linha a mais, porque os
  selos ocupam só a parte da cor. *(decisão minha)*
- Rodapé: "Prêmio" + texto do prêmio à esquerda; contador "5/8" grande e leve à direita.
- Prêmio disponível: a marca "vitraa" dá lugar a uma pílula "✦ Prêmio liberado" e o rodapé diz
  "Prêmio liberado". A marca "vitraa" pequena fica no canto superior direito nos demais casos.
- Perfil: os cartões do cliente em lista; a página da loja mostra o cartão dela. (A pilha de
  cartões do mockup é só ilustração.)
- Fundo claro (sacola, rastreio do pedido): o cartão aparece em tamanho menor, com o mesmo estilo.

### Painel › Fidelidade

O bloco do programa vira um editor com prévia ao vivo ao lado (no celular, prévia em cima):
- **Visual**: botões segmentados Cor | Foto | Escuro | Claro. "Foto" desabilitado com dica
  quando a loja não tem foto de capa. Controles no padrão do Material 3 (segmentados com ✓,
  chips para os ícones, − / + redondos), em tons do Vitraa.
- **Cor**: "Cor da marca" (padrão) + algumas cores prontas + outra cor (#RRGGBB). Aviso se a cor
  tiver pouco contraste (o cartão ainda funciona porque o texto se adapta).
- **Ícone do selo**: Logo da loja (padrão se houver logo), Check, Estrela, Coração, Café,
  Pizza, Bolo, Pata, Tesoura (9 opções; o check é o padrão sem logo).
- **Quantidade de selos**: botões − / + (3 a 30) e atalhos 5, 8, 10, 12, 15. Já existe
  (`loyaltyGoal`); só sobe para o topo do editor.
- **Recompensa**: botões segmentados Produto | % | R$.
  - Produto grátis: lista de produtos do cardápio com foto, nome e preço. Só aparecem os de
    **preço fechado** e disponíveis (sem "a partir de" nem "sob orçamento"). Nota: "O cliente
    ganha 1 unidade. Na sacola, o desconto é o preço do produto."
  - Desconto em %: 5 a 100 % e teto opcional em R$ (os campos de hoje).
  - Desconto em R$: valor de R$ 1 a R$ 500.
- **Nome do cartão** (opcional, até 30 caracteres; ex.: "Clube da Doceria"). Vazio = "Cartão fidelidade".
- Frase do que o cliente vê, montada das escolhas: "A cada 8 pedidos, ganhe 1 Bolo de pote
  de ninho." / "… ganhe 40% off (até R$ 30)." / "… ganhe R$ 20 de desconto."
- Pedido mínimo para ganhar selo e ligar/pausar o programa continuam como hoje.

### Google Wallet (cliente)

- Botão oficial "Adicionar à Carteira do Google" (selo da Google, em português) no cartão da
  loja e em cada cartão do Perfil. **Vale antes do primeiro selo**: qualquer cliente logado
  pode adicionar o cartão de uma loja com programa ligado (o objetivo é lembrar da loja); se
  ainda não houver `LoyaltyCard`, a rota de salvar cria com 0 selos. O Perfil passa a mostrar
  também os cartões salvos no Wallet, mesmo com 0 selos. O dono da loja não vê o botão na
  própria loja. *(decisão minha, depois da revisão)*
- Toque → o servidor garante a classe da loja e o objeto do cliente no Google e devolve o
  link `https://pay.google.com/gp/v/save/{jwt}`; o navegador abre o link.
- No celular (mockup `cartao-carteira-google.png`), dentro do modelo fixo de cartão
  fidelidade do Google:
  - frente: logo + nome da loja, linha fina, nome do cartão grande, "Selos 5 de 8" |
    "Faltam 3 pedidos", "Cliente Marina" | "Prêmios 0";
  - **faixa de selos** embaixo (a imagem grande do cartão): os mesmos selos do app — logo ou
    ícone da loja nos ganhos, anel com número nos que faltam, presente no último e a pílula
    "Prêmio liberado" quando houver prêmio;
  - detalhes abaixo do cartão: "Prêmio — 1 Bolo de pote de ninho a cada 8 pedidos",
    "Loja — Fazer pedido no Vitraa" (link para `/loja/{slug}`), "Como funciona" (a regra).
- **Aviso de selo novo**: quando o cliente ganha selo, a Carteira mostra uma notificação
  ("Novo selo! Faltam 2 pedidos para ganhar 1 Bolo de pote de ninho."), pelo recurso de
  aviso do próprio Google, respeitando o limite de avisos dele; prêmio liberado também avisa.
  Se o limite estourar, o cartão atualiza sem aviso. *(decisão minha; o mecanismo exato —
  mensagem com notificação ou aviso de mudança de campo — é conferido na documentação do
  Google na hora de construir)*
- Escondido no iPhone (até a Apple entrar) e quando faltar alguma chave.

## Regras e dados

### Novos campos (migration)

- `Store.loyaltyCardColor String?` — `#RRGGBB` validado; `null` = usa `brandColor`.
- `Store.loyaltyStampIcon String?` — um de `logo|check|star|heart|coffee|pizza|cake|paw|scissors`;
  `null` = `logo` se houver logo, senão `check`. Valor desconhecido = mesmo padrão.
- `Store.loyaltyCardName String?` — até 30 caracteres, sem quebra de linha.
- `Store.loyaltyCardStyle String?` — um de `color|photo|dark|light`; `null` ou valor
  desconhecido = `color`; `photo` sem `coverUrl` = `color`.
- `Store.loyaltyRewardType String @default("PERCENT")` — `PERCENT|FIXED|PRODUCT`. Lojas que já
  têm programa continuam em PERCENT, sem mudança para o cliente.
- `Store.loyaltyRewardAmount Int?` — centavos, para FIXED (100 a 50.000).
- `Store.loyaltyRewardProductId String?` — para PRODUCT; `onDelete: SetNull` se o produto sumir.

### Recompensa por tipo

Função pura `rewardFor(rules, cart)` testada, usada na sacola, no servidor do pedido e nos textos:
- **PERCENT** (hoje): `round(subtotal × % / 100)`, limitado pelo teto se houver.
- **FIXED**: `min(valor, subtotal)` — nunca deixa o pedido negativo; a taxa de entrega não entra.
- **PRODUCT**: vale só se o produto do prêmio estiver na sacola; desconto = preço unitário atual
  dele (preço promocional se houver), **sem adicionais/variações**, 1 unidade, limitado ao
  subtotal. Sem o produto na sacola, a sacola mostra "Seu prêmio: 1 Bolo de pote de ninho —
  Adicionar e usar" (adiciona 1 unidade e liga o prêmio). *(decisão minha)*
  - Produto apagado, indisponível, sem estoque ou que deixou de ter preço fechado: o prêmio
    fica guardado e a sacola diz "O prêmio desta loja está indisponível no momento"; o painel
    avisa o lojista em destaque para escolher outro produto. O cliente não perde o prêmio.
- O prêmio vale pela regra **do momento do uso** (se a loja trocar de % para produto, o
  prêmio guardado passa a ser o produto). Os textos ("Faltam 3 pedidos para ganhar …")
  vêm de uma função só (`rewardLabel`), para app, Wallet e painel dizerem a mesma coisa.
- Continua: prêmio não soma com cupom; cancelamento devolve o prêmio; pedido com prêmio não
  ganha selo; `Order.loyaltyDiscount` guarda o valor descontado.
- Trocar a meta para menos selos segue a regra de hoje (`applyLowerGoal`).
- `LoyaltyCard.walletGoogleAt DateTime?` — quando o objeto foi criado no Google; só cartões
  com esse campo recebem atualização.

### Google Wallet

- Variáveis (todas obrigatórias para ligar): `GOOGLE_WALLET_ISSUER_ID`,
  `GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_WALLET_PRIVATE_KEY`. Ficam só na Vercel;
  nunca no git nem no chat. Faltou uma → recurso desligado (botão some, sincronização não roda).
- IDs determinísticos: classe `{issuer}.store-{storeId}`, objeto `{issuer}.card-{loyaltyCardId}`.
- Classe (por loja): `issuerName` = nome da loja, `programName` = nome do cartão ou
  "Cartão fidelidade", `programLogo` = logo da loja (URL https pública) ou o ícone do Vitraa,
  `hexBackgroundColor` = cor do cartão, `reviewStatus` "UNDER_REVIEW". Criada/atualizada
  quando alguém salva o cartão e quando o lojista muda nome, logo, cor ou nome do cartão.
- Objeto (por cartão do cliente): `state` ACTIVE, `accountName` = primeiro nome,
  `loyaltyPoints` "Selos" = "7 de 10", `secondaryLoyaltyPoints` "Prêmios" = número,
  texto com a regra (reaproveitar `rulesText`), link para `/loja/{slug}`.
- Token de acesso: JWT de conta de serviço (escopo `wallet_object.issuer`) trocado no
  endpoint OAuth do Google, guardado em memória até perto de expirar.
- Atualizações (PATCH do objeto) depois de `awardStamp`, `spendReward`, `refundReward` e
  `applyLowerGoal`, só se `walletGoogleAt` não for nulo, fora da transação do banco e sem
  esperar resposta no caminho do pedido (o pedido conclui mesmo com o Google fora do ar).
  Em segundo plano com `after()` do Next (sem fila nova nem cron). *(decisão minha)*
- Quando a loja muda as **regras** (meta, %, teto, mínimo) ou o **visual** (cor, logo, nome,
  nome do cartão): atualiza a classe e reenvia os objetos dos cartões dela com
  `walletGoogleAt`, em segundo plano (`after()`), poucos de cada vez (ex.: 5 em paralelo).
  O piloto tem poucas lojas e clientes; se crescer, vira fila. *(decisão minha)*
- **Programa pausado** pelo lojista: a classe ganha a mensagem "Programa pausado pela loja";
  os objetos continuam ativos (o cliente ainda pode ter prêmio guardado, como no app).
  Programa religado: a mensagem sai. *(decisão minha)*
- **Loja fechada/removida** ou **dono excluiu a conta**: objetos dos cartões da loja vão para
  `state` INACTIVE (melhor esforço, em segundo plano). *(decisão minha)*
- Exclusão de conta (LGPD): objetos do cliente vão para `state` INACTIVE (melhor esforço)
  antes de apagar os dados.
- **Faixa de selos (imagem por cliente)**: rota pública `GET /api/wallet/stamps/{token}.png`,
  1032×336, gerada no servidor (mesmas funções de cor/contraste/grade do cartão do app). O
  `token` é assinado (HMAC com segredo do servidor) e leva o id do cartão e a "versão" (selos,
  prêmios, meta, visual), então cada mudança gera um link novo e o Google busca a imagem nova;
  link antigo ou adulterado → 404. A imagem não tem nome nem dado pessoal. Cache longo, porque
  o link muda quando o conteúdo muda. O objeto do cliente aponta para esse link no campo de
  imagem principal (`heroImage`) e é atualizado junto com os selos. *(decisão minha)*
- Rota do link de salvar: POST autenticado; recusa se o cartão não for do usuário, se o
  programa da loja estiver desligado ou se o recurso estiver desligado; limite de tentativas
  como as outras rotas.

## Testes esperados

- Funções puras: contraste (cor → tinta/branco, por estilo), cor/ícone/estilo padrão e quedas
  (Foto sem capa → Cor), grade de selos por quantidade, `rewardFor` nos 3 tipos (teto,
  subtotal menor que o valor, produto fora da sacola, produto indisponível, preço promocional,
  adicionais fora do desconto), `rewardLabel`, validação dos novos campos, montagem da classe, do objeto e do JWT de salvar (assinado e verificado com um par
  de chaves gerado no teste).
- Faixa de selos: token assinado válido → PNG 1032×336; token adulterado ou de versão velha →
  404; o objeto montado aponta para o link da versão atual.
- Banco: pedido com prêmio PRODUCT/FIXED grava `loyaltyDiscount` certo e recusa prêmio
  PRODUCT sem o produto na sacola; produto do prêmio apagado → `loyaltyRewardProductId` nulo e
  prêmio guardado.
- Banco: atualizações de selo/prêmio chamam a sincronização só para cartões com
  `walletGoogleAt`, com o `fetch` do Google simulado; erro do Google não quebra `awardStamp`.
- Navegador (390×844): prévia do painel muda ao trocar estilo/cor/ícone/quantidade/recompensa/nome;
  sacola com prêmio de produto (com e sem o produto); cartão da loja com
  cor clara e escura legível; botão do Wallet some sem as chaves.
- Sem as chaves reais do Google não dá para testar de ponta a ponta: fica registrado no PR
  e no guia como verificar depois.

## Guia para o Bruno (docs/GOOGLE-WALLET.md)

Passo a passo: criar a conta de emissor no Google Pay & Wallet Console, criar a conta de
serviço no Google Cloud, dar acesso dela ao emissor, colocar as 3 variáveis na Vercel,
testar com a própria conta (modo de demonstração) e pedir acesso de publicação ao Google
para liberar para todos os clientes.

## Deixado para quem constrói

- Nomes de componentes/arquivos, divisão em módulos, como detectar iPhone/Android.
- Desenho exato dos 8 ícones (lucide-react) e do carimbo com logo; detalhes visuais finos dos
  4 estilos, seguindo o mockup v3.
- Quando sincronizar a classe depois de mudanças na loja (na hora ou na próxima atualização).
