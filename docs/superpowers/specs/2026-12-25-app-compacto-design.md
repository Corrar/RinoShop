# App mais compacto (referência: iFood)

Pedido do Bruno em 25/12, com dois prints do mesmo celular (loja Doce Tentação no Vitraa e uma loja no iFood): "Deixe as
letras e componentes menores, o app vitraa está com os componentes muito grande, utilize o iFood como referência de tamanho".

## Medidas dos prints (altura da linha de texto, em px do CSS, tela de ~411 px)
| Elemento | Vitraa | iFood |
|---|---|---|
| Nome da loja | 22,8 | 15,2 |
| Título de seção (Cupons / Destaques) | 17,5 | 11,8 |
| Título do cardápio | 19,4 | 13,7 |
| Nome do item | 14,1 | 10,7 |
| Descrição | 12,9 | 10,7 |

## Alvo no celular
- Nome da loja 26 → 18 px; título de seção 20 a 22 → 16 px; nome do item 15 → 14 px; descrição e apoio 14 → 12,5 a 13 px.
- Botões de contato 40 → 34 a 36 px de altura; logo da loja 80 → 64 px; capa mais baixa; cartões com menos respiro.
- Cupom em cartão baixo, de lado a lado com o próximo aparecendo (hoje um cupom ocupa ~165 px de altura; no iFood, ~62 px).

## Regras
- Vale para o app do cliente no celular: início, busca, loja, produto, sacola, pedidos, perfil. Computador muda só onde
  o componente é o mesmo e continua proporcional. Painel do lojista fica fora desta entrega.
- Sem zoom geral da página: encolheria também o que já é pequeno. Texto nunca abaixo de 11 px.
- Campo de digitar continua com 16 px (abaixo disso o iPhone dá zoom sozinho).
- O que se toca continua com área de 44 px, mesmo com o desenho menor.
- Conferir em 320, 390 e 411 px, claro e escuro, com nome comprido e fonte do sistema aumentada.

## Ordem
Depois do "Pedir orçamento", que mexe nos mesmos arquivos da página da loja. Mostrar antes e depois ao Bruno.

## Topo contínuo (pedido seguinte do Bruno: "remova a faixa branca no topo, deixe contínuo como no iFood")
A faixa é a barra do sistema (relógio e bateria), pintada com o `theme-color` #F4F4F2 acima da capa da loja.

**O que o Chrome permite hoje (dezembro de 2026):** app instalado em `standalone` não desenha por trás da barra do sistema;
isso existe só com a opção de teste `web-app-short-edges-cutout-mode`, desligada por padrão (relatos de Chrome 154 a 157; o
chamado 407420295 do Chromium não abriu sem login). Com ela desligada, `env(safe-area-inset-top)` é 0. Já o `theme-color` da
página muda a cor da barra na hora, e o Android escolhe ícones claros ou escuros (testado por terceiros só no Android 17).
`display: fullscreen` esconderia o relógio e a bateria: não usar.

**O que fazer**
- Página da loja: `theme-color` na cor do topo da capa (média da faixa de cima da foto, com a sombra que ela já tem; sem
  foto, a cor da marca). Já no HTML do servidor, para não piscar. Quando a capa sai da tela, volta à cor do fundo.
- Outras telas com foto ou cor no topo seguem a mesma regra. Onde o topo é o fundo do app, a barra já tem a mesma cor.
- Preparar para o dia em que o Chrome liberar: a capa sobe por trás da barra e os botões descem `safe-area-inset-top`;
  cabeçalho fixo, folhas e telas cheias também respeitam a margem. Com 0, nada muda.
- Respeitar o tema escuro e a abertura vermelha, que também trocam o `theme-color` (`lib/theme.ts`, `components/intro`).
- Conferir no aparelho do Bruno: não há como simular a barra do Android aqui.
