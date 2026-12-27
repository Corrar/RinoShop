# Impressora no Windows sem driver nem configuração

## Por quê
No Windows a loja precisava achar e instalar o driver da impressora, mudar a impressora padrão e criar um atalho. É o ponto
em que se desiste. Meta: um botão no painel, um arquivo para abrir, e os pedidos passam a sair sozinhos.

## O que a loja faz
1. **Instalar no Windows**, no painel. Um arquivo baixa.
2. Abre o arquivo e confirma o aviso do Windows (**Executar**).
3. O navegador pergunta uma vez se o Vitraa pode falar com programas do computador: **Permitir**.
4. O teste sai no papel.

## Caminhos
| Caminho | Troca | Decisão |
| --- | --- | --- |
| Embutir o driver do fabricante | Sem licença para distribuir, sem assinatura, pede para escolher modelo e porta | Não |
| Programa que busca os pedidos no servidor | Imprime com o painel fechado, mas exige fila com dados de cliente, chave por computador e consultas o dia todo | Fica para depois |
| **Programa local que recebe do painel** | O painel precisa ficar aberto; aproveita a comanda e as regras que já existem | **Sim** |
| Atalho com `--kiosk-printing` | Continua como reserva para quem não puder instalar | Reserva |

## Como funciona
- `public/programas/Vitraa-Impressora.cmd` é ao mesmo tempo um `.cmd` e um código C# 5 legível. O `csc.exe` do .NET Framework, que já
  vem no Windows, monta o programa na pasta da pessoa. Sem administrador, sem PowerShell, sem segundo download.
- O programa fica perto do relógio, abre com o Windows (e abre o painel junto, se a loja quiser) e tem Desinstalar.
- Escuta só em `127.0.0.1`, nas portas 28371 a 28373. Toda chamada precisa vir de `https://vitraa.com.br` (Origin e Host exatos).
- Só aceita os comandos que `encode.ts` produz. Gaveta, configuração da impressora e o resto são recusados.
- Acha a impressora pela classe USB do Windows. Existe fila para a porta dela? Vai pela fila, em modo RAW. Não existe? Escreve
  direto. O Windows recusou? Oferece criar a fila "Generic / Text Only", com uma autorização de administrador.
- Impressora de escritório é reconhecida e nunca escolhida sozinha.
- Cada envio tem um número: repetir o mesmo não imprime duas vezes. Parou no meio, o painel pergunta, como hoje.

## Fora do escopo
Imprimir com o painel fechado; impressora de rede; impressora USB que não se apresenta como impressora; atualização automática.

## O que só um computador de verdade confirma
Avisos do Windows e do antivírus, acesso direto ao cabo sem administrador, papel e corte.
