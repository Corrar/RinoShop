# Serviços por ramo — desenho

Data: 16/12/2026. Aprovado pelo Bruno ("Seguir com o desenho").

## Por quê

Os prestadores de serviço (lava-jato, cabeleireiro, instalador de ar, clínica) devem chegar ao Vitraa e
encontrar um catálogo que já fale a língua deles. Hoje usam o formulário de produto: veem estoque,
encomenda e sugestões como "Ponto da carne"; o serviço não tem duração; a loja não consegue perguntar o que
precisa saber (porte do carro, BTUs); e o cliente pode pedir qualquer período, sem limite. Em produção ainda
não há loja de serviço, então dá para acertar isso antes dos primeiros prestadores.

## Objetivos

1. **Ramo do serviço.** A loja de serviço escolhe um ramo: Beleza/Barbearia, Lava-jato/Estética
   automotiva, Instalação e manutenção, Saúde ou Outros. O ramo traz:
   - serviços sugeridos que a loja edita;
   - opções prontas do ramo, como porte do veículo, potência em BTUs ou comprimento do cabelo;
   - um formulário sem estoque nem encomenda.
2. **Duração** de cada serviço, de 15 minutos a 8 horas. O cliente vê "≈ 1h" na vitrine, na ficha e na
   sacola.
3. **Perguntas ao cliente.** Até 3 por serviço, de três tipos: texto curto, sim/não ou escolha entre até
   6 opções. Cada uma pode ser obrigatória. As respostas aparecem:
   - no pedido;
   - no quadro e no diálogo do painel;
   - na impressão;
   - na mensagem de WhatsApp.
4. **Agenda simples.** Para cada dia da semana e cada período (manhã, tarde, noite), a loja diz se atende e
   quantos atendimentos cabem.
   - O seletor de dia e período do cliente mostra só os períodos atendidos.
   - Os períodos cheios aparecem como "Lotado".
   - O servidor recusa um período cheio ou fechado.
   - A loja segue confirmando cada pedido.
5. **Controle.** Limites de tamanho e quantidade em tudo, limpeza e validação no servidor e uma prévia no
   painel de como o cliente vê o serviço.

## Fora do escopo

- Horário marcado em minutos, como 14h30. O período continua sendo a unidade.
- Pagamento antecipado ou sinal.
- Agenda por profissional dentro da loja.
- Lembretes automáticos.

## Anti-objetivos

- Dar à loja de serviço um formulário mais confuso que o atual. O ramo deve tirar campos, não somar.
- Bloquear o cliente quando a loja não configurou a agenda. Sem agenda, vale o comportamento de hoje:
  todos os períodos ficam livres.
- Quebrar pedidos ou produtos existentes. Tudo é aditivo e tem valor padrão.

## Abordagens

1. **Campos e regras por ramo no código, com dados mínimos no banco (escolhida).** O banco ganha:
   - em Store: `serviceKind` e `serviceAgenda` (JSON);
   - em Product: `durationMin` e `questions` (JSON).

   Os modelos de cada ramo (sugestões e predefinições de opções) ficam em `src/lib/service-kinds.ts`.

   Ganhos: simples, testável, sem tela de administração. Custo: mudar um modelo pede deploy.
2. **Modelos de ramo editáveis pelo admin, guardados no banco.** É mais flexível, mas exige uma tela de
   admin e mais migrações, sem ganho real no piloto.
3. **Só texto livre por serviço, sem estrutura.** É o mais barato, mas não resolve a bagunça: sem limite,
   sem lotação e sem respostas organizadas.

## Decisões de construção (do Claude)

- **Ramo:**
  - `Store.serviceKind`: "beauty" | "auto" | "install" | "health" | "other" | null.
  - O ramo é sugerido pela categoria: beleza → beauty, automotivo → auto, saúde → health, serviços →
    install ou other.
  - A loja escolhe o ramo no painel e no cadastro quando é de serviço.
- **Perguntas:**
  - Ficam no JSON `Product.questions`:
    `[{ id, label (≤60), kind: "text"|"yesno"|"choice", required, choices?: string[] (≤6, ≤40 cada) }]`.
    O máximo é 3 perguntas.
  - As respostas vão na linha da sacola como `answers: {questionId: string}` (cada resposta com até 80
    caracteres) e entram na chave da linha.
  - No pedido, cada item guarda `answers: [{q, a}]` já resolvidas.
  - O servidor confere as respostas obrigatórias e as escolhas válidas.
- **Duração:** `Product.durationMin`, um inteiro de 15 a 480 em passos de 15, ou null.
- **Agenda:**
  - `Store.serviceAgenda`: `{ "0": { MORNING: n, AFTERNOON: n, EVENING: n }, ... }`, com n de 0 a 20.
    Um período ausente ou com 0 não é atendido; `{}` quer dizer sem agenda.
  - A ocupação conta os pedidos não cancelados nem recusados com o mesmo `preferredSlot`.
  - "Qualquer horário" conta no total do dia (ver a nota abaixo).
  - O checkout checa a lotação dentro da transação do pedido.
- **Formulário de serviço:**
  - Esconde estoque e "sob encomenda".
  - Troca as predefinições de adicionais pelas do ramo.
  - Mostra os campos de duração e de perguntas.
- **Prévia:** um cartão "Como o cliente vê" na lateral do formulário, reaproveitando os componentes da
  vitrine.

### Nota sobre "Qualquer horário"

- Um período específico fica lotado quando os pedidos daquele período chegam à sua capacidade.
- "Qualquer horário" fica lotado quando o total de pedidos do dia chega à soma das capacidades dos períodos.
- Como a loja confirma cada pedido, a pequena folga dessa regra é aceitável.

## O que fica para quem constrói

- Os textos finais das sugestões de cada ramo.
- O visual exato da prévia.
- Como agrupar as perguntas na ficha do produto.
