# Trabalhos realizados (portfólio e antes e depois): desenho

Data: 18/12/2026. A ideia é do Bruno, e ele aprovou com "Prossiga". É a parte 1 de 3 da vitrine para todo
tipo de comerciante. As outras duas são o horário marcado e os novos ramos (pet, projetos), e cada uma terá
o seu próprio desenho.

## Por quê

Quem contrata um prestador quer ver o trabalho dele antes. Alguns exemplos:

- o arquiteto mostra projetos feitos;
- o lava-jato mostra o carro antes e depois;
- o salão mostra cortes;
- a confeitaria mostra os bolos que já fez.

Hoje cada produto ou serviço tem uma única foto, e a vitrine não tem onde mostrar trabalhos feitos. A
intenção é que qualquer tipo de comerciante, sobretudo os de serviço, se sinta em casa no Vitraa. Em
produção há só 3 lojas ativas, e uma delas é de serviço. Por isso dá para fazer isso agora, antes de os
prestadores chegarem.

## Objetivos

1. **Painel: "Trabalhos realizados".** A loja cadastra trabalhos de dois tipos:
   - **Galeria:** de 1 a 10 fotos, com título, uma linha de detalhes opcional (ex.: "180 m² · 2025") e uma
     descrição curta opcional.
   - **Antes e depois:** duas fotos (antes e depois), com título, detalhes e descrição.

   Em qualquer dos dois tipos, a loja pode **ligar o trabalho a um serviço ou produto** do catálogo. Também
   pode reordenar, editar e apagar.
2. **Vitrine: seção de trabalhos.**
   - **Nome da seção:** "Trabalhos realizados" nas lojas de serviço e "Galeria" nas outras.
   - **Lista:** uma fileira de cartões que rola para o lado. A capa de cada cartão é a primeira foto; no
     antes e depois, a capa mostra a foto dividida ao meio com a etiqueta "Antes | Depois".
   - **Mais de 6 trabalhos:** aparece o link "Ver todos (N)", que abre a grade completa.
3. **Visualizador.** Um toque no cartão abre o trabalho em tela cheia no celular e em janela no computador.
   - **Galeria:** as fotos passam com o dedo ou com setas, e um contador mostra "2 de 7".
   - **Antes e depois:** uma barra de comparação que o cliente arrasta. Ela também funciona com teclado e
     leitor de tela.
   - **Textos:** título, detalhes e descrição.
   - **Serviço ligado:** se houver, aparece o botão "Ver serviço", que abre a ficha dele na própria loja.
4. **Link para compartilhar.** `/loja/<slug>?trabalho=<id>` abre a loja já com o trabalho aberto, para o
   lojista mandar no WhatsApp.
5. **Saúde só com Galeria.** As lojas de saúde não usam o tipo "antes e depois", porque os conselhos
   profissionais (CFM, CFO e outros) limitam ou proíbem essas fotos na propaganda. Conta como loja de saúde a
   que tem ramo `health` ou a categoria (principal ou extra) `saude`. Para essas lojas:
   - o painel mostra só a Galeria e explica o motivo em uma linha;
   - o servidor recusa o tipo antes e depois;
   - a vitrine não mostra um antes e depois que já existia, caso a loja tenha virado de saúde depois.

   Decisão do Bruno: ele autorizou seguir sem confirmação, e o Claude ficou com a opção que tinha
   recomendado.
6. **Posição na página.**
   - **Lojas de serviço:** a seção vem **antes** do catálogo, depois do cartão fidelidade e dos cupons.
   - **Outras lojas:** vem depois do catálogo e antes das avaliações.
   - **Sem trabalhos cadastrados:** a seção não aparece.

## Fora do escopo

- Vídeo.
- Curtidas ou comentários nos trabalhos.
- Foto enviada pelo cliente.
- Legenda gerada por IA.
- Limite diferente por plano. O limite é o mesmo para todos (ver os limites abaixo).
- O horário marcado e os novos ramos, que são as partes 2 e 3.

## Anti-objetivos

- Deixar a página da loja pesada. Só a capa de cada cartão carrega de início; as outras fotos carregam
  quando o trabalho é aberto.
- Um formulário confuso. Criar um trabalho de galeria deve levar menos de 1 minuto: título e fotos, o
  resto é opcional.
- Misturar trabalhos com o catálogo. Um trabalho não tem preço, não vai para a sacola e não aparece na
  busca de produtos.
- Quebrar lojas existentes. Tudo é aditivo.

## Abordagens

1. **Tabela própria `PortfolioItem` (escolhida).**
   - Cada trabalho é uma linha, com ordem, tipo, fotos em JSON e um serviço ligado opcional.
   - Ganhos: dá para reordenar e apagar cada trabalho sozinho; o trabalho fica ligado ao serviço e é
     apagado junto com a loja.
   - Custo: uma migração e uma tela nova no painel.
2. **Reaproveitar `Product` com um aviso de "só vitrine".** Mistura semânticas: preço, sacola, busca,
   limite de produtos do plano e fidelidade. Exigiria exceções espalhadas pelo código.
3. **JSON numa coluna da `Store`.** É o mais barato, mas cada edição regrava tudo, o que traz risco de uma
   edição apagar a outra. Também não dá para ligar ao serviço com integridade.

## Decisões de construção (do Claude)

- **Modelo:**
  - `PortfolioItem { id, storeId, kind: "GALLERY" | "BEFORE_AFTER", title (1–60), details (≤60, default ""),
    description (≤400, default ""), images Json, productId String? (onDelete SetNull), sortOrder Int,
    createdAt, updatedAt }`.
  - Relação com `Store` com onDelete Cascade e índice `(storeId, sortOrder)`.
- **Fotos (`images`):**
  - O JSON guarda uma lista de URLs.
  - Na galeria são de 1 a 10. No antes e depois são exatamente 2, na ordem `[antes, depois]`.
  - Toda URL passa por `isOwnImage`, só do nosso armazenamento, como as fotos de produto.
- **Envios por hora:** continua valendo o limite de 60 fotos por hora por lojista. O seletor de várias
  fotos mostra o erro com clareza e mantém as fotos que já subiram, para a pessoa continuar depois.
- **Limites:** até 30 trabalhos por loja. A loja não pode ligar um trabalho a um serviço de outra loja.
- **Envio das fotos:**
  - Usa o mesmo `/api/upload`, com os mesmos limites e o mesmo teto para loja em análise.
  - Na galeria, o lojista escolhe várias fotos de uma vez. Elas são reduzidas no navegador e sobem uma
    por uma, com progresso.
  - No antes e depois, as duas fotos passam pelo recorte quadrado já existente (`aspect="product"`), para
    ficarem do mesmo tamanho na comparação.
- **Painel:**
  - A página `/painel/trabalhos` entra no menu como "Trabalhos realizados", perto de "Como aparece".
  - Ela tem a lista com capa, tipo e botões para subir, descer, editar e apagar.
  - O formulário fica em `/painel/trabalhos/novo` e `/painel/trabalhos/[id]`.
  - As ações do servidor conferem o dono, validam com zod e chamam `revalidatePath` na página da loja.
- **Vitrine:**
  - A consulta busca os trabalhos da loja ordenados por `sortOrder` e envia só o necessário.
  - O serviço ligado aparece apenas se continuar disponível. Se ele não existir mais, o botão some.
- **Visualizador:**
  - É uma janela acessível, com foco preso dentro dela e fechamento pelo Esc.
  - O antes e depois é feito com `<input type="range">` por baixo, para funcionar no teclado e no leitor
    de tela.
  - O botão "Ver serviço" abre a ficha do produto pelo mesmo caminho que a vitrine já usa.
  - O parâmetro `?trabalho=` na URL abre o trabalho ao carregar a página. Um id inexistente é ignorado.

## O que fica para quem constrói

- O visual exato dos cartões e do visualizador, seguindo o estilo atual da vitrine.
- O texto de ajuda do painel e o estado vazio, que convida a cadastrar o primeiro trabalho com um exemplo
  do ramo.
- Como reaproveitar o seletor de várias fotos que já existe (se existir algum) ou montar um novo.
