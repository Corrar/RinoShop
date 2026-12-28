# Usar o app sem internet

**Por quê:** a internet do celular cai e o app virava uma tela de aviso. Quem já abriu uma loja quer ver o cardápio, o telefone e a sacola mesmo assim.

## O que funciona sem rede
- As telas do cliente já abertas (início, busca, categoria, loja, cupons, favoritos, pedidos, perfil, pedido, orçamento) abrem como estavam na última visita, com fotos e desenhos.
- A sacola continua no aparelho e aceita itens. **Enviar** o pedido precisa de rede: não há envio automático depois, porque preço e horário podem ter mudado.
- Uma faixa diz de quando é a cópia. Quando o servidor responde, a tela se atualiza sem recarregar.
- Tela nunca aberta: a página offline lista o que dá para abrir.

## O que fica de fora
Painel do lojista, admin, equipe, login, cadastro e motoboys: dados de clientes, e um pedido velho na tela enganaria a loja.

## Como
- `public/sw.js` guarda o HTML pronto com a CSP da mesma resposta, só de página com a marca `data-vitraa-conta`. Com rede, a página vem sempre da rede; a cópia entra se a rede falha, se o servidor está fora (502–504) ou depois de 8 s.
- Uma conta por aparelho: saiu ou trocou, todas as cópias somem (também no toque em "Sair" sem rede). Resposta pedida antes da troca não traz a conta de volta.
- Limites: 30 páginas, 7 dias, 250 fotos. CSS e JS de página guardada não são descartados.
- Troca de tela dentro do app não passa pelo service worker como página: a tela pede para guardar 3 s depois, no máximo a cada 30 min (2 min em pedidos). As telas principais são guardadas uma vez por dia (app instalado ou com conta; não com economia de dados).
- Numa cópia, a tela não limpa a sacola, não troca nome e WhatsApp e não diz que algo está "ao vivo".

## Alternativas
- `experimental.useOffline` do Next: só segura a troca de tela até a rede voltar; não abre o app do zero.
- Guardar só os dados e montar a tela no aparelho: outra versão de cada tela para manter.
