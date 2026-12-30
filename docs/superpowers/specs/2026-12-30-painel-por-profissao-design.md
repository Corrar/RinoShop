# Painel conforme a profissão, começando pela nutricionista

## Por quê
Quem se cadastra e diz o que faz deve abrir um painel feito para aquilo. A nutricionista hoje vê pedidos, produtos e cupons; ela precisa de pacientes, avaliação, relatório e agenda.

## Duas camadas
1. **Kit por profissão** (`src/lib/trade-kits.ts`, puro): decide barra do celular, nomes, atalhos do Início, Criar, primeiros passos e o que fica guardado. Só usa telas que existem. Loja sem nada de especial fica com o kit `standard`, igual a hoje.
2. **Pacientes**: módulo novo, ligado só quando `kit.people` existe (hoje, nutricionista) e quando o cofre está pronto (`clientsReady()`).

## Caminhos que ficaram de fora
- Um `serviceKind` por profissão: obrigaria a mexer em cerca de dez tabelas e no agente. A profissão é um campo à parte (`Store.trade`).
- Usar a categoria Saúde: há nutricionista cadastrada em Serviços.
- Um painel separado por profissão: duplicaria tudo.

## Regras que valem para tudo
- Só a dona da loja vê pacientes (`requireMerchant` + `storeId` em toda consulta). Nada em `/equipe`, nada no admin.
- Nome e telefone em claro, como no pedido. Todo o resto cifrado (`src/lib/clients/`). A tabela guarda o conteúdo num bloco só, preso à loja e à ficha.
- Dado de saúde não vai para IA, push, e-mail, Google Agenda, registro de erro, medição de visitas nem mensagem de WhatsApp.
- Nada some sozinho: arquivar em vez de apagar; corrigir guarda a versão anterior; "anular" tira das contas. Só ficha vazia pode ser apagada.
- Na tela: "Pacientes", "Relatório". Nunca "prontuário eletrônico", "validade legal", promessa de resultado, nem antes e depois.
- O app calcula e mostra a faixa da tabela com o nome da fonte. Quem avalia é a profissional: ela edita o texto antes de enviar.
- Menor de 20 anos e gestante: números sem classificação.
- Português simples, frases curtas, sem travessão, pouca coisa por tela (celular de 420 px primeiro), alvos de 44 px, campos com letra de 16 px, modo escuro.

## Telas
- **Primeira vez em Pacientes** (`/painel/pacientes/comecar`): nome no relatório, CRN (região e número), aceite curto. Uma vez só. Grava `proName`, `councilId`, `clientsTermsAt`.
- **Lista** (`/painel/pacientes`): busca, filtro "Para voltar", botão Novo; cada linha tem nome, última consulta e retorno. Arquivados no fim, atrás de um link. "Baixar todas as fichas".
- **Novo e editar** (`novo/`, `[id]/editar/`): nome obrigatório; WhatsApp, nascimento, sexo, objetivo; gestante; menor de 18 abre "Responsável"; "Sobre a pessoa" recolhido.
- **Ficha** (`[id]/`): peso atual e variação, linha de evolução com duas ou mais avaliações, botões Avaliar, Plano, Relatório, linha do tempo.
- **Avaliar** (`[id]/avaliar/`, `?corrigir=<id>`, `?visita=<id>`, `?pedido=<id>`): peso, altura (repete a última), cintura, quadril; IMC na hora e valor anterior ao lado; recolhidos "Mais medidas" e "% de gordura" (bioimpedância ou três dobras); conduta; voltar em 15, 30, 45, 60 dias ou não.
- **Plano** (`[id]/plano/`): refeições com hora e texto livre, "pode trocar por", orientações, "Copiar do último plano". Sem cálculo de calorias.
- **Relatório** (`[id]/relatorio/`): prévia, texto da conduta para o paciente editável, juntar o plano ou não, Enviar no WhatsApp, Imprimir ou salvar em PDF, cancelar link.
- **Página do paciente** (`/relatorio/[id]?t=`): pede dia e mês do nascimento quando a ficha tem a data, com limite de tentativas; mesma folha; "Salvar em PDF"; título neutro, fora dos buscadores, sem cache.

## Relatório
Uma folha A4 (uma coluna no celular): logo, nome, "Nutricionista", CRN; paciente, idade, data e número da avaliação; quatro números grandes (peso, IMC, % de gordura, cintura) com a diferença em cor neutra; réguas com a posição na faixa; gráfico de peso com duas ou mais avaliações; tabela das três últimas; recado e próximo retorno; rodapé com método e fonte. O plano é a segunda folha, se ela marcar. Bloco sem dado não aparece. Doenças, remédios e observação interna nunca entram. O conteúdo é congelado e cifrado ao gerar.

## Agenda
Consulta marcada pela loja é `StoreVisit`; a que vem do app continua `Order`, com `clientId` opcional. As duas entram na agenda e ocupam horário. Tocar numa consulta: abrir ficha, avaliar, remarcar, faltou, lembrar no WhatsApp. Consulta do app sem ficha: criar ficha já preenchida, ou ligar à ficha com o mesmo telefone. Salvar a avaliação conclui a `StoreVisit`; o `Order` não muda sozinho.

## Sair do Vitraa
Excluir a conta apaga fichas, consultas e relatórios da loja, com aviso de baixar antes. Loja removida pelo admin: fichas ficam 90 dias e depois são apagadas. Cliente que apaga a conta: `Order.clientId` vira null.

## Fora desta entrega
Consulta online, calorias e base de alimentos, exames, fotos, curvas de criança e gestante, assinatura digital, acesso da secretária, ficha de outras profissões.

## Contratos entre as partes
- `src/lib/trade-kits.ts`, `src/lib/vault.ts`, `src/lib/clients/{types,secret,server}.ts`: prontos. Mudança neles só aditiva.
- `src/lib/nutrition/calc.ts` (puro):
  - `ageOn(birth, day): number | null`
  - `bmi(weightG, heightMm): number`
  - `fatPct(a: Assessment, who: { sex: "F" | "M" | null; age: number | null }): number | null`
  - `type Band = { label: string; from: number | null; to: number | null }`
  - `type Reading = { key: "bmi" | "waist" | "whr" | "whtr"; label: string; value: number; unit: string; bands: Band[]; band: number | null; source: string }`
  - `type AssessmentView = { day: string; age: number | null; weightKg: number; heightCm: number; bmi: number; fatPct: number | null; fatMethod: "BIO" | "JP3" | null; fatKg: number | null; leanKg: number | null; waistCm: number | null; hipCm: number | null; measures: { label: string; cm: number }[]; readings: Reading[]; healthyKg: [number, number] | null }`
  - `assess(a: Assessment, day: string, c: ClientData): AssessmentView`
- `src/lib/nutrition/format.ts` (puro): `kg(n)`, `cm(n)`, `pct(n)`, `num(n, casas)`, `delta(now, before, unit)`, `readDecimal(text): number | null` (aceita vírgula).
- `src/lib/visits.ts` (servidor): `bookVisit(storeId, { clientId, day, time, minutes, proId, kind }, now?)`, `moveVisit(storeId, id, { day, time, minutes, proId }, now?)`, `setVisitStatus(storeId, id, "DONE" | "MISSED" | "CANCELLED" | "BOOKED")`, `linkOrder(storeId, orderId, clientId | null)`, `nextVisit(storeId, clientId, now?)`. Todas devolvem `{ ok: true, id } | { ok: false, error }`, menos `nextVisit` (`{ slot, minutes } | null`).
- `src/lib/clients/report.ts` (servidor): `reportData`, `createReport`, `openReport`, `cancelReport`, `latestReport`.

## Complemento: pacientes e retorno quase sozinhos, assistente por profissão

Pedido: quanto mais autônomo e fácil, melhor; e o assistente ajuda a cadastrar conforme a profissão ou o serviço.

### Entrada sozinha
- Pedido do app com horário, aceito, em loja com fichas (kit, cofre e aceite): liga à ficha do mesmo telefone quando há só uma e o primeiro nome bate; sem ninguém com o telefone, cria a ficha só com nome e WhatsApp. Telefone igual e nome diferente, ou mais de uma ficha: a tela pergunta, como hoje. Falha aqui nunca impede o aceite.
- "Pedir para preencher": link `/ficha/[id]?t=` (32 bytes, só o hash no banco, 7 dias, uso único, um ativo por ficha). A página mostra só o nome da profissional; nunca dado do paciente. A pessoa preenche nascimento, sexo, objetivo e as perguntas da ficha e autoriza guardar dados de saúde. Menor de idade: quem responde é o responsável.
- As respostas entram só nos campos vazios da ficha e ficam guardadas cifradas inteiras. O que a profissional escreveu nunca é trocado. A ficha mostra "Preencheu hoje" até ela ver.
- Quem marcou pelo app e teve a consulta aceita vê, no acompanhamento do pedido, um botão para preencher, uma vez por pedido. O botão, o link e a página dele dependem só do pedido: ninguém descobre por ali se a pessoa já é paciente, a idade dela ou se a ficha está completa. Consulta ainda sem ficha: as respostas esperam e entram quando a agenda disser de quem é. O dono do pedido é conferido pelas regras que essa página já tem.
- Novo paciente: "Escolher dos contatos" quando o aparelho deixa (Contact Picker). Só nome e telefone.

### Retorno sozinho
- Salvou a avaliação com retorno: a ficha já sugere dia e hora livres perto da data, no mesmo horário da última consulta. Um toque marca.
- O prazo já vem marcado com o último usado para aquela pessoa.
- Quem ligou aviso num pedido do app recebe sozinho, no dia, um aviso discreto para marcar. Os outros vão para a fila.
- Fila "Para voltar": um botão chama um por um; o WhatsApp abre com a mensagem e o link para a pessoa marcar sozinha. Chamado sai da fila por 7 dias (`calledOn`). Marcou, sai de vez. "Não vai voltar" tira o retorno.
- O resumo do dia da loja diz quantas consultas e quantos para chamar, sem nomes.

### Assistente por profissão
- `src/lib/trade-packs.ts` é o lugar único do que cada profissão ou serviço costuma oferecer: serviços com tempo e jeito de cobrar, retorno sugerido, perguntas ao lojista, exemplos e cuidados. O assistente, as listas prontas, os exemplos dos campos e a conferência leem dali.
- Preço é exemplo para mudar, nunca afirmação de mercado. Profissão com regra de propaganda (saúde, advocacia) não recebe sugestão de promoção, resultado ou antes e depois.
- Sem profissão reconhecida, tudo continua como é hoje.

## Complemento: Início personalizado por profissão ou serviço

Pedido: "deixe o início personalizado para cada profissão/serviço". O Início abre com o que a pessoa resolve primeiro no dia dela. Vendas e atalhos continuam, abaixo e com as palavras dela.

`src/lib/home-kit.ts` (puro) decide tudo num lugar só: o bloco principal, os três números, o título das vendas, o título dos mais pedidos e os seis atalhos. A página só desenha.

| Grupo | Quem | Bloco principal | Números |
|---|---|---|---|
| Fichas | nutricionista | Agenda de hoje (hora, nome, Avaliar) e quem chamar de volta | Vêm hoje, Para voltar, Pacientes |
| Hora marcada | barbeiro, manicure, salão, estética, psicóloga, fisioterapeuta, dentista, pet, personal | Agenda de hoje e horários livres, com "Divulgar horários" | Clientes hoje, Livres hoje, Para voltar |
| Orçamento | eletricista, encanador, pedreiro, pintor, marceneiro, arquiteto, fotógrafo, festas, advogado | Orçamentos para responder e próximos trabalhos marcados | Para responder, Esperando o cliente, Aceitos |
| Aulas | professor, escola | Aulas ou matrículas de hoje | Aulas hoje, Matrículas novas, Vagas |
| Encomenda | confeitaria, bolos, salgados sob encomenda | Entregas de hoje, amanhã e da semana | Hoje, Amanhã, Na semana |
| Cozinha | lanches, açaí, pizza, restaurante | Pedidos esperando (como hoje) | Novos, Em preparo, Prontos |
| Roupas | moda | Peças: o que acabou e o que está parado | Novos pedidos, Acabando, Paradas |
| Veículos | garagem | Contatos (como hoje) | À venda, Visitas |
| Loja | mercado, papelaria, farmácia e outras | Pedidos esperando e o que acabou | Novos, Em preparo, Prontos |

- O grupo vem do kit e da profissão (`packOf`) e se ajusta ao que a loja usa de verdade: barbeiro sem hora marcada não vê agenda; quem só recebe pedidos fica com pedidos.
- Pedido, orçamento ou matrícula sem resposta aparece sempre, em qualquer grupo: personalizar nunca esconde trabalho esperando.
- Dia vazio não mostra caixa vazia: diz o próximo compromisso ou um único passo que ajuda aquela profissão.
- Saúde: só nome e hora. Nenhum dado da ficha no Início.
- Só busca no banco o que o grupo mostra. Número que não existe de verdade não é inventado.
- O dia é o da cidade da loja.

## Complemento: acompanhamento por mês e assistente que faz

Pedido: "Deixe o assistente mais autônomo" e "por mês faz sentido para a nutricionista, caso um cliente feche um pacote de um mês ou mais, acompanhamento".

### Por mês
- Todo serviço pode cobrar por mês. O nome e os exemplos vêm da profissão: nutricionista e psicóloga, "Acompanhamento"; personal, "Treino do mês"; barbeiro, "Plano do mês"; eletricista, "Manutenção mensal". Professor e escola continuam com o curso (matrícula, turma, aula).
- A loja escreve o preço de cada duração (1, 3, 6 ou 12 meses, só as que quiser) e, se quiser, quantas consultas por mês. É o preço fechado do pacote inteiro; nenhuma cobrança repete sozinha, e a tela do cliente não pode sugerir isso.
- Guardado: um grupo obrigatório de opções, uma por duração, no formato que "Por quantidade" já usa, e `Product.monthly { visits }` (null = item comum). O cliente escolhe a duração e marca o primeiro horário, como em qualquer serviço.
- `src/lib/monthly.ts` (puro) lê, confere e escreve tudo isso.

### Acompanhamento na ficha
- Pedido aceito com pacote e ficha ligada cria `ClientPlan` sozinho: nome, meses, consultas, início e fim. Também dá para criar à mão na ficha, com um toque na duração.
- A ficha mostra "Acompanhamento · 1 de 3 consultas · até 30/03" e um botão: "Marcar as próximas", que marca todas nos horários livres perto da data certa, no mesmo horário da última. Tudo com Desfazer.
- Consulta feita ou marcada dentro do período conta. Falta não conta.
- Faltando 7 dias ou menos, ou sem consulta sobrando, a pessoa entra em "Para voltar" com "Acaba 30/03". A mensagem do WhatsApp é neutra, sem dado de saúde.
- Pedido cancelado encerra o acompanhamento que nasceu dele. Consultas já feitas ficam.

### O assistente faz
- Ordem clara sobre a loja é feita na hora, e a tela mostra o antes e o depois com "Desfazer": preço, tempo, retorno, nome, esconder e mostrar item, fechar dia, período ou parte do dia, mudar o horário de um dia da semana, colocar item que já veio completo.
- `Deed` é a ordem lida; `src/lib/store-guide/deeds/` guarda tipos, leitura por regras, conferência e a gravação. A IA devolve as mesmas ordens, e elas passam pela mesma conferência: item da própria loja, valor que a pessoa escreveu, data que existe.
- Desfazer é a ordem contrária, conferida do mesmo jeito, e só vale se ninguém mexeu depois.
- Pergunta com um toque, em vez de adivinhar: dois itens servem ao nome; o preço novo passa de 3 vezes o antigo ou cai a menos de um terço; o dia tem gente marcada.
- Nunca apaga, nunca cobra, nunca manda mensagem a cliente, nunca muda conta, plano, documento, chave Pix ou acesso. "Apaga a consulta" vira esconder, e a tela diz isso.
- Pergunta ("como mudo o preço?") continua sendo resposta, não ordem. História de quem está começando continua sendo lista.
- Ao abrir, o assistente já traz pronto o que sabe fazer sozinho para aquela loja e profissão (texto da loja, tempo de cada serviço, retorno), numa lista curta com um botão só: "Fazer tudo". Nunca inventa preço, horário nem fato: o que falta ele pergunta.
