# Enquadramento automático com IA (logo, capa e banner)

Data: 2026-12-16 · Aprovado por Bruno ("Juntar PR 105 e seguir com o enquadramento com IA"), sobre o desenho proposto na conversa.

## Por quê

O lojista monta a loja pelo celular e não entende de formato de imagem. Hoje (PR 105) ele mesmo enquadra a foto numa moldura. Logo com nome comprido não cabe num círculo sem cortar letras, e banner/capa aparecem em caixas de formatos diferentes no celular e no computador. O objetivo: ele só envia a imagem que tem, e a loja fica bonita sem ele precisar saber nada disso.

## O que o lojista vê

1. Escolhe a imagem (logo, capa, banner do destaque, ou logo no cadastro).
2. Aparece "Ajustando sua imagem…" (alguns segundos).
3. Prévia nos lugares reais:
   - logo: no círculo do cartão da loja;
   - capa: como fica no celular e no computador;
   - banner: dentro do banner do carrossel da página inicial.
4. Dois botões: **Usar assim** (envia) e **Ajustar** (abre a janela de enquadramento do PR 105 já posicionada na sugestão). Fechar não envia nada.

## Regras

- Nunca corta letras da logo nem a parte importante: se não couber recortando, diminui a imagem e completa o espaço em volta.
- Completar o fundo: com a cor sólida do fundo da imagem quando ela tem fundo liso (logo típica); com a própria foto desfocada quando é foto.
- Se a IA falhar, estiver desligada, sem limite ou demorar mais de 12 s: usa a versão "diminuir e completar" (nunca corta nada), com a cor das bordas medida no navegador. O lojista nem percebe erro; só não tem a sugestão inteligente.
- GIF continua sem recorte nem IA (para não perder a animação).

## Abordagens consideradas

1. **IA (Claude) diz onde está o importante e qual é o fundo; o app faz as contas** — escolhida. Acerta logo com texto, banner com frase e produto. Custo baixo por imagem, alguns segundos de espera.
2. Só no navegador, sem IA (procura a região com mais detalhe e a cor das bordas) — instantâneo e de graça, mas não entende a imagem: corta letras, centraliza no lugar errado. Fica como plano B quando a IA não responde.
3. Os dois juntos (prévia instantânea e refinamento da IA) — mais complexo para ganho pequeno.

## Como funciona (decisões de construção, minhas)

- **Navegador:** reduz a imagem a no máximo 1024 px (JPEG) só para a IA ver; o original fica na memória para o recorte final em boa qualidade.
- **Rota nova `POST /api/image-frame`** (lojista logado): recebe o tipo (logo/capa/banner) e a imagem reduzida; chama o Claude com uma ferramenta de resposta estrita que devolve:
  - a caixa da parte importante (frações 0–1 da imagem);
  - se a imagem tem texto que não pode ser cortado;
  - o tipo de fundo (liso ou foto) e a cor do fundo (hex).
  Os valores são conferidos e limitados no servidor (caixa dentro da imagem, cor válida). Texto da imagem é tratado como dado, nunca como instrução.
- **Modelo:** o mesmo dos outros agentes do app (`claude-opus-5-5`), esforço baixo, uma única chamada, sem ferramentas externas.
- **As contas ficam em `src/lib/image-crop.ts`** (puras, testadas): da caixa importante sai o estado do enquadramento. O enquadramento passa a aceitar zoom menor que "cobrir" (até "caber inteira"), com preenchimento do fundo; é assim que "diminuir e completar" vira o mesmo enquadramento que a janela de ajuste usa.
- **Janela de ajuste (PR 105):** passa a aceitar esse zoom menor e desenha o preenchimento (cor ou foto desfocada), para "Ajustar" continuar exatamente do ponto sugerido.
- **Limites (sem migração, com o limitador que o app já tem):** por loja, 30 por hora; no total, 300 por dia (variável `IMAGE_FRAME_DAILY_LIMIT`). Acima disso, cai no plano B.
- **Liga/desliga:** funciona quando `ANTHROPIC_API_KEY` existe (já existe em produção, usada pela verificação de lojas). `IMAGE_FRAME_AI=0` desliga só esta parte.
- **O servidor de envio de imagens não muda.**

## Fora do escopo

- Foto de produto (continua como está).
- Gerar ou editar a imagem com IA (trocar fundo, remover objeto, escrever texto).
- Refazer imagens já enviadas.

## Privacidade e custo

- A imagem reduzida vai para a Anthropic só para análise; são imagens que a loja vai publicar.
- Custo estimado: alguns centavos por imagem; com o teto diário, no máximo algumas dezenas de reais por mês.

## Pronto quando

- Testes das contas: caixa importante → enquadramento que a contém; logo larga → diminui e completa; resposta inválida da IA → plano B.
- Testes da rota: sem login recusa; limite recusa; resposta da IA validada; falha da IA devolve "sem sugestão".
- Navegador (iPhone 13, local, com a IA simulada): prévia aparece, "Usar assim" envia no tamanho certo, "Ajustar" abre na posição sugerida, falha cai no plano B.
