# Loja de teste — design curto

**Por quê:** Bruno quer testar a usabilidade do Vitraa (lojista e cliente) no app de verdade, sem que um cliente real veja a loja e sem gastar uma das 10 vagas do projeto piloto (a vaga é o maior número já entregue + 1: nunca volta).

**O que é:** uma loja marcada como teste (`Store.isTest`).
- Abre por link direto (`/loja/<slug>`): sacola, pedido, Pix, painel e push funcionam como numa loja real.
- Não aparece em nenhuma vitrine: início, categorias, busca, cupons, destaques, lojas parecidas, sitemap.
- Página com `noindex` e um aviso "Loja de teste".
- Não pega vaga do piloto e fica fora das contagens do admin (lojas ativas, ativação, funil) e do lembrete semanal.

**Como o admin cria:**
1. **Um clique** em Admin → Lojas → "Loja de teste": cria (ou abre, se já existe) a loja de teste da própria conta do admin, ativa, com horário 24 h, retirada e entrega, e 4 produtos de exemplo. O admin testa o lojista em /painel e o cliente com outra conta.
   - Admin que já é dono de uma loja real: o botão recusa (o /painel mostraria a outra loja) e manda usar o "Cadastrar loja".
2. **"Cadastrar loja"** ganha a opção "Loja de teste" para criar uma em outra conta (alguém que vai testar como lojista). Não pega vaga do piloto.

**Abordagens consideradas:** (a) cadastro comum em produção: gasta vaga e aparece para todos; (b) ambiente de pré-visualização com banco separado: isolado, mas outro endereço e exige migrar o banco de preview; (c) **marca de teste na própria loja** (escolhida por Bruno): testa no app real, sem efeito para clientes.

**Fora do escopo:** transformar uma loja real em teste e vice-versa; tirar os pedidos da loja de teste das telas de financeiro (a loja some do funil e das contagens; excluir a loja de teste tira ela do ar).
