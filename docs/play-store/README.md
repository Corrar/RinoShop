# Ficha do Vitraa na Google Play

Tudo para preencher a ficha da loja no Play Console. As imagens estão nesta pasta.
O passo a passo para gerar e enviar o app está em `docs/PUBLICAR-LOJAS.md` (seção 4).

## Textos

**Nome do app** (até 30 caracteres)

> Vitraa: comércio da Região

**Descrição curta** (até 80 caracteres)

> Peça no comércio de Rinópolis, Piacatu, Parapuã, Martinópolis, Salmourão e Três Lagoas.

**Descrição completa** (até 4.000 caracteres)

> O Vitraa reúne o comércio de Rinópolis, Piacatu, Parapuã, Martinópolis, Salmourão e Três Lagoas num app só. Encontre lojas, restaurantes, docerias, farmácias e prestadores de serviço da sua cidade, veja o que está aberto agora e faça o pedido direto com a loja.
>
> O QUE VOCÊ FAZ NO VITRAA
> • Peça com entrega ou retirada, com a taxa e o prazo de cada loja à vista.
> • Encomende bolos, salgados e outros itens feitos sob encomenda, escolhendo o dia.
> • Agende serviços (como manicure, mecânico ou lavagem) com dia e período preferidos.
> • Acompanhe o pedido em tempo real e receba um aviso quando ele mudar de etapa.
> • Use cupons de desconto das lojas da cidade e junte selos no cartão fidelidade.
> • Fale com a loja pelo WhatsApp, ligue ou abra o caminho no mapa com um toque.
> • Salve suas lojas favoritas e veja o Top 10 do que a cidade mais pede.
>
> PARA QUEM TEM LOJA
> Cadastre sua loja de graça e monte o cardápio em minutos: dá até para tirar foto do cardápio impresso e o Vitraa preenche os produtos para você. Receba os pedidos com aviso no celular, organize o quadro de pedidos e acompanhe quantas pessoas visitaram sua loja.
>
> FEITO PARA A NOSSA REGIÃO
> O Vitraa nasceu em Rinópolis/SP para fortalecer o comércio local. O pagamento é combinado direto com a loja (PIX, cartão na entrega ou dinheiro), sem intermediários.
>
> Dúvidas ou sugestões: atendimento@vitraa.com.br

**Categoria:** Compras. **Tags sugeridas:** Compras, Entrega de comida, Marketplace local.

**E-mail de contato:** atendimento@vitraa.com.br · **Site:** https://vitraa.com.br ·
**Política de privacidade:** https://vitraa.com.br/privacidade ·
**Excluir conta:** https://vitraa.com.br/excluir-conta

## Imagens

| Onde no Play Console | Arquivo |
|---|---|
| Ícone do app (512 x 512) | `icone-512.png` |
| Gráfico de recursos (1024 x 500) | `feature-graphic-1024x500.png` |
| Capturas de tela do telefone (2 a 8; 1080 x 1920) | `celular-1.jpg` a `celular-6.jpg` |

As capturas 2 a 6 usam as lojas de demonstração do ambiente de testes, porque a
produção ainda tem poucas lojas com cardápio. Quando houver lojas reais com fotos,
vale trocar por capturas do site no ar.

## Questionários do Play Console

- **Anúncios:** responda **Sim**. Os "Destaques" são lugares pagos pelas lojas
  na página inicial, na categoria e na busca, e a Play conta como anúncio também o
  espaço promocional vendido pelo próprio app, não só redes de anúncios. Marcar
  "sim" só mostra o selo "Contém anúncios" na ficha. Confira o texto atual da
  ajuda da Play nessa tela antes de enviar.
- **Acesso ao app:** a Play quer acesso a todas as áreas com login. Crie **duas
  contas de teste** e informe e-mail e senha de cada uma no campo de instruções:
  - uma de **cliente**;
  - uma de **lojista**, com uma loja de teste aprovada, para o revisor ver o
    painel (é onde fica o comportamento de pagamentos).

  Nunca use a conta de administrador nem a sua conta pessoal. Depois da
  aprovação, deixe essas contas ativas: a Play revisa de novo a cada atualização.
- **Classificação do conteúdo:** categoria "Utilitários, produtividade,
  comunicação ou outros" → sem violência, sem conteúdo sexual, sem jogos de azar.
  Marque que há **interação entre usuários** (avaliações de lojas) e **compra de
  bens físicos**.
- **Público-alvo:** 18 anos ou mais (pedidos e pagamentos). Não é voltado a
  crianças.
- **App de notícias / governo / saúde / financeiro:** não.
- **Segurança dos dados:** use a tabela do fim de `docs/PUBLICAR-LOJAS.md`
  (Local exato, Atividade no app, Histórico de pesquisa, IDs do dispositivo,
  Diagnóstico etc.). No campo **URL para excluir a conta**, informe
  `https://vitraa.com.br/excluir-conta` (página pública, sem login). O revisor
  também confere a exclusão dentro do app: com a conta de cliente em
  Perfil › Segurança › Excluir conta, e com a de lojista também em
  Minha conta › Excluir conta e loja (a loja de teste fecha junto, então use
  uma conta de lojista criada só para isso, não apague a do revisor).
- **Dados guardados depois da exclusão:** a Play deixa guardar dados por segurança
  e prevenção de fraude, desde que a pessoa seja avisada. O Vitraa guarda por
  12 meses um código embaralhado do WhatsApp, e-mail e CPF/CNPJ, que não mostra os
  dados. Já está escrito em `/excluir-conta`, em `/privacidade` e na tela de
  excluir. No formulário, em **E-mail** e **Telefone**, marque também a finalidade
  **Prevenção de fraude, segurança e conformidade**. Se o formulário já foi
  enviado sem isso, edite e envie de novo.
- **Exclusão de conta pedida por e-mail:** responda em até 15 dias e exclua em
  Admin › Usuários › Excluir conta (lojista: fecha a loja e cancela pedidos
  abertos, avisando o cliente). Na resposta, diga o que fica e mande o link
  `https://vitraa.com.br/excluir-conta#fica`.
- **Pagamentos:** pedidos são de bens físicos e serviços presenciais, pagos fora
  do app, o que a Play permite. O plano e os destaques do lojista (serviços
  digitais) **não são vendidos dentro do app Android**: pelo app não há preço,
  valor a pagar nem botão de contratar; o lojista só vê o plano atual e o uso
  (ver "Modo app Android" em `docs/PUBLICAR-LOJAS.md`).

## Depois de publicar

Quando a ficha estiver no ar (ou no teste fechado, para os testadores), cadastre na
Vercel `NEXT_PUBLIC_PLAY_STORE_URL` =
`https://play.google.com/store/apps/details?id=br.com.vitraa.app` e faça um novo
deploy. A página `/baixar` passa a mostrar "Baixar na Google Play" e a resposta do
"Preciso da Play Store?" muda. Sem a variável, a página continua só com a
instalação pelo navegador.

## Países

Em **Alcance e dispositivos → Países/regiões**, marque **somente Brasil**. O
Vitraa só atende Rinópolis, Piacatu, Parapuã, Martinópolis, Salmourão e Três Lagoas, e assim o app fica fora da União Europeia e
do Reino Unido, onde a Play exige mais dados públicos de quem publica. A sua
declaração de "não comerciante" continua coerente com isso.
