# Cartão fidelidade personalizável + Google Wallet — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cartão fidelidade com a cara da loja (4 visuais, cor, ícone, nome), recompensa à escolha (produto grátis, % ou R$), quantidade de selos em destaque, e o cartão na Carteira do Google com faixa de selos e aviso de selo novo.

**Architecture:** Regras puras novas em `src/lib/loyalty.ts` (tipo de recompensa) e `src/lib/loyalty-look.ts` (visual e contraste), usadas igual no servidor, na tela e na imagem do Wallet. O pedido calcula o prêmio pela função pura com o produto do prêmio carregado do banco. O Google Wallet é um módulo isolado (`google-wallet.ts` monta e assina; `google-wallet-sync.ts` fala com o banco e roda em segundo plano), desligado quando faltam as variáveis.

**Tech Stack:** Next.js 16.5 (App Router, `after()`), React 19, Tailwind v4, Prisma 6 / Postgres, zod 4, `jose` (RS256/HS256), `next/og` (`pngResponse` de `src/lib/og.tsx`), lucide-react, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-17-cartao-fidelidade-wallet-design.md` (mockups v3 e `cartao-carteira-google.png`).

## Global Constraints

- Ler o guia relevante em `node_modules/next/dist/docs/` antes de usar `after()`, route handlers e `next/og` (AGENTS.md). Parâmetros de rota são Promises.
- Variáveis do Wallet: `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_WALLET_PRIVATE_KEY`. Faltou uma → recurso desligado (botão some, sincronização não roda). Nunca no git nem no chat.
- O Wallet nunca bloqueia pedido, selo ou prêmio: chamadas ao Google fora da transação, em segundo plano, erro vai para `recordError` (ErrorLog) e não sobe.
- Só o primeiro nome do cliente vai para o Google; a imagem da faixa de selos não tem dado pessoal.
- Meta de selos continua 3 a 30 (`LOYALTY_GOAL`); % continua 5 a 100 (`LOYALTY_PERCENT`); R$ de 1 a 500 (`100`–`50_000` centavos); nome do cartão até 30 caracteres, sem quebra de linha.
- Regras de selo não mudam: 1 por pedido concluído no app, 1 por dia, pedido mínimo, dono não ganha, máximo 3 prêmios, prêmio não soma com cupom, cancelamento devolve, pedido com prêmio não ganha selo.
- Lojas existentes continuam em `PERCENT` e no visual `color` com a cor da marca: nada muda para o cliente sem o lojista mexer.
- Textos para o usuário em português simples, sem jargão. Não rodar Prettier. Não resetar o banco local (migrar com `npx prisma migrate dev`/`deploy`, nunca `db:reset`).
- Testes: `npx vitest run <arquivo>`; suíte completa `npm test`; tipos `npm run typecheck`; lint `npm run lint`.

## Review Focus

1. Lojista troca o tipo de prêmio (ex.: % → produto) com clientes que já têm prêmio guardado: o prêmio vale pela regra nova no uso (teste na Task 4).
2. Produto do prêmio apagado, sem estoque ou virou "a partir de": o cliente não perde o prêmio, a sacola avisa e o pedido não gasta o prêmio (testes na Task 4).
3. Cor do cartão clara demais (#FFFFFF, #F6E05E) ou escura demais no visual Escuro (#1F3A5F): texto e selos continuam visíveis (testes na Task 2).
4. Google fora do ar ou devolvendo 500 no meio da conclusão do pedido: selo é dado do mesmo jeito e o erro fica no ErrorLog (teste na Task 9).
5. Link antigo ou adulterado da faixa de selos: 404, nunca mostra o cartão de outra pessoa (teste na Task 8).

---

### Task 1: Recompensa por tipo (regras puras)

**Files:**
- Modify: `src/lib/loyalty.ts`
- Test: `tests/unit/loyalty.test.ts`

**Interfaces:**
- Produces:
  - `type RewardType = "PERCENT" | "FIXED" | "PRODUCT"`; `REWARD_TYPES: readonly RewardType[]`; `LOYALTY_FIXED = { min: 100, max: 50_000 } as const`.
  - `LoyaltyRules` ganha `rewardType: RewardType; rewardAmount: number | null; rewardProductId: string | null`.
  - `StoreLoyaltyFields` ganha `loyaltyRewardType: string; loyaltyRewardAmount: number | null; loyaltyRewardProductId: string | null`.
  - `type RewardProduct = { id: string; name: string; price: number; usable: boolean; imageUrl?: string | null }` (`price` = preço unitário atual, promocional se menor, sem adicionais).
  - `type RewardStatus = "OK" | "NEEDS_PRODUCT" | "UNAVAILABLE"`.
  - `rewardFor(rules: LoyaltyRules, cart: { subtotal: number; productIds: readonly string[] }, product: RewardProduct | null): { discount: number; status: RewardStatus }`.
  - `rewardLabel(rules: LoyaltyRules, product: RewardProduct | null, money: (c: number) => string): string`.
  - `progressText(card: CardState, rules: Pick<LoyaltyRules, "goal">, label: string): string` (assinatura nova).
  - `rulesText(rules: LoyaltyRules, label: string, money: (c: number) => string): string` (assinatura nova).
  - `rewardDiscount` continua (usado pelo PERCENT).

- [ ] **Step 1: Write the failing tests** (acrescentar ao arquivo; ajustar os testes antigos de `progressText`/`rulesText` às assinaturas novas)

```ts
const base = { loyaltyEnabled: true, loyaltyGoal: 8, loyaltyRewardPercent: 40, loyaltyMaxDiscount: null, loyaltyMinOrder: null,
  loyaltyRewardType: "PERCENT", loyaltyRewardAmount: null, loyaltyRewardProductId: null };
const bolo = { id: "p1", name: "Bolo de pote de ninho", price: 1400, usable: true };
const brl = (c: number) => `R$ ${(c / 100).toFixed(2).replace(".", ",")}`;

describe("loyaltyRules: tipo de recompensa", () => {
  it("tipo desconhecido vira PERCENT", () => expect(loyaltyRules({ ...base, loyaltyRewardType: "XYZ" }).rewardType).toBe("PERCENT"));
  it("FIXED sem valor vira PERCENT", () => expect(loyaltyRules({ ...base, loyaltyRewardType: "FIXED" }).rewardType).toBe("PERCENT"));
  it("FIXED fora da faixa volta para dentro", () =>
    expect(loyaltyRules({ ...base, loyaltyRewardType: "FIXED", loyaltyRewardAmount: 90_000 }).rewardAmount).toBe(50_000));
  it("PRODUCT sem produto continua PRODUCT (prêmio indisponível)", () =>
    expect(loyaltyRules({ ...base, loyaltyRewardType: "PRODUCT" })).toMatchObject({ rewardType: "PRODUCT", rewardProductId: null }));
});

describe("rewardFor", () => {
  const r = (o: Partial<typeof base>) => loyaltyRules({ ...base, ...o });
  it("PERCENT com teto", () =>
    expect(rewardFor(r({ loyaltyMaxDiscount: 1000 }), { subtotal: 5000, productIds: [] }, null)).toEqual({ discount: 1000, status: "OK" }));
  it("FIXED nunca passa do subtotal", () =>
    expect(rewardFor(r({ loyaltyRewardType: "FIXED", loyaltyRewardAmount: 2000 }), { subtotal: 1500, productIds: [] }, null)).toEqual({ discount: 1500, status: "OK" }));
  it("PRODUCT na sacola: desconto = preço do produto", () =>
    expect(rewardFor(r({ loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: "p1" }), { subtotal: 9900, productIds: ["p9", "p1"] }, bolo)).toEqual({ discount: 1400, status: "OK" }));
  it("PRODUCT fora da sacola", () =>
    expect(rewardFor(r({ loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: "p1" }), { subtotal: 9900, productIds: ["p9"] }, bolo)).toEqual({ discount: 0, status: "NEEDS_PRODUCT" }));
  it("PRODUCT indisponível ou apagado", () => {
    const rules = r({ loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: "p1" });
    expect(rewardFor(rules, { subtotal: 9900, productIds: ["p1"] }, { ...bolo, usable: false })).toEqual({ discount: 0, status: "UNAVAILABLE" });
    expect(rewardFor(rules, { subtotal: 9900, productIds: ["p1"] }, null)).toEqual({ discount: 0, status: "UNAVAILABLE" });
  });
  it("subtotal zero não dá desconto", () => expect(rewardFor(r({}), { subtotal: 0, productIds: [] }, null).discount).toBe(0));
});

describe("textos com o prêmio", () => {
  const prod = loyaltyRules({ ...base, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: "p1" });
  it("rótulos", () => {
    expect(rewardLabel(loyaltyRules(base), null, brl)).toBe("40% off");
    expect(rewardLabel(loyaltyRules({ ...base, loyaltyRewardType: "FIXED", loyaltyRewardAmount: 2000 }), null, brl)).toBe("R$ 20,00 de desconto");
    expect(rewardLabel(prod, bolo, brl)).toBe("1 Bolo de pote de ninho");
    expect(rewardLabel(prod, null, brl)).toBe("prêmio indisponível no momento");
  });
  it("progresso", () => {
    expect(progressText({ stamps: 5, rewards: 0 }, { goal: 8 }, "1 Bolo de pote de ninho")).toBe("Faltam 3 compras para ganhar 1 Bolo de pote de ninho");
    expect(progressText({ stamps: 7, rewards: 0 }, { goal: 8 }, "40% off")).toBe("Falta 1 compra para ganhar 40% off");
    expect(progressText({ stamps: 0, rewards: 1 }, { goal: 8 }, "40% off")).toBe("Você tem 1 prêmio para usar: 40% off");
    expect(progressText({ stamps: 0, rewards: 2 }, { goal: 8 }, "40% off")).toBe("Você tem 2 prêmios para usar: 40% off");
  });
  it("regra", () => {
    expect(rulesText(prod, "1 Bolo de pote de ninho", brl)).toBe("A cada 8 compras, ganhe 1 Bolo de pote de ninho.");
    expect(rulesText(loyaltyRules({ ...base, loyaltyMaxDiscount: 3000 }), "40% off", brl)).toBe("A cada 8 compras, ganhe 40% off (desconto de até R$ 30,00).");
  });
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/loyalty.test.ts` — Expected: FAIL (`rewardFor` não existe / tipos).
- [ ] **Step 3: Implement** em `src/lib/loyalty.ts`. `rewardFor`: PERCENT → `rewardDiscount`; FIXED → `min(rewardAmount, subtotal)`; PRODUCT → `UNAVAILABLE` se `!product || !product.usable || product.id !== rules.rewardProductId`, `NEEDS_PRODUCT` se o id não está em `productIds`, senão `min(product.price, subtotal)`. `maxDiscount` só vale para PERCENT (nos textos também). Mudar o comentário do topo do arquivo para citar os 3 tipos.
- [ ] **Step 4: Fix callers** das assinaturas novas de `progressText`/`rulesText` (`src/lib/push.ts`, `src/app/(site)/perfil/page.tsx`, `src/components/site/loyalty/stamp-card.tsx`, `src/components/site/cart/checkout-fields.tsx`, `src/components/painel/loyalty-form.tsx`, `src/app/painel/fidelidade/page.tsx`) passando `rewardLabel(rules, null, money)` por enquanto (o produto entra na Task 4). Run `npm run typecheck` — Expected: 0 erros (os campos novos de Store ainda não existem: neste passo passe os 3 campos com valores padrão onde `loyaltyRules` é chamado com objeto literal; os selects do Prisma entram na Task 3).
- [ ] **Step 5: Run** `npx vitest run tests/unit/loyalty.test.ts tests/db/orders.test.ts` — Expected: PASS.
- [ ] **Step 6: Commit** `git commit -m "fidelidade: recompensa por tipo (produto, % ou R$) nas regras"`

---

### Task 2: Visual do cartão (regras puras)

**Files:**
- Create: `src/lib/loyalty-look.ts`
- Test: `tests/unit/loyalty-look.test.ts`

**Interfaces:**
- Produces:
  - `CARD_STYLES = ["color", "photo", "dark", "light"] as const`; `type CardStyle`.
  - `STAMP_ICONS = ["logo", "check", "star", "heart", "coffee", "pizza", "cake", "paw", "scissors"] as const`; `type StampIcon`.
  - `CARD_NAME_MAX = 30`; `DEFAULT_COLOR = "#EE5641"`; `INK = "#121211"`; `DARK_BG = "#202124"`; `LIGHT_BG = "#FFFFFF"`.
  - `isHexColor(v: unknown): v is string` (`/^#[0-9a-fA-F]{6}$/`); `contrastRatio(a: string, b: string): number` (WCAG).
  - `type LookInput = { loyaltyCardStyle: string | null; loyaltyCardColor: string | null; loyaltyStampIcon: string | null; loyaltyCardName: string | null; brandColor: string; coverUrl: string | null; logoUrl: string | null }`.
  - `type CardLook = { style: CardStyle; color: string; icon: StampIcon; title: string; background: string; text: string; subtext: string; stampFill: string; stampGlyph: string; stampEmpty: string; lowContrast: boolean }`.
  - `resolveLook(s: LookInput): CardLook`.
  - `stampGrid(goal: number, style: CardStyle): { rows: number; perRow: number }`.

- [ ] **Step 1: Write the failing tests**

```ts
const s = (o: Partial<LookInput> = {}): LookInput => ({ loyaltyCardStyle: null, loyaltyCardColor: null, loyaltyStampIcon: null, loyaltyCardName: null,
  brandColor: "#EE5641", coverUrl: null, logoUrl: null, ...o });

it("padrão: visual cor, cor da marca, check sem logo, nome padrão", () =>
  expect(resolveLook(s())).toMatchObject({ style: "color", color: "#EE5641", icon: "check", title: "Cartão fidelidade" }));
it("logo vira padrão quando a loja tem logo", () => expect(resolveLook(s({ logoUrl: "/x.webp" })).icon).toBe("logo"));
it("ícone logo sem logo cai em check", () => expect(resolveLook(s({ loyaltyStampIcon: "logo" })).icon).toBe("check"));
it("valores desconhecidos caem no padrão", () =>
  expect(resolveLook(s({ loyaltyCardStyle: "neon", loyaltyStampIcon: "rocket", loyaltyCardColor: "vermelho" }))).toMatchObject({ style: "color", icon: "check", color: "#EE5641" }));
it("foto sem capa vira cor", () => expect(resolveLook(s({ loyaltyCardStyle: "photo" })).style).toBe("color"));
it("vermelho padrão: título branco, texto pequeno tinta, selo branco", () =>
  expect(resolveLook(s())).toMatchObject({ text: "#FFFFFF", subtext: INK, stampFill: "#FFFFFF", stampGlyph: "#EE5641" }));
it("cor clara: tudo em tinta", () => expect(resolveLook(s({ loyaltyCardColor: "#F6E05E" }))).toMatchObject({ text: INK, subtext: INK, stampFill: INK }));
it("branco no visual cor avisa pouco contraste? não: tinta dá 18:1", () => expect(resolveLook(s({ loyaltyCardColor: "#FFFFFF" })).lowContrast).toBe(false));
it("cinza médio avisa pouco contraste", () => expect(resolveLook(s({ loyaltyCardColor: "#8A8A8A" })).lowContrast).toBe(true));
it("claro: selo amarelo escurecido até 2:1 com o branco", () => {
  const l = resolveLook(s({ loyaltyCardStyle: "light", loyaltyCardColor: "#F6E05E" }));
  expect(contrastRatio(l.stampFill, LIGHT_BG)).toBeGreaterThanOrEqual(2);
  expect(l.text).toBe(INK);
});
it("escuro: azul-marinho clareado até 2:1 com o fundo", () => {
  const l = resolveLook(s({ loyaltyCardStyle: "dark", loyaltyCardColor: "#1F3A5F" }));
  expect(l.background).toBe(DARK_BG);
  expect(contrastRatio(l.stampFill, DARK_BG)).toBeGreaterThanOrEqual(2);
});
it("nome do cartão aparado em 30 e sem quebra", () =>
  expect(resolveLook(s({ loyaltyCardName: "  Clube\nda Doceria da Ana e Família Feliz  " })).title).toBe("Clube da Doceria da Ana e Famíl"));

it.each([[3, "color", 1, 3], [8, "color", 1, 8], [10, "color", 2, 5], [12, "color", 2, 6], [16, "color", 2, 8], [17, "color", 3, 6], [30, "color", 3, 10],
  [5, "photo", 1, 5], [8, "photo", 2, 4], [12, "photo", 3, 4]] as const)("grade %i %s", (goal, style, rows, perRow) =>
  expect(stampGrid(goal, style)).toEqual({ rows, perRow }));
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/loyalty-look.test.ts` — Expected: FAIL (módulo não existe).
- [ ] **Step 3: Implement `src/lib/loyalty-look.ts`.** Regras (da spec): `color`/`photo` → `text` branco se `contrastRatio(white, color) >= 3`, senão tinta; `subtext` = branco ou tinta, o de maior contraste; `stampFill` branco se contraste do branco ≥ 2,5, senão tinta; `stampGlyph` = `color`; `lowContrast` = nenhum dos dois ≥ 4,5. `light` → fundo branco, textos tinta/`#5F6368`; `stampFill` = cor escurecida (misturando com tinta em passos de 5%) até ≥ 2:1 com o branco. `dark` → fundo `#202124`, textos `#E8EAED`/`#BDC1C6`; `stampFill` = cor clareada (misturando com branco) até ≥ 2:1 com o fundo. `stampGlyph` nos dois = branco ou tinta, o de maior contraste com `stampFill`. `stampEmpty` = cor do anel/número dos vazios. Grade: `rows = goal <= 8 ? 1 : goal <= 16 ? 2 : 3`; no `photo` com `goal > 5`, `rows + 1`; `perRow = ceil(goal / rows)`. Nome: colapsar espaços/quebras, `trim`, cortar em 30.
- [ ] **Step 4: Run** o teste — Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "fidelidade: visual do cartão e contraste como regra pura"`

---

### Task 3: Dados novos e salvar no painel

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20270106000100_loyalty_look_wallet/migration.sql`
- Create: `src/lib/loyalty-settings.ts`
- Modify: `src/lib/loyalty-server.ts`, `src/app/painel/fidelidade/actions.ts`
- Test: `tests/unit/loyalty-settings.test.ts`, `tests/db/loyalty-reward-product.test.ts`

**Interfaces:**
- Consumes: `REWARD_TYPES`, `LOYALTY_FIXED` (Task 1); `CARD_STYLES`, `STAMP_ICONS`, `CARD_NAME_MAX`, `isHexColor` (Task 2).
- Produces:
  - Store: `loyaltyCardStyle String?`, `loyaltyCardColor String?`, `loyaltyStampIcon String?`, `loyaltyCardName String?`, `loyaltyRewardType String @default("PERCENT")`, `loyaltyRewardAmount Int?`, `loyaltyRewardProductId String?` com relação `loyaltyRewardProduct Product? @relation("LoyaltyRewardProduct", fields: [loyaltyRewardProductId], references: [id], onDelete: SetNull)` (e o lado inverso em Product). LoyaltyCard: `walletGoogleAt DateTime?`.
  - `loyaltyStoreSelect` inclui os 3 campos de recompensa novos.
  - `loyaltyLookSelect` (Prisma select com os campos de `LookInput` + `name`).
  - `loyaltySettingsSchema` (zod) em `loyalty-settings.ts`, saída `LoyaltySettings = { goal; rewardType; rewardPercent; maxDiscount; rewardAmount; rewardProductId; minOrder; cardStyle; cardColor; stampIcon; cardName }`.
  - `rewardProductWhere(storeId: string)`: Prisma where dos produtos que podem ser prêmio (da loja, `available`, `priceType: "FIXED"`, estoque nulo ou > 0, não apagado).
  - `getRewardProduct(storeId: string, productId: string | null): Promise<RewardProduct | null>` e `listRewardProducts(storeId: string): Promise<(RewardProduct & { imageUrl: string | null })[]>` em `loyalty-server.ts`.

- [ ] **Step 1: Write the failing tests.** `tests/unit/loyalty-settings.test.ts`: o schema aceita `{ goal: "8", rewardType: "PRODUCT", rewardProductId: "p1", cardStyle: "photo", cardColor: "", stampIcon: "logo", cardName: "Clube da Doceria" }` → `cardColor: null`; recusa `goal: "31"` ("Escolha de 3 a 30 compras."), `rewardType: "FIXED"` sem valor ("Diga o valor do desconto, de R$ 1 a R$ 500."), `rewardAmount: "600,00"`, `rewardType: "PRODUCT"` sem produto ("Escolha o produto do prêmio."), `cardColor: "red"`, `cardName` com 31 caracteres, `stampIcon: "rocket"`; com `rewardType: "PERCENT"` exige `rewardPercent` 5–100 como hoje. `tests/db/loyalty-reward-product.test.ts`: `getRewardProduct` devolve `{ price: promoPrice }` quando há promoção menor, `usable: false` para indisponível / `priceType: "FROM"` / estoque 0, `null` para produto de outra loja; apagar o produto zera `loyaltyRewardProductId` da loja (SetNull).
- [ ] **Step 2: Run** `npx vitest run tests/unit/loyalty-settings.test.ts tests/db/loyalty-reward-product.test.ts` — Expected: FAIL.
- [ ] **Step 3: Schema + migration.** Editar o schema e gerar com `npx prisma migrate dev --name loyalty_look_wallet --create-only`, renomear a pasta para `20270106000100_loyalty_look_wallet`, conferir o SQL (só ADD COLUMN, FK com ON DELETE SET NULL, índice em `loyaltyRewardProductId`), aplicar com `npx prisma migrate dev`. Nunca `db:reset`.
- [ ] **Step 4: Implement** `loyalty-settings.ts` (mover o schema atual de `actions.ts` para lá e estender; usar `intField`/`moneyField` de `src/components/painel/schemas`), as funções de `loyalty-server.ts`, e `saveLoyalty`: além do que já faz, valida o produto com `getRewardProduct` (recusa com "Esse produto não pode ser prêmio: precisa estar disponível e ter preço fechado." se `null` ou `!usable`) e grava os campos novos (`cardColor` igual à `brandColor` grava `null`). Campos que não são do tipo escolhido ficam como estão (trocar de volta não perde o valor).
- [ ] **Step 5: Run** os dois testes e `npx vitest run tests/db/orders.test.ts` — Expected: PASS. `npm run typecheck` — 0 erros.
- [ ] **Step 6: Commit** `git commit -m "fidelidade: campos de visual e recompensa, validação e migration"`

---

### Task 4: Prêmio no pedido e na sacola

**Files:**
- Modify: `src/lib/cart.ts`, `src/lib/orders.ts`, `src/components/site/store/types.ts`, `src/app/(site)/loja/[slug]/page.tsx`, `src/components/site/cart/cart-context.tsx`, `src/components/site/cart/checkout-fields.tsx`
- Test: `tests/unit/cart.test.ts`, `tests/db/orders.test.ts`

**Interfaces:**
- Consumes: `rewardFor`, `rewardLabel`, `RewardProduct`, `RewardStatus` (Task 1); `getRewardProduct` (Task 3).
- Produces:
  - `computeTotals` input `reward?: { rules: LoyaltyRules; product: RewardProduct | null } | null`; `CartTotals` ganha `rewardStatus: RewardStatus | null`. O cupom sai só quando `rewardStatus === "OK"`.
  - `StoreLoyalty` ganha `rewardProduct: (RewardProduct & { imageUrl: string | null; quickAdd: boolean }) | null` e `label: string` (`quickAdd` = produto sem grupo de opção obrigatório).
  - Mensagens de recusa (exatas): NEEDS_PRODUCT → `Adicione 1 ${name} na sacola para usar o prêmio.`; UNAVAILABLE → `O prêmio desta loja está indisponível no momento. Envie o pedido sem o prêmio.`

- [ ] **Step 1: Write the failing tests.** `cart.test.ts`: `computeTotals` com prêmio PRODUCT e o produto na sacola dá `loyaltyDiscount` = preço do produto e ignora o cupom; sem o produto dá `loyaltyDiscount: 0`, `rewardStatus: "NEEDS_PRODUCT"` e **mantém** o cupom válido; FIXED maior que o subtotal dá desconto = subtotal e total = só a entrega. `orders.test.ts` (no bloco de fidelidade existente, que já cria loja/usuário/cartão): (a) PRODUCT com o bolo na sacola → `priced.loyaltyDiscount === 1400` com promoção de 1400 sobre 1600 e adicional de 300 no item (adicional fora do desconto); (b) PRODUCT sem o bolo → `createOrder` recusa com a mensagem NEEDS_PRODUCT e o cartão continua com `rewards: 1`; (c) produto do prêmio apagado → recusa com a mensagem UNAVAILABLE e `rewards: 1`; (d) cliente com prêmio guardado, loja troca PERCENT → FIXED 2000: o pedido usa 2000; (e) cancelar pedido com prêmio PRODUCT devolve o prêmio (`refundReward` sem mudança).
- [ ] **Step 2: Run** `npx vitest run tests/unit/cart.test.ts tests/db/orders.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** `priceOrder` carrega `getRewardProduct(store.id, rules.rewardProductId)` só quando `hasReward` e o tipo é PRODUCT; passa `{ rules, product }` para `computeTotals`; se o cliente pediu o prêmio e `rewardStatus !== "OK"`, `createOrder` lança `OrderError` com as mensagens acima (antes de abrir a transação, sem gastar o prêmio). A página da loja monta `loyalty.rewardProduct` e `loyalty.label`. `cart-context` passa `{ rules, product }` e expõe `reward.status`. `LoyaltyBlock`: OK → o interruptor atual com o rótulo novo ("Usar prêmio do cartão: 1 Bolo de pote de ninho" + economia); NEEDS_PRODUCT → foto + "Seu prêmio: 1 {nome}" + botão "Adicionar e usar" (`quickAdd`: adiciona 1 unidade e liga o prêmio; senão abre a ficha do produto como na vitrine); UNAVAILABLE → texto "O prêmio desta loja está indisponível no momento. Ele continua guardado no seu cartão." e o pedido sai sem prêmio. Textos que diziam "% off" passam a usar `loyalty.label`.
- [ ] **Step 4: Run** os testes — Expected: PASS. `npm run typecheck` — 0 erros.
- [ ] **Step 5: Commit** `git commit -m "fidelidade: prêmio de produto e de valor no pedido e na sacola"`

---

### Task 5: Cartão novo nas telas do cliente

**Files:**
- Modify: `src/components/site/loyalty/stamp-card.tsx`, `src/app/(site)/loja/[slug]/page.tsx`, `src/app/(site)/perfil/page.tsx`, `src/components/site/cart/checkout-fields.tsx`, `src/app/painel/fidelidade/page.tsx`, `src/lib/loyalty-server.ts` (selects)
- Test: navegador (390×844), `npm run typecheck`

**Interfaces:**
- Consumes: `resolveLook`, `stampGrid`, `CardLook` (Task 2); `rewardLabel` (Task 1); `loyaltyLookSelect` (Task 3).
- Produces:
  - `LoyaltyCardFace({ look, storeName, logoUrl, coverUrl, goal, stamps, rewardReady, rewardLabel, animate?, className? })` — o cartão do mockup v3 (proporção 1,586:1, cantos ~30/560 da largura, círculos de fundo por visual, selos cheios sem girar, vazios em anel com número, último = presente em quadrado arredondado, rodapé "Prêmio"/rótulo + contador `5/8`, marca "vitraa" ou pílula "✦ Prêmio liberado").
  - `StampRow({ goal, stamps, rewardReady, look, size? })` — versão compacta (perfil em lista, sacola, painel) com o mesmo desenho de selo e a cor do visual.
  - `STAMP_ICON_COMPONENT: Record<Exclude<StampIcon, "logo">, LucideIcon>` = `check: Check, star: Star, heart: Heart, coffee: Coffee, pizza: Pizza, cake: CakeSlice, paw: PawPrint, scissors: Scissors`.
  - `StoreLoyaltyCard` passa a usar `LoyaltyCardFace`, mantendo texto de progresso, regra e o espaço para o botão do Wallet (prop `walletSlot?: ReactNode`).

- [ ] **Step 1: Implement** os componentes (Tailwind; cores do `CardLook` via `style`; `aria-label` "5 de 8 selos" no grupo de selos; `stamp-in` só com `animate`; respeitar `prefers-reduced-motion` como hoje). Remover picote/pontilhado/ângulos. `BrandTag` continua exportado se tiver outro uso.
- [ ] **Step 2: Wire** nas páginas: loja (cartão grande), perfil (lista com `LoyaltyCardFace` em largura cheia do card), sacola e rastreio (`StampRow`), painel › fidelidade (prévia e clientes). Selects ganham `loyaltyLookSelect`.
- [ ] **Step 3: Verify** `npm run typecheck && npm run lint` — 0 erros; `npm run build` ok; `npx next start -p 3005` e, a 390×844, conferir: loja com os 4 visuais (mudando os campos no banco local de uma loja de teste com `psql`), cor clara (#F6E05E), escura no visual Escuro (#1F3A5F), meta 3, 12 e 30, prêmio liberado. Tirar print de cada e olhar.
- [ ] **Step 4: Commit** `git commit -m "fidelidade: cartão no estilo novo (cor, foto, escuro, claro)"`

---

### Task 6: Editor no Painel › Fidelidade

**Files:**
- Modify: `src/components/painel/loyalty-form.tsx`, `src/app/painel/fidelidade/page.tsx`
- Test: navegador (390×844 e 1280×800)

**Interfaces:**
- Consumes: `listRewardProducts` (Task 3), `LoyaltyCardFace` (Task 5), `resolveLook` (Task 2), `rewardLabel`/`rulesText` (Task 1), `saveLoyalty` (Task 3).
- Produces: `LoyaltyFormData` ganha `cardStyle, cardColor, stampIcon, cardName, rewardType, rewardAmount, rewardProductId`; prop nova `products: (RewardProduct & { imageUrl: string | null })[]`, `brandColor`, `logoUrl`, `coverUrl`, `storeName`.

- [ ] **Step 1: Implement** o editor do mockup v3, na ordem: Visual (segmentado Cor | Foto | Escuro | Claro, "Foto" desabilitado com dica "Envie uma foto de capa em Loja para usar este visual." sem capa), Cor ("Cor da marca" + 6 prontas + seletor; aviso "Pouco contraste: o texto pode ficar difícil de ler." quando `lowContrast`), Ícone do selo (chips, "Logo" só com logo), Quantidade de selos (− / + de 3 a 30 e atalhos 5, 8, 10, 12, 15), Recompensa (segmentado Produto | % | R$; Produto = lista de `products` com foto, nome e preço, vazia → "Nenhum produto pode ser prêmio ainda: precisa estar disponível e ter preço fechado."; % = campos atuais de % e teto; R$ = campo de dinheiro), Nome do cartão (contador `n/30`), pedido mínimo e ligar/pausar como hoje. Prêmio PRODUCT com produto apagado ou que não pode mais ser prêmio: aviso em destaque no topo, "O produto do prêmio não está mais disponível. Escolha outro para seus clientes poderem usar o prêmio." Prévia ao vivo com `LoyaltyCardFace` e a frase `O cliente vê: ${rulesText(...)}`. Manter `useUnsavedGuard` com todos os campos no snapshot.
- [ ] **Step 2: Verify** no navegador: trocar cada controle muda a prévia; salvar com PRODUCT sem produto mostra o erro do schema; salvar com produto válido recarrega mostrando o produto; `npm run typecheck && npm run lint` — 0 erros.
- [ ] **Step 3: Commit** `git commit -m "fidelidade: editor do cartão com prévia ao vivo"`

---

### Task 7: Google Wallet — montar e assinar

**Files:**
- Create: `src/lib/google-wallet.ts`
- Test: `tests/unit/google-wallet.test.ts`

**Interfaces:**
- Produces:
  - `walletEnabled(): boolean` (as 3 variáveis presentes; a chave aceita `\n` escapado).
  - `class WalletError extends Error {}`.
  - `walletClassId(storeId: string): string` = `${issuer}.store-${storeId}`; `walletObjectId(cardId: string): string` = `${issuer}.card-${cardId}`.
  - `type WalletStore = { id: string; name: string; programName: string; logoUrl: string; color: string; paused: boolean; storeUrl: string }`.
  - `type WalletCard = { id: string; storeId: string; firstName: string; stamps: number; goal: number; rewards: number; rewardLine: string; rulesLine: string; heroUrl: string; storeUrl: string; active: boolean }`.
  - `buildClass(s: WalletStore): Record<string, unknown>`; `buildObject(c: WalletCard): Record<string, unknown>`.
  - `saveUrl(objectIds: string[]): Promise<string>` → `https://pay.google.com/gp/v/save/${jwt}`.
  - `walletRequest(method: "GET" | "POST" | "PATCH" | "PUT", path: string, body?: unknown): Promise<{ status: number; json: unknown }>` (token de conta de serviço com escopo `https://www.googleapis.com/auth/wallet_object.issuer`, trocado em `https://oauth2.googleapis.com/token`, guardado em memória até 5 min antes de expirar; base `https://walletobjects.googleapis.com/walletobjects/v1`).

- [ ] **Step 1: Before coding,** ler a referência atual do Google Wallet para LoyaltyClass/LoyaltyObject (campos `programName`, `programLogo`, `hexBackgroundColor`, `reviewStatus`, `classTemplateInfo`, `heroImage`, `textModulesData`, `linksModuleData`, `messages`, endpoint `addMessage`, limite de avisos) e anotar no ledger o que mudou em relação a esta lista.
- [ ] **Step 2: Write the failing tests** (variáveis setadas no `beforeEach`, chave gerada com `generateKeyPair("RS256", { extractable: true })` + `exportPKCS8`):
  - `walletEnabled()` falso se falta qualquer variável.
  - `buildClass`: `id` = `walletClassId`, `issuerName` = nome da loja, `programName`, `programLogo.sourceUri.uri` = logo, `hexBackgroundColor` = cor, `reviewStatus: "UNDER_REVIEW"`; `paused: true` → `messages[0].body` = "Programa pausado pela loja"; `paused: false` → sem essa mensagem.
  - `buildObject`: `state` "ACTIVE"/"INACTIVE" por `active`, `accountName` = primeiro nome, `loyaltyPoints` = `{ label: "Selos", balance: { string: "5 de 8" } }`, `secondaryLoyaltyPoints` = `{ label: "Prêmios", balance: { string: "0" } }`, `heroImage.sourceUri.uri` = `heroUrl`, um `textModulesData` com `header: "Prêmio"` e `body` = `rewardLine`, outro "Como funciona" = `rulesLine`, `linksModuleData.uris[0]` = `{ uri: storeUrl, description: "Fazer pedido no Vitraa" }`; nada com e-mail, telefone ou sobrenome.
  - `saveUrl(["x.card-1"])` começa com `https://pay.google.com/gp/v/save/` e o JWT verifica com a chave pública: `iss` = e-mail da conta, `aud: "google"`, `typ: "savetowallet"`, `payload.loyaltyObjects[0].id` = `"x.card-1"`, `origins` contém o site.
  - `walletRequest` com `fetch` simulado: pede token uma vez para duas chamadas seguidas.
- [ ] **Step 3: Run** `npx vitest run tests/unit/google-wallet.test.ts` — Expected: FAIL.
- [ ] **Step 4: Implement** com `jose` (`importPKCS8`, `SignJWT`, RS256); `import "server-only"`. Layout da frente (Selos | Faltam em cima, Cliente | Prêmios embaixo) via `classTemplateInfo.cardTemplateOverride` se a referência do Step 1 permitir; senão os campos padrão, e registrar a decisão no ledger.
- [ ] **Step 5: Run** — Expected: PASS.
- [ ] **Step 6: Commit** `git commit -m "wallet: classe, objeto e link de salvar do Google Wallet"`

---

### Task 8: Faixa de selos (imagem do Wallet)

**Files:**
- Create: `src/lib/wallet-stamps.ts`, `src/lib/wallet-stamps-image.tsx`, `src/app/api/wallet/stamps/[token]/route.ts`
- Test: `tests/unit/wallet-stamps.test.ts`, `tests/db/wallet-stamps-route.test.ts`

**Interfaces:**
- Consumes: `resolveLook`, `stampGrid` (Task 2); `pngResponse`, `remotePng` (`src/lib/og.tsx`).
- Produces:
  - `stampsVersion(v: { stamps: number; rewards: number; goal: number; look: CardLook; logoUrl: string | null }): string` (12 caracteres de sha256).
  - `stampsToken(cardId: string, version: string): string` e `readStampsToken(token: string): { cardId: string; version: string } | null` — HMAC-SHA256 com chave derivada de `AUTH_SECRET` + `"wallet-stamps"`, formato `${cardId}.${version}.${mac}` em base64url, comparação em tempo constante.
  - `stampsUrl(cardId: string, version: string): string` = `${siteUrl()}/api/wallet/stamps/${token}.png`.
  - `stampsImage(input: { look: CardLook; goal: number; stamps: number; rewardReady: boolean; logoUrl: string | null }): Promise<Response>` — PNG 1032×336 do mockup (fundo da cor 10% mais escuro, 2 círculos translúcidos, selos centralizados pela `stampGrid`, pílula "Prêmio liberado").
  - `GET /api/wallet/stamps/[token]` (o `.png` no fim é aceito e removido).

- [ ] **Step 1: Write the failing tests.** Unit: token ida e volta; trocar 1 caractere do mac → `null`; token de outro segredo → `null`; versão muda quando muda selo, prêmio, meta, cor, ícone ou logo. DB: cartão real de teste → `GET` com token da versão atual → 200, `content-type: image/png`, `cache-control` com `immutable`; token de versão antiga (depois de `stamps + 1`) → 404; cartão de loja removida → 404; token inválido → 404.
- [ ] **Step 2: Run** `npx vitest run tests/unit/wallet-stamps.test.ts tests/db/wallet-stamps-route.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** A rota recalcula a versão a partir do banco e só responde se bater; ícones como `<svg>` do lucide no JSX do `next/og`; logo via `remotePng`. Sem nome do cliente.
- [ ] **Step 4: Run** — Expected: PASS. Abrir uma faixa no navegador e olhar (prêmio liberado, 8 e 12 selos).
- [ ] **Step 5: Commit** `git commit -m "wallet: faixa de selos gerada por cliente com link assinado"`

---

### Task 9: Sincronização com o Google

**Files:**
- Create: `src/lib/google-wallet-sync.ts`
- Modify: `src/lib/loyalty-server.ts` (`StampResult` ganha `cardId`), `src/lib/orders.ts` (após concluir, criar e cancelar pedido), `src/app/painel/fidelidade/actions.ts`, a action que salva nome/logo/capa/cor da loja em `src/app/painel/loja/`, `src/lib/store-removal.ts`, `src/lib/account-deletion.ts`
- Test: `tests/db/google-wallet-sync.test.ts`

**Interfaces:**
- Consumes: Task 7 (`walletEnabled`, `buildClass`, `buildObject`, `walletRequest`, `saveUrl`, `walletObjectId`, `walletClassId`, `WalletError`); Task 8 (`stampsVersion`, `stampsUrl`); `rewardLabel`, `rulesText`, `loyaltyRules`; `getRewardProduct`; `recordError` (`src/lib/monitoring.ts`).
- Produces:
  - `addCardToGoogleWallet(userId: string, storeId: string): Promise<{ url: string }>` — recusa com `WalletError` (mensagens: "A Carteira do Google ainda não está disponível.", "Esta loja não tem cartão fidelidade ligado.", "O cartão da sua própria loja não vai para a Carteira."); cria o `LoyaltyCard` com 0 selos se não existir; garante classe (GET → POST se 404, senão PUT) e objeto; grava `walletGoogleAt`; devolve `saveUrl`.
  - `syncWalletCard(cardId: string, notify?: "STAMP" | "REWARD"): Promise<void>` — nada se desligado ou `walletGoogleAt` nulo; PATCH do objeto; com `notify`, `addMessage` com aviso ("Novo selo! Faltam N pedidos para ganhar {rótulo}." / "Prêmio liberado: {rótulo}. Use no próximo pedido."); nunca lança.
  - `syncWalletCardOf(storeId: string, userId: string): Promise<void>`.
  - `syncWalletStore(storeId: string): Promise<void>` — atualiza a classe e reenvia os objetos com `walletGoogleAt`, 5 por vez; nunca lança.
  - `deactivateWalletCards(where: { storeId: string } | { userId: string }): Promise<void>` — objetos `INACTIVE`; nunca lança.
  - `inBackground(task: () => Promise<void>)`: usa `after()` (como os outros pontos do app) e cai em `void task()` fora de requisição (testes).

- [ ] **Step 1: Write the failing tests** (`fetch` simulado como em `tests/db/google-calendar-sync.test.ts`; variáveis do Wallet com chave gerada):
  - `addCardToGoogleWallet` sem cartão cria com `stamps: 0`, grava `walletGoogleAt` e devolve URL `https://pay.google.com/gp/v/save/…`; dono da loja → `WalletError`; programa desligado → `WalletError`; variáveis ausentes → `WalletError` e nenhuma chamada ao Google.
  - `awardStamp` + `syncWalletCard(cardId, "STAMP")`: um PATCH no objeto com `loyaltyPoints.balance.string` novo e `heroImage` com o link da versão nova, e um `addMessage`; cartão sem `walletGoogleAt` → nenhuma chamada.
  - Google responde 500: `updateOrderStatus(..., "COMPLETED")` conclui, o cartão ganha o selo, nada lança e uma linha de ErrorLog com `source` do wallet aparece.
  - `syncWalletStore` com programa pausado manda a classe com "Programa pausado pela loja".
  - `deactivateWalletCards({ userId })` manda `state: "INACTIVE"` para cada objeto do cliente.
- [ ] **Step 2: Run** `npx vitest run tests/db/google-wallet-sync.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** e ligar os pontos: concluir pedido → `inBackground(() => syncWalletCard(r.cardId, r.earned ? "REWARD" : r.stamped ? "STAMP" : undefined))`; pedido com prêmio criado e pedido com prêmio cancelado → `syncWalletCardOf`; `saveLoyalty` e salvar visual da loja → `syncWalletStore`; remover loja → `deactivateWalletCards({ storeId })`; excluir conta → `deactivateWalletCards({ userId })` **antes** de apagar os cartões. Tudo fora das transações.
- [ ] **Step 4: Run** o teste novo e `npx vitest run tests/db/orders.test.ts tests/db/account-deletion.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "wallet: atualização do cartão no Google a cada selo, prêmio e mudança da loja"`

---

### Task 10: Botão "Adicionar à Carteira do Google"

**Files:**
- Create: `src/app/api/wallet/google/route.ts`, `src/components/site/loyalty/google-wallet-button.tsx`
- Modify: `src/app/(site)/loja/[slug]/page.tsx`, `src/app/(site)/perfil/page.tsx`, `src/lib/loyalty-server.ts` (`getUserLoyaltyCards` inclui cartões com `walletGoogleAt` mesmo com 0 selos)
- Test: `tests/db/wallet-route.test.ts`, navegador

**Interfaces:**
- Consumes: `addCardToGoogleWallet`, `WalletError` (Task 9); `walletEnabled` (Task 7); `rateLimit` (`src/lib/rate-limit.ts`); sessão (o mesmo helper que as outras rotas autenticadas usam).
- Produces:
  - `POST /api/wallet/google` corpo `{ storeId: string }` → 200 `{ url }`; 401 sem login; 400 corpo inválido; 409 `{ error }` para `WalletError`; 429 no limite (10 por 10 min por usuário); 503 se desligado.
  - `GoogleWalletButton({ storeId }: { storeId: string })` (client): pílula preta com o símbolo da Carteira e "Adicionar à Carteira do Google"; escondido no iPhone/iPad (UA `iPhone|iPad|iPod`, ou `Macintosh` com toque); ao tocar, mostra "Abrindo…", faz o POST e vai para a `url`; erro vira aviso curto com o texto do servidor.

- [ ] **Step 1: Write the failing test** `tests/db/wallet-route.test.ts` chamando o handler com sessão de teste (como as outras rotas em `tests/db`): sem sessão → 401; `storeId` de loja sem programa → 409; ok → 200 com `url`; 11ª chamada em sequência → 429.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** a rota e o botão. Mostrar o botão só quando `walletEnabled()`, logado, não é o dono e o programa está ligado (loja) — no perfil, em cada cartão de loja com programa ligado.
- [ ] **Step 4: Run** o teste — PASS. No navegador a 390×844 com as variáveis de teste (chave gerada localmente, nunca real): o botão aparece na loja e no perfil, some com `User-Agent` de iPhone e sem as variáveis.
- [ ] **Step 5: Commit** `git commit -m "wallet: botão Adicionar à Carteira do Google na loja e no perfil"`

---

### Task 11: Guia, verificação final e PR

**Files:**
- Create: `docs/GOOGLE-WALLET.md`
- Modify: `.env.example` (só os nomes das 3 variáveis, sem valor)

- [ ] **Step 1: Write** o guia em português simples: criar a conta de emissor no Google Pay & Wallet Console; criar a conta de serviço no Google Cloud e a chave JSON; dar acesso da conta de serviço ao emissor; colocar as 3 variáveis na Vercel (a chave privada inteira, com as quebras de linha); testar com a própria conta (modo demonstração: só contas de teste veem o cartão); pedir acesso de publicação ao Google; o que conferir depois (cartão aparece, selo atualiza, aviso chega).
- [ ] **Step 2: Run** `npm test` (suíte inteira), `npm run typecheck`, `npm run lint`, `npm run build` — Expected: tudo verde.
- [ ] **Step 3: Browser check** a 390×844: loja (4 visuais), sacola (prêmio produto com e sem o produto, R$, %), perfil, painel (editor). Prints olhados um a um.
- [ ] **Step 4: Commit** `git commit -m "docs: guia do Google Wallet"`, push, PR em rascunho com o que não dá para testar sem as chaves reais.
