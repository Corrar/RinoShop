import type { ChargeTrade } from "@/lib/charge-mode";

/** Um começo pronto para tocar. `label` cabe num botão no celular */
export type StoryExample = { label: string; text: string };

/* Casos comuns de cada ramo, contados como o dono contaria. Sem preço: o do exemplo iria parar na loja de alguém */
const EXAMPLES: Record<ChargeTrade, readonly StoryExample[]> = {
  sweets: [
    { label: "Bolo e fatia", text: "Faço bolo de festa por encomenda, com 3 dias de prazo, e vendo fatia na sexta." },
    { label: "Doces e salgados", text: "Vendo brigadeiro, beijinho e coxinha para festa, por cento e meio cento. O cliente escolhe os sabores." },
    { label: "Pães e café", text: "Tenho uma padaria. Vendo pão por quilo, salgado por unidade e bolo caseiro inteiro." },
    { label: "Mesa de festa", text: "Monto mesa de doces para casamento e aniversário. Cada festa é diferente, então faço orçamento." },
  ],
  food: [
    { label: "Marmita", text: "Vendo marmita pequena, média e grande de segunda a sexta. O cliente escolhe a carne." },
    { label: "Lanches e bebidas", text: "Tenho uma lanchonete com hambúrguer, porção de batata, suco e refrigerante." },
    { label: "Pizza", text: "Faço pizza grande e broto, com vários sabores, e entrego à noite." },
    { label: "Comida para eventos", text: "Faço almoço e churrasco para festas e empresas. O valor muda com o número de pessoas." },
  ],
  fashion: [
    { label: "Loja de roupas", text: "Vendo vestido, blusa e calça feminina do P ao GG, em várias cores." },
    { label: "Calçados", text: "Vendo tênis, sandália e chinelo, do 34 ao 44." },
    { label: "Ajuste de roupas", text: "Faço barra de calça e ajuste de vestido. O valor muda com a peça." },
    { label: "Uniformes", text: "Faço uniforme para empresas e escolas. O preço depende da quantidade e da estampa." },
  ],
  retail: [
    { label: "Presentes", text: "Vendo caneca, quadro e cesta de presente. A cesta muda de preço com o que vai dentro." },
    { label: "Personalizados", text: "Faço caneca, camiseta e convite com o tema do cliente. Convite sai por quantidade." },
    { label: "Material de construção", text: "Vendo cimento, tinta, piso por metro quadrado e fio por metro." },
    { label: "Muitos produtos", text: "Tenho uma loja com muitos produtos e o estoque muda toda semana. O cliente pergunta o que quer." },
  ],
  beauty: [
    { label: "Cabelo", text: "Sou cabeleireira. Faço corte, escova, luzes e progressiva. Luzes e progressiva mudam com o tamanho do cabelo." },
    { label: "Barbearia", text: "Tenho uma barbearia. Faço corte, barba e os dois juntos, com hora marcada." },
    { label: "Unhas e sobrancelha", text: "Faço manicure, pedicure e sobrancelha com hora marcada, e tenho pacote de 4 sessões." },
    { label: "Noivas", text: "Faço cabelo e maquiagem para noivas e madrinhas. Combino o preço com cada uma." },
  ],
  pet: [
    { label: "Banho e tosa", text: "Dou banho e faço tosa em cachorro pequeno, médio e grande. O preço muda com o porte." },
    { label: "Hotelzinho", text: "Cuido de cachorro na minha casa quando o dono viaja. Cobro por dia." },
    { label: "Passeio", text: "Passeio com cachorros de manhã e à tarde. Cobro por hora." },
  ],
  auto: [
    { label: "Lavagem", text: "Lavo carro e moto. Faço lavagem simples e completa, e a completa muda com o tamanho do carro." },
    { label: "Polimento", text: "Faço polimento, higienização de bancos e vitrificação, com hora marcada." },
    { label: "Funilaria e pintura", text: "Faço funilaria e pintura. Só dou o preço depois de ver o carro." },
  ],
  install: [
    { label: "Pintura", text: "Sou pintor e cobro por metro quadrado. Também faço textura e já pintei muitas casas." },
    { label: "Elétrica", text: "Sou eletricista. Troco tomada e chuveiro, instalo luminária e faço a parte elétrica da obra." },
    { label: "Ar-condicionado", text: "Instalo, limpo e conserto ar-condicionado. A instalação muda com o aparelho e o local." },
    { label: "Reformas", text: "Sou pedreiro. Faço reforma, assento piso e trabalho por diária também." },
  ],
  health: [
    { label: "Consulta", text: "Atendo com hora marcada. Faço primeira consulta e retorno, no consultório e por vídeo." },
    { label: "Sessões", text: "Faço fisioterapia. Tenho avaliação, sessão avulsa e pacote de 10 sessões." },
    { label: "Cuidador", text: "Cuido de idosos em casa, por hora ou por dia." },
  ],
  project: [
    { label: "Projeto de casa", text: "Faço projeto de casa e de reforma. Cada projeto tem um orçamento, e quero mostrar os que já fiz." },
    { label: "Interiores", text: "Faço projeto de interiores e consultoria por hora. Tenho fotos de trabalhos prontos." },
    { label: "Laudos e plantas", text: "Faço planta baixa, laudo e regularização de imóvel. O valor muda com o tamanho." },
  ],
  photo: [
    { label: "Ensaios", text: "Fotografo gestante, família e aniversário. Tenho pacote de 10 e de 20 fotos." },
    { label: "Casamentos", text: "Fotografo e filmo casamento e formatura. Faço orçamento, porque cada evento é diferente." },
    { label: "Fotos de produto", text: "Tiro foto de produto e de comida para lojas, e gravo vídeo curto para redes sociais." },
  ],
  other: [
    { label: "Aulas", text: "Dou aula de inglês em turma, com mensalidade, e aula particular por hora." },
    { label: "Frete e mudança", text: "Faço carreto e mudança. O carreto muda com a distância e a mudança é por orçamento." },
    { label: "Limpeza", text: "Faço faxina por dia em casa e em escritório, e limpeza depois de obra." },
    { label: "Festas", text: "Alugo mesa, cadeira e brinquedo para festa, e faço decoração com o tema do cliente." },
  ],
};

/** Onde a loja se encaixa além do ramo. `shop`: a categoria da loja de produtos (o slug); `agendaOn`: já usa a agenda */
export type ExamplePlace = { vehicles?: boolean; shop?: string; agendaOn?: boolean };
/* Loja de produtos é muita coisa: quem vende mantimento não se vê em caneca e convite. Sem lista própria, valem as de cima */
const SHOPS: Record<string, readonly StoryExample[]> = {
  mercados: [
    { label: "Mercearia", text: "Tenho uma mercearia. Vendo arroz, feijão, café, óleo e açúcar." },
    { label: "Por quilo", text: "Vendo banana, tomate e batata por quilo, e ovo por dúzia." },
    { label: "Muitos produtos", text: "Tenho um mercado com muitos produtos e o estoque muda toda semana. O cliente pergunta o que quer." },
  ],
  farmacias: [
    { label: "Higiene e beleza", text: "Vendo fralda, xampu, protetor solar e escova de dente." },
    { label: "Bebê", text: "Vendo mamadeira, chupeta e pomada para assadura." },
    { label: "Muitos produtos", text: "Tenho uma loja com muitos produtos e o estoque muda toda semana. O cliente pergunta o que quer." },
  ],
  "casa-e-construcao": [
    { label: "Material de construção", text: "Vendo cimento, tinta, piso por metro quadrado e fio por metro." },
    { label: "Móveis", text: "Vendo mesa, cadeira, guarda-roupa e colchão." },
    { label: "Muitos produtos", text: "Tenho uma loja com muitos produtos e o estoque muda toda semana. O cliente pergunta o que quer." },
  ],
  eletronicos: [
    { label: "Acessórios de celular", text: "Vendo capinha, película, carregador e fone. A capinha muda com o modelo do celular." },
    { label: "Celulares", text: "Vendo celular novo e usado, com 64 e 128 GB." },
    { label: "Informática", text: "Vendo mouse, teclado, cabo e pen drive." },
  ],
  agro: [
    { label: "Ração", text: "Vendo ração para cachorro, gato e galinha, em saco e por quilo." },
    { label: "Plantio", text: "Vendo semente, adubo, mangueira por metro e ferramenta." },
    { label: "Muitos produtos", text: "Tenho uma loja com muitos produtos e o estoque muda toda semana. O cliente pergunta o que quer." },
  ],
};

/* Dúvidas que todo mundo tem, no jeito de cada ramo. Tocar escreve a pergunta na caixa, como a história */
const PHOTO: StoryExample = { label: "A foto não vai", text: "A foto do produto não vai" };
const PHOTO_SERVICE: StoryExample = { label: "A foto não vai", text: "A foto não vai" };
const WORKS: StoryExample = { label: "Como mostro meus trabalhos?", text: "Como mostro meus trabalhos?" };
const HALF: StoryExample = { label: "Como coloco meio a meio?", text: "Como coloco meio a meio?" };
const SIZES: StoryExample = { label: "Como coloco tamanho e cor?", text: "Como coloco tamanho e cor?" };
const COUNTER: StoryExample = { label: "Vendi na loja, e agora?", text: "Vendi na loja. Como tiro do app?" };
const PERKG: StoryExample = { label: "Como vendo por quilo?", text: "Como vendo por quilo?" };
const HOURS: StoryExample = { label: "Como marco horários?", text: "Como o cliente marca um horário?" };

const RAN_OUT: StoryExample = { label: "Acabou um item, e agora?", text: "Acabou um item. O que eu faço?" };
const STOCK: StoryExample = { label: "Como controlo o estoque?", text: "Como controlo o estoque?" };
const DAY_OFF: StoryExample = { label: "Como fecho um dia?", text: "Como fecho a agenda em um dia de folga?" };

const VEHICLE: StoryExample = { label: "Como anuncio um carro?", text: "Como anuncio um carro ou uma moto?" };

/** Duas dúvidas de exemplo, que fazem sentido para a loja */
export function askExamples(trade: ChargeTrade, { vehicles = false, shop = "", agendaOn = false }: ExamplePlace = {}): readonly [StoryExample, StoryExample] {
  if (vehicles && trade === "retail") return [VEHICLE, PHOTO_SERVICE];
  if (trade === "food") return [HALF, PHOTO];
  if (trade === "sweets") return [PERKG, PHOTO];
  if (trade === "fashion") return [SIZES, COUNTER];
  if (trade === "retail" && shop === "mercados") return [RAN_OUT, PERKG];
  if (trade === "retail") return [SHOPS[shop] ? STOCK : SIZES, PHOTO];
  // saúde não mostra trabalho pronto como propaganda
  return [trade !== "health" ? WORKS : agendaOn ? DAY_OFF : HOURS, PHOTO_SERVICE];
}

const VEHICLES: StoryExample = { label: "Venda de carros", text: "Vendo carros e motos usados. Aceito troca e financio." };

const PARTS: StoryExample = { label: "Peças e acessórios", text: "Vendo pneu, bateria e acessórios para carro. O preço muda com o modelo." };

/** Garagem é loja comum no cadastro, mas presente e convite não são o caso dela */
export const storyExamples = (trade: ChargeTrade, { vehicles = false, shop = "" }: ExamplePlace = {}): readonly StoryExample[] =>
  vehicles ? [VEHICLES, ...(trade === "retail" ? [PARTS, EXAMPLES.auto[0]] : EXAMPLES[trade])].slice(0, 4) : ((trade === "retail" && SHOPS[shop]) || EXAMPLES[trade]);

/* O pedido de mudança que faz sentido no ramo. Até 29 letras: cabe em uma linha no celular */
const CHANGE: Record<ChargeTrade, string> = {
  sweets: "também vendo por quilo",
  food: "também vendo suco",
  fashion: "também tenho do 34 ao 44",
  retail: "também vendo por metro",
  beauty: "também faço sobrancelha",
  pet: "também faço só o banho",
  auto: "também faço polimento",
  install: "também cobro por diária",
  health: "também atendo em casa",
  project: "também cobro por hora",
  photo: "também gravo vídeo",
  other: "também cobro por hora",
};
const SHOP_CHANGE: Record<string, string> = { mercados: "também vendo por quilo", farmacias: "também vendo fralda", eletronicos: "também vendo fone", agro: "também vendo por quilo" };
export const changeExample = (trade: ChargeTrade, { vehicles = false, shop = "" }: ExamplePlace = {}) => `Ex.: ${trade !== "retail" ? CHANGE[trade] : vehicles ? "também vendo peças" : (SHOP_CHANGE[shop] ?? CHANGE.retail)}`;
