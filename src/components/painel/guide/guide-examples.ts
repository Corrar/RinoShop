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

const VEHICLES: StoryExample = { label: "Venda de carros", text: "Vendo carros e motos usados. Aceito troca e financio." };

/** `vehicles`: a loja vende veículos */
export const storyExamples = (trade: ChargeTrade, vehicles = false): readonly StoryExample[] => (vehicles ? [VEHICLES, ...EXAMPLES[trade]].slice(0, 4) : EXAMPLES[trade]);
