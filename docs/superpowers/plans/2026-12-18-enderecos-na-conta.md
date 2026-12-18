# Endereços na conta Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cliente logado guarda até 5 endereços na conta, troca entre eles com um toque e encontra o endereço em qualquer aparelho.

**Architecture:**
- Tabela nova `SavedAddress`, com a lógica em `src/lib/saved-addresses.ts` e as regras de sincronia do aparelho, puras, em `src/lib/address-sync.ts`.
- O aparelho continua sendo o endereço em uso (`addressStore`/`customerStore`). Um `addressMetaStore` guarda o dono, o id salvo e para quem já preencheu.
- Um componente na moldura do site limpa e preenche. O painel "Onde você está?", a sacola e o perfil usam actions e uma rota GET.

**Tech Stack:** Next.js 16 (app router, server actions, `after()`), React 19, Prisma 6 / Postgres, zod 4, Vitest.

**Spec:** docs/superpowers/specs/2026-12-18-enderecos-na-conta-design.md

## Global Constraints

- Máximo de 5 endereços por conta (`MAX_SAVED_ADDRESSES = 5`).
- Ao salvar o 6º endereço manualmente: "Você já tem 5 endereços. Apague um para salvar outro."
- O pedido nunca falha por causa do endereço: com 5 salvos, troca pelo de `lastUsedAt` mais antigo.
- Mesmo endereço = mesma rua + número + cidade, ignorando maiúsculas, acentos e espaços repetidos. O bairro fica fora da comparação.
- Apelido padrão: "Casa" para o primeiro endereço, "Endereço" para os outros. No formulário as opções são Casa / Trabalho / Outro, com até 20 caracteres.
- Tamanhos: rua 120, número 12, bairro 60, complemento 140. A cidade é o slug de `SERVED_CITIES`.
- A lista sai ordenada por `lastUsedAt` decrescente. Não há "padrão".
- Não guardar coordenadas.
- Limite das ações: `address:${userId}` com 30 por hora.
- Excluir a conta apaga os endereços.
- Textos da tela:
  - título da lista: "Seus endereços";
  - perfil vazio: "Seus endereços aparecem aqui depois do primeiro pedido com entrega."
- Pedido e checkout sem login seguem iguais.

## Review Focus

1. Duas contas no mesmo celular: B entra depois de A sair. B não vê nem salva o endereço de A (Task 1: `syncDecision`).
2. Sexto endereço: o manual dá erro e o do pedido troca o mais antigo (Task 2).
3. Mesmo endereço com acento ou maiúscula diferente não duplica (Task 2).
4. Id de outra conta em usar, renomear ou apagar dá erro e não muda nada (Task 2).
5. Pedido de loja fora das cidades atendidas, ou com partes que não batem com o endereço enviado, não salva nada (Task 3).

---

### Task 1: Regras de sincronia do aparelho (puras)

**Files:**
- Create: `src/lib/address-sync.ts`
- Test: `tests/unit/address-sync.test.ts`

**Interfaces:**
- Produces:
  - `addressKey(a: { street: string; number: string; city: string }): string`
  - `type AddressMeta = { owner: string; savedId: string; seededFor: string }`
  - `EMPTY_META: AddressMeta` (todos os campos `""`)
  - `syncDecision(input: { userId: string | null; meta: AddressMeta; deviceEmpty: boolean }): { clear: boolean; seed: boolean }`
  - `pickSeed<T extends { city: string }>(list: readonly T[], citySlug: string): T | null`: a lista já vem ordenada.

- [ ] **Step 1: Write the failing tests** em `tests/unit/address-sync.test.ts`:
  - `addressKey`:
    - `addressKey({street:"Rua  Tiradentes ",number:"88",city:"rinopolis"})` é igual a `addressKey({street:"rua tiradentes",number:"88",city:"rinopolis"})`;
    - "Avenida São João" e "avenida sao joao" dão a mesma chave;
    - o número 88 e o número 89 dão chaves diferentes;
    - a mesma rua em `piacatu` e em `rinopolis` dá chaves diferentes.
  - `syncDecision`:
    - convidado com endereço sem dono `{userId:null, meta:EMPTY_META, deviceEmpty:false}` → `{clear:false, seed:false}`;
    - saiu da conta `{userId:null, meta:{...EMPTY_META, owner:"A"}, deviceEmpty:false}` → `{clear:true, seed:false}`;
    - outra conta `{userId:"B", meta:{owner:"A", savedId:"x", seededFor:"A"}, deviceEmpty:false}` → `{clear:true, seed:true}`;
    - primeiro login com aparelho vazio `{userId:"A", meta:EMPTY_META, deviceEmpty:true}` → `{clear:false, seed:true}`;
    - já preencheu e o cliente apagou no X `{userId:"A", meta:{owner:"", savedId:"", seededFor:"A"}, deviceEmpty:true}` → `{clear:false, seed:false}`;
    - endereço digitado sem login e depois login `{userId:"A", meta:EMPTY_META, deviceEmpty:false}` → `{clear:false, seed:false}`.
  - `pickSeed`:
    - devolve o primeiro da lista com `city === citySlug`;
    - devolve `null` quando nenhum é da cidade.

- [ ] **Step 2: Run** `npx vitest run tests/unit/address-sync.test.ts`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement** `src/lib/address-sync.ts`, sem React e sem banco:
  - `addressKey`: NFD, tirar marcas, minúsculas, juntar espaços e `trim` de cada parte, juntadas por `|`.
  - `syncDecision`:
    - `clear = meta.owner !== "" && meta.owner !== (userId ?? "")`
    - `seed = !!userId && meta.seededFor !== userId && (deviceEmpty || clear)`

- [ ] **Step 4: Run** the same command. Expected: PASS.

- [ ] **Step 5: Commit**: "Endereços na conta: regras do aparelho".

### Task 2: Banco e lógica dos endereços salvos

**Files:**
- Modify: `prisma/schema.prisma`
  - model `SavedAddress`;
  - relação `savedAddresses SavedAddress[]` em `User`.
- Create: `prisma/migrations/20270113000100_saved_addresses/migration.sql`
- Create: `src/lib/saved-addresses.ts`
- Modify: `src/lib/account-deletion.ts`: no ramo que anonimiza o lojista, junto dos outros `deleteMany`, acrescentar `tx.savedAddress.deleteMany({ where: { userId } })`.
- Test: `tests/db/saved-addresses.test.ts`

**Interfaces:**
- Consumes: `addressKey` (Task 1); `SERVED_CITIES`, `servedCityByName` (`src/lib/served-cities.ts`).
- Produces:
  - `MAX_SAVED_ADDRESSES = 5`
  - `class SavedAddressError extends Error`
  - `type SavedAddressView = { id: string; label: string; street: string; number: string; neighborhood: string; reference: string; city: string; lastUsedAt: string }`
  - `savedAddressSchema`: zod object com:
    - `label` (trim, máx. 20, padrão `""`);
    - `street` (trim, 3–120, começa por letra ou número);
    - `number` (máx. 12, padrão `""`);
    - `neighborhood` (máx. 60, padrão `""`);
    - `reference` (máx. 140, padrão `""`);
    - `city` (um dos slugs atendidos).
  - `listSavedAddresses(userId: string): Promise<SavedAddressView[]>`
  - `saveSavedAddress(userId: string, raw: unknown, opts?: { id?: string; fromOrder?: boolean }): Promise<SavedAddressView>`
  - `touchSavedAddress(userId: string, id: string): Promise<void>`
  - `renameSavedAddress(userId: string, id: string, label: string): Promise<void>`
  - `deleteSavedAddress(userId: string, id: string): Promise<void>`

- [ ] **Step 1: Schema e migração.**
  - Model `SavedAddress`:
    - `id String @id @default(cuid())`;
    - `userId` com `onDelete: Cascade`;
    - `label`, `street`, `number`, `neighborhood`, `reference` como `String`, com `@default("")` onde a parte é opcional;
    - `city String`;
    - `lastUsedAt DateTime @default(now())`;
    - `createdAt DateTime @default(now())`;
    - `@@index([userId, lastUsedAt])`.
  - Escrever o SQL da migração na mão, no estilo das outras migrações.
  - Rodar `npx prisma migrate deploy && npx prisma generate`.
  - Expected: migração aplicada; `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script` mostra "This is an empty migration."

- [ ] **Step 2: Write the failing tests** em `tests/db/saved-addresses.test.ts`.
  - Contas próprias com prefixo TAG, apagadas no `afterAll`.
  - Testes:
    - o primeiro endereço vira "Casa", o segundo "Endereço", e o apelido dado vale;
    - `listSavedAddresses` vem ordenada pelo último uso, e `touchSavedAddress` sobe o tocado;
    - salvar `{street:"Rua São João", number:"10", city:"rinopolis"}` e depois `{street:"rua sao  joao", number:"10", city:"rinopolis", neighborhood:"Centro"}` deixa 1 endereço, com o bairro "Centro";
    - salvar manual com o apelido "Trabalho" num repetido troca o apelido; `fromOrder` num repetido mantém o apelido;
    - com 5 salvos, o 6º manual rejeita com a mensagem exata e continuam 5;
    - com 5 salvos, o 6º com `fromOrder` apaga o de `lastUsedAt` mais antigo e continuam 5;
    - `saveSavedAddress` com `id` atualiza o mesmo id, e não cria outro;
    - `id` de outra conta em `touch`, `rename`, `delete` e `save` lança `SavedAddressError` e não muda o endereço;
    - cidade fora de `SERVED_CITIES` (`"sao-paulo"`) e rua `", 1"` são rejeitadas;
    - `eraseAccount` de cliente e de lojista com loja apaga os endereços (contar `db.savedAddress` por userId = 0).

- [ ] **Step 3: Run** `npx vitest run tests/db/saved-addresses.test.ts`. Expected: FAIL (module not found).

- [ ] **Step 4: Implement** `src/lib/saved-addresses.ts` e a linha em `account-deletion.ts`.
  - `saveSavedAddress`:
    1. Valida com o schema.
    2. Com `id`: atualiza só se `{id, userId}` existir (`updateMany` com count 0 lança `SavedAddressError("Endereço não encontrado.")`) e apaga outro da mesma conta com a mesma `addressKey`.
    3. Sem `id`: procura pela `addressKey` entre os da conta.
       - Achou: atualiza as partes e o `lastUsedAt`; o apelido também, se `!fromOrder` e o apelido não for vazio.
       - Não achou e há 5: com `fromOrder` apaga o mais antigo; sem `fromOrder` lança o erro do limite.
    4. Tudo numa transação.

- [ ] **Step 5: Run** the same command. Expected: PASS. Rodar também `npx vitest run tests/db/account-deletion.test.ts`. Expected: PASS.

- [ ] **Step 6: Commit**: "Endereços na conta: banco e regras".

### Task 3: Servidor: actions, rota e pedido

**Files:**
- Create: `src/app/(site)/perfil/address-actions.ts`
- Create: `src/app/api/enderecos/route.ts`
- Modify: `src/lib/orders.ts`: `checkoutSchema` ganha `addressParts`.
- Modify: `src/lib/saved-addresses.ts`: `rememberOrderAddress`.
- Modify: `src/app/(site)/loja/[slug]/actions.ts`: `placeOrder` chama em `after()`.
- Test: `tests/db/saved-addresses.test.ts` (acrescentar) e `tests/unit/checkout-address-parts.test.ts`

**Interfaces:**
- Consumes: Task 2.
- Produces:
  - `rememberOrderAddress(userId: string, storeId: string, address: string, parts: { street: string; number: string; neighborhood: string; reference: string }): Promise<SavedAddressView | null>`. Nunca lança erro: falha vira `console.error` e `null`.
  - `checkoutSchema.addressParts`: `z.object({street,number,neighborhood,reference}).optional()`, com os mesmos tamanhos.
  - Actions, todas `async`, com `getCurrentUser()` (sem login: `{ ok:false, message:"Entre na sua conta." }`) e limite `address:${user.id}` 30/h:
    - `saveMyAddress(raw: unknown, id?: string): Promise<{ ok: true; address: SavedAddressView } | { ok: false; message: string }>`
    - `useMyAddress(id: string): Promise<{ ok: boolean; message?: string }>`
    - `renameMyAddress(id: string, label: string): Promise<{ ok: boolean; message: string }>`
    - `deleteMyAddress(id: string): Promise<{ ok: boolean; message: string }>`
    - todas chamam `revalidatePath("/perfil")`.
  - `GET /api/enderecos`:
    - sem login: 401 `{ error: "unauthorized" }`;
    - com login: `{ addresses: SavedAddressView[] }`;
    - header `Cache-Control: private, no-store`.

- [ ] **Step 1: Write the failing tests.**
  - `tests/unit/checkout-address-parts.test.ts`:
    - `checkoutSchema` aceita um pedido válido sem `addressParts` e com `addressParts`;
    - rejeita `addressParts.street` com 121 caracteres.
    - Montar o pedido mínimo com o mesmo formato que outros testes usam; procurar um exemplo em `tests/unit` com `checkoutSchema` e copiar.
  - Em `tests/db/saved-addresses.test.ts`, `rememberOrderAddress`:
    - loja de Rinópolis, endereço `"Rua das Flores, 123 — Centro"` e partes que batem → salva com `city:"rinopolis"`;
    - loja com `city:"Bauru"` → `null` e nada salvo;
    - `address` que não começa pela rua das partes → `null` e nada salvo;
    - `storeId` inexistente → `null`.

- [ ] **Step 2: Run** `npx vitest run tests/unit/checkout-address-parts.test.ts tests/db/saved-addresses.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.**
  - `rememberOrderAddress`:
    1. Lê `city` e `state` da loja.
    2. Pega a cidade com `servedCityByName`.
    3. Exige `address.startsWith(parts.street.trim())`.
    4. Chama `saveSavedAddress(userId, {...parts, label:"", city: slug}, { fromOrder: true })`.
  - Em `placeOrder`, depois do pedido criado, se `user && parsed.data.mode === "DELIVERY" && parsed.data.addressParts`:
    - `after(() => rememberOrderAddress(user.id, parsed.data.storeId, parsed.data.customer.address, parsed.data.addressParts!))`.
    - Usar o nome real do campo de loja no schema.
  - Actions e rota conforme as interfaces.

- [ ] **Step 4: Run** the same command. Expected: PASS. Rodar `npx tsc --noEmit`. Expected: clean.

- [ ] **Step 5: Commit**: "Endereços na conta: actions, rota e pedido".

### Task 4: Telas

**Files:**
- Create: `src/components/site/account-context.tsx`
  - `AccountProvider({ userId, children })`
  - `useAccountId(): string | null`
- Create: `src/components/site/address-account-sync.tsx`: `AddressAccountSync()`, que não renderiza nada.
- Modify: `src/components/site/address-store.ts`:
  - `addressMetaStore = createLocalStore<AddressMeta>("rinoshop:address-meta", EMPTY_META, validator)`;
  - `clearAddress()` também zera `owner` e `savedId`, mantendo `seededFor`.
- Modify: `src/components/site/site-chrome.tsx`: envolver em `AccountProvider userId={user?.id ?? null}` e renderizar `<AddressAccountSync />`.
- Modify: `src/components/site/address-section.tsx`: lista "Seus endereços", apelido no formulário e salvar na conta.
- Modify: `src/components/site/city-picker.tsx`: exportar `saveCityCookie`.
- Modify: `src/components/site/cart/cart-sheet.tsx`: mandar `addressParts` com entrega e login.
- Create: `src/app/(site)/perfil/saved-addresses-card.tsx` (client): listar, renomear, apagar e o botão "Adicionar endereço", que abre o painel da cidade.
- Modify: `src/app/(site)/perfil/page.tsx`: carregar `listSavedAddresses(user.id)` e mostrar o cartão para quem está logado.

**Interfaces:**
- Consumes: Tasks 1–3.

- [ ] **Step 1: `AddressAccountSync`.**
  - No mount e quando `userId` muda:
    1. Calcula `syncDecision({ userId, meta, deviceEmpty: !customerStore.get().address.trim() })`.
    2. Se `clear`: chama `clearAddress()` e zera `owner` e `savedId`.
    3. Se `seed`:
       - busca `/api/enderecos`;
       - `pickSeed(list, city.slug)`;
       - se achou, `saveAddress(parts)`, `meta = { owner:userId, savedId:a.id, seededFor:userId }`;
       - se não achou, só `seededFor = userId`.
  - Falha de rede não marca `seededFor`.

- [ ] **Step 2: `AddressSection` logado.**
  - Busca a lista ao abrir e mostra "Seus endereços": botão por endereço com o apelido, `shortAddress(formatAddress(a))` e o nome da cidade.
  - O endereço com `id === meta.savedId` aparece marcado.
  - Tocar num endereço:
    1. `saveAddress(parts)`;
    2. meta `{owner:userId, savedId:id, seededFor}`;
    3. `useMyAddress(id)`;
    4. se `a.city !== city.slug`: `saveCityCookie(a.city)` e `router.refresh()`;
    5. `onSaved()`.
  - Formulário logado:
    - chips de apelido Casa / Trabalho / Outro; Outro abre um campo de até 20 caracteres;
    - ao editar, o formulário abre com o apelido do endereço salvo.
  - Salvar logado:
    - além do aparelho, chama `saveMyAddress({...parts, label, city: city.slug}, meta.savedId || undefined)`;
    - sucesso: `meta.savedId = address.id` e `owner = userId`;
    - erro: mostra a mensagem, e o endereço do aparelho continua salvo.
  - O X continua só no aparelho, via `clearAddress()`.

- [ ] **Step 3: Sacola.** No `placeOrder` do `cart-sheet`, com `mode === "DELIVERY"` e `store.loggedIn`, mandar `addressParts` com as partes atuais de `addressStore`. Depois de um pedido com entrega logado, `meta.owner = userId`.

- [ ] **Step 4: Perfil.**
  - Cartão "Seus endereços", com o texto vazio exato.
  - Cada endereço mostra o apelido, o endereço montado e a cidade.
  - "Renomear" é um input inline (máx. 20) que salva com `renameMyAddress`.
  - "Apagar" usa `deleteMyAddress` e confirma antes.
  - Seguir o visual dos cartões do perfil (`parts.tsx`).

- [ ] **Step 5: Verificar.**
  - Rodar `npx tsc --noEmit`, `npx eslint` nos arquivos tocados e a suíte inteira com `npx vitest run`. Expected: tudo verde.
  - Navegador em localhost:3123, com o cliente local:
    1. Salvar "Casa" pelo painel.
    2. Abrir um contexto novo, logar e ver o endereço preenchido.
    3. Salvar "Trabalho" e trocar entre os dois pelo painel.
    4. Pedir com entrega e ver o endereço subir na lista.
    5. Renomear e apagar no perfil.
    6. Sair e ver o endereço sumir do aparelho.
    7. Logar como lojista no mesmo contexto e não ver o endereço do cliente.
  - Apagar os pedidos e endereços de teste depois.

- [ ] **Step 6: Commit**: "Endereços na conta: telas".
