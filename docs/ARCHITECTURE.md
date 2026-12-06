# RinoShop — Arquitetura e convenções

Hub comercial de Rinópolis (SP): consumidores encontram lojas/serviços/cupons,
empresários gerenciam suas lojas e compram destaques, e o admin controla o
caixa da plataforma.

## Stack
- **Next.js 16 (App Router, Turbopack)** + React 19 + TypeScript. Leia `node_modules/next/dist/docs/` antes de usar APIs do Next (mudou bastante: `proxy.ts` no lugar de `middleware`, `params`/`searchParams`/`cookies()` são **async**, `PageProps<"/rota/[x]">`, `LayoutProps`, `RouteContext` são tipos globais).
- **Tailwind CSS v4** — tokens em `src/app/globals.css` (`@theme`).
- **Prisma 6 + PostgreSQL** (local ou Neon). Uploads: Vercel Blob (com `BLOB_READ_WRITE_TOKEN`) ou disco local.
- Auth própria: JWT (jose) em cookie httpOnly `rs_session` + bcrypt.
- Ícones: `lucide-react`. Gráficos: `recharts` (somente em client components).

## Áreas (route groups / pastas)
| Área | Rotas | Quem |
|---|---|---|
| App público (estilo iFood) | `/`, `/buscar`, `/categoria/[slug]`, `/loja/[slug]`, `/cupons`, `/favoritos`, `/entrar`, `/cadastro` | Consumidor |
| Painel do empresário | `/cadastro/empresa`, `/painel/**` | MERCHANT |
| Painel admin | `/admin/**` | ADMIN |

## Regras de dados
- **Dinheiro sempre em centavos (Int)**. Formate com `money()` de `@/lib/format`, converta entrada com `parseMoney()`.
- Buscas de texto com `contains` usam `mode: "insensitive"` (Postgres diferencia maiúsculas).
- Campos de status/tipo são `String` — valores válidos e rótulos PT-BR em `@/lib/constants`.
- `Store.openingHours` = JSON `{ "0": [["08:00","12:00"]] }` (0 = domingo). Use `openState()` de `@/lib/hours`.
- `Store.tags`, `Category.keywords`, `Product.tags` = listas separadas por vírgula (`splitTags()`).
- Visibilidade pública de lojas: **sempre** use `await visibleStoreWhere()` (`@/lib/billing`).
- Métricas: `trackEvent(storeId, type, source, refId?)` (`@/lib/analytics`) grava `StoreEvent`.
- Configurações globais: `getSettings()` (`@/lib/settings`).

## Auth (`@/lib/auth`)
- `getCurrentUser()`, `requireUser(roles?)`, `requireAdmin()`, `requireMerchant()` → `{ user, store }`.
- `createSession(user)`, `destroySession()`, `hashPassword`, `verifyPassword`.
- `src/proxy.ts` barra `/painel/**` e `/admin/**` sem sessão; páginas e actions **também** validam.

## Server Actions
- Arquivo `actions.ts` com `"use server"` na pasta da área.
- Valide com `zod`. Assinatura padrão para formulários com `useActionState`:
  `type ActionState = { ok: boolean; message?: string; errors?: Record<string, string[]> } | null`.
- Toda action revalida autorização (nunca confie em ids vindos do form: confira o dono).
- Após mutação, `revalidatePath(...)`.

## UI (`@/components/ui/*`)
`Button`/`ButtonLink`/`buttonClass`, `SubmitButton`, `Card`/`CardHeader`/`CardTitle`/`CardBody`/`Sunken`,
`Input`/`Textarea`/`Select`/`Field`/`Label`/`Switch`, `Badge`/`LiveDot`, `Segmented` (abas pílula),
`StatCard` (cards coloridos), `PageHeader`, `EmptyState`, `FormMessage`, `Table`, `Divider`, `ImageInput`.
Marca: `Logo`, `LogoMark`, `CategoryIcon`, `StoreLogo`, `StoreCover`. Painéis: `AppShell`, `ShellUser`.

### Linguagem visual (referência: fivebot.app)
- Tema escuro: `bg-bg` (#0B0B0B), superfícies `bg-card`, áreas internas `bg-sunken`, linhas finas `border-[.5px] border-line-2`.
- Texto: `text-fg`, secundário `text-fg-2`, terciário `text-fg-3`.
- Títulos em `font-display` (Bricolage Grotesque) com tracking negativo; rótulos em `.eyebrow` (mono, maiúsculo).
- Cores vivas para cards de destaque: `amber`, `lavender`, `mint`, `coral`, `pink`, `sky`, `bone`.
- Raios grandes (`rounded-3xl`/`rounded-[26px]`), botões pílula, sombras `shadow-mat`/`shadow-key`/`shadow-pop`, transições `ease-spring`.
- Mobile first: tudo deve funcionar em 360px.

## Contas de demonstração (senha `rinoshop123`, só no seed local)
- admin@rinoshop.app · lojista@rinoshop.app · cliente@rinoshop.app
