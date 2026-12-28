# WhatsApp da loja

A loja liga o WhatsApp Business dela ao Vitraa pelo painel (**Painel > Loja > WhatsApp > Conectar WhatsApp**).
Depois disso:

- **Cliente chama a loja:** o Vitraa responde, pelo número da loja, com uma saudação e o link do cardápio
  (no máximo uma vez a cada 12 horas por cliente). Se a mensagem traz "Pedido #0052" (a mensagem que o
  botão "Enviar pedido pelo WhatsApp" monta), a resposta confirma o pedido com o link de acompanhamento.
- **Pedido muda de status no painel:** o cliente recebe o aviso na mesma conversa (aceito, saiu para entrega,
  pronto, cancelado pela loja...), com o link de acompanhamento.
- **O lojista continua no app do celular** (coexistência). Quando ele responde um cliente pelo celular, o robô
  fica 2 horas sem falar com esse cliente.

Só usa a **API oficial da Meta** (WhatsApp Cloud API, Cadastro Incorporado). Nada de API não oficial.

## Custos

- Cada número de loja tem **1.000 mensagens de atendimento grátis por mês** (respostas dentro de 24 horas
  depois da última mensagem do cliente).
- O Vitraa só manda mensagens **dentro dessa janela de 24 horas**. Fora dela, não manda nada (os modelos pagos,
  ~US$ 0,0068 por mensagem de utilidade, ficam para uma fase seguinte).
- Mensagens pagas, quando existirem, são cobradas no **cartão da própria loja** na Meta (WhatsApp Manager >
  Pagamentos). Sem cartão, as grátis continuam funcionando.

## Limites da coexistência (avisar a loja)

- O app WhatsApp Business no celular precisa abrir **pelo menos uma vez a cada 14 dias**, senão a Meta
  desconecta. O painel mostra "WhatsApp desconectado" e o lojista recebe um aviso; é só conectar de novo.
- No app, deixam de funcionar: listas de transmissão, mensagens temporárias, visualização única e localização
  em tempo real. Grupos não passam pelo Vitraa.
- Limite de 20 mensagens por segundo por número (sobra para uma loja local).

## Como funciona por dentro

- `src/lib/whatsapp/config.ts`: liga/desliga pelas variáveis; versão da Graph API (padrão `v27.0`).
- `src/lib/whatsapp/api.ts`: chamadas à Meta (trocar o código, conferir o número, assinar os avisos, sincronizar,
  mandar texto).
- `src/lib/whatsapp/connect.ts`: fim do Cadastro Incorporado (código + ids do número vindos do navegador,
  conferidos na Meta antes de guardar). O token fica **cifrado** no banco.
- `src/app/api/whatsapp/webhook/route.ts`: recebe os avisos da Meta, só com assinatura válida
  (`X-Hub-Signature-256`). Responde na hora e processa depois.
- `src/lib/whatsapp/inbound.ts` e `bot.ts`: o robô (saudação, confirmação de pedido, pausa quando o lojista
  responde).
- `src/lib/whatsapp/status.ts`: aviso de status do pedido (chamado por `notifyOrderStatus` em `src/lib/push.ts`).
- Painel: `src/app/painel/whatsapp/`, `src/components/painel/whatsapp-connect.tsx` e
  `whatsapp-settings-form.tsx`.
- CSP (`src/lib/csp.ts`): o SDK do Facebook e os quadros dele só são liberados nas páginas do painel.
- Guardamos só número, nome do perfil e horários de cada contato (nunca o texto das conversas). A faxina diária
  (`src/lib/retention.ts`, cron `/api/cron/verificacao`) apaga contatos sem mensagem há 90 dias.

## Ligar (passo a passo para o Bruno)

Ninguém além do dono da conta de desenvolvedor da Meta consegue fazer estes passos. **Nenhuma chave deve ser
colada em conversa:** elas vão direto nas variáveis da Vercel.

### 1. Empresa e app na Meta

1. Em <https://business.facebook.com>, confira que o portfólio empresarial do Vitraa existe e faça a
   **verificação da empresa** (Configurações > Central de segurança > Verificação; pede o CNPJ e um documento
   da empresa).
2. Em <https://developers.facebook.com>, use o app do Vitraa (tipo **Empresa**) ou crie um, ligado a esse
   portfólio.
3. Em **Configurações do app > Básico**: política de privacidade `https://vitraa.com.br/privacidade`, termos
   `https://vitraa.com.br/termos`, ícone, categoria e, em exclusão de dados, a opção de **URL de instruções**
   com `https://vitraa.com.br/privacidade#whatsapp`.

### 2. Produto WhatsApp

4. No app, adicione o produto **WhatsApp** e, quando pedir, escolha o portfólio do Vitraa.
5. Em **WhatsApp > Configuração > Webhook**:
   - **URL de retorno de chamada**: `https://vitraa.com.br/api/whatsapp/webhook`
   - **Token de verificação**: invente um texto longo e aleatório (ex.: 40 letras e números). O mesmo texto vai
     na variável `WHATSAPP_VERIFY_TOKEN` (passo 9). Faça o passo 9 e o deploy **antes** de tocar em
     "Verificar e salvar", porque a Meta testa a URL na hora.
   - Assine os campos: `messages`, `smb_message_echoes`, `account_update`, `history` e
     `smb_app_state_sync`.

### 3. Cadastro Incorporado

6. Adicione o produto **Login do Facebook para Empresas**. Em **Configurações**:
   - **Login com o SDK do JavaScript**: Sim.
   - **Domínios permitidos para o SDK do JavaScript**: `https://vitraa.com.br`
   - **URIs de redirecionamento do OAuth válidos**: `https://vitraa.com.br/`
7. Em **Login do Facebook para Empresas > Configurações > Criar configuração**:
   - variação de login: **Cadastro Incorporado do WhatsApp** (WhatsApp Embedded Signup);
   - produtos: **WhatsApp Cloud API**;
   - permissões: `whatsapp_business_management` e `whatsapp_business_messaging`.
   Copie o **ID da configuração**.
8. Em **WhatsApp > Configuração**, siga o fluxo para virar **Provedor de tecnologia** (Tech Provider).

### 4. Variáveis na Vercel (Produção)

9. Coloque, sem colar em nenhuma conversa:
   - `WHATSAPP_APP_ID`: o **ID do app** (Configurações do app > Básico);
   - `WHATSAPP_APP_SECRET`: a **Chave secreta do app** (mesma tela);
   - `WHATSAPP_CONFIG_ID`: o ID da configuração do passo 7;
   - `WHATSAPP_VERIFY_TOKEN`: o texto inventado no passo 5;
   - opcional: `WHATSAPP_GRAPH_VERSION` (ex.: `v27.0`);
   - **fase de teste:** `WHATSAPP_STORES` com o endereço (slug) das lojas que podem ver e conectar, separados
     por vírgula (ex.: `loja-de-teste`). Enquanto a empresa não é verificada e o app não está **Ao vivo**, só quem
     administra o app na Meta consegue terminar o cadastro, então as outras lojas nem veem o item. Apague a
     variável (ou deixe vazia) quando o app estiver Ao vivo: aí todas as lojas veem.
10. Faça um novo deploy. Volte ao passo 5 e toque em **Verificar e salvar**. O item **WhatsApp** aparece no
    menu do painel.

### 5. Testar e pedir a aprovação

11. Com a empresa verificada, e antes da aprovação, só quem é administrador, desenvolvedor ou testador do app
    consegue terminar o cadastro. Teste com um número de WhatsApp Business seu (não o pessoal): conecte pelo
    painel da loja de teste, mande "Oi" de outro celular, mude o status de um pedido e confira o aviso.
12. Peça a **Análise do app** com **acesso avançado** para `whatsapp_business_management` e
    `whatsapp_business_messaging`:
    - uso: "A loja do marketplace Vitraa conecta o próprio WhatsApp Business. O Vitraa responde, em nome da
      loja, quem chama com o link do cardápio e avisa o andamento do pedido na mesma conversa.";
    - grave dois vídeos de tela: (a) painel > WhatsApp > Conectar, janela da Meta até o fim, painel mostrando
      "Conectado"; (b) uma mensagem chegando no número e a resposta automática, e um aviso de status do pedido.
13. Aprovado, coloque o app em modo **Ao vivo**. Pronto: qualquer loja com WhatsApp Business conecta sozinha.

## O robô recebe, mas a Meta não entrega (erro 131031)

A Meta aceita a resposta e depois avisa que a conta está impedida de enviar. Conectar de novo não resolve.
Em **Painel > WhatsApp**, toque em **Verificar com a Meta**: o Vitraa lê o `health_status` e mostra onde está a trava.

- **Faltam dados no portfólio (131000, "business profile is incomplete"):** preencha nome jurídico, país e site em
  Configurações > Informações da empresa. Sem os três, a Meta não começa a análise da conta.
- **Portfólio da empresa:** complete os dados do portfólio na Meta (nome, endereço, telefone e site) e peça a
  análise no Suporte para Empresas. Trocar de número não adianta.
- **Só falta cartão (141006):** pelo texto da Meta, isso barra as conversas que a empresa começa. O robô só responde
  quem chama, então mande "Oi" antes de trocar de número.
- **Só o número ou a conta de teste:** dá para usar um chip só do Vitraa em outra conta do WhatsApp do mesmo portfólio.
- **App:** o aviso e o pedido de análise ficam no painel do app.

A resposta também vai para os registros da Vercel (`wa_health`), sem chave e sem dado de cliente. Há relatos de o
diagnóstico dizer "liberado" com o envio ainda barrado: o teste que vale é mandar "Oi" e receber a resposta.

## Sem CNPJ: testar com o número de teste da Meta

O botão **Conectar WhatsApp** (Cadastro Incorporado) só funciona para app de **Provedor de Tecnologia**, e isso
exige empresa verificada (CNPJ, MEI ou contrato social). Sem CNPJ, nem o número do dono do app conecta por ele.
O que dá para fazer é usar o **número de teste** que a Meta cria de graça: o robô e os avisos funcionam de verdade,
mas só para até 5 celulares cadastrados como destinatários de teste.

1. Em <https://developers.facebook.com/apps>, **Criar app** e escolha o caso de uso **Conectar-se com clientes pelo
   WhatsApp**. Selecione ou crie o portfólio empresarial "Vitraa" (sem fazer a verificação).
2. Em **Casos de uso > Personalizar > Configuração da API**: copie o **ID do número de telefone** de teste e o **ID
   da conta** (WABA), e em **Para** cadastre os celulares que vão testar.
3. Em <https://business.facebook.com/settings> **> Usuários do sistema**: crie um usuário **Administrador**, atribua
   o app (controle total) e as contas do WhatsApp, e **gere um token** para o app com `whatsapp_business_messaging`
   e `whatsapp_business_management`. O token da tela de Configuração da API vence rápido; este dura mais.
4. Na Vercel (Produção, tipo *Sensitive*): `WHATSAPP_APP_SECRET` (chave secreta do app), `WHATSAPP_VERIFY_TOKEN`
   (texto inventado), `WHATSAPP_TEST_TOKEN`, `WHATSAPP_TEST_WABA_ID`, `WHATSAPP_TEST_PHONE_ID` e
   `WHATSAPP_STORES` = `loja-de-teste`. Faça um novo deploy.
5. Em **Casos de uso > Personalizar > Configuração > Webhook**: URL `https://vitraa.com.br/api/whatsapp/webhook`, o
   mesmo texto de verificação, e assine o campo `messages`.
6. No painel da loja de teste: **WhatsApp > Conectar número de teste**. Mande "Oi" de um celular cadastrado.

Se a mensagem não gerar resposta, coloque o app em modo **Ao vivo** (pede política de privacidade, ícone e
categoria): com o app em desenvolvimento, a Meta não manda alguns avisos.

`WHATSAPP_STORES` é obrigatória aqui: com ela vazia, o número de teste não abre para loja nenhuma. Quando o CNPJ
sair, apague as variáveis `WHATSAPP_TEST_*`, siga a seção "Ligar" e libere as lojas.

Sem as variáveis de um dos dois caminhos, o item do menu não aparece, a página mostra "Em breve" e o webhook responde 404.
