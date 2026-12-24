# Teste piloto: 5 lojas

Este é o roteiro para colocar o Vitraa no ar com as primeiras 5 empresas de Rinópolis.
Cada passo diz onde fica a opção no app.

## 1. Infraestrutura (já montada)

| Peça | Onde | Observação |
|---|---|---|
| App + backend | Render, serviço `pederino` (https://pederino.onrender.com) | Build `npm ci --include=dev && npm run render-build`, start `npm start` |
| Banco | Neon, projeto `Vitraa` (Postgres 17, us-east-1; as funções da Vercel rodam em `iad1`, ao lado dele) | `DATABASE_URL` com pooler, `DIRECT_URL` direta |
| Imagens | Postgres (tabela `Upload`, `UPLOAD_STORAGE=db`) | O disco do Render é apagado a cada deploy |
| Saúde | `GET /api/health` | `{"ok":true,"db":"up"}`: use num monitor (UptimeRobot etc.) |

A cada deploy o build aplica as **migrations** revisadas de `prisma/migrations` (nunca `db push`,
nunca seed). O banco de produção já tem a base (categorias, planos e configurações) e **nenhuma
loja ou conta de demonstração**.

### Antes de abrir para as lojas
1. **Plano do Render**: o gratuito "dorme" depois de 15 min sem acesso e leva ~1 min para
   acordar: o primeiro cliente do dia espera esse minuto com a tela em branco e pode desistir.
   Para o piloto, use o **Starter**.
2. **Primeiro administrador**:
   1. No Render → Environment, crie `ADMIN_SETUP_TOKEN` com um código longo (24+ caracteres,
      por exemplo de um gerador de senhas) e espere o deploy.
   2. Crie sua conta em `/cadastro` (ou entre em `/entrar`).
   3. Abra `/ativar-admin`, cole o código e toque em **Virar administrador**.
   4. Só funciona enquanto não houver admin. Depois, se quiser, apague a variável.
   - `ADMIN_EMAILS` não é mais usado: cadastrar um e-mail não dá acesso a nada sem o código.
3. **Configurações** (`/admin/configuracoes`): chave PIX, WhatsApp e e-mail de suporte. O
   WhatsApp de suporte aparece em "Esqueci minha senha" quando o e-mail não está configurado.
4. *(Opcional)* **E-mail**: crie uma conta no Resend, verifique o domínio e defina
   `RESEND_API_KEY` e `EMAIL_FROM`. Sem isso, convites e trocas de senha vão por link no WhatsApp.
5. *(Opcional)* Domínio próprio: aponte no Render e atualize `NEXT_PUBLIC_SITE_URL`.

## 2. Cadastrar cada loja (5 min por loja)

1. **Admin → Lojas → Cadastrar loja**: nome e WhatsApp do responsável, e-mail de login, nome da
   loja, categoria, endereço e bairro. A loja já entra **ativa**.
2. Toque em **Enviar no WhatsApp**. O lojista recebe um link (vale 7 dias, uso único) para criar
   a própria senha e já cai no painel. Ninguém além dele conhece a senha.
3. Se o link vencer ou o lojista esquecer a senha: **Admin → Usuários → Link de acesso**.

## 3. Montar a loja com o lojista

No painel do lojista (`/painel`):
- **Minha loja** (um assunto por tela): logo, capa, cor, horários, entrega ou retirada, taxa e tempo de entrega.
- **Produtos → Importar planilha**: copie as colunas do Excel/Google Planilhas (Nome, Preço,
  Descrição, Seção, Preço promocional) e cole. Reimportar atualiza preços sem duplicar. Depois,
  coloque as fotos dos mais vendidos.
- **Cupons**: um cupom de lançamento ajuda a puxar os primeiros pedidos.

## 4. Operação dos pedidos

- O cliente pede pelo app, com ou sem conta (nome, WhatsApp, endereço, pagamento na entrega:
  PIX, cartão ou dinheiro com troco). O preço é sempre recalculado no servidor.
- **Painel → Pedidos** é o quadro ao vivo: *Novos → Em preparo → Saiu/Pronto → Entregue*. Toca
  um aviso sonoro enquanto houver pedido novo. Deixe essa tela aberta num celular ou tablet da loja.
- **Aviso no celular com a tela bloqueada**: no primeiro acesso, toque em **Ativar avisos** e
  permita as notificações. Cada pedido novo chega como notificação do sistema ("Pedido novo
  #0012 · Loja"), mesmo com o app fechado; tocar nela abre os pedidos. Use **Testar aviso** para
  conferir. Vale para cada aparelho (até 10 por conta).
  - **Android (Chrome)**: funciona direto no navegador; instalar o app é opcional.
  - **iPhone (iOS 16.4 ou mais novo)**: só funciona com o app instalado. No Safari, toque em
    Compartilhar → **Adicionar à Tela de Início**, abra o Vitraa pelo ícone e ative os avisos
    por lá. O painel mostra "Instale para avisos" enquanto isso não for feito.
  - Se o lojista negou a permissão sem querer, o botão vira "Avisos bloqueados": libere nas
    configurações do site no navegador (cadeado ao lado do endereço).
- "Pausar pedidos" no topo do quadro fecha a loja para novos pedidos sem tirá-la do app.
- O cliente acompanha em `/pedido/<id>` (atualiza sozinho) e pode cancelar enquanto a loja não
  aceitou. A loja cancela com motivo. Comanda para impressora térmica em "Imprimir".
- Histórico e busca por número/telefone em **Pedidos → Histórico**; números em **Relatório**.

## 5. Checklist do piloto

- [ ] Render no plano Starter e `/api/health` monitorado
- [ ] `ADMIN_SETUP_TOKEN` definido e admin ativado em `/ativar-admin`
- [ ] PIX e WhatsApp de suporte em Configurações
- [ ] 5 lojas cadastradas, cada lojista entrou e criou senha
- [ ] Cada loja com horários, entrega e pelo menos 10 produtos com preço
- [ ] Pedido de teste em cada loja, do celular de outra pessoa, até "Entregue"
- [ ] Lojistas sabem onde fica o quadro de pedidos e com som ligado
- [ ] Em cada loja, "Ativar avisos" no celular do responsável e "Testar aviso" chegou com a
      tela bloqueada (iPhone: app instalado na Tela de Início)
- [ ] Combinar um canal (grupo de WhatsApp) para dúvidas e problemas na primeira semana

## 6. O que observar na primeira semana

- Tempo até a loja aceitar (o quadro mostra há quanto tempo o pedido chegou).
- Pedidos cancelados e os motivos (Relatório).
- Buscas sem resultado em **Admin → Buscas**: viram produto ou loja nova.
