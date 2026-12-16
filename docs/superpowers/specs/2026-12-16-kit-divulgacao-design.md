# Kit de divulgação — desenho

Data: 16/12/2026. Aprovado pelo Bruno ("Fazer kit de divulgação").

## Por quê

Em cidade pequena, o cliente chega ao app pelo balcão da loja e pelo status do WhatsApp do lojista. Hoje o
lojista não tem nada pronto para isso: precisa fazer a própria arte. O kit entrega as peças prontas e mostra
quantas visitas vieram delas.

## O que entra

1. **Página "Divulgar" no painel** (grupo "Crescer").
2. **Cartaz A4 com QR code** (PNG para imprimir): nome e logo da loja, chamada ("Peça pelo celular", ou
   "Agende pelo celular" em loja de serviço), QR code grande, três passos e o endereço curto da loja.
3. **Imagem para status e stories** (1080×1920): mesma chamada na cor da loja, com QR code e o endereço.
4. **Link da loja** com botão de copiar e "Compartilhar no WhatsApp" com um texto pronto.
5. **Medição:** o QR code e o link levam `?from=qr`. O painel mostra quantas visitas vieram do kit em 30 dias.

## Fora do escopo

- Editor de arte (cores, fotos, textos livres).
- Adesivos e outros formatos de gráfica.
- Indique uma loja, cupom de boas-vindas e resumo semanal (próximas tarefas).

## Anti-objetivos

- Peça que só funciona com logo: loja sem logo recebe as iniciais.
- QR code que não lê: margem branca, contraste alto e correção de erro média.

## Abordagens

1. **Imagens geradas no servidor, na hora, com o gerador que o app já usa para as prévias de link (escolhida).**
   Sem armazenamento, sempre atualizadas com o nome e a cor da loja.
2. **PDF.** Melhor para gráfica, mas exige biblioteca nova e o lojista não posta PDF no status.
3. **Página HTML para imprimir.** Simples, mas o resultado varia por navegador e não serve para o status.

## Decisões de construção (do Claude)

- Origem nova de métrica: `QR` ("Cartaz e QR code"). A coluna já é texto: sem migração.
- Regras puras em `src/lib/promo-kit.ts`; imagens em `src/lib/promo-kit-image.tsx`; rota
  `GET /api/painel/kit/[piece]` (`cartaz` ou `status`), só para o dono da loja logado, sem cache público.
- Cartaz em 1240×1754 (A4 a 150 dpi).

## Tarefas

1. Regras puras e origem `QR`, com testes.
2. Imagens e rota, com teste que confere o PNG gerado.
3. Página do painel e item de menu.
4. Verificação no celular (inclusive ler o QR code da imagem) e PR.
