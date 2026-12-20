# Instagram na página da loja

A página de cada loja pode ter a seção **No Instagram**. Há dois jeitos de alimentar essa seção:

| | Opção 1: links (já no ar) | Opção 2: conta conectada (pronta, desligada) |
|---|---|---|
| Como o lojista faz | Painel > Loja > **Instagram** > cola o link de até 6 posts ou Reels | Painel > Instagram > **Conectar Instagram** e autoriza |
| O que aparece | O quadro oficial do Instagram de cada post, numa fileira | Grade de fotos no visual do Vitraa (3 por linha), cada uma abre o post |
| Atualiza sozinho | Não: o lojista troca os links | Sim: o cron diário traz os 6 posts mais recentes |
| Precisa da Meta | Não | Sim: app na Meta aprovado (ver abaixo) |
| Tipo de conta | Qualquer conta pública | Conta profissional (Comercial ou Criador de conteúdo) |

Com a conta conectada, a página mostra os posts da conta. Os links colados ficam guardados e voltam a aparecer
se a loja desconectar.

## Como funciona por dentro

- `src/lib/instagram/links.ts`: lê o link do post (`/p/`, `/reel/`, `/reels/`, `/tv/`, com ou sem o @ da conta)
  e guarda só o código. O endereço do quadro é montado pelo Vitraa.
- `src/lib/instagram/posts.ts`: adicionar, tirar e reordenar os links; o que a página mostra.
- `src/components/site/store/instagram.tsx`: a seção da página. O quadro carrega só quando chega perto da tela.
- CSP (`src/lib/csp.ts`): `frame-src https://www.instagram.com`, e nada mais pode abrir em quadro.
- Opção 2:
  - `src/lib/instagram/api.ts`: login do Instagram, token de 60 dias, renovação e leitura dos posts.
  - `src/lib/instagram/sync.ts`: baixa as fotos (só dos servidores de imagem do Instagram), guarda no nosso
    armazenamento e troca os posts da conta. O token fica cifrado no banco.
  - Rotas: `/api/instagram/conectar`, `/api/instagram/retorno`, `/api/instagram/desautorizar`,
    `/api/instagram/excluir-dados` e o cron `/api/cron/instagram` (todo dia, 6h27 de Brasília).

## Ligar a opção 2 (passo a passo para o Bruno)

Ninguém além do dono da conta de desenvolvedor da Meta consegue fazer estes passos. Nenhuma chave deve ser
colada em conversa: elas vão direto nas variáveis da Vercel.

1. Entre em <https://developers.facebook.com> com a conta do Vitraa e crie um app do tipo **Empresa**.
2. No app, adicione o produto **Instagram** e escolha **API com login do Instagram**.
3. Em **Configuração da API com login do Instagram**:
   - **URIs de redirecionamento do OAuth válidos**: `https://vitraa.com.br/api/instagram/retorno`
   - **URL de retorno de chamada para cancelar autorização**: `https://vitraa.com.br/api/instagram/desautorizar`
   - **URL de solicitação de exclusão de dados**: `https://vitraa.com.br/api/instagram/excluir-dados`
4. Em **Configurações do app > Básico**: política de privacidade `https://vitraa.com.br/privacidade`,
   termos `https://vitraa.com.br/termos`, ícone do app e categoria.
5. Copie o **ID do app do Instagram** e a **Chave secreta do app do Instagram** (na mesma tela do passo 3) e
   coloque na Vercel (Produção), sem colar em nenhuma conversa:
   - `INSTAGRAM_APP_ID`
   - `INSTAGRAM_APP_SECRET`
   - opcional: `INSTAGRAM_GRAPH_VERSION` (ex.: `v23.0`)
6. Faça um novo deploy. O cartão **Conectar Instagram** aparece no painel.
7. Enquanto o app não for aprovado, só contas adicionadas como **testadoras** no app conseguem conectar.
   Teste com o Instagram de uma loja parceira (Funções do app > Testadores do Instagram; a pessoa aceita o
   convite no Instagram em Configurações > Apps e sites).
8. Peça a **Análise do app** para a permissão `instagram_business_basic`:
   - descreva o uso: "A loja conecta a própria conta profissional para mostrar os posts recentes na página
     dela no marketplace Vitraa";
   - grave um vídeo de tela: entrar no painel, tocar em Conectar Instagram, autorizar, ver os posts na página
     da loja e desconectar;
   - a Meta pode pedir a **verificação da empresa** (CNPJ).
9. Aprovado, coloque o app em modo **Ao vivo**. Pronto: qualquer loja com conta profissional conecta sozinha.

Sem `INSTAGRAM_APP_ID` e `INSTAGRAM_APP_SECRET`, o botão não aparece, as rotas respondem "indisponível" e o cron não
faz nada. A opção 1 funciona sempre.
