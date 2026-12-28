# Admin: a aba "Caixa" vira o "Início"

**Por quê:** a tela contava o caixa em balões de conversa, com 2.450 px de altura. Com a operação começando, o topo só mostrava zeros e um prejuízo. Quem abre à noite, no celular, quer saber em um minuto: como estamos e o que eu faço agora.

**Base:** a proposta 1 (o que resolver primeiro, dinheiro por último). Da 2 vieram a comparação em palavras e os três números que são botões. Da 3, o dinheiro em uma linha enquanto não há receita. O endereço `/admin` não muda. "Caixa" vira "Início" (ícone `House`) na barra, no menu e no título.

**Tamanho em 420 px:** até 1.300 px no começo de operação. Em 780 px cabem o cabeçalho, "Para resolver" e "Movimento".

## Seções, em ordem

Todos os textos com número saem de `src/lib/admin-home.ts`. A tela não monta frase.

### 1. Cabeçalho
- Rino pequeno (`Mascot`, 36 px), "Boa noite, {primeiro nome}" em 23 px, e à direita o botão de vidro "+ Loja" (abaixo de 390 px, só o +; `aria-label` "Cadastrar loja").
- Linha de apoio, `weekMood`: "Semana melhor que a anterior", "Semana mais fraca que a anterior", "Semana parecida com a anterior", "Mais visitas, menos pedidos", "Menos visitas, mais pedidos". Quando só um dos dois mudou, diz qual: "Mais pedidos nesta semana". Sem o que comparar, a linha some.
- Toque: "+ Loja" abre `/admin/lojas/nova`.

### 2. Para resolver
Cartão com linhas de 60 px: ícone, título, apoio e seta. Vermelho só quando alguém espera a dona. A linha inteira é um link só.

| Ordem | Título | Apoio | Abre |
|---|---|---|---|
| 1 | "{Loja} não respondeu" (2 lojas aqui; as outras, depois da 6) | "1 pedido · há 45 min" | WhatsApp da loja, com o botão "Chamar". Sem WhatsApp: `/admin/lojas/[id]`, com seta |
| 2 | "1 pagamento para conferir" | "{valor} · a loja avisou que pagou" | `/admin/financeiro#conferencia` |
| 3 | "1 loja para aprovar" | "{Loja} · chegou há 2 h", ou os nomes | a loja, ou `/admin/lojas?status=PENDING` |
| 4 | "2 destaques para analisar" | nomes das lojas | `/admin/destaques#fila` |
| 5 | "1 pendência de motoboy" | "Cadastro, loja ou problema para ver" | `/admin/motoboys` |
| 6 | "1 denúncia para ver", "2 fotos para conferir" ou "1 denúncia e 2 fotos" | "Alguém avisou de um problema", "De avaliações de clientes" ou "Para você conferir" | `/admin/denuncias` |
| 7 | "5 lojas sem nenhum produto" (neutro) | "{Loja}, {Loja} e mais 3" | `/admin/lojas/ativacao?semprodutos=1` |
| 8 | "3 lojas paradas" (neutro, só quando a 7 não existe) | "Nenhum pedido em 14 dias" | `/admin/lojas/ativacao?paradas=1` |
| 9 | "9 pessoas procuraram padaria" (neutro, 2 pessoas ou mais) | "Não acharam em {cidade}. Convide uma loja" | `/admin/buscas` |

- Até 5 linhas, todas à vista. Com 6 ou mais, 4 à vista e "Mais N" abre o resto no próprio cartão (`<details>`).
- Nada na lista: uma linha com o certo verde, "Tudo em dia" e "Bom momento para trazer uma loja".

### 3. Movimento
- Título "Movimento" e `GlassTabs` com "7 dias" e "30 dias" (`kind="radio" size="sm"`). A troca é no aparelho, sem recarregar.
- Três números que são botões: **Visitas**, **Contatos**, **Pedidos**. O escolhido fica na pílula de vidro e manda no gráfico. Abre em Visitas, ou no primeiro que tiver número.
- Uma frase só, do número escolhido (`compareText`), sem verde nem vermelho:
  - com base: "12 a mais que na semana anterior"; a partir de 30 no período anterior, "47% a mais que na semana anterior"; em 30 dias, "que nos 30 dias antes";
  - igual: "Igual à semana anterior", "Quase igual aos 30 dias antes";
  - zero agora: "Nenhum pedido em 7 dias" ou "Nenhum em 7 dias. Antes foram 3";
  - zero antes: "Antes não teve nenhum";
  - medição nova: "Ainda sem comparação".
- Barras por dia, 96 px de altura. Hoje em `bg-brand`, o resto em `bg-ink/25`, dia zerado com traço de 4 px. 7 dias com a letra do dia; 30 dias com barras finas e três datas embaixo (primeira, do meio, "hoje").
- Toque na barra: a frase vira "**Domingo** 39 visitas" (`moveDayText`). Tocar de novo, trocar o número ou o período volta para a comparação.
- Número escolhido zerado: ficam o 0 e a frase, sem barras. Os três zerados: idem.

### 4. Lojas
- "10 lojas no ar" e "2 novas · mais visitadas em 7 dias". À direita, "Ver todas" abre `/admin/lojas`, onde fica a busca.
- Até 3 lojas: `StoreLogo` de 34 px, nome, "86 visitas" e embaixo "3 pedidos" ou "nenhum pedido" (cinza). Muita visita e nenhum pedido é loja para ajudar. A linha abre `/admin/lojas/[id]`.
- Sem visita: só o título e "2 novas · sem visitas em 7 dias". Sem loja: "Nenhuma loja no ar" e "Cadastre a primeira", que abre `/admin/lojas/nova`.

### 5. Dinheiro
O cartão inteiro abre `/admin/financeiro?periodo=mes`, para o número de lá ser o mesmo daqui.
- **Sem receita:** uma linha com ícone de carteira. "Saiu R$ X" e "Nada entrou em dezembro ainda". Nada de zero grande, vermelho ou "prejuízo".
- **Nada no mês:** "Nada entrou nem saiu" e "Dezembro".
- **Com receita:** "Dinheiro em dezembro" e três números de 17 px: Entrou, Saiu e Sobrou (ou Faltou), em cor normal. Saiu junta taxas e despesas. De R$ 1.000 para cima, os três sem centavos.
- Cobrança aberta: "R$ X a receber" no apoio.

### Computador
A partir de `lg`, duas pilhas em `lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]`: Para resolver e Movimento à esquerda; Lojas e Dinheiro à direita. A ordem do HTML é a do celular.

## O que sai e para onde foi

| Hoje no Caixa | Agora |
|---|---|
| Transações e despesas | Cartão Dinheiro e aba Financeiro (Receitas, Despesas) |
| Gráfico de 12 meses | Muda para `/admin/financeiro?tab=dre`, acima da tabela, com os números de `getDre` |
| Cinco períodos | Financeiro, que já tem os cinco |
| Pagamentos pendentes | "Pagamento para conferir", "a receber" no Dinheiro e o filtro do Financeiro |
| Planos, valor mensal e assinaturas pagas | `/admin/planos` (Mais > Planos) |
| Vagas de destaque | `/admin/destaques`, que já mostra o lugar mais cheio de cada espaço |
| Usuários e cadastros novos | `/admin/usuarios` (Mais > Usuários) |
| Busca de loja e botão + | Aba Lojas e "+ Loja" no cabeçalho |
| Quem mais investiu | Valor por loja na lista de Lojas |
| Origem da receita e estornos | Filtros de tipo e de situação do Financeiro |
| Erros do app | Continua em Mais > Erros, com o número. Não entra em "Para resolver" porque ela não resolve sozinha |
| Balões, chips do topo, ticket médio, margem | Saem |

Pedido de ajuda por e-mail fica de fora: não há tela no admin que abra essas mensagens nem marca de "resolvido", então a linha não levaria a lugar nenhum e nunca sairia.

## Contrato de dados

`getAdminHome(periodo: HomePeriod, agora: Date = new Date()): Promise<AdminHome>`, em `src/lib/queries/admin-home.ts` (só leitura). Os tipos estão em `src/lib/admin-home.ts`. `periodo` só diz com qual aba Movimento abre; os dois períodos vão sempre. A página usa `homePeriod(params.periodo)`: link antigo com outro valor abre em 7 dias.

Regras dos números:
- Lojas, visitas, contatos e pedidos: sem loja de teste (`isTest`) e sem apagada (`deletedAt`). "No ar" é `ACTIVE`.
- **Movimento:** 30 dias a partir de `dayStart(hoje - 29)`, agrupados no banco pelo dia local (UTC-3). Visitas = `VIEW`. Contatos = `WHATSAPP_CLICK` e `PHONE_CLICK` com `CONTACT_REFS` (cuidado com `refId` nulo). Pedidos = `Order` diferente de `CANCELLED`.
- **`previous[n]`:** de `dayStart(hoje - (n - 1)) - n dias` até `agora - n dias`. É `null` se a primeira `VIEW` do banco for depois do começo dessa janela.
- **`silent`:** loja `ACTIVE` com `Order` `NEW` do canal `APP` ou `Quote` `NEW`, dos últimos 7 dias, em que `isOverdue` é verdade. `canWait` = tem `leadTimeDays`, tem `preferredSlot` ou `storeClosedMessage(horário, criado em, fuso da loja)` devolve texto. Só entram o nome e o WhatsApp da loja.
- **`claims`:** `Transaction` `PENDING` com `claimedAt`, igual à lista do Financeiro.
- **`approvals`, `promos`, `couriers`, `reports`, `photos`:** contagens de `getAdminBadges`, para o selo da barra e a linha não divergirem. Nela, lojas e destaques passam a deixar fora loja de teste e apagada, e `reports` e `photos` saem também separados (`openReports` continua).
- **`empty`:** contagem direta com a regra de `needsProducts`: `catalogOnRequest: false, sellsVehicles: false, products: { none: {} }`. **`stalled`:** a conta de `activationRows`, em uma contagem com `none`. Teste de banco compara as duas com `activationRows`.
- **`wanted`:** `getStoreDemand(30, agora).items[0]`, com 2 pessoas ou mais; cidade por `servedCityBySlug`.
- **`stores.top`:** loja no ar, visitas desde `dayStart(hoje - 6)`, pedidos pela mesma regra do Movimento.
- **`money`:** `resolvePeriod("mes", agora)`, `txWindowWhere` e `summarize`, como no Financeiro: `in` = `gross`, `out` = `fees + expenses`. `receivable` = soma das `PENDING`.

## Arquivos
- `src/lib/admin-home.ts`: tipos, textos e contas puras (pronto). Teste em `tests/unit/admin-home.test.ts`.
- `src/lib/queries/admin-home.ts`: `getAdminHome`. Teste em `tests/db/admin-home.test.ts`.
- `src/lib/queries/admin.ts`: só `getAdminBadges`. `getOverview` fica como está: `scripts/finance-check.ts` e dois testes de banco dependem dela.
- `src/app/admin/page.tsx`: a tela, no servidor. `requireAdmin` antes das consultas.
- `src/components/admin/home/movement-card.tsx`: cliente, no molde de `painel/sales-card.tsx` (`GlassTabs`, `useGlassPill`, `RollingNumber`).
- `src/components/admin/home/todo-card.tsx`: servidor, no molde de `Attention` do painel.
- `src/app/admin/layout.tsx`: nome e ícone. `src/app/admin/financeiro/page.tsx`: recebe `CashflowChart` na aba DRE.
- `team-chips.tsx`, `periodName`, `refundLine`, `waitingCount` e `profitDetail` perdem o uso: apagar com os testes deles. `chat.tsx` fica (Financeiro).

## Visual
Cartões `.glass` com `rounded-[28px]`, só o primeiro com desfoque (`glass-flat` nos outros), 14 px entre eles. Títulos de 17 px, linhas de 15 px, apoio de 13 px. Alvo de toque de 44 px. Entrada em sequência curta, desligada com movimento reduzido.
