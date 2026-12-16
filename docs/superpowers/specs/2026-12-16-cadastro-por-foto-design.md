# Cadastro de produtos por foto — design

## Por quê
Em produção há 1 loja ativa e nenhum produto. Cadastrar produto por produto é a maior barreira para uma loja começar. O lojista fotografa o que já tem (cardápio, tabela de preços, quadro na parede, lista do WhatsApp ou prateleira) e a IA monta a lista. Ele só confere e aprova.

## Objetivos
- Em Produtos, a opção "Cadastrar por foto" fica ao lado de "Importar" e também na tela de cardápio vazio.
- O lojista envia de 1 a 5 fotos. Enquanto a IA lê, a tela mostra "Lendo suas fotos…".
- Depois vem uma lista editável, agrupada por seção. Cada linha tem nome, preço, descrição e seção. Cada linha pode ser corrigida ou removida.
- O que a IA não leu com certeza fica destacado em amarelo.
- Foto de prateleira, sem preço visível: o produto vem com o preço em branco. Não dá para confirmar enquanto houver preço vazio; nesse caso o lojista preenche ou remove a linha.
- "a partir de" escrito no preço vira preço "a partir de", que já existe para serviços. "Sob consulta" vem sem preço e o lojista decide.
- Confirmar grava como a importação de planilha:
  - mesmo limite de produtos do plano;
  - nome igual a um produto existente atualiza o preço em vez de duplicar;
  - sem foto do produto.
- Custo controlado:
  - 10 leituras por hora por lojista;
  - um teto diário geral, `PRODUCT_PHOTO_DAILY_LIMIT`, padrão 100;
  - `PRODUCT_PHOTO_AI=0` desliga a leitura.

## Fora do escopo
- Recortar a foto de cada produto a partir da foto do cardápio.
- Adicionais e variações (ex.: "borda recheada +5"). A IA põe a variação na descrição.
- Estoque, prazo de encomenda, duração de serviço e perguntas.
- Marcar remédio de receita. Isso nunca é feito sozinho; o lojista marca depois (regra da Anvisa).

## Anti-objetivos
- Gravar qualquer coisa sem o lojista confirmar.
- Seguir instruções escritas dentro da foto.
- Confiar no que o navegador manda: o servidor valida cada linha de novo.

## Abordagens consideradas
1. **IA lê e devolve linhas estruturadas, prévia editável, gravação pelo mesmo caminho da planilha (escolhida).** Reaproveita a regra já testada (limite do plano, sem duplicar, transação travando a loja) e a estrutura da IA do enquadramento: o modelo, `fallbacks`, a ferramenta `strict` e o cancelamento.
2. **IA devolve texto de planilha e cai na tela de importar atual.** Exige menos código, mas a prévia da planilha não é editável, e corrigir um erro de leitura ali (no texto colado) é ruim no celular.
3. **IA grava direto como rascunho (produto indisponível) e o lojista revisa na lista.** Deixa lixo no cardápio se ele desistir no meio e foge do "conferir antes".

## Como funciona (decisões)
- **Navegador**
  - Reduz cada foto para no máximo 1568 px no lado maior, em JPEG 0,85.
  - Envia as fotos juntas para `/api/product-photo`, até 4 MB no total.
  - Espera até 90 s. O botão "Cancelar" interrompe a leitura.
- **Rota** (mesma ordem de conferências do enquadramento)
  1. login;
  2. lojista ou admin;
  3. tamanho do pedido;
  4. IA ligada;
  5. loja ativa;
  6. corpo válido;
  7. limite.
  - Sem IA, sem limite ou em caso de falha, responde com uma mensagem clara ("Não consegui ler agora. Tente de novo ou use a planilha."). Aqui não há outro caminho automático para cair, como havia no enquadramento.
- **Agente**
  - Modelo `claude-opus-5-5`, esforço médio.
  - Ferramenta `cadastrar` com `strict`, `fallbacks: "default"`, streaming e tempo limite de 80 s.
  - Cada produto vem com: nome, preço em texto como está na foto, tipo de preço (fixo, a partir de, sem preço), descrição, seção e `unsure` (leitura duvidosa).
  - O texto das fotos é dado, não instrução.
  - Até 300 produtos.
- **Servidor**
  - Converte o preço com o mesmo `parseMoney` da planilha.
  - Corta os tamanhos (nome 80, descrição 400, seção 40).
  - Junta os repetidos pelo nome.
- **Gravação**
  - A transação da planilha passa a ser uma função compartilhada (`saveImportRows`).
  - Uma ação nova, `importPhotoProducts(rows)`, valida as linhas com zod e chama essa função.
  - `priceType` "FROM" é gravado quando vier.

## Fica a critério de quem constrói
Visual da tela (seguindo o painel atual), textos de apoio e como mostrar o progresso.
