# Impressora automática

O pedido chega no painel e sai impresso sozinho, em rolo ou etiqueta, na medida que a loja escolher.
Tela: **Painel › Loja › Impressora** (o atendente tem a mesma em `/equipe/<loja>/impressora`).

## Como a loja liga

1. Ligar a impressora e colocar o papel.
2. No Android, em Configurações › Bluetooth, parear com ela (senha comum: 0000 ou 1234).
3. No Chrome, abrir Impressora e tocar em **Conectar impressora**. Procurar pela marca ou modelo e tocar nela.
4. Tocar em **Conectar** e escolher a impressora na lista que o navegador abre. Papel, comandos e corte já ficam certos.
5. Um teste pequeno sai sozinho e a tela pergunta **Como saiu?**. Saiu errado: tocar no que apareceu, e o app muda o ajuste e
   imprime de novo. Saiu certo: ligar a impressão automática ali mesmo.
6. Deixar o painel aberto e o aparelho na tomada. Com a tela apagada o Android para a página.

### Pelo cabo USB

- **Android**: adaptador OTG no celular e, nele, o cabo USB da impressora. O pedido sai sozinho. Para ficar ligado o dia todo, use
  um adaptador que também tenha entrada para o carregador: o comum deixa o celular sem carregar.
- **Windows**: tocar em **Instalar no Windows**, abrir o arquivo que baixou, confirmar **Executar** no aviso do Windows e, de volta
  ao painel, **Permitir** na pergunta do navegador. O teste sai e o resto é igual. Não precisa do driver da marca.
- **Windows, jeito manual** (se o Windows bloquear o arquivo): instalar o driver, deixar a impressora como padrão e conectar pela
  impressão do Windows. Cada pedido abriria a janela de impressão, por isso a automática não liga; para sair sem janela, o painel
  é aberto por um **atalho** (o teste mostra o texto para copiar), que usa `--kiosk-printing` do Chrome ou do Edge. O atalho tem um
  perfil separado do navegador: a loja entra na conta e conecta a impressora de novo lá dentro, só na primeira vez.

## Onde funciona

| Aparelho | Funciona? |
| --- | --- |
| Android, Chrome 138 ou mais novo | Sim, impressora Bluetooth comum (SPP) |
| Android com impressora só BLE | Sim, em "Ela não aparece na lista" |
| Android com impressora só de cabo USB | Sim, com adaptador OTG |
| Windows 10 ou 11 com Chrome ou Edge | Sim: cabo USB ou impressora já instalada, pelo Vitraa Impressora; ou porta serial |
| Mac e ChromeOS | Sim: porta serial ou cabo USB |
| iPhone e iPad | Não: o navegador do iPhone não conecta em impressora. O botão Imprimir abre a comanda pelo sistema |

A impressora precisa entender **ESC/POS** (cupom, quase todas as de 58 e 80 mm) ou **TSPL** (etiqueta).

## Lista de impressoras

O navegador não deixa o painel ver o que está ligado por perto: a tela "Escolha sua impressora" é um catálogo nosso, e a
lista dos aparelhos pareados é do próprio Chrome, depois do toque.

- `src/lib/printer/models-list.ts` tem os modelos; `models.ts`, a busca e a configuração que cada um aplica.
- **Compatível**: tem Bluetooth, porta serial (só computador) ou cabo USB (`link: "usb"`, ou `usb: true` nas de mesa que também têm
  serial; `waysFor` diz os caminhos em cada aparelho) e entende ESC/POS com imagem `GS v 0`,
  ou TSPL. Com `untested`, a ficha diz que serve, mas ninguém confirmou no papel: aparece "Ainda não testada".
- **Não compatível**: aparece apagada, com o motivo e "Fale com o dev" (WhatsApp do suporte, em Admin › Configurações), já com o
  nome da impressora na mensagem.
- Fora da lista: "Tentar conectar" continua disponível.
- Impressora de 180 pontos por polegada (TM-T88, SI-300) entra com margem de 8 mm: são 512 pontos de largura no papel de 80 mm.
- Etiqueta e impressora fora da lista: a tela pergunta o tamanho ou o papel antes de conectar, porque só a loja sabe.
- Cabo serial: a porta abre em 9600. Se a impressora usa outra velocidade, ela muda em Ajustes finos.
- O modelo fica no aparelho e o papel fica por loja. Quem cuida de duas lojas no mesmo aparelho vê, na segunda, o botão
  "Ajustar agora".
- Trocar de impressora espera o papel que está saindo. Pedido já montado para a antiga não vai para a nova: é montado de novo.
- Imagens: `public/impressoras/<id>.webp`, 384 × 384, fundo transparente, um desenho 3D nosso por modelo, sem marca. Foto de
  fabricante só com autorização. O desenho segue a ficha; cor e botões que ela não diz são genéricos.
- Para desenhar um modelo novo (Blender 4 e a fonte Inter instalados), descreva-o em `scripts/arte/impressoras/modelos.json` e
  rode `python3 kit.py modelos.json --so <id>` nessa pasta. A imagem sai em `saida/`.

Para incluir um modelo, confira na ficha do fabricante a ligação (Bluetooth SPP, BLE ou serial) e os comandos, acrescente a
linha e a imagem e rode `npx vitest run tests/unit/printer-models.test.ts`.

## Conexão inteligente

O navegador **não diz** qual é a impressora: no Bluetooth comum ele só conta que é uma porta serial, sem nome nem modelo.
Perguntar o modelo a ela pode sair como letras no papel de quem não conhece o comando. Por isso:

- **Quem confere o papel é a loja** (`printer-test.tsx`). O teste tem 13 mm e vai do mesmo jeito que o pedido, para um comando
  errado gastar pouco. `src/lib/printer/fix.ts` escolhe o próximo ajuste, um por vez e sem repetir: comando (ESC/POS ou TSPL),
  velocidade da porta (só com fio), largura, margem e resolução. "Não saiu nada" primeiro manda conferir papel e tampa.
  A tentativa fica só no teste: o ajuste novo só é gravado no **Saiu certo**. Pedido que chega no meio sai com o de antes, se
  a impressora já tinha sido conferida; se não, a impressão automática espera o teste acabar, em todas as abas.
  Nada resolveu: oferece o WhatsApp do suporte, com o modelo e o que foi tentado.
- **Estado da impressora** (`src/lib/printer/status.ts`): sem papel, tampa aberta, papel preso, em pausa e papel acabando. No teste o
  app pergunta uma vez; só quem respondeu direito passa a ser perguntada antes e depois de cada pedido (`talks`). Silêncio, ruído
  ou número fora do manual é "não sei", e "não sei" imprime. Com problema avisado, nada é enviado: o pedido espera, sai sozinho
  quando ela voltar, e a loja pode tocar em **Imprimir mesmo assim**. Vale para a porta serial e para o cabo USB; BLE ainda não pergunta.
- **Impresso só depois de sair do aparelho**: o pedido é dado por impresso quando o navegador confirma que entregou o fim dele
  (`flush`). Se cair antes, ou se o papel acabar no meio, a tela pergunta em vez de repetir.
- **Lista vazia**: no Android a lista é pedida pelo Bluetooth de impressora (SPP), e assim o próprio Chrome avisa quando o
  Bluetooth está desligado ou sem permissão. Fechou a lista sem escolher: a tela diz o que conferir.
- **USB** (`openUsb`): WebUSB, na interface de classe impressora (7). As mais baratas se apresentam com a classe do fabricante
  (255), e no Android a lista mostra as duas. Impressora sem número de série perde a permissão quando desliga ou sai do cabo:
  o navegador não deixa voltar sozinho, e o painel pede **Reconectar**. Precisa de `usb=(self)` no `Permissions-Policy`.
- **Vitraa Impressora** (`tools/windows`): programa que recebe o pedido do painel em `127.0.0.1` e manda para a impressora. O arquivo
  em `public/programas` é gerado por `node tools/windows/gerar.mjs` a partir do `cabecalho.cmd` e do `VitraaImpressora.cs`: o teste falha se
  ficar diferente. Para lançar uma versão nova, suba `Version` no `.cs` e `version` em `src/lib/printer/windows-app.ts` juntos. O
  `windows.yml` do GitHub instala, imprime byte a byte e desinstala num Windows x64 e num ARM. O ARM não traz o driver de
  texto: lá só vale o caminho direto pelo cabo ou o driver da marca. Só os comandos da comanda passam, e só do site do Vitraa. Um
  pedido que perdeu a resposta não se repete sozinho. Impressora parada no meio de uma imagem recebe o resto dela em branco antes
  do próximo pedido. Com a automática ligada, abrir os pedidos ao ligar o computador já vem ligado, até a loja mexer.
- **Janela escondida** (`src/lib/steady.ts`): o navegador atrasa os relógios de janela coberta para até um minuto. A busca de pedidos e
  a impressão usam o relógio de um worker, que não atrasa.
- **Impressão do Windows** (`system-print.ts`): o pedido vai em imagem num quadro escondido, cortado no branco entre as linhas para
  a folha do driver não partir uma letra. O navegador não conta se saiu: vale como impresso quando o Windows recebe.
- **BLE**: usa o canal de impressão conhecido. Muitas têm outro que aceita os dados e não imprime nada.

## O que é configurável

- Rolo (58, 80 ou outra largura) ou etiqueta (40×30 até 100×150, ou outra medida de 30 a 112 mm por 15 a 200 mm);
- vias e quantidade: pedido completo, cozinha (sem preço), entregador e uma etiqueta por item (pedido com mais de 30
  unidades sai com uma etiqueta por produto, com a quantidade);
- o que aparece no pedido completo (logo, nome, CNPJ, data, preços, pagamento, telefone, endereço), tamanho da letra e
  recado no fim;
- imprimir quando chega ou só quando a loja aceita;
- ajustes finos: comandos, margem, espaço entre etiquetas, 203/300 dpi, guilhotina.

Na etiqueta, a letra cresce quando sobra espaço e diminui quando falta. Se ainda não couber, o pedido
continua na próxima etiqueta: a primeira diz "Continua" e "parte 1/2", as outras repetem o número do pedido (e CANCELADO, se
for o caso). Item que passa de uma etiqueta para a outra repete o nome com "(cont.)". Item, sabor e observação nunca são cortados.

## O que sai em cada via

- **Pedido completo**: logo em preto e branco, nome da loja e CNPJ; ENTREGA ou RETIRADA e o número numa faixa preta;
  itens por seção do cardápio, com o preço de cada adicional na linha dele; quantidade de itens, contas e TOTAL; a
  situação do pagamento; cliente e quantos pedidos ele já fez; endereço e previsão.
- **Cozinha**: número, hora e itens em letra grande. Sem preço, telefone nem endereço.
- **Entregador**: endereço grande, telefone e quanto receber.
- **Etiqueta por item**: número, item, escolhas e observação.

A observação do cliente sai em faixa preta em toda via que tem os itens. A faixa do pagamento diz o que fazer: COBRAR NA
ENTREGA (ou NA RETIRADA) com o valor, JÁ PAGO no Pix confirmado, PIX A CONFERIR no que a loja ainda não confirmou e VALOR A
CONFIRMAR quando falta combinar frete ou preço (aí não sai TOTAL). Item por kg que ainda não foi pesado sai com VALOR
APROXIMADO; depois de pesar, a comanda reimpressa traz o total certo. Pedido concluído sai com PEDIDO CONCLUÍDO, sem mandar cobrar
de novo. Pedido cancelado sai com CANCELADO em todas as vias e não tem nada a cobrar.

Emoji sai em traço preto: o que é cor cheia na tela viraria uma mancha no papel.

O CNPJ só sai com 14 dígitos: quem se cadastrou com CPF não tem documento impresso, e o CPF nem chega ao navegador
(`src/lib/printer/store.ts`). A previsão é a hora do aceite mais o prazo que a loja informou; sem prazo, a linha não sai.

Na etiqueta pequena, logo, CNPJ, data e rodapé são os primeiros a sair.

## Como funciona por dentro

- As escolhas ficam **no aparelho** (`localStorage`, por loja): cada tablet tem a sua impressora. Não há tabela no banco.
- `src/lib/printer/ticket.ts` (o que sai em cada via) → `layout.ts` (encaixe no papel) → `encode.ts` (comandos). Vai como
  imagem, para acento sair igual em qualquer marca e a prévia ser igual ao papel.
- A comanda do botão Imprimir sem impressora conectada (`order-ticket.tsx`, pela janela do sistema, também em A4) usa as
  mesmas linhas do `ticket.ts` e respeita o que a loja escolheu mostrar neste aparelho: texto novo entra num lugar só.
- No ESC/POS, espaço em branco vai como avanço de papel, não como imagem: menos bytes pelo Bluetooth.
- Letra: Iosevka (licença OFL, em `src/assets/fonts`), só com os caracteres do português e servida pelo próprio site.
- Logo: `src/lib/printer/logo.ts` tira o fundo, escurece a figura e transforma o meio-tom em pontos. Fundo escuro com
  letra clara sai invertido. O navegador busca a imagem pelo `/_next/image`, espera no máximo 4 segundos e guarda pronta;
  se ela falhar, o pedido sai sem logo e só tenta de novo depois de um minuto.
- `src/components/painel/printer/auto-print.tsx` decide o que falta imprimir (a regra está em `src/lib/printer/auto.ts`):
  só pedidos que chegaram depois de ligar e que ainda não saíram neste aparelho. Pedido que ainda espera resposta sai
  sempre, mesmo que tenha chegado com a loja fechada. Pedido já aceito só fica velho 12 horas depois da hora combinada:
  o horário marcado, o prazo da encomenda ou, sem nada disso, a hora do aceite.
- O pedido é marcado como "pela metade" logo antes do primeiro byte e só vira impresso quando a impressora recebeu tudo.
  Parou no meio (acabou o papel, a página recarregou ou fechou), não repete sozinho: o aviso pergunta se já saiu ou se
  imprime de novo.
- Tocar num aviso de pedido recarrega o painel. Com papel saindo isso cortaria a impressão, então a própria página abre o
  pedido (`public/sw.js` pergunta, `src/components/painel/printer/open-here.ts` responde).
- Dois aparelhos com a automática ligada imprimem os dois (balcão e cozinha, por exemplo). Duas abas no mesmo aparelho, não.

## Se der problema

| Sintoma | O que fazer |
| --- | --- |
| O Android não deu permissão | Tentar de novo e tocar em **Permitir** na pergunta que aparece |
| "Ainda não achei o programa" (Windows) | Abrir **Vitraa Impressora** no menu Iniciar, ou instalar de novo: a escolha continua guardada |
| "O navegador não deixou" (Windows) | Liberar no ícone ao lado do endereço, como a tela mostra |
| Janela azul "O Windows protegeu o computador" | O Windows barrou o programa, que ainda não é assinado. Fechar e usar o jeito manual. Não peça para a loja desligar proteção |
| "Tem pedido parado na impressora" (Windows) | Está na fila do Windows e sai quando ela voltar. Conferir se está ligada, papel e tampa |
| Duas impressoras iguais, e uma diz que não apareceu | O programa não troca uma pela outra. Se mudou o cabo de entrada, **Trocar** e escolher de novo |
| Tirar o programa do Windows | Configurações › Aplicativos instalados › Vitraa Impressora › Desinstalar |
| Abre uma janela a cada pedido (Windows) | **Trocar** › **Instalar no Windows**, ou abrir o painel pelo atalho e refazer o teste lá dentro |
| Pelo atalho, sai na impressora errada | No Windows, deixar a de cupom como padrão e desligar "Permitir que o Windows gerencie minha impressora padrão" |
| Cabo USB no Android e a lista vazia | O adaptador precisa ser OTG; conferir se a impressora está ligada |
| "Outro programa ou outra aba está usando a impressora" | Fechar a outra aba, tirar o cabo e ligar de novo |
| Símbolos, cortado, pequeno, em branco ou nada | **Imprimir teste** e tocar no que apareceu: o app ajusta e imprime de novo |
| Etiqueta sai deslocada | Conferir a medida e o espaço entre etiquetas |
| "Acabou o papel" ou "A tampa está aberta" sem ser verdade | **Imprimir mesmo assim** |
| "Pode ter saído pela metade" | Conferir o papel e escolher **Já saiu** ou **Imprimir de novo** |
| "Presa na impressão anterior" | Conferir o papel; se não voltar, desligar e ligar a impressora |
| "A impressora não respondeu" | Ligar a impressora, conferir o papel e a distância. O pedido sai quando ela voltar |

Ainda **não testado em impressora de verdade**: os testes leem de volta os comandos enviados.
