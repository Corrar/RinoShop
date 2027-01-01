# Painel por nicho e importar pelo link

Complementa `2026-12-30-painel-por-profissao-design.md`. Duas frentes, uma entrega.

## Por que

- Quase nenhuma loja diz a profissão, e a maioria trabalha com agenda por período. Elas caem no Início genérico ("Novos, Confirmados, Prontos"), mesmo quando o nome já diz "barbearia".
- Lista de clientes, última vinda e retorno só existem para quem usa fichas de pacientes.
- A cozinha não tem bloco próprio, e o aviso de notificações bloqueadas ocupa a primeira tela.
- Quem já tem cardápio digital ou site redigita tudo.

## Frente 1: painel por nicho

1. **Agenda do dia por período.** Profissão que vive de agenda, reconhecida pelo nome ou gravada, mostra "Hoje" com Manhã, Tarde e Noite, também sem hora marcada. Serviço aceito para hoje aparece até ser concluído, mesmo com o período passado. Números próprios: sem "Prontos" em serviço.
2. **Clientes.** Área `/painel/clientes` para toda loja de serviço fora das fichas de pacientes, e para encomenda (confeitaria). A lista nasce sozinha dos pedidos (nome e telefone), sem cadastro. Cada cliente: WhatsApp, o que já fez, última vinda, quando volta, e uma ficha curta da profissão.
   - Campos por profissão, todos opcionais, no máximo quatro e mais "Observação". Barbeiro: corte, máquina, barba. Cabelo: cor ou fórmula, química, alergia. Unhas: formato, cor, alergia. Cílios e sobrancelhas: modelo, henna ou cor, alergia. Pet: nome, raça, porte, cuidado. Carro: veículo, placa, km. Personal: objetivo, limitação. Foto e festa: data, local. Confeitaria: datas, preferências, alergia. Casa: endereço do serviço, equipamento. Outros: só a observação.
   - Saúde e advocacia: lista, vindas e retorno, sem campo nenhum de ficha. O que se escreve ali tem regra de conselho e fica para a fase de cada profissão.
   - A ficha é gravada cifrada, como a de pacientes (`StoreClient.data`), marcada `light`. Só a conta dona abre. Nada vai para IA, aviso, e-mail, endereço da página ou registro de erro.
   - O cliente que apaga a conta leva junto a ficha curta ligada aos pedidos dele. Não há dever de guarda aqui.
   - Textos de termos e privacidade acompanham, com versão nova.
3. **Cozinha.** Bloco "O que tem hoje": o que está esgotado primeiro, depois os mais pedidos, cada um com a chave de esgotado a um toque.
4. **Atalhos, primeiros passos e conselho do dia vazio** com a palavra da profissão.
5. **Aviso de notificações compacto:** uma linha e um botão; o passo a passo abre no toque.
6. **Profissão em um toque:** sem profissão gravada e com uma reconhecida, "Você trabalha com barbearia?" Sim grava; Não esconde e deixa escolher.

Fora desta entrega: ficha clínica de outras profissões, prontuário, fotos na ficha, envio em massa.

## Frente 2: importar pelo link

A pessoa cola o link do cardápio digital, catálogo ou site. O app abre a página, separa o que achou e mostra para conferir. Nada entra na loja sem o toque dela.

1. **Abrir com segurança** (`lib/link-read/fetch.ts`). Só http e https, portas 80 e 443, sem usuário e senha no endereço. O nome é resolvido uma vez, o endereço é conferido e a conexão usa exatamente ele. Recusa rede interna, local, reservada e de metadados, em IPv4, IPv6 e IPv4 dentro de IPv6. Cada redirecionamento passa pela mesma conferência, no máximo 4. Tamanho e tempo limitados durante a leitura. Sem cookies. Identificação genérica. Site que recusa é respeitado: nada de contornar bloqueio.
2. **Separar** (`lib/link-read/extract.ts`, puro). Dados estruturados (JSON-LD), dados da própria página, texto visível na ordem, fotos numeradas perto do item, PDF e links de cardápio do mesmo site (até 4 páginas).
3. **Ler.** O texto entra no leitor que já existe (foto e PDF) como mais um tipo de arquivo, com as mesmas cotas, a mesma conferência, a mesma tela e a mesma gravação. Texto de página é dado, nunca instrução.
4. **Fotos.** O item pode trazer a foto da página. Depois de gravar, elas são baixadas pela mesma porta segura, regravadas e guardadas por nós, em partes, só em item sem foto.
5. **Trabalhos.** Em serviço, a mesma tela oferece "Fotos dos meus trabalhos": mostra as fotos da página, a pessoa marca as que são dela e dá um título.
6. **Quando a página não mostra nada** (muitos cardápios só montam a lista no aparelho de quem abre): a tela diz isso e oferece na hora os dois outros caminhos, mandar prints ou colar o texto.
7. A pessoa confirma que o conteúdo é dela antes de ler.

Fora desta entrega: navegador no servidor, serviços internos de outras plataformas, sincronizar depois.
