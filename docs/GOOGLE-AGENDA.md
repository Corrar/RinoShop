# Conectar Google Agenda: como ligar em produção

O código do botão "Conectar Google Agenda" já está no app, mas fica **desligado** até os passos abaixo.
Só o dono do projeto no Google Cloud consegue fazer os passos 1 a 3.

## O que o recurso faz

- No painel ("Minha loja" → "Seu serviço"), o lojista toca em **Conectar Google Agenda**, escolhe a conta e autoriza.
- O Vitraa cria a agenda **"Vitraa · <nome da loja>"** na conta dele.
- Cada pedido aceito com dia e período vira um evento na hora; pedido cancelado sai da agenda.
- Permissão pedida: `https://www.googleapis.com/auth/calendar.app.created` (só as agendas criadas pelo próprio app).
  O Vitraa não lê nem altera os outros compromissos do lojista.

## Passo 1: ativar a API

No Google Cloud Console, no **mesmo projeto do "Entrar com Google"**:

1. "APIs e serviços" → "Biblioteca".
2. Procure **Google Calendar API** e clique em **Ativar**.

## Passo 2: adicionar a permissão

1. "APIs e serviços" → "Tela de permissão OAuth" (ou "Google Auth Platform" → "Acesso a dados").
2. "Adicionar ou remover escopos".
3. Marque `.../auth/calendar.app.created` ("Criar agendas secundárias do Google e ver, criar, alterar e excluir
   eventos nelas").
4. Salve. O console mostra se essa permissão é "sensível". Se for, siga o passo 3.

O endereço de retorno é o mesmo do login (`https://vitraa.com.br/api/auth/google/callback`): não precisa cadastrar outro.

## Passo 3: verificação do Google (se a permissão for sensível)

Enquanto o app não é verificado, o lojista vê "O Google não verificou este app" e precisa tocar em
"Avançado" → "Acessar vitraa.com.br". Nesse período o limite é de **100 contas no total**.

Atenção ao **status de publicação** da tela de permissão: em "Teste", as conexões costumam expirar em poucos
dias e o lojista teria que conectar de novo. Deixe o app "Em produção" (mesmo ainda sem verificação).

Para enviar a verificação, o Google pede:

- página inicial em domínio verificado (`https://vitraa.com.br`, verificado no Search Console);
- política de privacidade (`https://vitraa.com.br/privacidade`, que já explica o uso da agenda);
- justificativa da permissão (texto abaixo);
- um vídeo curto mostrando o uso (roteiro abaixo).

Prazo informado pelo Google: cerca de 10 dias úteis, sem garantia.

### Justificativa (pode copiar)

> O Vitraa é um marketplace local em que prestadores de serviço (salões, lava-jatos, instaladores) recebem
> pedidos com dia e período preferidos. Usamos `calendar.app.created` para criar uma agenda secundária chamada
> "Vitraa" na conta do lojista e gravar nela os atendimentos que ele aceita, atualizando ou removendo o evento
> quando o pedido muda ou é cancelado. Não lemos nem alteramos nenhuma outra agenda ou evento do usuário. Os
> dados da conta Google não são usados para publicidade nem repassados a terceiros.

### Roteiro do vídeo (1 a 2 minutos, sem cortes)

1. Mostre a barra de endereço em `https://vitraa.com.br/painel/loja`.
2. Role até "Seu serviço" e toque em **Conectar Google Agenda**.
3. Mostre a tela de permissão do Google (o nome do app e a permissão pedida aparecem) e aceite.
4. De volta ao painel, mostre "Conectado como <e-mail>".
5. Aceite um pedido de teste com dia e período.
6. Abra o Google Agenda e mostre a agenda "Vitraa" com o evento criado.
7. Volte ao painel e toque em **Desconectar**.

## Passo 4: ligar o botão

Depois dos passos 1 e 2 (o 3 pode estar em andamento), crie a variável de ambiente em produção:

```
GOOGLE_CALENDAR_ENABLED=1
```

e faça um novo deploy. Sem essa variável, o botão não aparece.

A variável também funciona como **chave geral**: se for removida depois, nenhum atendimento é mais enviado ao
Google, mesmo para as lojas já conectadas. Elas continuam vendo a conexão no painel (como "pausada") e podem
desconectar.

## Teste depois de ligar

1. Entre no painel com uma loja de serviço e conecte uma conta Google.
2. Aceite um pedido com dia e período: o evento precisa aparecer na agenda "Vitraa".
3. Cancele o pedido: o evento precisa sumir.
4. Desconecte: o acesso do Vitraa some da conta Google (em "Apps de terceiros com acesso à conta").
5. Conecte de novo com a **mesma** conta: não pode aparecer uma segunda agenda "Vitraa", e o próximo pedido
   aceito precisa chegar normalmente.
6. Apague um evento na mão no Google Agenda e mude o status do pedido no painel: o evento precisa voltar.
7. Se tiver duas lojas na mesma conta Google: desconectar uma não pode parar a outra.

Este teste com conta real ainda não foi feito: em desenvolvimento a API do Google foi simulada.

## Se algo der errado

- "A conexão com o Google Agenda ainda não está liberada": falta a variável do passo 4.
- "Não deu para conectar": veja o registro `gcal_connect_failed` nos logs. Causa comum: a Calendar API não foi
  ativada (passo 1).
- "O Google parou de aceitar a conexão": o lojista removeu o acesso na conta Google. Basta conectar de novo.
