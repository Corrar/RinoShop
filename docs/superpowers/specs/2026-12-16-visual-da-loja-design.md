# Visual da loja: recorte de imagens e organizar cardápio — desenho

Data: 16/12/2026. Pedido do Bruno: "Melhorar visual da loja", depois da pergunta sobre como o lojista gerencia
loja, cardápio, logo e banner. Ele escolheu a recomendação: começar pelo recorte de logo e capa e pela ordenação
do cardápio arrastando.

## Por quê

O lojista monta a loja sozinho, quase sempre pelo celular. Hoje dois pontos travam:

- A foto entra como está. Logo que não é quadrada e capa mal enquadrada são cortadas pelo app sem o lojista
  escolher onde.
- A ordem do cardápio é um número digitado em cada produto ("Ordem: 3"). Não há como ordenar seções. E a lista do
  painel mostra as seções em ordem alfabética, enquanto a vitrine usa outra ordem (a do menor número): o lojista
  não vê no painel o que o cliente vê.

## O que entra

### 1. Recorte ao enviar

- Ao escolher a foto, abre uma janela com a moldura no formato do lugar onde ela aparece: logo 1:1 (com guia
  redonda, porque a logo aparece em círculo), capa 16:7, banner de destaque 21:8.
- O lojista arrasta a foto para enquadrar e ajusta o zoom (controle deslizante e botões − / +). A foto sempre
  cobre a moldura: não sobra faixa vazia.
- "Usar foto" envia só o que está na moldura. "Cancelar" não envia nada.
- GIF não passa pelo recorte (perderia a animação): segue como hoje.
- Onde: logo e capa em "Como aparece", logo no cadastro da empresa, banner em "Destaques".

### 2. Organizar cardápio

- Tela nova `/painel/produtos/organizar`, aberta por um botão "Organizar" na lista de produtos.
- Mostra as seções na ordem da vitrine, cada uma com seus produtos. Seções e produtos têm uma alça para arrastar;
  pelo teclado, a alça também move (espaço pega, setas movem, espaço solta).
- Cada seção também tem setas subir/descer, para quem prefere tocar a arrastar.
- Produto só muda de posição dentro da própria seção. Trocar de seção continua no formulário do produto.
- "Salvar ordem" grava tudo de uma vez; sair sem salvar não muda nada.
- A lista de produtos do painel passa a usar a mesma ordem da vitrine.
- O campo "Ordem" (número) sai do formulário de produto. Produto novo entra no fim.

## Fora do escopo

- Várias fotos por produto, galeria de capas, temas ou layouts de vitrine.
- Recorte da foto de produto: ela aparece quadrada na lista e larga na ficha, não há moldura única.
- Reajustar o recorte de uma imagem já enviada sem escolher o arquivo de novo.
- Renomear seção em massa e arrastar produto de uma seção para outra.

## Abordagens

**Recorte**
1. **Recorte no navegador antes do envio (escolhida).** O servidor não muda: recebe a imagem já recortada pelo
   mesmo `/api/upload`. As contas (escala mínima, limites do arrasto, retângulo de saída) ficam em funções puras,
   testáveis.
2. Guardar a imagem inteira e as coordenadas do recorte. Permite reajustar depois, mas exige colunas novas e
   recorte em toda tela que mostra a imagem.
3. Biblioteca pronta de recorte. Resolve gesto de pinça, mas é uma dependência para pouca coisa; arrastar e zoom
   por controle bastam.

**Ordem**
1. **Regravar `sortOrder` de todos os produtos da loja, sem coluna nova (escolhida).** A vitrine já ordena por
   `sortOrder` e monta as seções na ordem em que aparecem. Percorrer as seções na ordem escolhida e numerar os
   produtos em sequência dá a ordem de seções e de produtos de uma vez. Sem migração.
2. Coluna/tabela de seções com ordem própria. Mais "certo" no papel, mas seção hoje é só um texto no produto;
   seria uma mudança de modelo para o mesmo resultado.
3. Só setas "subir/descer". Sem dependência, mas lento para cardápios grandes e não é o "arrastar" combinado.

## Decisões de construção (do Claude)

- Arrastar com `@dnd-kit/core` + `@dnd-kit/sortable` (toque, mouse e teclado prontos). Dependência nova.
- Recorte sem dependência: `src/lib/image-crop.ts` (contas puras) + `src/components/ui/image-crop-dialog.tsx`.
- Saída do recorte: logo 512×512, capa 1600×700, banner 1680×640, em WebP (qualidade 0,9; JPEG se o navegador
  não gerar WebP). Nunca amplia além do tamanho original da área recortada.
- Ação `saveMenuOrder(ids agrupados por seção)`: confere que os ids são da loja, trava a loja, numera de 10 em 10.
  Produtos que não vieram na lista (criados em outra aba) ficam no fim, na ordem que já tinham.
- Ordem das seções em um lugar só: `src/lib/menu-order.ts`, usada pela lista do painel, pela tela de organizar e
  pelos testes.

## Testes

- Unidade: contas do recorte; agrupar/ordenar seções; montar a numeração.
- Banco: `saveMenuOrder` regrava a ordem, ignora ids de outra loja e mantém produtos não listados no fim.
- Navegador (celular): recortar uma logo e uma capa; mover uma seção e um produto e ver a vitrine na nova ordem.

## Ajustes depois da revisão

- Banner: a foto aparece só na parte direita do banner, num espaço quase quadrado. A moldura passou de 21:8 para 4:3 (arquivo 1200×900), com uma guia tracejada da área que aparece no celular e no computador.
- Capa: a moldura continua 16:7 (o formato no celular). No computador a capa é bem mais larga e corta em cima e embaixo, então a moldura mostra a faixa do meio que aparece lá ("No computador aparece só esta faixa").
- Janela de recorte: Tab não sai dela; ao fechar, o foco volta para o botão que a abriu; a roda do mouse dá zoom sem rolar a página.
- O formulário da loja só conta como alterado quando a foto é enviada ou removida; escolher uma foto e cancelar não pede confirmação ao sair.
- Organizar: avisa que esgotados vão para o fim da seção na loja; quando o plano mostra menos produtos do que a loja tem, marca os que ficam "Fora da loja".
