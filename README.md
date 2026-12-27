# Vitraa

**Tudo de Rinópolis num só lugar.** Hub comercial estilo iFood que centraliza lojas,
restaurantes, farmácias, serviços e cupons da cidade — com painel para empresários
e um painel administrativo com o caixa da plataforma.

| Área | Endereço | Para quem |
|---|---|---|
| App público | `/` | Moradores: buscar lojas, produtos, cupons, favoritar, avaliar |
| Painel do empresário | `/painel` | Lojistas: aparência da loja, produtos, cupons, métricas, comprar destaques, plano |
| Painel admin | `/admin` | Dono da plataforma: receita, despesas, lucro, aprovações, planos, categorias |

## Rodando localmente

Requisitos: Node.js 22 ou 24 e PostgreSQL (local ou um banco do Neon).

```bash
cp .env.example .env    # DATABASE_URL, DIRECT_URL e AUTH_SECRET (openssl rand -base64 48)
npm install
npm run db:deploy       # aplica as migrations (prisma/migrations)
npm run db:seed         # dados de demonstração (só local)
npm run dev             # http://localhost:3000
```

### Contas de demonstração (senha `rinoshop123`)
- `admin@rinoshop.app` — administrador
- `lojista@rinoshop.app` — dono do "Burguer do Zé"
- `cliente@rinoshop.app` — consumidor

## Como a plataforma gera caixa
1. **Destaques pagos** (ativo desde o lançamento): banner na página inicial, loja em destaque,
   topo da categoria e topo da busca — preço por dia definido pelo admin, com aprovação do anúncio.
2. **Assinaturas mensais** (desligadas no lançamento): o admin liga a cobrança em
   `/admin/planos` quando a plataforma ganhar tração. Lojas ganham período de teste e, sem plano
   ativo, deixam de aparecer no app.
3. O admin lança **despesas** e acompanha **lucro líquido, margem, MRR e DRE** em `/admin`.

Pagamentos (destaques e planos) usam **PIX manual** em produção: QR Code com a chave do admin e
conferência em Financeiro. Em desenvolvimento, `PAYMENT_PROVIDER=mock` confirma na hora. Ainda não
há gateway com confirmação automática; `src/lib/payments.ts` explica como plugar um.

## Scripts
| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento |
| `npm run build && npm start` | produção |
| `npm run typecheck` | checagem de tipos |
| `npm test` | testes automáticos (Vitest): sacola, cupons, horário, sessão e pedidos no banco (precisa do seed) |
| `npm run lint` | ESLint |
| `npm run db:migrate` | cria uma migration nova depois de mudar o `schema.prisma` (revise o SQL antes de subir) |
| `npm run db:deploy` | aplica as migrations pendentes (é o que o build de produção roda) |
| `npm run db:reset` | **apaga** o banco local, recria pelas migrations e roda o seed |
| `npx tsx scripts/create-admin.ts email "Nome"` | cria ou promove um administrador e imprime o link para ele criar a senha |
| `npx tsx scripts/import-check.ts` | testes da importação de planilha (também `search-`, `cart-` e `finance-check`) |

## Testes e CI

`npm test` roda os testes de `tests/`: os de `tests/unit` não usam banco; os de `tests/db`
usam o banco do `.env` com o seed (`npm run db:reset`) e desfazem o que criam.
A cada PR e push na `main`, o GitHub Actions (`.github/workflows/ci.yml`) sobe um Postgres,
aplica as migrations, roda o seed, o lint, a checagem de tipos, os testes e o build.

## Deploy (Render + Neon)
Produção roda no **Render** com banco **Neon**. O script `render-build` gera o Prisma Client, aplica
as **migrations versionadas** (`scripts/migrate.mjs` → `prisma migrate deploy`) e roda o `next build`.
O build **nunca** usa `db push` nem roda o seed. Na Vercel, só o deploy de produção aplica
migrations; os de Preview não mexem no banco.

Mudou o `schema.prisma`? Rode `npm run db:migrate -- --name o_que_mudou`, revise o SQL gerado em
`prisma/migrations/` e faça backup (branch do Neon) antes de subir migrations que alteram ou
removem colunas.

Banco novo: depois do primeiro deploy, rode o seed uma vez, à mão, com a `DATABASE_URL` dele
(`npm run db:seed`): cria categorias, planos e configurações, sem lojas de demonstração.

1. Neon: `DATABASE_URL` (URL com pooler + `pgbouncer=true`) e `DIRECT_URL` (URL direta).
2. `AUTH_SECRET` com 32+ caracteres (obrigatório: sem ele o servidor não sobe).
3. Primeiro administrador: defina `ADMIN_SETUP_TOKEN` (24+ caracteres), crie sua conta em
   `/cadastro` e abra `/ativar-admin` com o código. Só funciona enquanto não houver admin.
   Alternativa com terminal: `scripts/create-admin.ts`. Em produção **não existe** admin de demonstração.
4. Imagens: `UPLOAD_STORAGE=db` (Postgres) ou um Vercel Blob (`BLOB_READ_WRITE_TOKEN`).
5. `NEXT_PUBLIC_SITE_URL` com a URL pública (links de convite e de acompanhamento de pedido).
6. Opcional: `RESEND_API_KEY` + `EMAIL_FROM` para recuperação de senha por e-mail.
7. Só para ligar a rede de motoboys: `COURIER_SECRET` com 32+ caracteres (`openssl rand -base64 48`).
   Ele cifra os CPFs, os documentos e os contratos. **Perdido ou trocado, os CPFs e contratos já
   guardados nunca mais abrem**: guarde uma cópia fora do projeto, num cofre de senhas. Não reaproveite
   o `AUTH_SECRET`: ele pode ser trocado a qualquer hora (só recomeça a
   proteção de `docs/MARCA-CONTA-APAGADA.md`), este não. Sem ele, a rede fica desligada e o
   resto do app funciona igual. Com `ANTHROPIC_API_KEY`, um agente confere os documentos dos motoboys
   (`COURIER_CHECK_DAILY_LIMIT` limita as leituras por dia); sem ela, o admin confere cada um.

Também funciona na Vercel (script `vercel-build`). Roteiro do piloto com as primeiras lojas:
[`docs/PILOTO.md`](docs/PILOTO.md).

Arquitetura, convenções e design system: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
