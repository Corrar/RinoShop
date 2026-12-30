import { isGarment, LETTERS, near, type NumTok, type Tok } from "./say-words";

/* ==========================================================================
   Ajudante das peças, o ouvido: os verbos e os avisos ("da loja", "em
   promoção") que dizem o que a pessoa quer. Puro.
   ========================================================================== */

export type Mark =
  | "sell" /** vendi */ | "went" /** saiu */ | "drop" /** baixa: da venda ou do preço */ | "down" /** baixei: só o resto da frase diz qual dos dois */
  | "add" /** chegou */ | "back" /** voltou, devolveu */ | "gone" /** acabou */
  | "take" /** tira */ | "end" /** encerra */ | "hide" /** esconde */ | "show" /** volta a vender */ | "put" /** põe */
  | "set" /** muda */ | "cost" /** custa */ | "raise" | "lower"
  | "promo" /** em promoção */ | "less" /** desconto, a menos: o número perto pode ser a diferença */ | "ofPromo" /** da promoção */ | "noPromo" /** sem promoção, preço normal */ | "price" /** preço */
  | "off" /** da loja */ | "home" /** de volta, na loja */ | "more" /** mais 2 */
  | "paid" /** em 3x: as parcelas de quem comprou */ | "maybe" /** "acho que levou", "já chegou a bolsa": pode não ter acontecido */
  | "no" /** não */ | "other" /** ação que o ajudante não faz */;
export type Item = Tok | { k: "mark"; m: Mark };

const words = (m: Mark, s: string): [string, Mark][] => s.split(" ").map((w) => [w, m]);
export const VERBS: ReadonlyMap<string, Mark> = new Map<string, Mark>([
  ...words("sell", "vendi vendeu venderam vendemos levou levaram comprou compraram"),
  ...words("went", "saiu sairam"),
  ...words("add", "chegou chegaram xegou entrou entraram repor repus repos repomos reposicao recebi recebemos recebeu adiciona adicione adicionar acrescenta acrescente acrescentar"),
  ...words("back", "voltou voltaram devolveu devolveram devolucao"),
  ...words("gone", "acabou acabaram esgotou esgotaram zerou zeraram"),
  ...words("take", "tira tire tirar tirei remove remova remover retira retire retirar"),
  ...words("end", "encerra encerrar encerrou termina terminar terminou finaliza finalizar cancela cancelar"),
  ...words("hide", "esconde esconder esconda oculta ocultar pausa pausar pause desativa desativar desative"),
  ...words("show", "reativa reativar reative ativa ativar despausa despausar"),
  ...words("put", "poe ponha coloca colocar coloque bota botar volta voltar deixa deixar"),
  ...words("set", "muda mudar mude mudei altera alterar altere atualiza atualizar"),
  ...words("cost", "custa custar custam custando vale eh ficou fica ta esta"),
  ...words("raise", "aumenta aumentar aumente aumentei sobe subir suba"),
  ...words("lower", "abaixa abaixar abaixe abaixei reduz reduzir diminui diminuir"),
  ...words("down", "baixar baixei baixe baixou baixamos"),
  ...words("other", "reservei reserva separei separa troquei trocou trocar troca devolvi doei perdi rasgou sumiu emprestei vende vender venda vendas vendendo vendo apaga apagar exclui excluir deleta deletar cadastra cadastrar comprei encomendei sobrou sobraram restam resta zera zerar corrige conta contei duplica avisa manda"),
]);
/** Só valem no começo do pedido ou antes de artigo e número: "sandália de tira", "bota preta" e "cintura baixa" são peças */
const SHY = new Set("tira tire remove retira pausa ativa bota volta deixa sobe suba reserva separa troca vale venda vendas vendo conta avisa manda esta ta fica termina cancela resta zera corrige".split(" "));
const TYPED = ["vendi", "vendeu", "venderam", "chegou", "chegaram"];
const NOT_TYPED = new Set("vende venda vendo vender vendas vendida vendido verde".split(" "));

const ART = /^(a|o|as|os|essa|esse|esta|este|aquela|aquele|minha|meu)$/;
export const singularArticle = /^(a|o|essa|esse|esta|este|aquela|aquele|minha|meu|na|no|da|do)$/;

const CARD = /^(cartao|credito|debito|juros|crediario|boleto|parcel\w*)$/;
/** quem fala assim não está contando uma venda */
const DOUBT = /^(que|acho|talvez|parece|quer|queria|quis|disse|falou|pediu|sabe|saber|ia|iria|vai|pode|poderia|falta|antes|depois|caso)$/;

/** Separa os verbos do resto. A palavra que virou verbo sai da frase. `sizes` = nomes de tamanho da loja */
export function marks(toks: readonly Tok[], sizes: ReadonlySet<string> = new Set()): Item[] {
  const out: Item[] = [];
  const at = (i: number) => {
    const t = toks[i];
    return t?.k === "w" ? t.s : undefined;
  };
  const is = (i: number, re: RegExp) => re.test(at(i) ?? "");
  const first = (i: number) => i === 0 || toks[i - 1].k === "sep" || is(i - 1, /^(ja|hoje|ontem|agora|eu|cliente|favor|oi|ai|entao|so)$/);
  const push = (...m: Mark[]) => void out.push(...m.map((x) => ({ k: "mark" as const, m: x })));

  const carded = toks.some((t) => t.k === "w" && CARD.test(t.s));
  /** já disse a peça neste pedaço */
  const told = () => {
    const from = out.findLastIndex((x) => x.k === "sep" || x.k === "mark");
    return out.slice(from + 1).some((x) => x.k === "w" && x.s.length > 3);
  };
  /** "3x no cartão", "em 2", "3 vezes de 40": quantos pedaços da frase são as parcelas; 0 = é um número da peça */
  const parcel = (i: number): number => {
    const t = toks[i];
    if (t.k !== "n" || !t.int || t.money) return 0;
    let j = i + 1;
    if (is(j, /^(vez|vezes|parcelas?|prestac(ao|oes))$/)) j++;
    else {
      let n = j;
      while (is(n, /^(no|na|de|em|com|sem|o)$/)) n++;
      const into = is(i - 1, /^em$/);
      const card = is(n, CARD) || (toks[n]?.k === "n" && is(n - 1, /^de$/));
      if (t.x ? !(into || card || (carded && told() && !isGarment(at(j) ?? ""))) : !(into && !t.qty && t.n <= 24 && (!sizes.has(t.s) || is(i - 2, CARD)) && (toks[j]?.k !== "w" || n > j || is(j, /^(pra|para|pro)$/) || is(j, CARD)))) return 0;
    }
    if (is(j, /^de$/) && toks[j + 1]?.k === "n") j += 2;
    else if (toks[j]?.k === "n" && (toks[j] as NumTok).money) j++;
    return j - i;
  };

  for (let i = 0; i < toks.length; ) {
    const t = toks[i];
    const paid = parcel(i);
    if (paid) {
      // "vendi 3 vezes a bolsa": foram três?
      push(told() || is(i - 1, /^em$/) || (t as NumTok).x ? "paid" : "maybe");
      i += paid;
      continue;
    }
    // "a blusa preta M 2x", "pra Ana 2x": duas unidades ou duas parcelas?
    if (t.k === "n" && t.x && told() && toks[i + 1]?.k !== "w" && toks.slice(0, i).some((x, j) => x.k === "w" && (/^(pra|para|pro)$/.test(x.s) || (/^[ao]$/.test(x.s) && isGarment(at(j + 1) ?? ""))))) {
      push("maybe");
      continue;
    }
    // "20 reais mais barata"
    if (t.k === "sep" && t.s === "mais" && is(i + 1, /^barat[oa]s?$/)) {
      push("less");
      i += 2;
      continue;
    }
    if (t.k === "sep" && t.s === "mais") {
      // "mais 2 M da blusa": chegou. No meio da frase é só o "e"
      const num = toks[i + 1]?.k === "n";
      const putting = out.some((x) => x.k === "mark" && x.m === "put");
      if (i === 0 || out.at(-1)?.k === "mark" || (putting && num)) {
        if (num) push("more");
      } else out.push(t);
      i++;
      continue;
    }
    const w = at(i);
    if (w === undefined) {
      out.push(t);
      i++;
      continue;
    }
    const nextIsThing = toks[i + 1]?.k === "n" || is(i + 1, ART) || is(i + 1, /^(todas?|todos?|tudo)$/) || (toks[i + 1]?.k === "sep" && (toks[i + 1] as { s: string }).s === "mais");

    /* ---- mais de uma palavra ---- */
    if (/^(acabei|acabou|acabamos|acabaram|acaba)$/.test(w) && is(i + 1, /^de$/) && is(i + 2, /^(vender|sair|chegar|entrar|receber|repor|voltar)$/)) {
      push(is(i + 2, /^(vender|sair)$/) ? "sell" : is(i + 2, /^voltar$/) ? "back" : "add");
      i += 3;
      continue;
    }
    if (/^(foi|foram)$/.test(w) && is(i + 1, /^vendid[oa]s?$/)) {
      push("sell");
      i += 2;
      continue;
    }
    if (/^vendid[oa]s?$/.test(w) && (i === 0 || i === toks.length - 1)) {
      const nums = toks.filter((x) => x.k === "n" && !x.money) as NumTok[];
      const sized = nums.length > 0 || toks.some((x) => x.k === "w" && (LETTERS.has(x.s) || sizes.has(x.s)));
      const many = nums.length > 1 || nums.some((x) => !sizes.has(x.s));
      const one = !/s$/.test(w);
      // "blusas vendidas" é a aba; "bolsa vendida" pode ser as duas coisas
      if ((i === 0 && nextIsThing) || (one ? sized : many)) {
        push("sell");
        i++;
        continue;
      }
      if (one) {
        push("maybe");
        i++;
        continue;
      }
    }
    if (w === "sem" && is(i + 1, /^juros$/)) {
      i += 2;
      continue;
    }
    if (/^(a|de)$/.test(w) && is(i + 1, /^menos$/)) {
      push("less");
      i += 2;
      continue;
    }
    // "menos 1 blusa branca M"; "menos 10 na bolsa" pode ser o preço
    if (w === "menos" && i === 0 && toks[1]?.k === "n" && toks[1].int && !toks[1].money && (toks[1].n === 1 || (toks[1].n <= 20 && !is(2, /^(na|no|nas|nos)$/)))) {
      push("drop");
      i++;
      continue;
    }
    if (/^volt\w+$/.test(w) && is(i + 1, /^(a|pra|para)$/) && is(i + 2, /^(vender|venda)$/)) {
      push("show");
      i += 3;
      continue;
    }
    if (/^(dar|da|de|dei|deu|dou|dando)$/.test(w) && is(i + 1, /^baixas?$/) && (i === 0 || w !== "de")) {
      push("sell");
      i += 2;
      continue;
    }
    if (w === "baixa" && (first(i) || out.at(-1)?.k === "mark")) {
      // "baixa 10 na bolsa": dez reais ou dez bolsas?
      const n = toks[i + 1];
      const loose = n?.k === "n" && n.n >= 5 && !n.qty && is(i + 2, /^(na|no)$/) && !toks.slice(i + 3).some((x) => x.k === "n" || (x.k === "w" && LETTERS.has(x.s)));
      push(loose ? "lower" : "drop");
      i++;
      continue;
    }
    // "por a blusa em promoção" (pôr)
    if (w === "por" && i === 0 && is(1, ART)) {
      push("put");
      i++;
      continue;
    }
    if (/^promo(cao|coes)?$/.test(w) || /^(descontos?|descontinho|abatimento|liquidacao|oferta)$/.test(w)) {
      // "dá desconto" não é "da promoção"
      const give = is(i - 1, /^da$/) && first(i - 1);
      push(is(i - 1, /^(sem)$/) ? "noPromo" : is(i - 1, /^(da|das|a|as|o|os|do)$/) && !give ? "ofPromo" : /^(desc|abat)/.test(w) ? "less" : "promo");
      i++;
      continue;
    }
    // "20 reais off"
    if (w === "off" && (toks[i - 1]?.k === "n" || toks[i - 1]?.k === "%")) {
      push("less");
      i++;
      continue;
    }
    if (/^precos?$|^valor(es)?$/.test(w)) {
      const full = is(i + 1, /^(normal|cheio|antigo|original|anterior)$/);
      push(full ? "noPromo" : "price");
      i += full ? 2 : 1;
      continue;
    }
    if (/^(da|de|do|na|no|a|pra|para|pro|em)$/.test(w)) {
      const j = is(i + 1, /^(a|o)$/) ? i + 2 : i + 1;
      const out1 = /^(da|de|do)$/.test(w);
      if (is(j, out1 ? /^(loja|vitrine|site|catalogo|ar|app|venda)$/ : /^(loja|vitrine|site|catalogo|ar|app|venda)$/) && !(w === "a" && !is(j, /^venda$/))) {
        push(out1 ? "off" : "home");
        i = j + 1;
        continue;
      }
      if (w === "de" && is(i + 1, /^volta$/)) {
        push("home");
        i += 2;
        continue;
      }
    }
    /* ---- uma palavra ---- */
    if (/^(nao|nunca|nem|ninguem|nenhuma?|quase|jamais)$/.test(w)) {
      push("no");
      i++;
      continue;
    }
    let m = VERBS.get(w);
    // "volta às aulas", "sandália de tira"
    if (m && SHY.has(w) && m !== "cost" && !(first(i) && (nextIsThing || is(i + 1, w === "bota" ? /^(na|no|em)$/ : /^(da|do|de|na|no|promocao|preco)$/)))) m = undefined;
    // "fica", "está", "vale": só com o valor logo depois
    if (m === "cost" && !/^cust/.test(w) && !priced(toks, i + 1)) m = undefined;
    if (!m && w.length >= 4 && !NOT_TYPED.has(w) && first(i) && TYPED.some((v) => near(w, v, 1) <= 1)) m = near(w, "vendi", 1) <= 1 || w.startsWith("v") ? "sell" : "add";
    if (m) {
      // quem comprou não é a peça: "a cliente levou 2 blusas"
      let sure = !(/^(sell|went|add|back|gone)$/.test(m) && is(i - 1, /^que$/)) && !(/^(chegou|chegaram|vendeu|venderam|voltou|saiu|sairam)$/.test(w) && is(i - 1, /^ja$/));
      if (/^(levou|levaram|comprou|compraram)$/.test(w))
        for (let x = out.at(-1); x?.k === "w"; x = out.at(-1)) {
          if (DOUBT.test(x.s)) sure = false;
          out.pop();
        }
      push(...(sure ? [m] : (["maybe", m] as const)));
    } else out.push(t);
    i++;
  }
  return out;
}
/** Tem um valor logo depois (até duas palavras) */
function priced(toks: readonly Tok[], i: number): boolean {
  for (let j = i; j < i + 3; j++) {
    const t = toks[j];
    if (t?.k === "n") return true;
    if (t?.k !== "w" || !/^(por|em|a|de|agora|so|para)$/.test(t.s)) return false;
  }
  return false;
}
export const isNum = (t: Item | undefined): t is NumTok => t?.k === "n";
