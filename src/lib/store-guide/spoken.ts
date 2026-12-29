import { stem } from "./said";

/* ==========================================================================
   Lista falada: quem dita não põe vírgula ("coxinha kibe esfirra e pastel").
   A vírgula só entra antes de palavra que, sozinha, já é nome de item. O que
   não está aqui fica junto, como a pessoa escreveu.
   ========================================================================== */

const set = (words: string) => new Set(words.split(" ").map(stem));
/** nome de item que vale sozinho */
const HEADS = set(
  "coxinha kibe quibe esfirra esfiha pastel empada empadinha enroladinho risole bolinha hamburguer pizza lanche marmita espetinho tapioca crepe acai sorvete picole suco refrigerante refri cerveja agua batata porcao churros pipoca salgado caldo sopa lasanha panqueca macarrao " +
  "bolo torta pudim brownie brigadeiro beijinho cajuzinho trufa mousse cupcake cookie biscoito bolacha sonho alfajor geladinho palha pave quindim cocada bombom " +
  "arroz feijao oleo acucar sal farinha leite ovo cafe manteiga sabao detergente amaciante desinfetante " +
  "vestido saia blusa calca short bermuda camisa camiseta regata jaqueta casaco moletom cropped macacao pijama lingerie cueca meia bone cinto bolsa mochila carteira sandalia tenis chinelo sapato bota brinco colar pulseira anel oculos relogio " +
  "caderno caneta lapis borracha regua cola tesoura estojo agenda papel xerox impressao encadernacao plastificacao caneca chaveiro convite adesivo " +
  "corte barba sobrancelha escova progressiva luzes hidratacao coloracao manicure pedicure maquiagem penteado depilacao massagem cilio banho tosa " +
  "racao coleira petisco shampoo condicionador perfume hidratante batom fralda sabonete pilha vela isqueiro carvao gelo",
);
/** depois de bolo, torta ou pastel, também é o sabor: "bolo brigadeiro" é um item só */
const TASTE = set("brigadeiro beijinho mousse pudim cafe leite batata acai trufa cocada churros cookie brownie sorvete pizza ovo arroz");
const FILLED = set("bolo torta trufa sorvete picole geladinho pastel pizza cupcake pave copo brownie tapioca crepe esfirra esfiha coxinha bolinha caldo pao suco sonho biscoito bolacha empada");
/** "short saia" e "papel adesivo" são uma peça só */
const ONE = new Set(["short saia", "saia short", "saia calca", "papel adesivo", "blusa moletom", "camisa vestido", "calca pijama", "carteira bolsa", "bolsa carteira", "bota sandalia", "agenda caderno", "bolo salgado", "torta salgado", "escova progressiva", "cueca short", "racao petisco", "banho hidratacao", "sorvete acai"].map((x) => x.split(" ").map(stem).join(" ")));
/** o que o verbo de serviço alcança: "troco tomada chuveiro e lâmpada" */
const FIXED = set("tomada chuveiro lampada torneira disjuntor ventilador fechadura interruptor registro sifao lustre");
/** o nome geral, antes da lista: "vendo salgados coxinha kibe" */
const GENERAL = /^((?:[a-z]+ )?)(?:salgados|doces|docinhos|roupas|lanches|bebidas|acessorios) (?=([a-z]+))/;
const LINKS = /^(?:de|da|do|das|dos|com|sem|para|pra|em|na|no|por|ao|e|ou|a|o|as|os|um|uma|meu|minha|cada|tipo|\d.*)$/;
/** o que vem dentro ou serve para outra coisa não é lista: "marmita com arroz feijão", "kit bolo doce" */
const INSIDE = /\b(?:com|para|pra|sabor(?:es)?|recheios?|kits?|combos?|cestas?|buffet)\b/;

/** A frase com as vírgulas que faltaram. `serves`: começa por verbo de serviço ("troco", "instalo") */
export function spokenList(line: string, serves: boolean): string {
  if (/r\$|\d/.test(line)) return line;
  const parts = line.split(/(, | e )/);
  const isHead = (w: string) => HEADS.has(stem(w)) || (serves && FIXED.has(stem(w)));
  const many = (text: string) => text.split(" ").filter(isHead).length;
  const total = many(line);
  return parts
    .map((part, i) => {
      if (i % 2 || INSIDE.test(part)) return part;
      const text = part.replace(GENERAL, (x: string, verb: string, next: string) => (total >= 3 && isHead(next) ? verb : x));
      const words = text.split(" ");
      let head = -1;
      return words
        .map((w, at) => {
          if (!isHead(w)) return w;
          const from = head;
          const prev = words[at - 1] ?? "";
          if (from < 0) {
            head = at;
            return w;
          }
          const glued = LINKS.test(prev) || ONE.has(`${stem(words[from])} ${stem(w)}`) || (TASTE.has(stem(w)) && FILLED.has(stem(words[from])) && total < 3);
          if (glued) return w;
          head = at;
          return `\u0001${w}`;
        })
        .join(" ")
        .replace(/ \u0001/g, ", ");
    })
    .join("");
}
