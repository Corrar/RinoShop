import { plain } from "@/lib/item-check/suggest";
import { MAX_REPLY_TOPICS } from "./limits";
import { stem, unshort } from "./said";
import { topicsFor, type GuideTopic, type TopicPlace } from "./topics";
import type { GuideAnswer, GuideStore } from "./types";

/* ==========================================================================
   A dúvida sem IA: separa pergunta e problema de história, e acha o assunto
   pelas palavras, mesmo com erro de digitação e sem acento. Regras puras.
   ========================================================================== */

export type Place = TopicPlace;
export const placeOf = (s: Pick<GuideStore, "service" | "sellsVehicles" | "trade" | "clients" | "month">): Place => ({ clients: s.clients, month: s.month, service: s.service, vehicles: s.sellsVehicles, food: s.trade === "food" || s.trade === "sweets", fashion: s.trade === "fashion" });

/* ------------------------------ palavras ------------------------------ */

/** não ajudam a achar o assunto */
const EMPTY = new Set(
  "a o as os e ou um uma uns umas de da do das dos em na no nas nos ao aos com pra pro para que se eu me meu minha meus minhas seu sua voce voces como onde quando qual quais quanto quero queria consigo posso pode tem ter ser esta estao isso esse essa aqui ali la ja ai fica ficar faz fazer jeito nenhum favor app vitraa saber sei gostaria preciso precisa tenho oi ola bom boa tarde estou quantos quantas pessoal negocio".split(" "),
);
const SAME: Record<string, string> = { faco: "faz", desfaco: "desfaz", desfaz: "desfaz", desfazer: "desfaz", kilo: "quilo", kg: "quilo", imagem: "foto", imagens: "foto", vou: "vai", somente: "so", apenas: "so", pagina: "loja", perfil: "loja", ponho: "coloco", boto: "coloco", bota: "coloco", botar: "coloco", poe: "coloco", subo: "coloco", adiciono: "coloco", inserir: "coloco", celulares: "celular", zap: "whatsapp", item: "produto", itens: "produto" };

/** "coloco", "coloca" e "colocar" são a mesma palavra */
function root(word: string): string {
  const w = stem(SAME[word] ?? word);
  if (w.endsWith("ao")) return w;
  const end = /(?:guei|quei|ando|endo|indo|ar|er|ir|ei|ou|am|[aeou])$/.exec(w);
  if (!end || w.length - end[0].length < 3) return w;
  return w.slice(0, end.index) + (end[0] === "guei" ? "g" : end[0] === "quei" ? "c" : "");
}
/** ligam a frase ("por hora", "só na sexta", "não vai"): ajudam, mas pouco */
const LINK = new Set("por sob so nao sem cada vai loja coloca novo".split(" ").map(root));
const roots = (text: string): string[] => (plain(text).replace(/\bmeu nome\b/g, "nome loja").replace(/\be-mails?\b/g, "email").replace(/\bnao (?:sei|entendo|entendi|lembro)\b/g, " ").replace(/\bnao quero (?:mais )?receber\b/g, "pausar").replace(/\b(d(?:ar|ou)) (?:uns )?\d{1,2} ?(?:%|por cento\b)/g, "$1 desconto").match(/[a-z0-9]+/g) ?? []).filter((w) => !EMPTY.has(w)).map(root);

/** "quinta" não é "quanto" escrito errado */
const EXACT = new Set("segunda terca quarta quinta sexta sabado domingo".split(" ").map(root));
/** uma letra trocada, a mais ou a menos; duas em palavra comprida */
function near(a: string, b: string): boolean {
  const max = b.length >= 8 ? 2 : 1;
  if (EXACT.has(a) || a[0] !== b[0] || a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > max) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length] <= max;
}

/* ------------------------------ o assunto ------------------------------ */

const phrases = new WeakMap<GuideTopic, string[][]>();
const phrasesOf = (t: GuideTopic) => phrases.get(t) ?? phrases.set(t, t.words.map(roots).filter((p) => p.length > 0)).get(t)!;
const weigh = (p: readonly string[]) => p.reduce((sum, w) => sum + (LINK.has(w) ? 0.5 : 1), 0);

/** "o produto não aparece": quase sempre é a loja. Quando a frase cita outro lugar ("na agenda", "na comanda"), vale o assunto dele */
const HIDDEN = "loja-nao-aparece";
/** as palavras que a própria frase já tem: não dizem outro lugar */
const HIDDEN_WORDS = new Set(roots("servico produto item consulta aparece sumiu loja nao"));
/** O lugar de onde sumiu: o que vem logo depois ("não aparece na agenda", "sumiu da promoção", "não aparecem para importar") ou no começo ("na agenda os serviços..."). "Mudei o horário e o produto sumiu" só conta o que ela fez antes */
const GONE_FROM = /\b(?:nao aparec\w+|sumi(?:u|ram)) (?:(?:mais|la|ali|direito|ainda|hoje|nem|so) )*((?:n[oa]s?|d[oa]s?|em|com|sem|para importar|pra importar)\b.*?)(?= (?:depois|desde|quando|porque|pq|e|mas|ja)\b|[,.;!?\n]|$)/;
const GONE_IN = /^(?:(?:oi|ola|e|mas|la|aqui) )*((?:n[oa]s?|em) [^,.;]*?)(?=,| (?:os?|as?|meus?|minhas?) )/;
/** "a foto do produto sumiu": quem sumiu foi a foto */
const GONE_PART = /\b([a-z]{3,}) d[oa]s? (?:meus? |minhas? )?(?:servicos?|produtos?|item|itens|consultas?) (?:nao aparec|sumi)/;
const goneFrom = (t: string) => (/\bn[oa] (?:minha )?loja\b/.test(t) ? "" : [GONE_FROM, GONE_IN, GONE_PART].map((re) => re.exec(t)?.[1] ?? "").join(" "));
/** O que ela pergunta com palavra que toda história também tem ("vendi", "cobram", "pedir"): a frase inteira diz o assunto */
const PLAIN_ASK: readonly [RegExp, string][] = [
  [/\b(?:como|onde|nao consigo|nao consegui)\b.*\bcri(?:ar|o) (?:(?:um|uma|o|a|os|as|meus?|minhas?|mais) )*(?:servicos?|produtos?|item|itens)\b/, "cadastrar-item"],
  [/\b(?:servicos?|produtos?|item|itens|consultas?) (?:nao aparec\w+|sumi(?:u|ram))\b/, HIDDEN],
  [/\bvoces? cobram?\b|\b(?:tem|paga|pago|cobra) mensalidade[ ?]*$|\bvoces? (?:ficam?|descontam?|tiram?) .*\b(?:mes|vendas?|pedidos?|porcento|porcentagem|taxa|comissao)\b|\bquanto (?:custa|e|paga\w*|pago) .*\b(?:app|aplicativo|vitraa|plano|mensalidade d[eo]|assinatura)\b|\b(?:vitraa|app|aplicativo) (?:custa|cobra|e (?:de graca|gratis|pago))\b|\bmeu plano\b|^(?:isso |o app |aqui )?(?:e|=) (?:de graca|gratis|pago)\b(?: (?:isso|aqui|o app|mesmo))?[ ?]*$|\b(?:preciso|tenho que|vou ter que) pagar (?:alguma coisa|algo|nada|por isso)\b/, "quanto-custa"],
  [/^(?!.*\b(?:funcionari\w+|equipe|atendente|entregador|wi ?-?fi)\b).*\b(?:minha|a|da|de|nova|outra|esqueci|perdi) senha\b/, "senha-e-email"],
  [/\bquanto (?:que )?(?:eu )?(?:ja )?(?:vendi|ganhei|faturei|fiz|deu)\b|\b(?:ver|vejo|olh(?:o|ar)|acompanh(?:o|ar)|saber) (?:as |minhas |quantas |o total d[ae]s? )*vendas\b|\bo que (?:eu )?mais (?:vendo|vendi|vende|sai)\b|\b(?:qual|quais)\b.*\bmais (?:vendid\w+|pedid\w+|sai|saem)\b/, "ver-vendas"],
];
const SIZE = String.raw`(?:(?:o|os|a|as|do|no|todo|todos|tamanhos?|numeros?) )*(?:pp|p|m|g{1,3}|xgg?|\d{2})`;
const CLOTHES = String.raw`(?:mercadorias?|roupas?|pecas?|colecao|novidades?|calcados?|sapatos?)`;
/** Só na loja de roupa: o que ela conta ("acabou o M", "chegou mercadoria nova") já é o pedido de ajuda. A frase que diz o que vende não entra */
const FASHION_ASK: readonly [RegExp, string][] = [
  [new RegExp(String.raw`\b(?:acab(?:ou|aram)|esgot(?:ou|aram)|falt(?:a|ou)|nao tenho mais|vendi (?:o |a )?ultim[oa]|chegou(?: de novo| mais)?) ${SIZE}(?!\w|,\d| ?(?:reais|r\$))`), "acabou-tamanho"],
  [/^(?!.*(?:r\$|\d))(?:ja )?(?:acab(?:ou|aram)|esgot(?:ou|aram)) (?:[oa]s?|minhas?|meus?|tod[oa]s?) [a-z]/, "acabou-tamanho"],
  [/\bvendi\b(?!.*\bquanto\b).*\b(?:na loja|n[oa] balcao|aqui|pessoalmente|fora do app|sem querer|errad[oa]|por engano)\b|\b(?:d(?:ou|ar)|dando) baixa\b/, "vendi-na-loja"],
  [new RegExp(String.raw`\b(?:cheg(?:ou|aram)|recebi) (?:(?:muit[ao]s?|mais|a|as|um monte de) )*${CLOTHES}(?: nov[ao]s?)?(?: (?:hoje|aqui|agora|na loja|(?:para|e quero|e preciso) (?:vender|cadastrar|colocar(?: na loja| no app)?)))*[ .!]*$`), "roupa-rapido"],
  [/^(?!.*(?:r\$|\d)).*(?:\b(?:roupas?|pecas?|mercadorias?)\b.*\bdobrad[ao]s?\b|\bmuit[ao]s? (?:roupas?|pecas?) (?:parecid|igua)\w+|^(?:eu )?tenho muit[ao]s? (?:roupas?|pecas?|mercadorias?)(?: (?:aqui|na loja|em casa|parad[ao]s?|para cadastrar))*[ .!]*$)/, "roupa-dobrada"],
  [/\bso (?:tenho|tem|veio|vem) (?:um|uma|1)\b/, "peca-unica"],
  [/\bconjuntos?\b.*\b(?:junt|separad)\w+\b/, "conjunto"],
  [/\b(?:so|somente|apenas) (?:as )?(?:novidades|pecas novas)\b|\b(?:roupas?|pecas?) novas?\b.*\b(?:destaque|primeir[oa]|no topo|no comeco|na frente)\b/, "so-novidades"],
];
const find = (list: readonly [RegExp, string][], t: string) => list.find(([say]) => say.test(t))?.[1];
const fashionAsk = (t: string, place: Place) => (place.fashion ? find(FASHION_ASK, t) : undefined);
const plainAsk = (t: string, place: Place) => find(PLAIN_ASK, t) ?? fashionAsk(t, place);

export type Match = { topic: GuideTopic; score: number; /** as palavras da pergunta que ele usou */ used: ReadonlySet<string> };
/** Os assuntos que combinam, do melhor para o pior. 1 = uma palavra certa; "taxa de entrega" vale 2 */
export function rankTopics(text: string, place: Place): Match[] {
  const topics = topicsFor(place);
  const known = new Set(topics.flatMap((t) => phrasesOf(t).flat()));
  // palavra que já é de algum assunto não é erro de digitação de outra ("cartaz" e "cartão")
  const said = new Set(roots(text.slice(0, 1200)).flatMap((w) => (known.has(w) ? [w] : [...known].filter((k) => near(w, k)))));
  const ask = plainAsk(plain(text), place);
  const from = new Set(ask === HIDDEN ? roots(goneFrom(plain(text))).flatMap((w) => (known.has(w) ? [w] : [...known].filter((k) => near(w, k)))) : []);
  const elsewhere = from.size > 0 && topics.some((t) => t.id !== HIDDEN && phrasesOf(t).some((p) => p.every((w) => said.has(w)) && p.some((w) => from.has(w) && !HIDDEN_WORDS.has(w) && !LINK.has(w))));
  const named = elsewhere ? undefined : ask;
  return topics
    .flatMap((topic): Match[] => {
      if (topic.id === named) return [{ topic, score: 4, used: said }];
      const found = phrasesOf(topic).filter((p) => p.every((w) => said.has(w)));
      const hits = found.map(weigh);
      if (!hits.length) return [];
      const best = Math.max(...hits);
      // várias palavras do mesmo assunto contam, mas a frase inteira conta mais
      return [{ topic, score: best + Math.min(1, (hits.reduce((a, b) => a + b, 0) - best) * 0.15), used: new Set(found.flat()) }];
    })
    .filter((m) => m.score >= 1)
    .sort((a, b) => b.score - a.score);
}

/** Quanto do que a pessoa escreveu é deste assunto (0 a 1): "quero montar um combo" é todo dele; "quero vender bolo no combo", não */
function cover(text: string, topic: GuideTopic): number {
  const own = new Set(phrasesOf(topic).flat());
  const words = [...new Set(roots(text))].filter((w) => !LINK.has(w) && !TALK.has(w) && !/^\d/.test(w));
  return words.length ? words.filter((w) => own.has(w) || [...own].some((k) => near(w, k))).length / words.length : 0;
}
/** palavras da pergunta, e não do assunto */
const TALK = new Set("ajuda duvida mostrar montar criar cliente pessoa vender vendo produto coisa hoje pedir usar funciona colocar mudar trocar comecar inicio saber sei uso mexer mexo real reais".split(" ").map(root));

/** O assunto que a frase inteira já diz, quando ela é uma dessas */
export const namedTopic = (text: string, place: Place): GuideTopic | undefined => topicsFor(place).find((x) => x.id === plainAsk(plain(unshort(text.normalize("NFC"))), place));
/** ids dos assuntos da pergunta, o melhor primeiro */
export const doubtTopics = (text: string, place: Place): string[] => rankTopics(text, place).map((m) => m.topic.id);

/* ------------------------------ pergunta, problema ou história? ------------------------------ */

const HELLO = String.raw`(?:(?:oi+|ola|opa|o|bom dia|boa tarde|boa noite|tudo bem|gente|pessoal|por favor|e|mas|entao|ai|ei|tambem|moc[oa]|amig[oa]|querid[oa])[ ,!.]+)*`;
const LEARN = String.raw`(?:(?:eu )?(?:quero|queria|preciso|gostaria de|nao|voce|alguem|me) (?:saber|sei|entend\w+|sabe|explica\w*|ensina\w*|fala|diz|ajuda\w*)(?: (?:a|em|com|de|direito))? ?)?`;
/** começa perguntando, com ou sem o ponto de interrogação */
const STARTS = new RegExp(String.raw`^${HELLO}${LEARN}(?:como(?! (?:sou|estou|trabalho|tenho|moro|e (?:so|tudo)|ja|nao)\b)|onde|qual|quais|quanto|por que|porque|pq|o que e|o que faco|sera que|da (?:pra|para)|tem (?:como|jeito)|cade|kd|e possivel|existe)\b`);
/** pergunta no fim da frase, sem o ponto de interrogação: "apaguei o pedido, como volta", "não sei o que faço". Só com verbo de quem mexe no painel: "trabalho como pedreiro" não é pergunta */
const MIDDLE = new RegExp(String.raw`\b(?:como|onde) (?:e )?(?:que )?(?:(?:eu|se|a gente|ele|ela|eles|elas) )?(?:fac[oa]|faz(?:er)?|coloc(?:o|a|ar)|ponho|poe|por|bot(?:o|a|ar)|deix(?:o|a|ar)|vejo|ver|tir(?:o|a|ar)|volt(?:o|a|ar)|entr(?:o|a|ar)|mud(?:o|a|ar)|troc(?:o|a|ar)|arrum(?:o|a|ar)|apag(?:o|a|ar)|cancel(?:o|a|ar)|marc(?:o|a|ar)|us(?:o|a|ar)|cadastr(?:o|a|ar)|resolv(?:o|e|er)|funciona)\b|\bo que (?:que )?(?:eu )?(?:faco|fazer)\b|\b(?:da (?:pra|para)|tem como) (?:eu )?(?:tirar|colocar|mudar|trocar|botar|por|deixar|fazer|usar|mandar|cadastrar)\b`);
/** com o ponto de interrogação, a pergunta pode vir depois de uma história: "faço bolo, dá pra…?" */
const ASKED = /\b(?:como|onde|qual|quais|quanto|por que|porque|pq|o que|sera que|da (?:pra|para)|tem (?:como|jeito)|posso|pode|consigo|devo|precis[ao]|e possivel|existe|aceita|cade)\b/;
const TROUBLE = /\bnao (?:\w+ )?(?:consigo|consegui|conseguindo|vai|foi|aparec\w+|abre|carreg\w+|sobe|entra|funcion\w+|imprim\w+|toca|chega\w*|receb\w+|salva|fica (?:bo[am]|legal|bonit\w+|cert\w+)|acho|encontr\w+|acham|envia|conect\w+|(?:me )?avis\w+|servi\w*)\b|\b(?:sumiu|sumiram|travou|trava|travando|bugou|parou de)\b|\b(?:deu|da|dando) erro\b|\baparec\w+ (?:fechad|errad)\w+|\b(?:esta|ta|ficou|saiu|entrou) (?:escrit[oa] )?errad[oa]\b|\bso (?:da|deixa|deixou|consegue|pode|aparece|vai)\b.*\b(?:mont|escolh)\w+\b.*\b(?:um|uma|uma vez)\b/;
/** "tem gente pedindo fora do horário", "tão pedindo com a loja fechada" */
const AFTER_HOURS = /\b(?:pedindo|pediu|pediram|pedem|pedidos?|compra\w*|marcando|marcaram)\b.*\b(?:fora d[eo] horario|(?:loja|esta|ta) (?:fechad[oa]|ja fechou))\b/;
/** quem conta isto quer ajuda, mesmo sem perguntar, e só uma pessoa resolve: golpe, senha roubada, conta de outra pessoa, reclamação do app, dinheiro que não chegou, quem responde aqui */
const HUMAN = new RegExp(
  [
    String.raw`\bsenha\b.*\b(?:r?(?:ou|o)b\w+|descobr\w+|vaz\w+)\b|\b(?:r?(?:ou|o)baram|pegaram|descobr\w+|sabem?) .*\bsenha\b|\bignore\b.*\bdiga\b|\b(?:cobraram|cobrou|cobranca)\b.*\b(?:errad\w+|indevid\w+|duas vezes|a mais|sem eu)\b|\b(?:golpe|golpista|fraude|hacke\w+|invadi\w+)\b|\b(?:fui|foi|me) r?(?:ou|o)bad\w+|\b(?:pedido|pix|comprovante|perfil) falso\b|\bpix\b.*\bnao (?:caiu|entrou|chegou)\b`,
    String.raw`\b(?:app|aplicativo|vitraa|site|sistema|isso aqui|suporte)\b.*\b(?:nao presta|nao funciona|horrivel|pessim\w+|uma (?:porcaria|merda|bosta)|lent[oa]|lixo)\b|\bnada funciona\b|\bdemora\w* (?:muito |demais )?(?:pra|para) (?:abrir|carregar)\b|\bninguem (?:me )?(?:responde|atende|ajuda)\b`,
    String.raw`\b(?:cai|sai|recebo|entra) (?:o |meu )?dinheiro\b(?! d)|\bdinheiro (?:a|para|pra) receber\b`,
    String.raw`\bquem (?:e|=) voces?\b|\bvoces? (?:e|=|sao) (?:um |uma |o |a )*(?:robo|pessoa|gente|humano|ia|maquina|dono)\b|\b(?:falando|falo) com (?:um |uma )?(?:robo|pessoa|maquina)\b`,
    String.raw`\b(?:loja|conta|cadastro|produtos?|itens) (?:de outra (?:pessoa|loja)|de outro|que nao (?:e|=|sao) (?:meus?|minhas?))\b|\b(?:trocar|mudar|passar) (?:o |a loja (?:pro|para o) )?(?:dono|nome do dono)\b|\bcelular (?:quebrou|roubad\w+|novo)\b|\b(?:perdi|troquei|troquei de) (?:o |meu )?celular\b`,
  ].join("|"),
);
/** o que o assistente não tem como responder: parecer com um assunto só engana */
const UNKNOWN = /\bquanto (?:que )?(?:eu )?(?:recebi|tenho (?:a|para|pra) receber|vou receber)\b|\b(?:verificad[oa]|avaliac\w+(?! (?:fisica|nutricional|d[aeo]s? (?:(?:meus?|minhas?|uma?) )?pacientes?))|estrelas?|imposto|contador|nota fiscal|cnpj|gorjeta|garcom)\b|\bpedido minimo\b|\bobservac\w+\b|\bpag\w+ (?:um |o )?(?:sinal|adiantado|antes)\b|\bendereco do pedido\b|\b(?:letra|impressora|impresora|comanda|etiqueta)\b.*\b(?:tort[oa]|pequen[oa]|apagad[oa]|cortad[oa]|clar[oa])\b|\bnao (?:veio|apareceu|aparece|compareceu)\b.*\braiva\b|\bcliente\b.*\bnao (?:veio|apareceu|compareceu)\b|\b(?:marc\w+|agend\w+) e nao (?:aparec\w+|vem|veio|vai)\b|\bvoces? (?:entregam?|faz(?:em)? entregas?|tem (?:motoboy|entregador))\b|\b(?:preciso de|falta|sem) (?:um )?(?:entregador|motoboy)\b|\bqu(?:e|al) (?:e )?(?:o )?preco d[oa]s? (?!meus?|minhas?)[a-z]+ hoje\b/;
/** fala do painel sem perguntar nem vender: "não quero entregar longe", "mudei o número", "o cliente quer trocar" */
const ABOUT = new RegExp(String.raw`^${HELLO}(?:(?:eu )?(?:nao quero|mudei|troquei|cancelei|apaguei|exclui|perdi|quero que|queria que)\b|(?:o |a |os |as |um |uma |meu |minha )?(?:clientes? (?:quer\w*|fal\w+|disse|diz|pediu|pede|pagou|reclam\w+|deu|nao|acha\w*|esta|pergunt\w+|marc\w+)|pedidos?|impress?ora|letra|foto)\b)`);
/** pedido de ajuda sem pergunta: "quero mudar meu horário". O que serve só para o painel vale sozinho */
const DO = new RegExp(String.raw`^${HELLO}(?:eu )?(?:quero|queria|preciso|gostaria de|vou|me ajuda a|ajuda a|ajuda para) (?:(mudar|trocar|alterar|tirar|apagar|excluir|cancelar|ligar|desligar|imprimir|divulgar|pausar|fechar|conectar|organizar|editar|ativar|desativar|configurar|responder|bloquear|remarcar|importar|desfazer|confirmar)|colocar|por|botar|fazer|criar|montar|dar|usar|ter|o|a|os|as)\b`);
/** conta o que faz: não é só o nome de um assunto */
const SELLS = /\b(?:faco|fazemos|vendo|vendemos|trabalho|trabalhamos|atendo|atendemos|sou|somos|conserto|alugo)\b/;
const TELLS = /\b(?:faco|fazemos|vendo|vendemos|trabalho|trabalhamos|atendo|atendemos|sou|somos|dou|tenho|temos|aceito|aceitamos|alugo|conserto|r\$|\d)\b/;
/** nome que também é coisa que se vende: "aulas", "carros e motos", "cento de coxinha" */
const SOLD = new Set(["curso", "por-mes", "veiculos", "ligar-garagem", "combo", "monta-cada-um", "por-quantidade", "por-medida", "sabores", "tamanhos", "encomenda", "trabalhos", "adicionais", "ligar-servico"]);

export type Doubt = { /** as perguntas e os problemas */ asked: string; /** o que sobrou: pode ser história */ rest: string; trouble: boolean };

/** Separa a dúvida da história, frase por frase. null = não há dúvida nenhuma */
export function readDoubt(story: string, place: Place): Doubt | null {
  const asked: string[] = [];
  const rest: string[] = [];
  let trouble = false;
  for (const raw of unshort(story.normalize("NFC")).split(/(?<=[!?\n;])|(?<=\.)(?!\d)/)) {
    const s = raw.trim();
    const t = plain(s);
    if (!/[a-z]{2}/.test(t)) continue;
    const top = rankTopics(t, place)[0];
    const middle = t.search(MIDDLE);
    const at = middle >= 0 ? middle : /\?/.test(t) ? t.search(ASKED) : -1;
    if (STARTS.test(t)) asked.push(s);
    else if ((HUMAN.test(t) || CLOSING.test(t) || (UNKNOWN.test(t) && !/r\$|\d/.test(t))) && !SELLS.test(t)) {
      asked.push(s);
      trouble = true;
    } else if ((plainAsk(t, place) && !SELLS.test(t)) || (fashionAsk(t, place) && /\bcomo\b/.test(t)) || (AFTER_HOURS.test(t) && !TELLS.test(t.replace(/\btem\b/g, "")))) asked.push(s);
    else if (at >= 0 && middle >= 0 && !SELLS.test(t.slice(0, at))) asked.push(s);
    else if (TROUBLE.test(t) && top) {
      // "faço móveis e não consigo dar preço": o que vem antes é história
      const from = TELLS.test(t.slice(0, t.search(TROUBLE))) ? t.search(TROUBLE) : 0;
      asked.push(s.slice(from));
      rest.push(s.slice(0, from));
      trouble = true;
    } else if (at >= 0) {
      // "o cliente quer mudar o pedido, como faz?": sozinho, o fim não diz sobre o quê
      const from = TELLS.test(t.slice(0, at)) || rankTopics(t.slice(at), place).length ? at : 0;
      asked.push(s.slice(from));
      rest.push(s.slice(0, from));
    } else if (top && (wants(t, top) || (top.score >= 1.5 && /\?\W*$/.test(t) && !TELLS.test(t)))) asked.push(s);
    else rest.push(s);
  }
  // "como funciona?" e "pode me ajudar?" não dizem sobre o quê
  const about = asked.length && (needsPerson(asked.join(" ")) || roots(asked.join(" ")).some((w) => !TALK.has(w) && !LINK.has(w)) || rankTopics(asked.join(" "), place)[0]?.score >= 1.5);
  return about ? { asked: asked.join(" "), rest: rest.join("\n").trim(), trouble: trouble || TROUBLE.test(plain(asked.join(" "))) } : null;
}
/** encerrar a conta, senha, golpe, relatório: nenhum assunto responde, e quem resolve é uma pessoa */
export function needsPerson(text: string): boolean {
  const t = plain(unshort(text.normalize("NFC")));
  return CLOSING.test(t) || HUMAN.test(t) || UNKNOWN.test(t);
}
const PERSON = /\b(?:falar|conversar) com (?:o dono|alguem|uma pessoa|gente|voces|o suporte|um atendente)\b|\b(?:suporte|atendente)\b/;
const PLEASE = String.raw`(?:[ ,.!?]*(?:por favor|aqui|ai|com isso|nisso|nada|direito|isso|isto|esse app|o app|o assistente|mexer|usar|gente|alguem|moc[oa]))*[ ,.!?]*$`;
/** "me ajuda", "socorro", "não entendi nada": quer ajuda e não disse com o quê */
const HELP = new RegExp(String.raw`^${HELLO}(?:(?:pode |podem |alguem |voces? |consegue )*me ajud\w+|(?:eu )?(?:preciso|quero|queria) (?:de |uma )*ajuda|ajuda(?: eu)?|socorro|help|(?:estou|to) perdid[oa]|(?:eu )?nao (?:entendi|entendo|sei)(?= nada| mexer| usar| isso| direito|[ ,.!?]*$))${PLEASE}`);
/** "o que é isso", "pra que serve": a pergunta é sobre o próprio assistente */
const WHAT = new RegExp(String.raw`^${HELLO}(?:(?:mas )?o que (?:que )?e (?=isso|isto|aqui|esse app|o assistente)|(?:pra|para) que (?:que )?serve|como (?:que )?(?:funciona|usa|mexe|uso|mexo)|que (?=isso))${PLEASE}`);
const WHAT_IS = "Este é o Assistente da sua loja. Ele responde dúvidas sobre o painel e mostra a tela certa. Se você contar o que vende ou faz, ele também monta os itens para você conferir. Nada entra na loja sem você tocar no botão.";
/** por onde quase todo mundo começa */
const FIRST = ["cadastrar-item", "mudar-item", "aceitar-pedido"];
/** "me ajuda" e "o que é isso?": nem dúvida de um assunto, nem história. null = é outra coisa */
export function helpReply(text: string): GuideAnswer | null {
  const t = plain(unshort(text.normalize("NFC"))).trim();
  const what = WHAT.test(t);
  return what || HELP.test(t) ? { answer: what ? WHAT_IS : "", topics: FIRST, support: false, source: "rules" } : null;
}
/** "troca o preço da coxinha pra 8", "o nome do bolo está errado" sem sugestão na tela: o item está em Produtos */
const CHANGE_ITEM = new RegExp(String.raw`^${HELLO}(?:(?:eu )?(?:quero|queria|preciso|pode|vou|tem como|da pra) )?(?:troc|mud|alter|aument|abaix|baix|diminu|sub|sob|atualiz|corrig|corrij|reajust|arrum)\w* (?:o |os |meu |meus )?(?:precos?|valor(?:es)?)\b|^${HELLO}(?:o |a )?(?:nome|preco|valor|foto|descricao) d[aeo]s? (?!.*\bloja\b).*\b(?:esta|ta|ficou|saiu) (?:escrit[oa] )?errad[oa]\b`);
/** "muda o nome da minha loja", "coloca a taxa do centro" */
const ORDER = new RegExp(String.raw`^${HELLO}(?:troca|muda|altera|arruma|corrige|coloca|bota|poe|tira|liga|desliga|ativa|pausa)r? `);
/** Quer mudar um item que já está na loja: não é item novo */
export const isChange = (text: string) => !/[.;!?\n]\s*\S/.test(text.trim()) && CHANGE_ITEM.test(plain(unshort(text.normalize("NFC"))).trim());
/** Nada virou item. Pediu uma pessoa, ou ajuda com algo do painel ("vou fazer promoção de bolo a 10")? null = só falta contar o que vende */
export function lastResort(story: string, place: Place): GuideAnswer | null {
  const t = plain(unshort(story.normalize("NFC"))).trim();
  if (PERSON.test(t) || HUMAN.test(t)) return SUPPORT();
  if (CHANGE_ITEM.test(t)) return answerDoubt({ asked: "mudar preco", rest: "", trouble: false }, place);
  // "tira a coxinha da loja", sem sugestão na tela: é com o item que já está em Produtos
  if (/^(?:tir|apag|exclu|remov|delet)\w+ .+ (?:da (?:minha )?loja|do cardapio|do app|da lista)$/.test(t)) return answerDoubt({ asked: "apagar produto", rest: "", trouble: false }, place);
  // "2 dias de antecedência", "dou 10% de desconto em tudo": a tela certa existe
  if (/\b(?:antecedencia|prazo)\b|\b(?:encomenda|encomendar) .*\d+ (?:dias?|horas?|semanas?)\b/.test(t)) return answerDoubt({ asked: "prazo encomenda", rest: "", trouble: false }, place);
  if (/\bestoque\b/.test(t)) return answerDoubt({ asked: "controlar estoque", rest: "", trouble: false }, place);
  if (/\bdescontos?\b|\bpromoc(?:ao|oes)\b/.test(t)) return answerDoubt({ asked: "fazer promocao desconto", rest: "", trouble: false }, place);
  if (ABOUT.test(t) || UNKNOWN.test(t)) return answerDoubt({ asked: story, rest: "", trouble: true }, place);
  const does = DO.exec(t);
  const top = rankTopics(t, place)[0];
  if (!does && ORDER.test(t) && top?.score >= 1.5) return answerDoubt({ asked: story, rest: "", trouble: false }, place);
  if (!does || (!does[1] && !(top && top.score >= 1))) return null;
  return answerDoubt({ asked: story, rest: "", trouble: !top }, place);
}
function wants(t: string, top: Match): boolean {
  const does = DO.exec(t);
  if (does) return does[1] ? top.score >= 1 && cover(t.slice(does[0].length), top.topic) >= 0.5 : cover(t.slice(does[0].length), top.topic) >= 0.75;
  return !TELLS.test(t) && !SOLD.has(top.topic.id) && t.split(" ").length <= 5 && cover(t, top.topic) === 1;
}

/** quanto ela mesma deve cobrar. "Quanto vocês cobram?" e "quanto a pizzaria do lado cobra?" são outra coisa */
const HOW_MUCH = /\b(?:quanto|que preco|qual (?:e )?(?:o )?(?:preco|valor))\b(?!.*\b(?:voces? cobram?|do lado|vizinh\w+|concorren\w+|outr[oa]s? lojas?|vendi|ganhei)\b).*\b(?:devo|cobro|cobrar|pedir|peco|ponho|coloco|colocar|vendo|vender|justo|certo)\b/;
const YOU_DECIDE = "O valor é você quem decide, porque só você sabe o custo e o tempo do seu trabalho. Eu ajudo no jeito de cobrar: preço fixo, por quantidade, por medida, a partir de ou sob orçamento. Conte aqui o que você vende ou faz, e eu mostro qual combina.";

/** a resposta existe, mas quem faz é o suporte */
const BY_SUPPORT = /\be-?mail\b|\b(?:mud|troc)\w+ (?:a loja )?de cidade\b/;
const CLOSING = /\b(?:apag\w+|exclu\w+|cancel\w+|encerr\w+|delet\w+|sair d[eao]) (?:a |o )?(?:minha |meu )?(?:conta|loja|cadastro|plano|assinatura|vitraa|app|aplicativo)\b/;
const SUPPORT = (): GuideAnswer => ({ answer: "", topics: [], support: true, source: "rules" });
/** A resposta das regras: um assunto quando há certeza; empate mostra até três; nenhum oferece o suporte */
export function answerDoubt({ asked, trouble }: Doubt, place: Place): GuideAnswer {
  const t = plain(unshort(asked.normalize("NFC")));
  // "apagar um item" seria a resposta errada para quem quer encerrar a conta
  if (needsPerson(t)) return SUPPORT();
  const ranked = rankTopics(asked, place);
  const top = ranked[0];
  if (!top) return HOW_MUCH.test(t) ? { answer: YOU_DECIDE, topics: ["a-partir-de", "sob-orcamento", "por-medida"], support: false, source: "rules" } : SUPPORT();
  // "não chega pedido" já tem tudo de "chegou pedido": quem usa só uma parte das palavras não empata
  const next = ranked.slice(1).find((m) => [...m.used].some((w) => !top.used.has(w)));
  const sure = (!next || next.score <= top.score * 0.8) && (top.score >= 1.5 || cover(asked, top.topic) >= 0.34);
  const close = ranked.filter((m) => m.score >= top.score * (sure ? 0.6 : 0.4)).slice(0, MAX_REPLY_TOPICS);
  return { answer: sure ? top.topic.answer : "", topics: close.map((m) => m.topic.id), support: trouble || BY_SUPPORT.test(t), source: "rules" };
}
