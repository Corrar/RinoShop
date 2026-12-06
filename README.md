# RinoShop

**Tudo de Rinópolis num só lugar.** Hub comercial estilo iFood que centraliza lojas,
restaurantes, farmácias, serviços e cupons da cidade — com painel para empresários
e um painel administrativo com o caixa da plataforma.

| Área | Endereço | Para quem |
|---|---|---|
| App público | `/` | Moradores: buscar lojas, produtos, cupons, favoritar, avaliar |
| Painel do empresário | `/painel` | Lojistas: aparência da loja, produtos, cupons, métricas, comprar destaques, plano |
| Painel admin | `/admin` | Dono da plataforma: receita, despesas, lucro, aprovações, planos, categorias |

## Rodando localmente

Requisitos: Node.js 20.9+ e PostgreSQL (local ou um banco do Neon).

```bash
cp .env.example .env    # DATABASE_URL, DIRECT_URL e AUTH_SECRET (openssl rand -base64 32)
npm install
npm run db:push         # cria as tabelas
npm run db:seed         # dados de demonstração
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

Pagamentos usam um provedor **simulado (PIX)** em `src/lib/payments.ts`, pronto para trocar por
Mercado Pago / Asaas / Stripe via `PAYMENT_PROVIDER`.

## Scripts
| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento |
| `npm run build && npm start` | produção |
| `npm run typecheck` | checagem de tipos |
| `npm run lint` | ESLint |
| `npm run db:reset` | recria o banco e roda o seed |

## Deploy na Vercel
O projeto já está pronto para a Vercel (script `vercel-build`):
1. Banco **PostgreSQL** (Neon): defina `DATABASE_URL` (URL com pooler) e `DIRECT_URL` (URL direta).
2. `AUTH_SECRET` forte (opcional: sem ele a chave de sessão é derivada da senha do banco; trocar a senha desloga todos) e `ADMIN_EMAILS` com o(s) e-mail(s) do dono — quem se cadastrar ou entrar
   com esse e-mail vira administrador. Em produção **não existe** admin de demonstração.
3. Conecte um **Vercel Blob** ao projeto (cria `BLOB_READ_WRITE_TOKEN`) para guardar as imagens.
4. A cada deploy o build roda `prisma db push` (sincroniza o schema sem apagar dados) e, só se o
   banco estiver vazio, o seed de demonstração (contas demo com senha aleatória).

Arquitetura, convenções e design system: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
