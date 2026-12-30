import { normalize } from "./utils";

/**
 * Ilustrações (emoji coloridos) para quando a loja ainda não enviou fotos.
 * Usado em miniaturas de produto, categorias e capas — dá o visual "apetitoso"
 * de app de delivery sem depender de banco de imagens.
 */

// ordem importa: termos mais específicos primeiro
const PRODUCT_RULES: [RegExp, string][] = [
  // foto e vídeo como serviço (não "video game", "fotocópia" nem "caneca com foto"); antes de "smash" e "aniversário"
  [/\bfilmage(m|ns)\b|\bvideo ?makers?\b|^videos? (curto|institucional|(de|do|da|para) (festas?|eventos?|casamentos?|aniversarios?|formaturas?|empresas?|redes sociais))\b/, "🎥"],
  [/^fotos? ?(\d|(de|do|da|para|com|em|profissiona(l|is)|impressas?|editadas?)\b|$)|^fotografias?\b|\bensaios? (fotografic|gestante|newborn|smash|infantil|externo|feminino|de (recem|gestante|bebe|casal|familia|\d))|\bcobertura (fotografica|de (eventos?|festas?|casamentos?))\b/, "📷"],
  [/x.?tudo|burger|hamburg|smash/, "🍔"],
  [/pizza/, "🍕"],
  [/esfiha|esfirra/, "🫓"],
  [/batata|mandioca|porcao/, "🍟"],
  [/milkshake|shake/, "🥤"],
  [/refri|refrigerante|suco|caldo de cana/, "🧃"],
  // água de beber (não a oxigenada nem a sanitária) e refrigerante vendido pela marca
  [/\bagua$|\bagua (mineral|com gas|sem gas|[cs]\W+gas|tonica|de coco)|\bh2o\b|\btonica lata\b|\bcoca.?cola\b|\bguarana\b(?! em po)|\b(fanta|sprite|pepsi|schweppes|energetico|red.?bull)\b/, "🥤"],
  [/cerveja|chopp/, "🍺"],
  [/acai|cupuacu|copo da felicidade/, "🍇"],
  [/sorvete|gelato/, "🍦"],
  [/\bbolos?\b/, "🎂"],
  [/pudim/, "🍮"],
  [/brigadeiro|chocolate|docinho/, "🍫"],
  [/pao de queijo/, "🧀"],
  [/\bpao\b|baguete/, "🥖"],
  [/cafe|cappuccino/, "☕"],
  [/coxinha|salgado/, "🍗"],
  [/pastel/, "🥟"],
  [/lasanha|nhoque|massa|macarrao|espaguete/, "🍝"],
  [/marmita|marmitex|self.?service|prato feito|almoco/, "🍱"],
  [/espetinho|churrasco/, "🍢"],
  [/picanha|carne|acougue|alcatra|costela/, "🥩"],
  [/arroz|feijao/, "🍚"],
  [/banana|fruta|hortifruti/, "🍌"],
  [/cesta/, "🧺"],
  [/gelo/, "🧊"],
  [/carvao/, "🔥"],
  [/fralda|bebe|body|enxoval/, "🍼"],
  [/protetor|creme|hidratante|perfum/, "🧴"],
  [/soro|curativo/, "🩹"],
  [/pressao|afericao|glicemia/, "🩺"],
  [/dipirona|losartana|vitamina|remedio|medicamento|generico|\bmg\b|comprimido/, "💊"],
  [/vestido/, "👗"],
  [/calca|jeans/, "👖"],
  [/camiseta|camisa|blusa/, "👕"],
  [/conjunto|alfaiataria/, "👚"],
  [/bermuda|short/, "🩳"],
  [/moletom|jaqueta|casaco/, "🧥"],
  [/tenis/, "👟"],
  [/chinelo|sandalia|slide/, "🩴"],
  [/bota/, "🥾"],
  [/manicure|pedicure|unha/, "💅"],
  [/barba/, "🧔"],
  [/sobrancelha|maquiagem/, "✨"],
  [/corte|escova|cabelo|progressiva/, "💇"],
  [/limpeza de pele/, "✨"],
  [/clareamento|dente|dental|dentari|profilaxia|aparelho|implante/, "🦷"],
  [/limpeza/, "🧽"],
  [/oculos|armacao|lente/, "👓"],
  [/\bracao gado|sal mineral|\bgado\b/, "🐄"],
  // a palavra inteira: "decoracao" termina em "racao"
  [/\brac(ao|oes)\b|petisco/, "🦴"],
  [/banho|tosa/, "🛁"],
  [/areia/, "🐈"],
  [/cimento|tijolo|piso/, "🧱"],
  [/tinta/, "🎨"],
  [/chuveiro/, "🚿"],
  [/colchao|cama/, "🛏️"],
  [/sofa/, "🛋️"],
  [/carregador|cabo/, "🔌"],
  [/pelicula|tela|celular|capinha/, "📱"],
  [/oleo/, "🛢️"],
  [/alinhamento|balanceamento|pneu/, "🛞"],
  [/lavagem|higienizacao|polimento/, "🧽"],
  [/cartao de visita|impress/, "📇"],
  [/banner|adesivo/, "🪧"],
  [/visita tecnica|reparo|instalacao/, "🔧"],
  [/festa|aniversario/, "🎉"],
  [/caderno|papelaria|escolar/, "📓"],
  [/consulta|avaliacao/, "📋"],
  [/combo/, "🍔"],
  [/bebida/, "🥤"],
];

const CATEGORY_EMOJI: Record<string, string> = {
  restaurantes: "🍽️",
  lanches: "🍔",
  pizzarias: "🍕",
  "acai-e-doces": "🍨",
  padarias: "🥐",
  mercados: "🛒",
  farmacias: "💊",
  moda: "👗",
  calcados: "👟",
  beleza: "💇‍♀️",
  saude: "🩺",
  pet: "🐶",
  "casa-e-construcao": "🔨",
  eletronicos: "📱",
  automotivo: "🚗",
  servicos: "🛠️",
  agro: "🚜",
  presentes: "🎁",
};

// categorias criadas pelo admin: deriva do ícone escolhido
const ICON_EMOJI: Record<string, string> = {
  Apple: "🍎", Baby: "🍼", Beef: "🥩", Beer: "🍺", Book: "📚", Briefcase: "💼", Cake: "🎂", Car: "🚗",
  Coffee: "☕", Croissant: "🥐", Dog: "🐶", Dumbbell: "🏋️", Flower2: "💐", Footprints: "👟", Fuel: "⛽",
  Gem: "💎", Gift: "🎁", GraduationCap: "🎓", Hammer: "🔨", HeartPulse: "❤️‍🩹", Home: "🏠",
  IceCreamCone: "🍦", Laptop: "💻", PawPrint: "🐾", Pill: "💊", Pizza: "🍕", Sandwich: "🥪",
  Scissors: "✂️", Shirt: "👕", ShoppingBag: "🛍️", ShoppingBasket: "🧺", Smartphone: "📱", Sofa: "🛋️",
  Sparkles: "✨", Stethoscope: "🩺", Store: "🏪", Tractor: "🚜", Truck: "🚚", Utensils: "🍽️", Wrench: "🔧",
};

export function categoryEmoji(category: { slug: string; icon?: string | null }): string {
  return CATEGORY_EMOJI[category.slug] ?? (category.icon ? ICON_EMOJI[category.icon] : undefined) ?? "🏪";
}

/** Curso não segue as regras de nome: "Inglês" cairia na ferramenta do ramo Serviços */
export const COURSE_EMOJI = "🎓";

export function productEmoji(
  product: { name: string; section?: string | null; tags?: string | null },
  category?: { slug: string; icon?: string | null } | null,
  /** ramo gravado: na loja de foto e vídeo tudo é foto ou vídeo ("Casamento", "Álbum", "Smash the cake") */
  serviceKind?: string | null,
): string {
  if (serviceKind === "photo") return /\bvideos?|\bfilma|\breels\b/.test(normalize(product.name)) ? "🎥" : "📷";
  // o nome manda: "Lasanha" na seção "Pizzas" continua sendo lasanha; seção e tags só desempatam
  const name = normalize(product.name);
  // no dentista, "Limpeza" sozinha é a dos dentes
  if (/^limpezas?$/.test(name) && (category?.slug === "saude" || serviceKind === "health")) return "🦷";
  for (const [re, emoji] of PRODUCT_RULES) if (re.test(name)) return emoji;
  // "Decoração para mesa": o nome diz o que é; como seção ("Decoração" de uma loja de móveis) não quer dizer festa
  if (/^decorac(ao|oes)\b/.test(name)) return "🎉";
  const extra = normalize(`${product.section ?? ""} ${product.tags ?? ""}`);
  for (const [re, emoji] of PRODUCT_RULES) if (re.test(extra)) return emoji;
  return category ? categoryEmoji(category) : "🛍️";
}
