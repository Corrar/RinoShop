import { plain } from "@/lib/item-check/suggest";
import { CONTACT } from "@/lib/private-text";
import { unknownWords } from "./known-words";
import type { GuideAnswer, GuideTalk } from "./types";

/* ==========================================================================
   O que não sai do servidor. Em toda loja: telefone, e-mail, documento e
   endereço são cortados antes de o texto ir para a IA. Em loja de saúde, a
   frase que fala de uma pessoa nem vai: as regras respondem. Puro: a tela usa
   a mesma conta para não guardar esse texto na aba.
   ========================================================================== */

/* ------------------------------ contato e endereço ------------------------------ */

/** depois do número vem reais, minutos, quilos: é preço ou medida, e não o número da casa */
const NOT_NUMBER = String.raw`(?![\d]|[.,]\d|\s*(?:reais|real|conto|min|h\b|hora|%|kg|quilo|cada|por\b|o\s|a\s))`;
const NUMBER = String.raw`(?:,?\s*(?:n[ºo°]\.?\s*|n[úu]mero\s+)?\d{1,5}[A-Za-z]?${NOT_NUMBER})`;
const STREET = String.raw`(?<![\p{L}\d])(?:[Rr]ua|RUA|[Rr]\.|[Aa]v\.?|AV\.?|[Aa]venida|AVENIDA|[Tt]ravessa|[Aa]lameda|[Rr]odovia|[Ee]strada|[Pp]ra[çc]a)\s+`;
/** palavra do nome da rua: "por", "a 8 reais" e "com" já são outra coisa */
const WORD = String.raw`(?!(?:a|à|e|por|com|custa|cobro|faço|vendo|pra|para)\s)[\p{L}.]+`;
/** o que costuma vir grudado no endereço */
const TAIL = String.raw`(?:[\s,.-]+(?:[Aa]p(?:to|artamento)?|[Bb]loco|[Bb]l|[Qq]uadra|[Qq]d|[Ll]ote|[Cc]asa|[Ss]ala|[Ff]undos|[Bb]airro|[Jj]ardim|[Vv]ila|[Cc]entro|[Cc][Ee][Pp]|[Cc]ondom[ií]nio|[Rr]esid[eê]ncial)(?![\p{L}])\.?(?:\s+\d{1,4}[A-Za-z]?${NOT_NUMBER}|(?:\s+\p{Lu}[\p{L}]+)+)?)*`;
const ADDRESS: readonly RegExp[] = [
  // "rua jose bonifacio 77 casa 2", "rua 7 de setembro 1500"
  new RegExp(`${STREET}(?:\\d{1,2}\\s+de\\s+)?${WORD}(?:\\s+${WORD}){0,5}?${NUMBER}${TAIL}`, "gu"),
  // sem número, só com nome próprio: "Rua das Acácias". "Pastel de rua" e "na rua do mercado" ficam
  new RegExp(`${STREET}(?:d[aeo]s?\\s+)?\\p{Lu}[\\p{L}]+(?:\\s+(?:d[aeo]s?\\s+)?\\p{Lu}[\\p{L}]+)*${TAIL}`, "gu"),
  // avenida só existe em endereço
  new RegExp(String.raw`(?<![\p{L}\d])(?:avenida|travessa|alameda|rodovia)\s+(?:d[aeo]s?\s+)?[\p{L}]+`, "giu"),
];
/** "2500 1800": dois preços seguidos têm o jeito de um telefone */
const prices = (s: string) => /^\d{4}\s+\d{4}$/.test(s.trim()) && s.trim().split(/\s+/).every((n) => /[05]0$/.test(n));

/** O texto sem telefone, e-mail, documento nem endereço. As linhas ficam no lugar: o item do cadastro é lido por elas */
export function noContact(text: string): string {
  const cut = ADDRESS.reduce((s, re) => s.replace(re, " "), text);
  const out = CONTACT.reduce((s, re) => s.replace(re, (m) => (prices(m) ? m : " ")), cut);
  return out === text ? text : out.replace(/[^\S\n]+/g, " ").replace(/ (?=[,.;\n]|$)/g, "").trim();
}

/** A conversa inteira como ela pode sair do servidor */
export function cleanTalk(talk: GuideTalk): GuideTalk {
  const { story, turns, before } = talk;
  return {
    story: noContact(story),
    turns: turns.map((t) => ({ question: noContact(t.question), answer: noContact(t.answer) })),
    ...(before ? { before: { ...before, items: before.items.map((i) => ({ ...i, name: noContact(i.name), description: noContact(i.description), section: noContact(i.section) })), works: before.works.map(noContact) } } : {}),
  };
}

/* ------------------------------ fala de uma pessoa? ------------------------------ */

const some = (words: string) => `(?:${words.trim().split(/\s+/).join("|")})`;
/** nomes comuns no Brasil, sem os que também são palavra de todo dia (graça, luz, pilar) */
const NAME = some(`
  adriana adriano alessandra alessandro alex alexandre alice aline alzira amanda ana anderson andre andrea andreia angela antonia antonio aparecida arthur artur augusto barbara beatriz benedita benedito benjamin bernardo bia bianca breno bruna bruno
  caio camila carla carlos carolina caroline cassia catarina cecilia celia celso cesar cicero cintia claudia claudio cleide cleusa cristiane cristiano cristina daiane daniel daniela daniele danilo davi david debora denise diego diogo douglas edilson edna eduarda eduardo elaine elena eliana eliane elisa elisangela elza emanuel emilia enzo erica erika estela esther eva evandro
  fabiana fabiano fabio fabricio felipe fernanda fernando flavia flavio francisca francisco gabriel gabriela geovana geraldo gilberto giovana giovanna gisele giulia gleice guilherme gustavo heitor helena helio heloisa henrique hugo iara igor ingrid iolanda irene isabel isabela isabella isadora ivan ivone izabel
  jaqueline jean jessica joana joao joaquim jonas jorge jose josefa josiane juliana juliano julia julio karen karina katia kelly laura leandro leila leonardo leticia lidia lourdes lurdes lorena luan luana lucas lucia luciana luciano luis luisa luiz luiza
  manuela marcela marcelo marcia marcio marcos margarida maria mariana marina mario marlene marli marta mateus matheus mauricio mauro mayara michele miguel milena mirela monica murilo natalia nathalia neide neusa nicolas nicole nilson odete orlando osvaldo otavio
  pablo patricia paula paulo pedro priscila rafael rafaela raimunda raimundo raquel raul rebeca regina reginaldo renan renata renato ricardo rita roberta roberto rodrigo rogerio ronaldo rosana rosangela roseli rosimeire rubens
  sabrina samuel sandra sebastiana sebastiao sergio silvana silvia simone solange sonia sophia sofia stefany sueli suzana tainara taina talita tania tatiana tatiane teresa terezinha thais thiago tiago valdir valentina valeria vanda vanessa vera veronica vicente victor vinicius vitor viviane wagner wellington wesley william yago yara yasmin zelia zilda
`);
/** relação que já diz que é uma pessoa certa */
const ONE = some("cliente aluna aluno moca rapaz menina menino senhora senhor vizinha vizinho amiga amigo mae pai filha filho avo irma irmao tia tio sobrinha sobrinho esposa marido bebe idosa idoso mulher homem gestante crianca");
const ILL = String.raw`(?:gota\b|(?:pre ?-?)?diabet\w+|hipertens\w+|pressao alta|obes[oa]\b|obesidade|anemi\w+|colesterol|triglicer\w+|glicemi\w+|gastrite|refluxo|intoleran\w+|alergi\w+|celiac\w+|cancer|tumor|depress\w+|ansiedade|ansios[oa]s?|autis\w+|tdah|bipolar|epilep\w+|asma|artrite|artrose|hernia|lesao|fratur\w+|tireoide|hipotireoid\w+|hipertireoid\w+|endometriose|ovario|menopausa|gravid[ae]|gestante|cirurgi\w+|infart\w+|avc|parkinson|alzheimer|hiv|bulimi\w+|anorexi\w+|compuls\w+|insonia|febre|dor(?:es)?|cardiac\w+|renal|figado|esteatose|inflama\w+|dm ?[12]?\b|has\b|sop\b|lupus|bariatric[ao]\b|fibromialgi\w+|hipotens\w+|sobrepeso|resistencia a insulina|sindrome \w+|bronquite|enxaqueca|constipa\w+|hemorroid\w+|osteopor\w+|desnutri\w+|dislipidemi\w+|psoriase|tromb\w+|marca-?passo)`;
/** remédio ou injeção: só paciente toma */
const DRUG = String.raw`(?:ozempic|wegovy|mounjaro|saxenda|victoza|tirzepatida|semaglutida|liraglutida|metformina|glifage|insulina|losartana|enalapril|atenolol|sinvastatina|rosuvastatina|sibutramina|ritalina|venvanse|fluoxetina|sertralina|escitalopram|rivotril|clonazepam|puran|levotiroxina|omeprazol|pantoprazol|dipirona|ibuprofeno|corticoides?|prednisona|anticoncepcional|antidepressiv\w+|remedios?|medicament\w+|medicac\w+)`;
/** o número é do corpo ou do exame de alguém */
const EXAM = String.raw`(?:glicemi\w+|colesterol|triglicer\w+|hemoglobina|hdl|ldl|tsh|ferritina|creatinina|insulina|imc|cintura|quadril|circunferencia|pressao(?: arterial)?|gordura)`;

const PERSON: readonly RegExp[] = [
  new RegExp(String.raw`(?<![a-z])${NAME}(?![a-z])`),
  // paciente no singular, quando não é o paciente em geral: "por paciente", "como faço o paciente marcar"
  /\b(?:minha|meu|uma?|essa|esse|esta|este|aquela|aquele|da|do|outra|outro) paciente\b/,
  /^paciente\b|[,.;:!?\n] ?paciente\b/,
  /\b[ao] paciente (?:(?:que|d[aeo]s?|de ontem|de hoje)\b|(?:(?:ja|nao|me|so) )*(?:tem|esta|ta|veio|vem|faltou|perdeu|ganhou|emagreceu|engordou|sente|relatou|reclamou|falou|disse|pesa|fez|toma|quer|pediu|marcou|cancelou|sumiu|chegou|mandou|perguntou)\b)/,
  new RegExp(String.raw`\b(?:minha|meu|uma?|essa|esse|aquela|aquele) ${ONE}(?: minha| meu)?\b`),
  new RegExp(String.raw`\b(?:minha|meu|uma?|a|o|essa|esse) ${ONE}\b.{0,60}\b(?:tem|esta|ta|com|descobriu|sofre|toma|sente|pesa)\b.{0,40}\b${ILL}`),
  new RegExp(String.raw`\b${ONE} (?:de|com) \d{1,3} anos\b`),
  new RegExp(String.raw`\b${ONE} (?:dela|dele)\b`),
  /\b(?:ela|ele) (?:(?:nao|ja|so|tambem) )*(?:e|=|tem|ta|esta|era|tinha|estava|pesa|toma|come|sofre|faz|sente|veio|quer|pediu|faltou)\b/,
  // "Jussara, 45 anos". "10 anos de experiência" é dela
  /[a-z], ?\d{1,3} anos\b(?! (?:de (?!idade)|atendendo|trabalhando|na area))/,
  new RegExp(String.raw`\b[ao] [a-z]+(?: [a-z]+)? (?:tem|sofre|descobriu|esta com|ta com|toma|trata|melhorou|piorou)\b.{0,30}\b${ILL}`),
  /\b(?:dona|sra?\.?) (?!d[aeo]s?\b)[a-z]{3,}/,
  /\bseu [a-z]{3,} (?:tem|esta|ta|veio|quer|pediu|faltou|marcou|remarcou|sumiu|disse)\b/,
  /\b(?:ficha|exames?|peso|laudo|prontuario|anamnese|diagnostico) d[ao] (?!(?:paciente|cliente|loja|consultorio|app|vitraa|clinica)s?\b)[a-z]{3,}/,
  // "a Jucilene engordou", com qualquer nome
  /\b(?:emagreceu|engordou|adoeceu|engravidou|faleceu|desmaiou|vomitou|menstruou|foi internad[oa]|foi operad[oa]|operou d[aeo]|foi diagnosticad[oa])\b/,
  /\b(?:pesa|pesou|pesava|pesando) \d/,
  /\b(?:peso|altura)(?: (?:atual|inicial|de|e|=|:))* ?:? ?(?:\d{2,3}\b|\d[.,]\d{2}\b)(?! ?(?:reais|r\$))/,
  /\b(?:esta|ta|estava|tava|ficou|chegou|veio) (?:com|pesando) \d{2,3}(?:[.,]\d+)? ?(?:kg|kilos?|quilos?)\b/,
  /\b(?:perdeu|ganhou|eliminou) (?:[a-z]+ )?\d+(?:[.,]\d+)? ?(?:kg|kilos?|quilos?)\b/,
  /\b\d[.,]\d{2} ?m(?:etros?)? de altura\b/,
  new RegExp(String.raw`\b${EXAM}(?: (?:de|em|esta|ta|deu|foi|=|:|dela|dele|alta|alto|baixa|baixo|glicada|jejum|total))* ?:? ?(?:\d{2,}(?!\d| ?(?:reais|r\$|,\d{2}\b))|\d{1,2}[.,]\d(?!\d))`),
  new RegExp(String.raw`\b(?:ela|ele|dela|dele)\b.{0,50}\b(?:${ILL}|${EXAM}|exames?|peso|laudo|diagnostico)`),
  new RegExp(String.raw`\b(?:${ILL}|${EXAM}|exames?|peso|laudo|diagnostico)\b.{0,20}\b(?:dela|dele)\b`),
  new RegExp(String.raw`\b(?<!\b(?:quem|pacientes|pessoas|clientes) )(?:esta|ta) com (?:muita )?${ILL}`),
  /\b(?:exames?|laudo) (?:deu|deram|voltou|saiu|mostrou|veio|alterad)/,
  // anotação de quem atende: "pct 45a DM2", "masc 52a", "nasc 03/07/1981"
  /\b(?:pcts?|pctes?|pac)\b|\b(?:nasc\w*|dn)\b[ :.]*(?:em )?\d/,
  /\b\d{1,3}a\b/,
  /\b(?:fem\w*|masc\w*|mulher|homem|bebe|nenem|rn|crianca|menin[oa]),? (?:de |com )?\d{1,3} (?:anos|meses|dias|semanas)\b/,
  // peso ao lado da altura ou da idade: "82kg 1,65m 45 anos". "Perca 5 kg em 30 dias" é o programa
  /\b\d{2,3}(?:[.,]\d)? ?(?:kg|kilos?|quilos?)\b.{0,8}(?<!\d)(?:1[.,]\d{2}\b(?! ?(?:reais|r\$))|\d{1,3} (?:anos|meses)\b)/,
  /(?<!\d)1[.,]\d{2} ?m?\b.{0,8}\b\d{2,3}(?:[.,]\d)? ?(?:kg|kilos?|quilos?)\b/,
  /\b\d{1,3} (?:anos|meses)\b.{0,8}\b\d{1,3}(?:[.,]\d)? ?(?:kg|kilos?|quilos?)\b/,
  new RegExp(String.raw`(?<!\b(?:a|ate|de|os|dos|acima de|mais de) )\b\d{1,3} (?:anos|meses)\b.{0,20}\b(?:${ILL}|${DRUG})`),
  /\b[ao] paciente e (?:muito )?(?:diabetic|hipertens|celiac|obes|alergic|gestante|autist|cardiac|vegan)/,
];
/** "Sou a Ana", "meu nome é Ana", "Dra. Ana": quem fala é a dona da loja. "Studio Ana Paula" é o nome do lugar */
const OWNER = new RegExp(String.raw`\b(?:(?:eu )?(?:sou|aqui e|me chamo|meu nome e)(?: [ao])?(?: (?:dra?|doutora?|prof[a]?|nutri|psicolog[oa]|fisio)\.?)?|(?:dra?|nutri|studio|estudio|clinica|consultorio|espaco)\.?(?: d[ao])?) ${NAME}(?: ${NAME})*(?! (?:tem|esta|ta|pesa)\b)`, "g");

/** "Como cadastro um paciente?", "como envio o relatório ao paciente?": pergunta do painel, sobre nenhum paciente */
const ANYONE = /\b(?:como|onde) (?:que )?(?:eu )?[a-z]+ (?:(?:o|a) [a-z]+ (?:ao?|para [oa]|pro|pra|d[oa]) )?(?:uma? |[oa] )?(?:nov[oa] )?paciente(?: nov[oa])?(?=\W*$)/;

/** "consulta da Cleonice", "retorno do Deivison": nome que a lista não tem, com letra maiúscula */
const OF_SOMEONE = /(?:consulta|retorno|sess[ãa]o|dieta|plano|avalia[çc][ãa]o|atendimento|treino|terapia|hor[áa]rio)\s+(?:d[ao]|para\s+[ao]|pr[ao])\s+\p{Lu}\p{Ll}{2,}|(?<![\p{L}])[Oo]?[Aa]?\s*\p{Lu}\p{Ll}{2,}\s+(?:melhorou|piorou|remarcou|desmarcou|passou mal|teve alta)(?![\p{L}])/u;

/** Data com ano que já passou é de nascimento: "16/03/1975", "3-7-81" */
function birth(t: string): boolean {
  const now = new Date().getFullYear();
  return [...t.matchAll(/(?<![\d/])\d{1,2}([/.-])\d{1,2}\1(\d{4}|\d{2})(?!\d)/g)].some(([, , y]) => (y.length === 4 ? Number(y) >= 1900 && Number(y) < now : Number(y) > (now % 100) + 10));
}

/** "•" fica no lugar da palavra que não é da loja, que pode ser um nome */
const WHO = "•";
const LINK = String.raw`(?:(?:a|o|e|=|com|de|da|do|que|ja|ta|esta|tem|fez|faz|toma|usa|muito|pre|nao) )*`;
const WHEN = String.raw`(?:hoje|amanha|ontem|segunda|terca|quarta|quinta|sexta|sabado|domingo|dia \d|\d{1,2} ?h|\d{1,2}[/:]\d)`;
const SOMEONE: readonly RegExp[] = [
  // nome ao lado de doença ou remédio: "a • e celiaca", "ozempic pra •"
  new RegExp(String.raw`${WHO},? ${LINK}(?:${ILL}|${DRUG}|cirurgia)`),
  new RegExp(String.raw`(?:${ILL}|${DRUG}),? (?:(?:a|o|e|para|pra|pro|da|do|na|no|de) )*${WHO}`),
  // de alguém: "retorno da •", "dieta pra •", "marcar • sexta"
  new RegExp(String.raw`\b(?:consultas?|retorno|sessao|dieta|plano|avaliacao|atendimento|treino|terapia|horario|ficha|exames?|agenda|cardapio|receita) (?:d[ao]|pr[ao]|para [ao]?) ?${WHO}`),
  new RegExp(String.raw`\b(?:marc\w+|remarc\w+|desmarc\w+|agend\w+|encaix\w+|atend[io]\w*) (?:(?:a|o|com) )?${WHO}(?: |$).{0,20}${WHEN}`),
  // o que uma pessoa faz: "• remarcou pra sexta"
  new RegExp(String.raw`${WHO} (?:(?:ja|nao|so|hoje|ontem) )*(?:remarcou|desmarcou|marcou|faltou|cancelou|confirmou|sumiu|chegou|voltou|melhorou|piorou|veio|pagou|pediu|emagrec\w+|engord\w+|toma|mandou|perguntou|reclamou)\b`),
  new RegExp(String.raw`${WHO}.{0,12}\b(?:consulta|retorno|sessao)\b.{0,12}${WHEN}`),
];

/** As palavras que não são de quem fala da loja: em loja de saúde, podem ser o nome de um paciente. `known`: os itens e as seções dela */
export function strange(text: string, known: readonly string[] = []): string[] {
  const own = new RegExp(String.raw`^(?:${ILL}|${EXAM}|${DRUG}|hipertensao|glicada|resistencia)$`);
  return unknownWords(plain(text).replace(OWNER, " "), known).filter((w) => !own.test(w));
}

/** A frase fala de uma pessoa: paciente, cliente com nome, doença, exame ou peso de alguém. Na dúvida, sim */
export function speaksOfPerson(text: string): boolean {
  const t = plain(text).replace(OWNER, " ").replace(ANYONE, " ");
  if (PERSON.some((re) => re.test(t)) || OF_SOMEONE.test(text) || birth(t)) return true;
  const names = strange(text);
  if (!names.length) return false;
  const marked = t.replace(new RegExp(String.raw`(?<![a-z])(?:${names.join("|")})(?![a-z])`, "g"), WHO);
  return SOMEONE.some((re) => re.test(marked));
}

/** O que ela digitou nesta conversa. As perguntas são do assistente */
const typed = ({ story, turns }: GuideTalk): string[] => [story, ...turns.map((t) => t.answer)];
/** e a sugestão da tela, que ela pode ter mudado à mão */
const written = (talk: GuideTalk): string[] => [...typed(talk), ...(talk.before ? [...talk.before.items.flatMap((i) => [i.name, i.description, i.section]), ...talk.before.works] : [])];
export const talkOfPerson = (talk: GuideTalk): boolean => written(talk).some(speaksOfPerson);
/** Em loja de saúde só vai para a IA o que dá para ter certeza: fala da loja, e toda palavra que sai (sem o contato) é da loja */
export const staysHere = (talk: GuideTalk, known: readonly string[]): boolean => talkOfPerson(talk) || typed(talk).some((t) => strange(noContact(t), known).length > 0);

/** Na tela da loja de saúde */
export const PRIVATE_NOTE = "Não escreva dados de pacientes aqui.";
const SHOP_ONLY = "Aqui eu cuido só da loja: serviços, preços e horários.";
/** Contou algo de um paciente, e não da loja. `clients`: ela tem a área de Pacientes, que é o lugar disso */
export const personAnswer = (clients: boolean): GuideAnswer => ({
  answer: clients ? `Isso fica na ficha, em Pacientes. Aqui nada foi guardado. ${SHOP_ONLY}` : `${PRIVATE_NOTE} ${SHOP_ONLY}`,
  topics: clients ? ["paciente-novo"] : [],
  support: false,
  source: "rules",
});
