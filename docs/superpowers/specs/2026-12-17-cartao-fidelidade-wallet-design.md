# Cartão fidelidade com a cara da loja e no Google Wallet

Data: 17/12/2026 · Aprovado por Bruno ("Pode seguir") no desenho proposto na conversa.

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
2. **Ajuste opcional no Painel › Fidelidade**, com prévia ao vivo: cor do cartão, ícone do
   selo e nome do cartão.
3. **Google Wallet**: botão "Adicionar à Carteira do Google" para o cliente; o cartão no
   celular se atualiza quando ganha selo, quando usa o prêmio e quando o prêmio volta
   (pedido cancelado).

## Fora do escopo (desta entrega)

- **Apple Wallet.** Exige Apple Developer Program (US$ 99/ano), que ainda não existe
  (nenhuma variável `APPLE_*` na Vercel). Entra numa próxima entrega, quando a conta existir.
  O desenho deixa o caminho aberto (botão por plataforma), mas nada da Apple é construído agora.
- **Selo no balcão** (lojista escaneando o cartão para compra feita na loja física). Decidido
  fora: os selos continuam só nos pedidos concluídos pelo app, com as regras atuais.
- Mudar as regras do programa (meta, %, teto, mínimo, 1 selo por dia, máximo de 3 prêmios).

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

```
┌──────────────────────────────────────┐
│ [logo]  Doceria da Ana               │  ← fundo = cor do cartão
│         Clube da Doceria             │  ← nome do cartão (opcional)
│ ┄┄┄┄┄┄┄┄┄┄ picote ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │
│ (✓)(✓)(✓)(✓)(✓)(✓)(✓)( 8)( 9)(🎁)    │  ← selos com o ícone escolhido
│ 7 de 10 · faltam 3 para 40% off      │
│                       cartão Vitraa  │  ← marca pequena
└──────────────────────────────────────┘
[ Adicionar à Carteira do Google ]       ← só Android/desktop, com chaves, logado, dono
```

- Fundo: `loyaltyCardColor ?? brandColor`. Contraste numa função pura testada, seguindo a
  regra que o cartão já usa hoje ("no vermelho, texto pequeno vai em tinta; branco só no
  título grande"):
  - **título grande** (nome da loja, negrito ≥ 19 px): branco se o branco der ≥ 3:1, senão tinta;
  - **texto pequeno e números dos selos**: branco ou tinta (#121211), o que der mais contraste;
  - assim o vermelho padrão (#EE5641) continua com título branco e texto pequeno em tinta,
    como hoje. *(decisão minha, depois da revisão)*
  - o aviso de "pouco contraste" no painel aparece quando nem branco nem tinta chegam a 4,5:1
    no texto pequeno.
- Selos cheios: carimbo com o ícone escolhido. Ícone "logo" = miniatura redonda do logo da
  loja dentro do carimbo; sem logo, cai em "check".
- Último espaço: o prêmio (ícone de presente), no lugar da etiqueta do Vitraa.
- Mantém o que já existe: picote, ângulos fixos dos carimbos, animação ao carimbar,
  quebra em linhas de até 10 selos.
- Fundo claro (sacola, rastreio do pedido): selos cheios na cor do cartão; se a cor for clara
  demais contra o fundo claro, escurece até dar contraste.

### Painel › Fidelidade

Abaixo das regras, um bloco "Visual do cartão" com prévia ao vivo e:
- **Cor do cartão**: "Cor da marca" (padrão) ou outra cor (#RRGGBB). Aviso se a cor tiver
  pouco contraste (o cartão ainda funciona porque o texto se adapta).
- **Ícone do selo**: Logo da loja (padrão se houver logo), Check, Estrela, Coração, Café,
  Pizza, Bolo, Pata, Tesoura (9 opções; o check é o padrão sem logo).
- **Nome do cartão** (opcional, até 30 caracteres; ex.: "Clube da Doceria"). Vazio = só o nome da loja.

### Google Wallet (cliente)

- Botão oficial "Adicionar à Carteira do Google" (selo da Google, em português) no cartão da
  loja e em cada cartão do Perfil. **Vale antes do primeiro selo**: qualquer cliente logado
  pode adicionar o cartão de uma loja com programa ligado (o objetivo é lembrar da loja); se
  ainda não houver `LoyaltyCard`, a rota de salvar cria com 0 selos. O Perfil passa a mostrar
  também os cartões salvos no Wallet, mesmo com 0 selos. O dono da loja não vê o botão na
  própria loja. *(decisão minha, depois da revisão)*
- Toque → o servidor garante a classe da loja e o objeto do cliente no Google e devolve o
  link `https://pay.google.com/gp/v/save/{jwt}`; o navegador abre o link.
- No celular: cor e logo da loja, nome do programa, "Selos: 7 de 10", "Prêmios: 1",
  primeiro nome do cliente, regras no verso e link para a página da loja no Vitraa.
- Escondido no iPhone (até a Apple entrar) e quando faltar alguma chave.

## Regras e dados

### Novos campos (migration)

- `Store.loyaltyCardColor String?` — `#RRGGBB` validado; `null` = usa `brandColor`.
- `Store.loyaltyStampIcon String?` — um de `logo|check|star|heart|coffee|pizza|cake|paw|scissors`;
  `null` = `logo` se houver logo, senão `check`. Valor desconhecido = mesmo padrão.
- `Store.loyaltyCardName String?` — até 30 caracteres, sem quebra de linha.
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
- Rota do link de salvar: POST autenticado; recusa se o cartão não for do usuário, se o
  programa da loja estiver desligado ou se o recurso estiver desligado; limite de tentativas
  como as outras rotas.

## Testes esperados

- Funções puras: contraste (cor → tinta/branco), cor padrão/ícone padrão, validação dos novos
  campos, montagem da classe, do objeto e do JWT de salvar (assinado e verificado com um par
  de chaves gerado no teste).
- Banco: atualizações de selo/prêmio chamam a sincronização só para cartões com
  `walletGoogleAt`, com o `fetch` do Google simulado; erro do Google não quebra `awardStamp`.
- Navegador (390×844): prévia do painel muda ao trocar cor/ícone/nome; cartão da loja com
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
- Desenho exato dos 8 ícones (lucide-react) e do carimbo com logo.
- Quando sincronizar a classe depois de mudanças na loja (na hora ou na próxima atualização).
