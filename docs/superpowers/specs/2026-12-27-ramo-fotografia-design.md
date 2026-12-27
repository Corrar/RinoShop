# Ramo "Fotografia e vídeo"

## Por quê
Quem se cadastrava como "Fotografia" caía na categoria Serviços e no ramo Instalação e manutenção: o app sugeria ar-condicionado
e chuveiro. Fotógrafo cobra por pacote de fotos, por hora ou sob orçamento, e vende pelo trabalho pronto.

## O que muda
**Ramo novo** `photo` em `lib/service-kinds.ts`. `Store.serviceKind` é texto: não há migração.

**Escolhido sozinho.**
- `saysPhoto(texto)` lê o que a loja escreveu. A profissão ou o estúdio bastam (fotógrafo, foto estúdio, videomaker). O que outro negócio
  também cita (fotografia, filmagem, "foto e vídeo", "fotos de casamento", ensaio gestante) só conta se o texto não falar de outra coisa:
  gráfica, revelação, buffet, câmeras de segurança, roupas, maquiagem, quadros. Na dúvida, não.
- O nome da loja fala mais alto que a frase: "Ana Fotografia" com "roupas inclusas" é foto; "Gráfica Central" com "fotografia" não é.
- `isPhotoNiche(pesquisa)` aceita também "foto", "vídeo", "newborn", "drone" e "tirar fotos", que no nome de uma loja não bastariam. A tela
  manda só uma dica (`serviceKind=photo`). Com Serviços já marcado, `photoTyping` liga e desliga a dica conforme a pesquisa.
- `guessServiceKind` decide no servidor. A dica e o texto só valem onde a categoria daria Instalação ou Outros: beleza, saúde, pet e
  automotivo já dizem o ramo. Gráfica e cópia no nome vencem a dica. Loja de produto continua com a lista dela.
- A frase do passo 3 também conta, mas só na loja recém-criada em que ninguém mexeu ainda.
- Ramo gravado nunca é trocado. A loja muda quando quiser em Minha loja.

**Lista pronta** (preços de exemplo, a tela pede para conferir). Já vêm marcados ensaio, aniversário e casamento.

| Jeito | Itens |
|---|---|
| Por quantidade (10, 20 e 40 fotos) | ensaio, fotos de produto |
| A partir de | aniversário infantil, gestante, newborn |
| Preço fixo | foto para documento |
| Por hora | cobertura de evento |
| Sob orçamento | casamento, vídeo |

A sugestão de serviço ganhou três campos opcionais, `packs`, `unit` e `questions`; os outros ramos não usam.

**Perguntas**: ocasião e data, quantas pessoas, cidade e local. A data entra porque a sacola só deixa escolher os próximos 14 dias, e
casamento se marca com meses (o formulário solto "Pedir orçamento" tem o campo livre "Para quando?"). Casamento pergunta "Qual é a data do
casamento?"; aniversário e cobertura por hora também perguntam a data e o lugar.
**Onde vai ser**: na sacola e na mensagem, "No estúdio ou local combinado" e "Na sua casa ou evento".
**Opções**: quantidade de fotos, local (estúdio ou externo), extras (álbum, fotos impressas, vídeo curto).
**Como você cobra?**: começa por quantidade. O que muda o preço é o "tipo": "pacote" confundiria com a própria quantidade de fotos.
O jeito "Por kg ou medida" se chama "Por hora ou diária" só aqui. Item por quantidade não oferece a opção "Quantidade de fotos" de novo.
**Telas**: a loja vazia começa pelos trabalhos; exemplos, planilha, formulário de trabalho e desenhos falam de foto (na loja deste ramo, todo item sem foto mostra câmera ou filmadora). Para o cliente, a
escolha pergunta "Quantas fotos?".

## Fora do escopo
- Sinal para reservar a data: mexe em pagamento e cancelamento, merece desenho próprio.
- Trocar o ramo das lojas de fotografia que já existem: não dá para saber quem escolheu. Elas trocam em Minha loja.
- Sacola só com orçamento, em qualquer ramo: hoje exige rua e bairro em "Na sua casa ou evento" e um dia da agenda quando ela está ligada.
- Painel, comanda e topo da loja ainda dizem "No local" para todo serviço.
