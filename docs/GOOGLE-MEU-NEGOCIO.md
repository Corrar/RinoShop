# Vitraa no Google (Perfil da Empresa / Google Meu Negócio)

O "Google Meu Negócio" hoje se chama **Perfil da Empresa no Google**. É grátis e
faz o Vitraa aparecer no Google Maps e no quadro à direita das buscas.

## 0. Antes de tudo: o Vitraa pode ter perfil?

O Google só aceita perfil de quem **atende pessoas pessoalmente** no horário
informado. Empresa só on-line (um site ou app sem atendimento presencial) **não
pode** ter perfil: o Google suspende, e é difícil reverter.

O Vitraa se encaixa em um destes casos, se for verdade:

- **Tem um endereço com atendimento** (escritório ou ponto onde lojistas e
  clientes são recebidos, com placa e horário). Cadastre como empresa com
  endereço.
- **A equipe vai até os lojistas** (cadastro presencial, fotos, treinamento) em
  Rinópolis, Piacatu, Parapuã, Martinópolis, Salmourão e Três Lagoas. Cadastre como **empresa de área de serviço**: o
  endereço fica escondido, e o perfil mostra as cidades atendidas.

Se nenhum dos dois for verdade, pule o perfil do Vitraa e faça só os passos 3
e 4, que dão a maior parte do alcance.

## 1. Criar o perfil do Vitraa (cerca de 20 minutos, mais a verificação)

1. Entre em **business.google.com** com a conta Google do Vitraa (não use a
   conta de outra empresa).
2. **Nome**: `Vitraa`, exatamente como na placa ou no app. Não acrescente
   palavras como "delivery Rinópolis": o Google suspende perfis com nome
   enfeitado.
3. **Categoria principal**: escolha a que descreve o que vocês fazem
   pessoalmente (ex.: "Serviço de marketing" ou "Agência de publicidade"). Não
   escolha uma categoria de restaurante ou loja: o Vitraa não vende os produtos.
4. **Local**: endereço com atendimento **ou** "Atendo clientes no local deles",
   com as áreas **Rinópolis, SP**, **Piacatu, SP**, **Parapuã, SP**,
   **Martinópolis, SP**, **Salmourão, SP** e **Três Lagoas, MS**.
5. **Contato**: telefone/WhatsApp do atendimento e site
   `https://vitraa.com.br`.
6. **Verificação**: normalmente é por vídeo gravado no celular, mostrando a
   placa, o local ou o material de trabalho e a cidade. Siga o que o Google
   pedir.
7. Depois de verificado, complete o perfil:
   - descrição curta (o que é o Vitraa, as cidades atendidas);
   - logo (`public/icons/icon-512.png`) e capa;
   - horário;
   - 3 a 5 fotos reais (equipe, cartazes nas lojas parceiras).

## 2. Ligar o perfil ao site (feito no código)

A página inicial já diz ao Google quem é o Vitraa (dados estruturados: nome,
logo, cidades e a caixa de busca do site). Falta só o endereço do perfil:

1. No perfil, toque em **Compartilhar** e copie o link (ex.:
   `https://maps.app.goo.gl/...`).
2. Na Vercel → projeto → Settings → Environment Variables → **Production**:
   `GOOGLE_BUSINESS_URL` = o link copiado. Se quiser, também
   `VITRAA_INSTAGRAM_URL` = o link do Instagram do Vitraa.
3. Redeploy. Só aceita links que começam com `https://`.

## 3. Google Search Console (para as páginas das lojas aparecerem nas buscas)

1. Entre em **search.google.com/search-console** → Adicionar propriedade.
2. Escolha **Prefixo do URL** `https://vitraa.com.br` → método **Tag HTML** →
   copie só o código de dentro de `content="..."`.
3. Na Vercel (Production): `GOOGLE_SITE_VERIFICATION` = esse código → Redeploy
   → volte ao Search Console e clique em **Verificar**.
   (Alternativa: propriedade de **Domínio** com registro TXT no Registro.br.)
4. Em **Sitemaps**, envie `https://vitraa.com.br/sitemap.xml`. Ele já lista as
   lojas, as categorias e as páginas públicas.

## 4. O que mais dá alcance: o perfil de cada lojista apontando para o Vitraa

Quem procura "farmácia Rinópolis" ou "pizzaria perto de mim" cai no perfil da
**loja**, não no do Vitraa. Cada página de loja no Vitraa já tem os dados que o
Google lê (endereço, horário, nota, cardápio). Para aproveitar:

- No painel, em **Divulgar → Onde usar**, o lojista vê o link da loja dele e a
  instrução: no Perfil da Empresa, em **Site** ou **Link para pedidos**, colocar
  `https://vitraa.com.br/loja/<slug-da-loja>`.
- Para quem ainda não tem perfil: vale ajudar no cadastro presencial (é grátis).
  Use o mesmo nome, endereço e telefone que estão no Vitraa; o Google confere se
  os dados batem.
- Peça aos clientes satisfeitos uma avaliação no Google da loja. As avaliações
  do Google ajudam mais na posição do que qualquer outra coisa.

## Checklist

- [ ] Confirmar se o Vitraa tem atendimento presencial (passo 0)
- [ ] Perfil criado e verificado
- [ ] `GOOGLE_BUSINESS_URL` na Vercel
- [ ] Search Console verificado (`GOOGLE_SITE_VERIFICATION`) e sitemap enviado
- [ ] Lojistas piloto com o link do Vitraa no perfil deles
