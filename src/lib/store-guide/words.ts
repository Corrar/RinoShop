/** Palavras que a IA (clean.ts) e as regras locais (local.ts) conferem do mesmo jeito. Texto sempre sem acento (plain) */

/** o que o Vitraa não deixa vender (a lista da conferência de lojas; "pirata" só na cópia, porque festa e fantasia de pirata podem) */
export const FORBIDDEN =
  /\b(armas?(?! de brinquedo)|municao|municoes|revolver(es)?|espingardas?|fuzil|drogas?|maconha|cocaina|crack|ecstasy|lanca[ -]perfume|cigarros?|vapes?|(?<!air ?)pods?(?! ?cast)|anabolizantes?|jogo do bicho|cassino|bingo|rifas?|apostas?|replicas? de|(?:cds?|dvds?|filmes?|series|jogos?|games?|softwares?|programas?|copias?|produtos?|iptv)(?: \w+)? piratas?(?! d[ae])|pirateados?|falsificad[oa]s?|animais silvestres|garotas? de programa|conteudo adulto|abortiv[oa]s?|receita controlada|remedios? controlados?)\b/;
/** bebida e fumo para menor de idade */
export const TO_MINORS = /\b(?:cervejas?|bebidas?(?! d[ae] )|vinhos?|cachacas?|vodkas?|whisk\w+|gin|drinks?|chopp?s?|alcool\w*|narguile\w*|essencias?|cigarr\w+)\b.*\b(?:para|pra|pro|a|de) (?:os )?menor(?:es)?(?! (?:preco|valor|tamanho|quantidade))\b/;
export const NOT_ALLOWED = "Deixei de fora o que não pode ser vendido no Vitraa.";
/**
 * Remédio não entra como item por aqui: a tela não tem a marca de receita, que o cadastro do item tem. Vale o nome da
 * substância e o final que a família dela usa ("-pam", "-prazol"). Lista nenhuma fica completa: na farmácia vale MEDICINE_NOT.
 */
const MEDICINE = new RegExp(
  String.raw`\b(?:remedios?|medicamentos?|antibioticos?|anti-?inflamatorios?|anticoncepciona(?:l|is)|comprimidos?|\d+ ?mg|dipirona|paracetamol|ibuprofeno|nimesulida|diclofenaco|cetoprofeno|naproxeno|insulina|rivotril|ritalina|metilfenidato|zolpidem|tramadol|codeina|morfina|pregabalina|gabapentina|carbamazepina|fenobarbital|sertralina|citalopram|escitalopram|venlafaxina|bupropiona|cefalexina|levotiroxina|hidroclorotiazida|furosemida|semaglutida|liraglutida|sibutramina|ivermectina|testosterona|loratadina|desloratadina` +
    String.raw`|[a-z]{2,}(?:cilina|zepam|zolam|statina|prazol|sartana|micina|floxacino|oxetina|triptilina|formina|dipino|opril|lapril|nazol|conazol|nafila|dalafila|metasona|nisona|nisolona|olol|ciclovir))\b`,
);
/** o que a farmácia vende e com certeza não é remédio */
const MEDICINE_NOT =
  /\b(?:fraldas?|lencos?|absorventes?|shampoos?|xampus?|condicionador(?:es)?|sabonetes?|perfum\w+|colonias?|desodorantes?|hidratantes?|cremes? (?:para|pra|de) (?:as |os )?(?:maos?|pes?|cabelos?|pele|corpo|pentear|barbear|dental)|protetor(?:es)? solar(?:es)?|escovas?|pastas? de dentes?|fios? denta(?:l|is)|enxaguantes?|algodao|curativos?|gazes?|mascaras?|luvas?|termometros?|aparelhos?|medidor(?:es)?|balancas?|mamadeiras?|chupetas?|leites?|maquiagens?|batom|batons|esmaltes?|tinturas?|barbeador(?:es)?|preservativos?|cestas?|kits? (?:de )?(?:higiene|beleza|presente)|brinquedos?|chocolates?|balas?|bebidas?|aguas?|aplicac(?:ao|oes)|medic(?:ao|oes)|furos? de orelha|testes?|entregas?|atendimentos?)\b/;
/** `name` sem acento (plain). Na farmácia, o nome que não se conhece também fica para o cliente perguntar */
export const isMedicine = (name: string, pharmacy = false): boolean => MEDICINE.test(name) || (pharmacy && !MEDICINE_NOT.test(name));
/** pelo nome ("Farmácias") ou pelo endereço ("farmacias") da categoria */
export const isPharmacy = (category: string): boolean => /^(?:farmacias?|drogarias?)\b/.test(category.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());
export const MEDICINE_OUT = "Remédio fica fora da lista: o cliente pergunta ou manda a receita, e você responde.";
/** erro no nome, na hora de gravar */
export const MEDICINE_NAME = "Remédio precisa da marca de receita. Coloque em Produtos, no cadastro comum.";
export const FORBIDDEN_TEXT = "Esse tipo de produto não pode ser vendido no Vitraa. Se você trabalha com outra coisa, conte aqui ou use o cadastro comum de produtos.";

const VEHICLE = /\b(carros?|motos?|motocicletas?|caminh(ao|oes)|caminhonetes?|picapes?|veiculos?|automove(l|is)|seminovos?|vans?|onibus|tratores?)\b/;
const SELLS = /\b(vend\w+|compro|compramos|revend\w+|garagem|loja de|seminovos?|usad[oa]s?|financi\w+)\b/;
/** quem cuida do carro ou vende coisa para ele não vende o carro */
const ON_VEHICLE = /\b(lav\w+|consert\w+|pecas?|pneus?|acessorios?|capas?|som|polimento|pint\w+|alugu\w+|alugo|estetica|mecanic\w+|oleo|bateria|manutenc\w+|higieniz\w+|baterias?|adesivos?|miniaturas?|brinquedos?|revis\w+|para|de controle)\b/;
/** "moto cg 160" e mais nada: é a moto que está à venda (o "_" vem de said.ts) */
const BIKE_ONLY = /^(?:uma? )?motos? (?:[a-z]+ )?[a-z]+_\d{3,4}\b/;
/** A loja vende veículos? Olha um trecho de cada vez: "vendo peças de moto" não conta */
export const saysVehicles = (clauses: readonly string[]): boolean => clauses.some((c) => VEHICLE.test(c) && (SELLS.test(c) || BIKE_ONLY.test(c)) && !ON_VEHICLE.test(c));
export const isVehicle = (text: string): boolean => VEHICLE.test(text);

/** ensina alguma coisa */
export const TEACHES = /\b(aulas?|cursos?|escol(a|inha)s? de|professor(a|es|as)?|ensino|reforco escolar|treinamentos?|personal(?! (?:organizer|stylist|shopper|chef)))\b/;
