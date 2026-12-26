# Endereços na conta: design

Primeira parte da frente "endereços na conta + início personalizado + lembrete de sacola", que o Bruno escolheu para o app ficar mais perto do iFood.
Bruno autorizou seguir sozinho até o merge. As escolhas abaixo marcadas como "decisão minha" foram tomadas sem consulta.

## Por que

Hoje o endereço de entrega existe só no aparelho, em um único endereço:
- fica no localStorage, em `addressStore` e `customerStore`;
- o cliente preenche pelo painel "Onde você está?" ou pela sacola.

Problemas:
- Quem troca de celular, limpa o navegador ou entra pelo computador digita tudo de novo.
- Quem pede em casa e no trabalho reescreve o endereço a cada troca.

No iFood os endereços ficam na conta, com apelido (Casa, Trabalho). Trocar de endereço é um toque.

Sucesso:
- um cliente logado abre o Vitraa em outro aparelho e já encontra o endereço;
- troca entre Casa e Trabalho com um toque, sem digitar nada.

## O que o cliente vê

### Painel "Onde você está?"

Logado e com endereços na conta, o painel ganha uma lista "Seus endereços" acima de "Endereço de entrega".
- Cada linha mostra o apelido (Casa, Trabalho ou o que escolheu), o endereço curto e a cidade.
- Tocar numa linha passa a usar aquele endereço no aparelho: o topo e a sacola já vêm preenchidos.
- Se o endereço é de outra cidade, a vitrine troca para ela, como já acontece ao escolher uma cidade.
- O endereço que está em uso aparece marcado.

O formulário atual (GPS ou digitar) continua. Logado, ele ganha a escolha de apelido: Casa / Trabalho / Outro (com campo livre).
Ao salvar, o endereço vai para o aparelho e para a conta.

Sem login nada muda: um endereço só, no aparelho.

### Ao fazer um pedido com entrega, logado

O endereço do pedido é guardado na conta sem perguntar nada.
- Se já existe (mesma rua, número e cidade), só sobe para o topo da lista.
- Endereço novo entra com o apelido "Casa" se for o primeiro, senão "Endereço".

### Outro aparelho

Logado, sem endereço no aparelho, o app preenche sozinho com o endereço mais recente da conta na cidade da vitrine.
Se não houver endereço nessa cidade, não preenche nada.

### Perfil

Nova seção "Seus endereços":
- lista com apelido, endereço e cidade;
- dá para renomear o apelido e apagar;
- texto vazio: "Seus endereços aparecem aqui depois do primeiro pedido com entrega."
- adicionar continua pelo painel "Onde você está?", com um botão que abre o painel.

## Regras

1. Até 5 endereços por conta (decisão minha). Ao salvar manualmente o 6º, o app avisa "Você já tem 5 endereços. Apague um para salvar outro."
   O pedido nunca falha por isso: o pedido com endereço novo substitui o usado há mais tempo.
2. Mesmo endereço significa mesma rua, número e cidade, ignorando maiúsculas, acentos e espaços. O bairro fica de fora porque o GPS escreve diferente.
   Salvar um endereço repetido atualiza as partes e o "último uso", sem duplicar.
3. A lista é ordenada pelo último uso (decisão minha): o usado mais recentemente fica em cima, sem botão de "padrão".
4. Só cidades atendidas, ou seja, as de `SERVED_CITIES`. Endereço de outra cidade não é salvo na conta.
5. Cada ação só mexe nos endereços da própria conta. Ações com limite de tentativas: 30 por hora.
6. Excluir a conta apaga os endereços (LGPD).
7. Não guardamos coordenadas do GPS, só o texto (decisão minha: o app não precisa, e é dado sensível a menos).

## Aparelho e conta (decisões minhas, depois da revisão do desenho)

8. **Dono do endereço do aparelho.**
   - O aparelho guarda, junto do endereço, de qual conta ele veio. Fica vazio quando foi digitado sem login.
   - Se quem está logado agora não é esse dono, o endereço do aparelho é limpo antes de qualquer coisa. Isso vale também para quem saiu da conta.
   - Assim, no mesmo celular, a conta B nunca vê nem salva o endereço da conta A.
   - Endereço digitado sem login passa a ser da conta que entrar em seguida neste aparelho, e some quando ela sair.
9. **Preenchimento automático uma vez por login.**
   - O aparelho marca para qual conta já preencheu.
   - Se o cliente apaga o endereço no X, ele não volta sozinho na próxima abertura.
   - O X apaga só do aparelho; da conta se apaga pelo perfil.
10. **Editar um endereço da lista.**
    - O aparelho lembra o id do endereço salvo em uso.
    - "Editar" no painel atualiza esse mesmo endereço, sem criar outro, e o formulário abre com o apelido dele.
    - O apelido escolhido no formulário sempre vale, então dá para renomear pelo painel também.
11. **Cidade do endereço.**
    - No pedido vale a cidade da loja (`servedCityByName`); loja fora das cidades atendidas não salva nada.
    - No painel vale a cidade da vitrine, que é a do cookie.
    - "Tocar num endereço de outra cidade troca a vitrine" vale para os endereços salvos em pedido de loja de outra cidade.

## Fora do escopo

- Início personalizado e lembrete de sacola: são as próximas partes da frente.
- Mapa ou validação de endereço por CEP.
- Endereço por loja ou taxa por distância.

## Anti-objetivos

- Pedir login para salvar endereço ou para fazer pedido (o pedido sem conta continua igual).
- O endereço do aparelho trocar sozinho por cima de um que o cliente acabou de digitar. O preenchimento automático só acontece com o aparelho vazio.
- Mostrar o endereço de uma conta para outra.

## Abordagens

- **A. Endereços na conta (tabela nova), com o aparelho como cache. Escolhida.**
  Vale entre aparelhos e é o que o pedido de "na conta" quer dizer. O custo é uma tabela nova, ações no servidor e o cuidado de sincronizar com o aparelho.
- **B. Vários endereços só no aparelho (lista no localStorage).**
  Mais barato e sem servidor, mas não resolve trocar de aparelho. Descartada.
- **C. Puxar os endereços dos pedidos anteriores, sem tabela.**
  Sem apelido nem gestão. Pedido de cliente sem conta fica fora, e o endereço do pedido é só texto, sem as partes. Descartada. A ideia de salvar a partir do pedido entra em A.

## Como (decisões minhas)

- Modelo `SavedAddress`:
  - campos: `id`, `userId` (com `onDelete: Cascade`), `label` (até 20), `street` (120), `number` (12), `neighborhood` (60), `reference` (140), `city` (slug), `lastUsedAt`, `createdAt`;
  - índice por (`userId`, `lastUsedAt`).
- A lógica fica em `src/lib/saved-addresses.ts`: listar, salvar (com dedup e limite), usar (atualiza `lastUsedAt`), renomear e apagar, sempre com `userId`.
- O pedido com entrega e cliente logado guarda o endereço depois de criado, em `after()`. O pedido manda as partes do endereço como campo opcional; sem as partes, nada é guardado. Uma falha ali nunca derruba o pedido.
- O painel lê a lista por uma rota autenticada (`/api/enderecos`, só GET, `private, no-store`). Salvar, usar, renomear e apagar são server actions.

## O que fica para quem constrói

- Visual exato da lista, seguindo o padrão do painel e do perfil.
- Onde ligar o preenchimento automático no outro aparelho. Precisa rodar uma vez por carga, com o aparelho vazio.
