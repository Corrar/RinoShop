# Trabalhos realizados: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a loja cadastra trabalhos (galeria ou antes e depois) no painel, e a vitrine mostra esses trabalhos
numa seção com visualizador e comparação arrastável.

**Architecture:**
- Tabela nova `PortfolioItem`.
- As regras e a validação ficam em `src/lib/portfolio.ts`, sem servidor e com testes.
- O painel usa server actions em `/painel/trabalhos`.
- A vitrine ganha um componente cliente que recebe os dados prontos da página da loja.

**Tech Stack:** Next.js 16 (app router, server actions), React 19, Prisma 6 (Postgres), zod 4, Tailwind v4,
Vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-trabalhos-realizados-design.md`

## Global Constraints

- **Tipos:** `GALLERY` (1 a 10 fotos) e `BEFORE_AFTER` (exatamente 2 fotos, na ordem `[antes, depois]`).
- **Textos:** título de 1 a 60 caracteres, detalhes até 60 e descrição até 400.
- **Quantidade:** até 30 trabalhos por loja.
- **Fotos:** toda URL passa por `isOwnImage` (`src/lib/images.ts`).
- **Saúde:** é saúde a loja com `serviceKind === "health"` ou com categoria principal ou extra de slug
  `saude`.
  - O servidor recusa `BEFORE_AFTER` dessas lojas.
  - A vitrine esconde um `BEFORE_AFTER` que já existia.
- **Serviço ligado:** o `productId` precisa ser de um produto da mesma loja. Na vitrine, o serviço só aparece
  se estiver `available`.
- **Nome da seção:** "Trabalhos realizados" quando `storeKindOf(...) === "service"`, senão "Galeria".
- **Posição:** em loja de serviço vem antes do catálogo, depois do `CouponStrip`; nas outras, depois do
  catálogo e antes de `StoreReviews`. Sem trabalhos, a seção não aparece.
- **Link:** `?trabalho=<id>` abre o trabalho. Um id que não existe é ignorado.
- **Envio:** usa `/api/upload` sem mudança. O antes e depois passa pelo `ImageInput` com
  `crop aspect="product"`.
- **Textos da interface:** português do Brasil, com o mesmo tom do painel e da vitrine atuais.

## Review Focus

1. **Loja vira de saúde com um antes e depois já cadastrado:** a vitrine esconde esse trabalho, e o painel o
   mostra marcado como "oculto na vitrine". Teste na Task 1 (`visiblePortfolio`).
2. **Serviço ligado apagado ou indisponível:** o trabalho continua aparecendo, mas sem o botão. Teste na
   Task 1 (`visiblePortfolio`).
3. **URL de outro site no JSON de fotos** (formulário forjado): a ação recusa. Teste na Task 2.
4. **Lojista edita ou apaga o trabalho de outra loja** passando o id: a ação não acha nada e não muda nada.
   Teste na Task 2.
5. **Um `?trabalho=` antigo, apagado ou inválido:** a página carrega normal, sem erro. Coberto na
   verificação da Task 4.

---

### Task 1: modelo, migração e regras puras

**Files:**
- Modify: `prisma/schema.prisma`, com o modelo `PortfolioItem` e as relações em `Store` e `Product`.
- Create: `prisma/migrations/20270107000100_portfolio/migration.sql`.
- Create: `src/lib/portfolio.ts`.
- Test: `tests/unit/portfolio.test.ts`.

**Interfaces:**
- Produces:
  - `type PortfolioKind = "GALLERY" | "BEFORE_AFTER"`.
  - `PORTFOLIO_MAX_ITEMS = 30` e `PORTFOLIO_MAX_PHOTOS = 10`.
  - `isHealthStore(s: { serviceKind: string | null; categorySlug: string; extraCategorySlug?: string | null }): boolean`.
  - `portfolioInput`: um schema zod de `{ kind, title, details, description, images: string[], productId: string | null }`.
    Ele recebe `images` como string JSON vinda do formulário.
  - `type PortfolioInput = z.infer<typeof portfolioInput>`.
  - `type PublicPortfolioItem = { id; kind; title; details; description; images: string[]; product: { id: string; name: string } | null }`.
  - `visiblePortfolio(rows, opts: { health: boolean; availableProductIds: Set<string> }): PublicPortfolioItem[]`.
    Ela tira o `BEFORE_AFTER` quando é saúde, tira o produto indisponível, descarta as imagens que não são
    nossas e descarta o item que fica sem foto.
  - `portfolioSectionTitle(isService: boolean): "Trabalhos realizados" | "Galeria"`.

- [ ] **Step 1: escrever os testes que falham** (`tests/unit/portfolio.test.ts`):
  - `portfolioInput` aceita galeria com 1 e com 10 fotos e recusa 0 e 11.
  - `BEFORE_AFTER` aceita exatamente 2 fotos e recusa 1 e 3.
  - Título vazio é recusado, e título com 61 caracteres também.
  - Foto `https://exemplo.com/x.jpg` é recusada; `/api/uploads/abc.webp` é aceita.
  - `productId` vazio vira `null`.
  - `isHealthStore`: `serviceKind` "health" → true; categoria "saude" → true; categoria extra "saude" → true;
    "beleza" → false.
  - `visiblePortfolio`:
    - com `health: true`, tira o `BEFORE_AFTER` e mantém o `GALLERY`;
    - com um produto fora de `availableProductIds`, devolve `product: null`;
    - um item cujas imagens não são nossas some.
  - `portfolioSectionTitle(true)` → "Trabalhos realizados"; `(false)` → "Galeria".
- [ ] **Step 2:** rodar `npx vitest run tests/unit/portfolio.test.ts`. Esperado: FALHA (o módulo não
  existe).
- [ ] **Step 3: implementar o modelo e a migração.**
  - Modelo `PortfolioItem`:
    - campos: `id` cuid, `storeId`, `kind` String default "GALLERY", `title`, `details` default "",
      `description` default "", `images` Json default "[]", `productId` String?, `sortOrder` Int default 0,
      `createdAt` e `updatedAt`;
    - `store` com onDelete Cascade;
    - `product` com relation "PortfolioProduct" e onDelete SetNull;
    - `@@index([storeId, sortOrder])`.
  - A migração tem o CREATE TABLE, as FKs e o índice.
  - Depois implementar `src/lib/portfolio.ts`.
- [ ] **Step 4:** rodar `npx prisma migrate dev --skip-seed --name portfolio` no banco local (cria a
  tabela, sem reset) e depois o teste. Esperado: PASSA.
- [ ] **Step 5:** fazer o commit.

### Task 2: ações do painel

**Files:**
- Create: `src/app/painel/trabalhos/actions.ts`.
- Test: `tests/db/portfolio-actions.test.ts`.

**Interfaces:**
- Consumes: `portfolioInput`, `isHealthStore` e `PORTFOLIO_MAX_ITEMS` da Task 1; `requireMerchant()`;
  `ActionState`, `formToObject` e `invalid` de `@/components/painel/action-state`.
- Produces:
  - `savePortfolioItem(_: ActionState, fd: FormData): Promise<ActionState>`.
    - Com `fd.id`, edita; sem ele, cria no fim da ordem.
    - No sucesso, faz `redirect("/painel/trabalhos")`.
  - `deletePortfolioItem(id: string): Promise<void>`.
  - `movePortfolioItem(id: string, dir: "up" | "down"): Promise<void>`.
  - Todas chamam `revalidatePath("/painel/trabalhos")` e `revalidatePath(\`/loja/${slug}\`)`.

- [ ] **Step 1: escrever os testes que falham.** Mockar `@/lib/auth` (`requireMerchant`) com a loja
  `cantina-da-nonna` do seed, como em `tests/db/wallet-route.test.ts`, e `next/navigation`
  (`redirect` lança um erro marcado). Casos:
  - criar galeria → a linha existe com `sortOrder` no fim;
  - 31º item → erro "Você chegou ao limite de 30 trabalhos.";
  - `BEFORE_AFTER` com a loja marcada `serviceKind: "health"` → erro no campo `kind`;
  - `productId` de outra loja → erro no campo `productId`;
  - foto de outro site → erro no campo `images`;
  - editar ou apagar um id de outra loja → nada muda;
  - `movePortfolioItem` troca o `sortOrder` com o vizinho; no primeiro, `up` não faz nada.
- [ ] **Step 2:** rodar `npx vitest run tests/db/portfolio-actions.test.ts`. Esperado: FALHA.
- [ ] **Step 3:** implementar. A troca de ordem acontece numa transação. Toda consulta filtra por
  `storeId: store.id`.
- [ ] **Step 4:** rodar o teste. Esperado: PASSA.
- [ ] **Step 5:** fazer o commit.

### Task 3: telas do painel

**Files:**
- Create: `src/app/painel/trabalhos/page.tsx` (a lista).
- Create: `src/app/painel/trabalhos/novo/page.tsx` e `src/app/painel/trabalhos/[id]/page.tsx`.
- Create: `src/components/painel/portfolio-form.tsx` (cliente).
- Create: `src/components/painel/photo-list-input.tsx` (cliente: várias fotos, reordenar e remover).
- Modify: `src/app/painel/layout.tsx`, para o item de menu "Trabalhos realizados" com o ícone `Images`,
  depois de "Como aparece".

**Interfaces:**
- Consumes: as ações da Task 2; `ImageInput` (`crop aspect="product"`); `uploadPlan`, `SHRINK_SIDE` e o
  mesmo envio a `/api/upload` usado pelo `ImageInput`.
- Produces: `PhotoListInput({ name, defaultValue: string[], max: number })`. Ele grava o JSON das URLs num
  `<input type="hidden" name={name}>`.

- [ ] **Step 1: montar a lista.**
  - Cada cartão mostra a capa, o título, o tipo e o selo "Oculto na vitrine" quando é `BEFORE_AFTER` de loja
    de saúde.
  - Botões: subir, descer, editar e apagar (este com `ConfirmButton`).
  - Estado vazio com um exemplo do ramo e o contador "N de 30".
- [ ] **Step 2: montar o formulário.**
  - Escolha do tipo em dois cartões. Na loja de saúde aparece só a Galeria, com a linha: "Lojas de saúde
    usam só a galeria: os conselhos profissionais limitam fotos de antes e depois."
  - Campos: título, detalhes e descrição, e o seletor "Ligar a um serviço" com os produtos da loja ou
    "Nenhum".
  - Fotos: `PhotoListInput` para a galeria e dois `ImageInput` ("Antes" e "Depois") para o antes e depois.
- [ ] **Step 3:** no `PhotoListInput`, a seleção de vários arquivos sobe uma foto por vez, com o
  progresso "Enviando 3 de 7".
  - Num erro (429, por exemplo), para, mostra a mensagem e mantém as fotos que já subiram.
  - Tem botões para mover e remover cada foto.
- [ ] **Step 4:** rodar `npx tsc --noEmit -p .` e eslint nos arquivos novos. Esperado: sem erros.
- [ ] **Step 5:** fazer o commit.

### Task 4: vitrine

**Files:**
- Modify: `src/lib/queries/store-page.ts`, adicionando
  `getStorePortfolio(storeId: string): Promise<Array<{ id; kind; title; details; description; images: unknown; productId: string | null }>>`
  ordenado por `sortOrder` e depois `createdAt`.
- Create: `src/components/site/store/portfolio.tsx` (cliente). Ele tem a seção, a grade "Ver todos", o
  visualizador e o `BeforeAfter`.
- Modify: `src/app/(site)/loja/[slug]/page.tsx`. A página busca os trabalhos, aplica `visiblePortfolio`
  com os ids dos produtos disponíveis e coloca a seção na posição certa.

**Interfaces:**
- Consumes: `visiblePortfolio`, `portfolioSectionTitle` e `isHealthStore` da Task 1.
- Produces: `StorePortfolio({ items: PublicPortfolioItem[], title: string })`.

- [ ] **Step 1: montar a seção.**
  - Fileira com rolagem lateral (snap). Cada cartão é um `<button>` com a capa (`loading="lazy"`), o título
    e os detalhes.
  - No `BEFORE_AFTER`, a capa mostra as duas fotos divididas ao meio, com a etiqueta "Antes | Depois".
  - Com mais de 6 trabalhos, aparece "Ver todos (N)", que abre uma grade numa janela.
- [ ] **Step 2: montar o visualizador.**
  - É um `<dialog>` com `showModal` e fecha com Esc. Mostra a foto grande, as setas e o contador "2 de 7",
    e passa as fotos com o dedo (pointer events).
  - Embaixo vêm o título, os detalhes e a descrição.
  - O botão "Ver serviço" fecha a janela e faz `location.hash = \`add-${product.id}\``, que o `menu.tsx` já
    trata.
  - O `BeforeAfter` empilha as duas fotos; a de cima recorta com `clip-path: inset(0 ${100-v}% 0 0)`.
    Por cima vai um `<input type="range" aria-label="Comparar antes e depois">` transparente, com uma alça
    visível e as etiquetas "Antes" e "Depois".
- [ ] **Step 3: tratar o link.** Ao montar, ler `?trabalho=`. Se o id existir em `items`, abrir o trabalho e
  limpar o parâmetro com `history.replaceState`, como o `menu.tsx` faz com `?produto=`.
- [ ] **Step 4: verificar.**
  - Typecheck e eslint.
  - Servidor local com 1 galeria e 1 antes e depois na loja `cantina-da-nonna` (criados pelo painel ou por
    um script local) e prints no Pixel 7:
    - a seção aparece;
    - o visualizador abre;
    - a barra de comparação se mexe;
    - `?trabalho=x` com um id inválido não quebra a página.
- [ ] **Step 5:** fazer o commit.

### Task 5: fechamento

- [ ] Suíte completa `npx vitest run`: tudo passa.
- [ ] Revisão do branch inteiro (Final Review do executing-plans).
- [ ] Push, PR #121 pronto, CI verde, merge e conferência do deploy (health e erros).
