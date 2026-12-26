# Impressora automática

O pedido chega no painel e sai impresso sozinho, em rolo ou etiqueta, na medida que a loja escolher.
Tela: **Painel › Loja › Impressora** (o atendente tem a mesma em `/equipe/<loja>/impressora`).

## Como a loja liga

1. Ligar a impressora e colocar o papel.
2. No Android, em Configurações › Bluetooth, parear com ela (senha comum: 0000 ou 1234).
3. No Chrome, abrir Impressora, tocar em **Conectar** e escolher a impressora.
4. **Imprimir teste**. Saiu certo: ligar **Imprimir sozinho**.
5. Deixar o painel aberto e o aparelho na tomada. Com a tela apagada o Android para a página.

## Onde funciona

| Aparelho | Funciona? |
| --- | --- |
| Android, Chrome 138 ou mais novo | Sim, impressora Bluetooth comum (SPP) |
| Android com impressora só BLE | Sim, em "Ela não aparece na lista" |
| Computador com Chrome ou Edge | Sim, se a impressora aparecer como porta serial |
| iPhone e iPad | Não: o navegador do iPhone não conecta em impressora. O botão Imprimir abre a comanda pelo sistema |

A impressora precisa entender **ESC/POS** (cupom, quase todas as de 58 e 80 mm) ou **TSPL** (etiqueta).

## O que é configurável

- Rolo (58, 80 ou outra largura) ou etiqueta (40×30 até 100×150, ou outra medida de 30 a 112 mm por 15 a 200 mm);
- vias e quantidade: pedido completo, cozinha (sem preço), entregador e uma etiqueta por item (pedido com mais de 30
  unidades sai com uma etiqueta por produto, com a quantidade);
- o que aparece no pedido completo, tamanho da letra e recado no fim;
- imprimir quando chega ou só quando a loja aceita;
- ajustes finos: comandos, margem, espaço entre etiquetas, 203/300 dpi, guilhotina.

Na etiqueta, a letra cresce quando sobra espaço e diminui quando falta. Se ainda não couber, o pedido
continua na próxima etiqueta, numerada. Item, sabor e observação nunca são cortados.

## Como funciona por dentro

- As escolhas ficam **no aparelho** (`localStorage`, por loja): cada tablet tem a sua impressora. Não há tabela no banco.
- `src/lib/printer/ticket.ts` (o que sai em cada via) → `layout.ts` (encaixe no papel) → `encode.ts` (comandos). Vai como
  imagem, para acento sair igual em qualquer marca e a prévia ser igual ao papel.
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
| Letras e símbolos sem sentido | Trocar o tipo de impressora (ESC/POS ou TSPL) nos ajustes finos |
| Etiqueta sai deslocada | Conferir a medida e o espaço entre etiquetas |
| Texto pequeno, ocupando só parte do papel | Trocar a resolução para 300 dpi |
| "Pode ter saído pela metade" | Conferir o papel e escolher **Já saiu** ou **Imprimir de novo** |
| "A impressora não respondeu" | Ligar a impressora, conferir o papel e a distância. O pedido sai quando ela voltar |

Ainda **não testado em impressora de verdade**: os testes leem de volta os comandos enviados.
