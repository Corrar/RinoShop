import { plain } from "@/lib/item-check/suggest";

/* ==========================================================================
   Que fotos tirar de cada trabalho: até três, concretas, pelo tipo do que foi
   feito. Servem às regras locais e quando a IA não disse fotos que sirvam.
   ========================================================================== */

const BEFORE = "Antes de começar, do mesmo lugar em que vai tirar a de depois";

const SHOTS: readonly (readonly [RegExp, readonly [string, string, string]])[] = [
  [/\b(?:bolos?|tortas?|cupcakes?)\b/, ["O bolo inteiro, de frente, em cima da mesa", "Um detalhe da decoração, bem de perto", "Uma fatia cortada, mostrando o recheio"]],
  [/\b(?:convites?|lembrancinhas?|canecas?|camisetas?|cadernos?|adesivos?|banners?|topos?|personalizad\w+|papelaria)\b/, ["A peça pronta, de frente, com fundo liso", "O nome ou o desenho, bem de perto", "Várias juntas, prontas para entregar"]],
  [/\b(?:costuras?|vestidos?|ajustes?|uniformes?|(?<!guarda[- ])roupas?|bordad\w+|croche|trico|bolsas?|cortinas?)\b/, ["A peça inteira, vestida ou no cabide", "O acabamento por dentro, de perto", "Um detalhe do tecido ou do bordado"]],
  [/\b(?:maquiagem|penteados?|noivas?|sobrancelhas?|cilios)\b/, ["O rosto de frente, com luz da janela", "Um detalhe de perto, como os olhos", "O resultado de lado, mostrando o cabelo"]],
  [/\b(?:sites?|logotipos?|identidade visual|videos?|filmagem)\b/, ["Uma imagem do trabalho pronto, na tela inteira", "Um detalhe de perto", "O trabalho sendo usado pelo cliente"]],
  [/\b(?:fotos?|ensaios?|album|albuns|book)\b/, ["A foto de que você mais gostou desse trabalho", "Uma foto do ambiente, mostrando o lugar", "Um detalhe, como mãos, roupa ou objetos"]],
  [/\b(?:doces|docinhos|brigadeiros?|trufas?|salgad\w+|marmit\w+|cestas?|buffet|mesa (?:de|posta))\b/, ["A mesa ou a bandeja inteira, de frente", "Alguns de perto, para ver o capricho", "A embalagem pronta para entregar"]],
  [/\b(?:festas?|decorac\w+|casamentos?|baloes|balao|eventos?|aniversarios?)\b/, ["O ambiente inteiro montado, antes de os convidados chegarem", "A mesa principal, de frente", "Um detalhe de perto, como as flores ou os balões"]],
  [/\b(?:moveis|movel|cozinhas?|guarda[- ]roupas?|armarios?|painel|bancadas?|marcenaria)\b/, ["O móvel inteiro, já no lugar", "Uma porta ou gaveta aberta, mostrando por dentro", "Um detalhe do acabamento, bem de perto"]],
  [/\b(?:pinturas?|texturas?|grafiato|gesso|papel de parede)\b/, ["O cômodo inteiro, já pintado e limpo", "Um canto ou recorte bem feito, de perto", "O mesmo lugar antes de começar"]],
  [/\b(?:reformas?|pisos?|azulejos?|porcelanatos?|banheiros?|calcadas?|muros?|telhados?|obras?|alvenaria|assentamento)\b/, ["O lugar inteiro, pronto e limpo", "Um detalhe de perto, como o rejunte ou o canto", "O mesmo lugar antes da obra"]],
  [/\b(?:eletric\w+|quadro de (?:luz|energia)|chuveiros?|tomadas?|instalac\w+|ar[- ]condicionado|ventiladores?|ventilador|encan\w+|vazament\w+)\b/, ["O serviço pronto e funcionando", "O acabamento de perto, sem fio ou cano solto", "Como estava antes de você arrumar"]],
  [/\b(?:portao|portoes|grades?|serralheria|esquadrias?|estruturas?|toldos?)\b/, ["A peça inteira, já instalada", "A solda ou o acabamento, de perto", "Ela funcionando, como o portão aberto"]],
  [/\b(?:jardi\w+|poda|grama|paisagismo|rocada)\b/, ["O jardim inteiro, com luz do dia", "Um canto que ficou bonito, de perto", "O mesmo lugar antes do serviço"]],
  [/\b(?:limpeza|faxina|higienizac\w+|lavagem|estofados?|sofas?|tapetes?)\b/, ["A peça ou o cômodo inteiro, já limpo", "Um pedaço de perto, onde a sujeira aparecia", "O mesmo lugar antes de limpar"]],
  [/\b(?:funilaria|polimento|vitrificac\w+|pneus?|motor|carros?|motos?|estetica automotiva|insulfilm|envelopamento)\b/, ["O carro inteiro, de lado, com luz do dia", "A parte arrumada, de perto", "A mesma parte antes do serviço"]],
  [/\b(?:unhas?|manicure|pedicure|esmaltac\w+|alongamento)\b/, ["As duas mãos juntas, com fundo liso", "Uma unha bem de perto, mostrando o desenho", "A mão apoiada, com luz da janela"]],
  [/\b(?:cortes?|cabelos?|luzes|mechas?|progressiva|escova|barbas?|colorac\w+|trancas?|megahair)\b/, ["O cabelo pronto, de frente", "O cabelo de costas ou de lado", "Um detalhe de perto, com luz da janela"]],
  [/\b(?:tatuagens?|tatuagem|piercings?)\b/, ["A tatuagem inteira, de frente", "O traço bem de perto", "O desenho no papel, ao lado do resultado"]],
  [/\b(?:banho|tosa|tosas|cachorros?|gatos?|pets?)\b/, ["O bichinho pronto, de frente, na altura dele", "Um detalhe da tosa, de perto", "Ele antes do banho, no mesmo lugar"]],
  [/\b(?:projetos?|plantas?|maquetes?|arquitet\w+|interiores)\b/, ["O ambiente pronto, visto da porta", "Um detalhe que o cliente elogiou", "A planta ou o desenho do projeto"]],
];
const HEALTH: readonly string[] = ["A sala de atendimento, limpa e arrumada", "Os aparelhos que você usa", "A entrada, para a pessoa reconhecer o lugar"];
const ANY: readonly string[] = ["O trabalho inteiro, de frente, com luz do dia", "Um detalhe bem feito, de perto", "O trabalho sendo usado ou já no lugar"];
const ANY_BOTH: readonly string[] = [BEFORE, "Depois de pronto, do mesmo lugar", "Um detalhe do resultado, de perto"];

/** Até três fotos para este trabalho. Com antes e depois, a primeira é sempre a de antes. Saúde mostra o espaço, nunca o paciente */
export function shotsFor(title: string, { both, health }: { both: boolean; health: boolean }): string[] {
  if (health) return [...HEALTH];
  const own = SHOTS.find(([re]) => re.test(plain(title)))?.[1];
  if (!both) return [...(own ? own.filter((s) => !/\bantes d/i.test(s) || /convidados/.test(s)) : ANY)];
  return own ? [BEFORE, own[0], own[1]] : [...ANY_BOTH];
}
