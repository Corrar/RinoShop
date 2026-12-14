/* Seed de demonstração do Vitraa
   Local (`npm run db:seed`): APAGA tudo e recria. Contas (senha rinoshop123):
   - admin@rinoshop.app → ADMIN · lojista@rinoshop.app → MERCHANT · cliente@rinoshop.app → CUSTOMER
   Produção (`tsx prisma/seed.ts --if-empty`, roda no build da Vercel): só popula
   um banco VAZIO, não cria o admin de demonstração e usa senhas aleatórias nas
   contas demo. O admin real é ativado em /ativar-admin (ADMIN_SETUP_TOKEN) ou com scripts/create-admin.ts.
*/
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";

const IF_EMPTY = process.argv.includes("--if-empty");
const PRODUCTION = Boolean(process.env.VERCEL || process.env.RENDER) || process.env.NODE_ENV === "production";
/** Produção cria só a base (categorias, planos, mídias, configurações); lojas demo só com SEED_DEMO=1 */
const BASE_ONLY = PRODUCTION && process.env.SEED_DEMO !== "1";

const db = new PrismaClient();

const DAY = 86_400_000;
const now = new Date();
const daysAgo = (n: number) => new Date(now.getTime() - n * DAY);
const daysAhead = (n: number) => new Date(now.getTime() + n * DAY);
let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

type H = Record<string, [string, string][]>;
const comercial: H = {
  "1": [["08:00", "18:00"]], "2": [["08:00", "18:00"]], "3": [["08:00", "18:00"]],
  "4": [["08:00", "18:00"]], "5": [["08:00", "18:00"]], "6": [["08:00", "12:30"]],
};
const restaurante: H = {
  "0": [["11:00", "15:00"]], "2": [["11:00", "14:30"], ["18:30", "23:00"]], "3": [["11:00", "14:30"], ["18:30", "23:00"]],
  "4": [["11:00", "14:30"], ["18:30", "23:00"]], "5": [["11:00", "14:30"], ["18:30", "23:30"]], "6": [["11:00", "15:00"], ["18:30", "23:59"]],
};
const noite: H = {
  "0": [["18:00", "23:30"]], "2": [["18:00", "23:30"]], "3": [["18:00", "23:30"]], "4": [["18:00", "23:30"]],
  "5": [["18:00", "00:30"]], "6": [["18:00", "00:30"]],
};
const mercado: H = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), d === 0 ? [["07:00", "13:00"]] : [["07:00", "21:00"]]])) as H;
const farmacia: H = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["07:00", "22:00"]]])) as H;
const padaria: H = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["05:30", "20:00"]]])) as H;

const categories = [
  { slug: "restaurantes", name: "Restaurantes", icon: "Utensils", color: "#EE5641", keywords: "comida,almoco,almoço,marmita,self service,prato feito,pf,jantar,refeicao" },
  { slug: "lanches", name: "Lanches", icon: "Sandwich", color: "#FFB938", keywords: "lanche,hamburguer,hamburger,burger,x-tudo,xis,hot dog,cachorro quente,pastel,salgado" },
  { slug: "pizzarias", name: "Pizzarias", icon: "Pizza", color: "#FF7A45", keywords: "pizza,esfiha,calzone,massa" },
  { slug: "acai-e-doces", name: "Açaí e Doces", icon: "IceCreamCone", color: "#C9B8FF", keywords: "acai,açaí,sorvete,doce,bolo,sobremesa,milkshake,confeitaria,chocolate" },
  { slug: "padarias", name: "Padarias e Cafés", icon: "Croissant", color: "#E8C38A", keywords: "pao,pão,cafe,café,padaria,frios,bolo,salgado,cafeteria" },
  { slug: "mercados", name: "Mercados", icon: "ShoppingBasket", color: "#12B886", keywords: "mercado,supermercado,mercearia,hortifruti,verdura,fruta,acougue,açougue,carne,bebida" },
  { slug: "farmacias", name: "Farmácias", icon: "Pill", color: "#6CC4FF", keywords: "farmacia,drogaria,remedio,remédio,medicamento,generico,perfumaria,dermocosmetico" },
  { slug: "moda", name: "Moda e Roupas", icon: "Shirt", color: "#DE48AD", keywords: "roupa,roupas,vestuario,moda,camiseta,calca,calça,vestido,jeans,boutique,loja de roupa,infantil,fitness" },
  { slug: "calcados", name: "Calçados", icon: "Footprints", color: "#B78BFF", keywords: "sapato,tenis,tênis,chinelo,sandalia,bota,calcado" },
  { slug: "beleza", name: "Beleza e Estética", icon: "Scissors", color: "#FF8FB1", keywords: "salao,salão,cabelo,cabeleireiro,barbearia,barba,manicure,unha,estetica,maquiagem,sobrancelha" },
  { slug: "saude", name: "Saúde", icon: "Stethoscope", color: "#4FD1C5", keywords: "clinica,clínica,medico,médico,dentista,odonto,fisioterapia,psicologo,laboratorio,exame,otica,ótica" },
  { slug: "pet", name: "Pet Shop", icon: "PawPrint", color: "#F6AD55", keywords: "pet,cachorro,gato,racao,ração,veterinario,banho e tosa,agropet" },
  { slug: "casa-e-construcao", name: "Casa e Construção", icon: "Hammer", color: "#A0AEC0", keywords: "material de construcao,construção,tinta,ferragem,eletrica,hidraulica,cimento,madeira,moveis,móveis,decoracao" },
  { slug: "eletronicos", name: "Celulares e Eletrônicos", icon: "Smartphone", color: "#7F9CF5", keywords: "celular,smartphone,capinha,assistencia tecnica,conserto,informatica,computador,notebook,eletronico" },
  { slug: "automotivo", name: "Automotivo", icon: "Car", color: "#90A4AE", keywords: "mecanica,mecânico,oficina,auto pecas,peças,pneu,borracharia,lava jato,lavagem,moto,posto,combustivel" },
  { slug: "servicos", name: "Serviços", icon: "Wrench", color: "#BCBAB4", keywords: "servico,eletricista,encanador,contabilidade,grafica,gráfica,chaveiro,costureira,frete,mudança" },
  { slug: "agro", name: "Agro e Rural", icon: "Tractor", color: "#9AE6B4", keywords: "agropecuaria,agro,rural,semente,adubo,fazenda,sitio,veterinaria" },
  { slug: "presentes", name: "Presentes e Utilidades", icon: "Gift", color: "#FBD38D", keywords: "presente,papelaria,bazar,utilidades,brinquedo,festa,artigos,variedades" },
  // quem escolhe só "Outro" no cadastro entra aqui (a equipe pode mover a loja depois)
  { slug: "outros", name: "Outros", icon: "Store", color: "#BCBAB4", keywords: "outros,diversos,variados" },
];

type SeedProduct = [name: string, price: number, section: string, desc?: string, promo?: number, rx?: boolean];
type SeedStore = {
  name: string; cat: string; tagline: string; desc: string; color: string; hood: string; address: string;
  hours: H; tags: string; delivery?: boolean; fee?: number; time?: [number, number]; price?: number; verified?: boolean;
  instagram?: string; products: SeedProduct[];
  coupons?: { code: string; title: string; type: string; value: number; min?: number; days?: number }[];
};

const stores: SeedStore[] = [
  { name: "Burguer do Zé", cat: "lanches", tagline: "Smash burger artesanal no pão brioche", desc: "Hambúrgueres artesanais feitos na chapa, batata rústica e milkshakes. Desde 2015 no coração de Rinópolis.", color: "#FFB938", hood: "Centro", address: "Rua Sete de Setembro, 412", hours: noite, tags: "hamburguer,smash,batata frita,milkshake,x-tudo,lanche", delivery: true, fee: 500, time: [30, 45], price: 2, verified: true, instagram: "burguerdoze",
    products: [["Smash Duplo", 2890, "Burgers", "Dois blends de 90g, cheddar, cebola caramelizada", 2490], ["X-Tudo da Casa", 3290, "Burgers", "Blend 150g, bacon, ovo, presunto, queijo, salada"], ["Burger Costela", 3490, "Burgers", "Costela desfiada, barbecue e queijo prato"], ["Batata Rústica", 1890, "Acompanhamentos", "Com alecrim e páprica"], ["Milkshake Ovomaltine", 1990, "Bebidas", "500ml"], ["Combo Família", 9990, "Combos", "4 burgers + 2 batatas + refri 2L", 8990]],
    coupons: [{ code: "ZE10", title: "10% em todo o cardápio", type: "PERCENT", value: 10, days: 20 }, { code: "FRETEZERO", title: "Entrega grátis acima de R$ 50", type: "FREE_DELIVERY", value: 0, min: 5000, days: 10 }] },
  { name: "Cantina da Nonna", cat: "restaurantes", tagline: "Comida caseira e massas frescas", desc: "Self-service no almoço e massas à la carte no jantar. Tempero de vó, ingredientes da região.", color: "#EE5641", hood: "Centro", address: "Av. Brasil, 1020", hours: restaurante, tags: "self service,massa,lasanha,almoço,marmitex,prato feito", delivery: true, fee: 400, time: [35, 50], price: 2, verified: true, instagram: "cantinadanonna",
    products: [["Marmitex Grande", 2490, "Almoço", "Arroz, feijão, 2 carnes, salada e guarnição"], ["Lasanha à Bolonhesa", 4290, "Massas", "Serve 2 pessoas"], ["Nhoque ao Sugo", 3690, "Massas"], ["Self-service (kg)", 6990, "Almoço", "Preço por quilo"], ["Pudim de Leite", 1290, "Sobremesas"]],
    coupons: [{ code: "NONNA5", title: "R$ 5 OFF no pedido", type: "FIXED", value: 500, min: 2000, days: 15 }] },
  { name: "Pizzaria Forno a Lenha", cat: "pizzarias", tagline: "Pizza napolitana no forno a lenha", desc: "Massa de fermentação natural, 48h. Mais de 40 sabores, bordas recheadas e esfihas.", color: "#FF7A45", hood: "Vila Nova", address: "Rua Tiradentes, 88", hours: noite, tags: "pizza,esfiha,borda recheada,calzone,forno a lenha", delivery: true, fee: 600, time: [40, 60], price: 2, verified: true, instagram: "fornoalenharino",
    products: [["Pizza Calabresa G", 5490, "Pizzas", "8 fatias", 4790], ["Pizza Margherita G", 5290, "Pizzas"], ["Pizza Quatro Queijos G", 5990, "Pizzas"], ["Pizza Chocolate com Morango", 5490, "Pizzas Doces"], ["Esfiha de Carne", 590, "Esfihas"], ["Refrigerante 2L", 1390, "Bebidas"]],
    coupons: [{ code: "PIZZA2", title: "2ª pizza com 30% OFF", type: "PERCENT", value: 30, days: 25 }] },
  { name: "Açaí Tropical", cat: "acai-e-doces", tagline: "Açaí cremoso com +30 complementos", desc: "Monte seu açaí do seu jeito. Cupuaçu, sorvetes e milkshakes.", color: "#C9B8FF", hood: "Centro", address: "Praça da Matriz, 15", hours: { "0": [["13:00", "22:00"]], "1": [["13:00", "22:00"]], "2": [["13:00", "22:00"]], "3": [["13:00", "22:00"]], "4": [["13:00", "22:00"]], "5": [["13:00", "23:00"]], "6": [["13:00", "23:00"]] }, tags: "açaí,acai,sorvete,cupuaçu,milkshake,sobremesa", delivery: true, fee: 300, time: [20, 35], price: 1, verified: true, instagram: "acaitropicalrino",
    products: [["Açaí 500ml", 1990, "Açaí", "Com 3 complementos"], ["Açaí 700ml", 2590, "Açaí", "Com 4 complementos", 2290], ["Copo da Felicidade", 2290, "Especiais"], ["Milkshake 400ml", 1590, "Bebidas"]],
    coupons: [{ code: "ACAI15", title: "15% OFF no açaí de 700ml", type: "PERCENT", value: 15, days: 12 }] },
  { name: "Padaria Pão Nosso", cat: "padarias", tagline: "Pão quentinho toda hora", desc: "Pães artesanais, frios, café da manhã completo e bolos caseiros por encomenda.", color: "#E8C38A", hood: "Centro", address: "Rua XV de Novembro, 230", hours: padaria, tags: "pão francês,café da manhã,bolo,frios,salgados,café", delivery: false, price: 1, verified: true,
    products: [["Pão Francês (kg)", 1690, "Pães"], ["Bolo de Cenoura", 2490, "Bolos"], ["Coxinha", 650, "Salgados"], ["Café Coado", 450, "Cafés"], ["Pão de Queijo (kg)", 4590, "Pães"]],
    coupons: [{ code: "CAFE", title: "Café grátis na compra de 2 salgados", type: "GIFT", value: 0, days: 30 }] },
  { name: "Supermercado Bom Preço", cat: "mercados", tagline: "Tudo pra sua casa, com preço baixo", desc: "Mercearia, açougue, hortifruti, bebidas e limpeza. Entrega na cidade toda.", color: "#12B886", hood: "Jardim Alvorada", address: "Av. Rio Branco, 1500", hours: mercado, tags: "mercado,açougue,hortifruti,bebidas,limpeza,cesta básica,carne", delivery: true, fee: 800, time: [60, 120], price: 1, verified: true, instagram: "bomprecorinopolis",
    products: [["Cesta Básica Completa", 18990, "Cestas", "23 itens", 16990], ["Picanha (kg)", 7990, "Açougue"], ["Arroz 5kg", 2690, "Mercearia"], ["Cerveja Lata 12un", 4490, "Bebidas"], ["Banana Prata (kg)", 590, "Hortifruti"]],
    coupons: [{ code: "BOMPRECO20", title: "R$ 20 OFF acima de R$ 200", type: "FIXED", value: 2000, min: 20000, days: 7 }] },
  { name: "Mercadinho da Vila", cat: "mercados", tagline: "O mercado do seu bairro", desc: "Mercearia de bairro com frios, pães e bebidas geladas.", color: "#38B2AC", hood: "Vila São José", address: "Rua Bahia, 77", hours: mercado, tags: "mercearia,bebidas,frios,gelo,carvão", delivery: true, fee: 300, time: [20, 40], price: 1,
    products: [["Gelo 5kg", 1200, "Bebidas"], ["Carvão 3kg", 1890, "Churrasco"], ["Refrigerante 2L", 1090, "Bebidas"]] },
  { name: "Drogaria Saúde Total", cat: "farmacias", tagline: "Farmácia com entrega rápida", desc: "Medicamentos, genéricos, perfumaria e dermocosméticos. Farmacêutico de plantão.", color: "#6CC4FF", hood: "Centro", address: "Rua Sete de Setembro, 101", hours: farmacia, tags: "remédio,genérico,perfumaria,fralda,vitamina,dermocosmético,teste de glicemia", delivery: true, fee: 0, time: [20, 40], price: 2, verified: true, instagram: "saudetotalrino",
    products: [["Dipirona 500mg 10cp", 690, "Medicamentos"], ["Fralda Infantil G 30un", 5490, "Infantil", undefined, 4790], ["Protetor Solar FPS 50", 6990, "Dermocosméticos"], ["Vitamina C 1g 30cp", 3290, "Vitaminas"], ["Aferição de Pressão", 0, "Serviços", "Grátis"]],
    coupons: [{ code: "SAUDE10", title: "10% OFF em perfumaria", type: "PERCENT", value: 10, days: 30 }] },
  { name: "Farmácia Popular Rinópolis", cat: "farmacias", tagline: "Genéricos com o menor preço", desc: "Programa Farmácia Popular, genéricos e manipulação.", color: "#4299E1", hood: "Vila Nova", address: "Av. Brasil, 455", hours: farmacia, tags: "farmácia popular,genérico,manipulação,remédio", delivery: true, fee: 300, time: [30, 50], price: 1,
    products: [["Losartana 50mg", 990, "Medicamentos", undefined, undefined, true], ["Soro Fisiológico 500ml", 790, "Primeiros socorros"]] },
  { name: "Boutique Flor de Lis", cat: "moda", tagline: "Moda feminina com curadoria", desc: "Vestidos, conjuntos, jeans e acessórios. Novidades toda semana e condicional para clientes.", color: "#DE48AD", hood: "Centro", address: "Rua XV de Novembro, 310", hours: comercial, tags: "roupa feminina,vestido,jeans,blusa,conjunto,acessórios,moda", price: 3, verified: true, instagram: "flordelisboutique",
    products: [["Vestido Midi Floral", 18990, "Vestidos", undefined, 14990], ["Calça Jeans Wide Leg", 15990, "Jeans"], ["Conjunto Alfaiataria", 24990, "Conjuntos"], ["Blusa de Linho", 8990, "Blusas"]],
    coupons: [{ code: "FLOR15", title: "15% OFF na primeira compra", type: "PERCENT", value: 15, days: 30 }] },
  { name: "Point do Jeans", cat: "moda", tagline: "Jeans e moda masculina", desc: "Calças, camisetas, bermudas e moda casual masculina e feminina.", color: "#5A67D8", hood: "Centro", address: "Rua Sete de Setembro, 520", hours: comercial, tags: "jeans,camiseta,bermuda,moda masculina,roupa", price: 2,
    products: [["Calça Jeans Masculina", 12990, "Jeans"], ["Camiseta Básica", 4990, "Camisetas", undefined, 3990], ["Bermuda Sarja", 8990, "Bermudas"]] },
  { name: "Kids Mundo Encantado", cat: "moda", tagline: "Roupas infantis de 0 a 14 anos", desc: "Moda infantil, enxoval de bebê e fantasias.", color: "#F687B3", hood: "Jardim Primavera", address: "Rua Paraná, 66", hours: comercial, tags: "roupa infantil,bebê,enxoval,fantasia,criança", price: 2,
    products: [["Body Bebê Kit 3", 7990, "Bebê"], ["Conjunto Moletom Infantil", 11990, "Infantil"]] },
  { name: "Passo Certo Calçados", cat: "calcados", tagline: "Tênis, sapatos e chinelos", desc: "As melhores marcas de tênis e calçados para toda a família.", color: "#B78BFF", hood: "Centro", address: "Av. Brasil, 870", hours: comercial, tags: "tênis,sapato,chinelo,sandália,bota,calçado infantil", price: 2, verified: true,
    products: [["Tênis Corrida", 34990, "Tênis", undefined, 29990], ["Chinelo Slide", 5990, "Chinelos"], ["Bota Country", 28990, "Botas"]],
    coupons: [{ code: "PASSO50", title: "R$ 50 OFF em tênis", type: "FIXED", value: 5000, min: 25000, days: 14 }] },
  { name: "Studio Bela Hair", cat: "beleza", tagline: "Cabelo, unhas e estética", desc: "Corte, coloração, progressiva, manicure, design de sobrancelhas e maquiagem.", color: "#FF8FB1", hood: "Vila Nova", address: "Rua Goiás, 140", hours: { "2": [["09:00", "19:00"]], "3": [["09:00", "19:00"]], "4": [["09:00", "19:00"]], "5": [["09:00", "20:00"]], "6": [["08:00", "17:00"]] }, tags: "salão,cabelo,manicure,unha,sobrancelha,maquiagem,progressiva,escova", price: 2, verified: true, instagram: "studiobelahair",
    products: [["Corte Feminino", 6000, "Cabelo"], ["Escova", 4500, "Cabelo"], ["Manicure + Pedicure", 5500, "Unhas", undefined, 4500], ["Design de Sobrancelha", 3500, "Estética"]],
    coupons: [{ code: "BELA20", title: "20% OFF na primeira visita", type: "PERCENT", value: 20, days: 30 }] },
  { name: "Barbearia Navalha", cat: "beleza", tagline: "Barba, cabelo e cerveja gelada", desc: "Barbearia clássica com agendamento pelo WhatsApp.", color: "#2D3748", hood: "Centro", address: "Rua Tiradentes, 300", hours: { "2": [["09:00", "20:00"]], "3": [["09:00", "20:00"]], "4": [["09:00", "20:00"]], "5": [["09:00", "21:00"]], "6": [["08:00", "18:00"]] }, tags: "barbearia,barba,corte masculino,degradê,sobrancelha", price: 2,
    products: [["Corte Masculino", 4000, "Serviços"], ["Barba", 3000, "Serviços"], ["Corte + Barba", 6000, "Combos", undefined, 5500]] },
  { name: "Clínica Sorriso", cat: "saude", tagline: "Odontologia para toda a família", desc: "Clínica geral, ortodontia, implantes e clareamento.", color: "#4FD1C5", hood: "Centro", address: "Av. Rio Branco, 210", hours: comercial, tags: "dentista,odontologia,aparelho,clareamento,implante", price: 3, verified: true,
    products: [["Avaliação", 0, "Consultas", "Gratuita"], ["Limpeza", 15000, "Procedimentos"], ["Clareamento", 80000, "Estética", undefined, 65000]] },
  { name: "Ótica Visão Clara", cat: "saude", tagline: "Óculos de grau e de sol", desc: "Exame de vista, lentes multifocais e armações de grife.", color: "#319795", hood: "Centro", address: "Rua XV de Novembro, 150", hours: comercial, tags: "ótica,óculos,lente,exame de vista,óculos de sol", price: 2,
    products: [["Armação + Lentes Simples", 29900, "Óculos", undefined, 24900], ["Óculos de Sol", 19900, "Sol"]] },
  { name: "Pet Amigo", cat: "pet", tagline: "Banho, tosa e ração", desc: "Pet shop com banho e tosa, ração, acessórios e veterinário.", color: "#F6AD55", hood: "Jardim Alvorada", address: "Rua Minas Gerais, 400", hours: comercial, tags: "pet shop,ração,banho e tosa,veterinário,cachorro,gato", delivery: true, fee: 500, time: [40, 90], price: 2, verified: true, instagram: "petamigorino",
    products: [["Ração Premium Cães 15kg", 18990, "Rações", undefined, 16990], ["Banho Porte P", 4500, "Banho e Tosa"], ["Areia Higiênica 4kg", 2290, "Gatos"]],
    coupons: [{ code: "AUAU", title: "Banho grátis na compra de ração 15kg", type: "GIFT", value: 0, days: 21 }] },
  { name: "Casa & Construção Rinópolis", cat: "casa-e-construcao", tagline: "Material de construção completo", desc: "Cimento, tintas, elétrica, hidráulica, ferragens e acabamento. Entrega com caminhão.", color: "#A0AEC0", hood: "Distrito Industrial", address: "Rod. SP-294, km 560", hours: comercial, tags: "material de construção,cimento,tinta,elétrica,hidráulica,ferragem,piso", delivery: true, fee: 2000, time: [120, 240], price: 2, verified: true,
    products: [["Cimento 50kg", 3990, "Básico"], ["Tinta Acrílica 18L", 32990, "Tintas", undefined, 28990], ["Kit Chuveiro Elétrico", 12990, "Elétrica"]] },
  { name: "Móveis Lar Doce Lar", cat: "casa-e-construcao", tagline: "Móveis e decoração", desc: "Sofás, colchões, guarda-roupas e eletrodomésticos com crediário próprio.", color: "#C05621", hood: "Centro", address: "Av. Brasil, 1300", hours: comercial, tags: "móveis,sofá,colchão,guarda-roupa,eletrodoméstico,decoração", price: 3,
    products: [["Colchão Casal Molas", 129900, "Colchões", undefined, 109900], ["Sofá Retrátil 3 Lugares", 249900, "Sofás"]] },
  { name: "TecCell Assistência", cat: "eletronicos", tagline: "Conserto de celular em 1 hora", desc: "Troca de tela, bateria, acessórios e celulares novos e seminovos.", color: "#7F9CF5", hood: "Centro", address: "Rua Sete de Setembro, 333", hours: comercial, tags: "celular,conserto,troca de tela,capinha,película,carregador,assistência técnica", price: 2, verified: true, instagram: "teccellrino",
    products: [["Película 3D", 3000, "Acessórios"], ["Troca de Tela (a partir de)", 18000, "Serviços"], ["Carregador Turbo", 6990, "Acessórios", undefined, 5490]],
    coupons: [{ code: "TEC10", title: "10% OFF em acessórios", type: "PERCENT", value: 10, days: 30 }] },
  { name: "Auto Center Rino", cat: "automotivo", tagline: "Mecânica, pneus e alinhamento", desc: "Revisão, troca de óleo, freios, suspensão, pneus e alinhamento 3D.", color: "#90A4AE", hood: "Vila Nova", address: "Av. Rio Branco, 2100", hours: comercial, tags: "mecânica,oficina,pneu,alinhamento,balanceamento,troca de óleo,freio", price: 2,
    products: [["Troca de Óleo + Filtro", 18900, "Revisão"], ["Alinhamento e Balanceamento", 12000, "Pneus", undefined, 9900]] },
  { name: "Lava Jato Brilho", cat: "automotivo", tagline: "Lavagem completa e higienização", desc: "Lavagem simples, completa, polimento e higienização interna.", color: "#4A5568", hood: "Jardim Primavera", address: "Rua Paraná, 900", hours: comercial, tags: "lava jato,lavagem,polimento,higienização,carro,moto", price: 1,
    products: [["Lavagem Completa", 6000, "Lavagem"], ["Higienização Interna", 15000, "Estética"]] },
  { name: "Gráfica Rápida Rino", cat: "servicos", tagline: "Impressões, cópias e personalizados", desc: "Cópias, banners, adesivos, cartões de visita e convites.", color: "#BCBAB4", hood: "Centro", address: "Rua Tiradentes, 45", hours: comercial, tags: "gráfica,impressão,cópia,banner,adesivo,cartão de visita,convite", price: 1,
    products: [["Cartão de Visita 1000un", 12000, "Impressos"], ["Banner 1x1m", 8000, "Comunicação visual"]] },
  { name: "Elétrica & Cia Serviços", cat: "servicos", tagline: "Eletricista e encanador para casa e comércio", desc: "Instalações, reparos elétricos e hidráulicos residenciais e comerciais.", color: "#718096", hood: "Vila São José", address: "Atende em toda a cidade", hours: farmacia, tags: "eletricista,encanador,reparo,instalação,manutenção", price: 2,
    products: [["Visita Técnica", 8000, "Serviços"]] },
  { name: "AgroCampo Rinópolis", cat: "agro", tagline: "Tudo para o campo", desc: "Rações, sementes, adubos, ferramentas e produtos veterinários.", color: "#68D391", hood: "Distrito Industrial", address: "Rod. SP-294, km 558", hours: comercial, tags: "agropecuária,ração,semente,adubo,ferramenta,veterinário,cerca", price: 2, verified: true,
    products: [["Ração Gado 40kg", 9990, "Rações"], ["Sal Mineral 25kg", 7990, "Nutrição animal"]] },
  { name: "Bazar Tudo Aqui", cat: "presentes", tagline: "Presentes, papelaria e festa", desc: "Utilidades domésticas, brinquedos, papelaria e artigos para festa.", color: "#FBD38D", hood: "Centro", address: "Praça da Matriz, 40", hours: comercial, tags: "bazar,presente,papelaria,brinquedo,festa,utilidades,material escolar", price: 1,
    products: [["Kit Festa Aniversário", 8990, "Festa"], ["Caderno 10 Matérias", 2490, "Papelaria", undefined, 1990]],
    coupons: [{ code: "VOLTAASAULAS", title: "12% OFF em material escolar", type: "PERCENT", value: 12, days: 18 }] },
  { name: "Doce Encanto Confeitaria", cat: "acai-e-doces", tagline: "Bolos e doces por encomenda", desc: "Bolos decorados, docinhos finos e sobremesas para festas.", color: "#F6E05E", hood: "Jardim Alvorada", address: "Rua Santa Catarina, 12", hours: comercial, tags: "bolo,doce,brigadeiro,encomenda,confeitaria,festa", delivery: true, fee: 500, time: [60, 120], price: 2,
    products: [["Bolo Decorado 2kg", 18000, "Bolos"], ["Cento de Brigadeiro", 12000, "Docinhos"]] },
  { name: "Espetinho do Tião", cat: "lanches", tagline: "Espetinho e porções", desc: "Espetinhos na brasa, porções e bebidas geladas.", color: "#DD6B20", hood: "Vila São José", address: "Rua Bahia, 300", hours: noite, tags: "espetinho,churrasco,porção,cerveja,bar", delivery: true, fee: 400, time: [30, 50], price: 1,
    products: [["Espetinho de Carne", 900, "Espetinhos"], ["Porção de Mandioca", 2500, "Porções"]] },
  { name: "Pastelaria Japa", cat: "lanches", tagline: "Pastel grande e caldo de cana", desc: "Pastéis crocantes com mais de 30 sabores e caldo de cana.", color: "#ECC94B", hood: "Centro", address: "Rua XV de Novembro, 90", hours: { "1": [["10:00", "19:00"]], "2": [["10:00", "19:00"]], "3": [["10:00", "19:00"]], "4": [["10:00", "19:00"]], "5": [["10:00", "19:00"]], "6": [["09:00", "15:00"]] }, tags: "pastel,caldo de cana,salgado,lanche", price: 1,
    products: [["Pastel de Carne", 1200, "Pastéis"], ["Caldo de Cana 500ml", 800, "Bebidas"]] },
];

/** Base que todo banco precisa: categorias, planos, produtos de mídia e configurações */
async function seedBase() {
  console.log("🗂️ categorias…");
  const catBySlug: Record<string, string> = {};
  for (const [i, c] of categories.entries()) {
    const created = await db.category.create({ data: { ...c, sortOrder: i } });
    catBySlug[c.slug] = created.id;
  }

  console.log("💳 planos e produtos de mídia…");
  const plans = await Promise.all([
    db.plan.create({ data: { slug: "gratis", name: "Grátis", description: "Para começar a aparecer no Vitraa.", priceMonthly: 0, maxProducts: 15, maxCoupons: 1, sortOrder: 0,
      features: JSON.stringify(["Página da loja", "Até 15 produtos", "1 cupom ativo", "Botão de WhatsApp"]) } }),
    db.plan.create({ data: { slug: "essencial", name: "Essencial", description: "Para lojas que querem vender mais todo mês.", priceMonthly: 4990, maxProducts: 100, maxCoupons: 5, sortOrder: 1, highlighted: true,
      features: JSON.stringify(["Tudo do Grátis", "Até 100 produtos", "5 cupons ativos", "Métricas completas", "Selo de loja verificada"]) } }),
    db.plan.create({ data: { slug: "pro", name: "Pro", description: "Visibilidade máxima e catálogo ilimitado.", priceMonthly: 9990, maxProducts: null, maxCoupons: null, sortOrder: 2,
      features: JSON.stringify(["Tudo do Essencial", "Produtos e cupons ilimitados", "3 dias de destaque grátis/mês", "Suporte prioritário"]) } }),
  ]);
  await db.settings.create({ data: { id: "global", billingEnabled: false, trialDays: 30, defaultPlanId: plans[0].id, ...(BASE_ONLY ? {} : { pixKey: "financeiro@rinoshop.app", supportEmail: "contato@rinoshop.app", supportPhone: "18999999999" }) } });

  const ads = {
    HOME_HERO: await db.adProduct.create({ data: { type: "HOME_HERO", name: "Banner na página inicial", description: "Sua fachada ou promoção no carrossel principal — a primeira coisa que todo mundo vê.", pricePerDay: 1500, maxActive: 5 } }),
    HOME_FEATURED: await db.adProduct.create({ data: { type: "HOME_FEATURED", name: "Loja em destaque", description: "Sua loja na vitrine “Em destaque” da página inicial.", pricePerDay: 800, maxActive: 8 } }),
    CATEGORY_TOP: await db.adProduct.create({ data: { type: "CATEGORY_TOP", name: "Topo da categoria", description: "Primeira posição na página da sua categoria.", pricePerDay: 500, maxActive: 2 } }),
    SEARCH_TOP: await db.adProduct.create({ data: { type: "SEARCH_TOP", name: "Topo da busca", description: "Apareça primeiro quando buscarem pelo que você vende.", pricePerDay: 600, maxActive: 3 } }),
  };

  return { catBySlug, plans, ads };
}

async function main() {
  // "vazio" = sem nenhum dado: a base de produção não cria usuários, então olhar só
  // usuários faria cada deploy recriar (apagar) categorias, planos e configurações
  const counts = IF_EMPTY
    ? await Promise.all([db.user.count(), db.category.count(), db.store.count(), db.settings.count(), db.plan.count()])
    : [];
  if (IF_EMPTY && counts.some((n) => n > 0)) {
    console.log("ℹ️  banco já tem dados — seed ignorado.");
    return;
  }
  if (PRODUCTION && !IF_EMPTY) {
    throw new Error("Em produção o seed só roda com --if-empty (nunca apaga dados existentes).");
  }
  console.log("🧹 limpando…");
  await db.$transaction([
    db.storeEvent.deleteMany(), db.searchLog.deleteMany(), db.transaction.deleteMany(), db.promotion.deleteMany(),
    db.subscription.deleteMany(), db.coupon.deleteMany(), db.product.deleteMany(), db.review.deleteMany(),
    db.favorite.deleteMany(), db.store.deleteMany(), db.category.deleteMany(), db.adProduct.deleteMany(),
    db.plan.deleteMany(), db.expense.deleteMany(), db.settings.deleteMany(), db.user.deleteMany(),
  ]);

  const passwordHash = await bcrypt.hash(PRODUCTION ? randomBytes(24).toString("base64url") : "rinoshop123", 10);

  if (BASE_ONLY) console.log("🏁 produção: só a base, sem lojas de demonstração (SEED_DEMO=1 para incluir)");
  console.log("👤 usuários…");
  const admin = PRODUCTION || BASE_ONLY
    ? null
    : await db.user.create({ data: { name: "Admin Vitraa", email: "admin@rinoshop.app", passwordHash, role: "ADMIN" } });
  if (BASE_ONLY) {
    await seedBase();
    console.log("✅ base criada. Ative o administrador em /ativar-admin (ADMIN_SETUP_TOKEN).");
    return;
  }
  const customer = await db.user.create({ data: { name: "Ana Souza", email: "cliente@rinoshop.app", passwordHash, role: "CUSTOMER", phone: "18999990000" } });
  const customers = [customer];
  for (const n of ["Bruno Lima", "Carla Dias", "Diego Rocha", "Eduarda Melo", "Felipe Costa", "Gabriela Nunes", "Henrique Alves"]) {
    customers.push(await db.user.create({ data: { name: n, email: `${slugify(n)}@exemplo.com`, passwordHash, role: "CUSTOMER" } }));
  }

  const { catBySlug, plans, ads } = await seedBase();

  console.log("🏪 lojas…");
  const merchant = await db.user.create({ data: { name: "José Almeida", email: "lojista@rinoshop.app", passwordHash, role: "MERCHANT", phone: "18998887777" } });
  const created: { id: string; name: string; i: number }[] = [];
  for (const [i, s] of stores.entries()) {
    const owner = i === 0 ? merchant : await db.user.create({ data: { name: `Responsável ${s.name}`, email: `contato@${slugify(s.name)}.com.br`, passwordHash, role: "MERCHANT" } });
    const store = await db.store.create({
      data: {
        slug: slugify(s.name), ownerId: owner.id, categoryId: catBySlug[s.cat], name: s.name, tagline: s.tagline, description: s.desc,
        brandColor: s.color, neighborhood: s.hood, address: s.address, openingHours: JSON.stringify(s.hours), tags: s.tags,
        whatsapp: `1899${String(1000000 + i * 7919).slice(0, 7)}`, phone: `18 3586-${String(1000 + i * 37).slice(0, 4)}`,
        instagram: s.instagram ?? null, deliveryAvailable: Boolean(s.delivery), pickupAvailable: true, deliveryFee: s.fee ?? null,
        deliveryTimeMin: s.time?.[0] ?? null, deliveryTimeMax: s.time?.[1] ?? null, priceLevel: s.price ?? 2, verified: Boolean(s.verified),
        status: i === stores.length - 1 ? "PENDING" : "ACTIVE", createdAt: daysAgo(int(5, 200)),
        products: { create: s.products.map(([name, price, section, description, promo, rx], k) => ({ name, price, section, description: description ?? "", promoPrice: promo ?? null, requiresPrescription: rx ?? false, featured: k < 2 && !rx, sortOrder: k })) },
        coupons: { create: (s.coupons ?? []).map((c) => ({ code: c.code, title: c.title, discountType: c.type, discountValue: c.value, minOrder: c.min ?? null, startsAt: daysAgo(3), endsAt: daysAhead(c.days ?? 15), maxUses: 200, uses: int(3, 60) })) },
        subscription: { create: { planId: plans[0].id, status: "FREE" } },
      },
    });
    created.push({ id: store.id, name: store.name, i });
  }

  console.log("⭐ avaliações e favoritos…");
  const comments = ["Atendimento excelente!", "Muito bom, recomendo.", "Chegou rapidinho.", "Preço justo e qualidade top.", "Voltarei com certeza.", "Bom, mas poderia melhorar a entrega.", ""];
  for (const st of created) {
    const n = int(2, customers.length);
    let sum = 0;
    for (let k = 0; k < n; k++) {
      const rating = rand() < 0.75 ? 5 : rand() < 0.7 ? 4 : 3;
      sum += rating;
      await db.review.create({ data: { storeId: st.id, userId: customers[k].id, rating, comment: pick(comments), createdAt: daysAgo(int(1, 90)) } });
    }
    await db.store.update({ where: { id: st.id }, data: { ratingAvg: Math.round((sum / n) * 10) / 10, ratingCount: n } });
  }
  for (const st of created.slice(0, 5)) await db.favorite.create({ data: { userId: customer.id, storeId: st.id } });

  console.log("📣 destaques e receita…");
  const promoPlan: [number, keyof typeof ads, string, string, string, number, number][] = [
    // [store idx, tipo, título, subtítulo, cor, começa há N dias, duração]
    [0, "HOME_HERO", "Smash Duplo por R$ 24,90", "Só esta semana no Burguer do Zé", "#FFB938", 3, 14],
    [3, "HOME_HERO", "Açaí 700ml com 15% OFF", "Use o cupom ACAI15", "#C9B8FF", 2, 10],
    [9, "HOME_HERO", "Coleção de Verão chegou", "Boutique Flor de Lis — 15% na primeira compra", "#DE48AD", 1, 15],
    [5, "HOME_HERO", "Cesta básica R$ 169,90", "Supermercado Bom Preço entrega na cidade toda", "#12B886", 4, 7],
    [2, "HOME_FEATURED", "Forno a Lenha", "", "#FF7A45", 5, 30],
    [7, "HOME_FEATURED", "Saúde Total", "", "#6CC4FF", 6, 30],
    [17, "HOME_FEATURED", "Pet Amigo", "", "#F6AD55", 2, 15],
    [13, "HOME_FEATURED", "Studio Bela", "", "#FF8FB1", 1, 20],
    [7, "SEARCH_TOP", "Saúde Total", "", "#6CC4FF", 3, 30],
    [1, "CATEGORY_TOP", "Cantina da Nonna", "", "#EE5641", 2, 20],
  ];
  for (const [idx, type, title, subtitle, color, ago, days] of promoPlan) {
    const ad = ads[type];
    const amount = ad.pricePerDay * days;
    const promo = await db.promotion.create({
      data: { storeId: created[idx].id, adProductId: ad.id, title, subtitle, bgColor: color, startsAt: daysAgo(ago), endsAt: daysAhead(days - ago), days, amount, status: "ACTIVE", impressions: int(400, 4000), clicks: int(30, 400), createdAt: daysAgo(ago + 1) },
    });
    await db.transaction.create({ data: { type: "AD", storeId: created[idx].id, promotionId: promo.id, amount, fee: Math.round(amount * 0.0099), status: "PAID", method: "PIX", description: `${ad.name} — ${days} dias`, paidAt: daysAgo(ago + 1), createdAt: daysAgo(ago + 1) } });
  }
  // promoção aguardando análise (para o admin aprovar)
  const pendingPromo = await db.promotion.create({ data: { storeId: created[20].id, adProductId: ads.HOME_HERO.id, title: "Troca de tela em 1 hora", subtitle: "TecCell — orçamento grátis", bgColor: "#7F9CF5", startsAt: daysAhead(1), endsAt: daysAhead(8), days: 7, amount: ads.HOME_HERO.pricePerDay * 7, status: "PENDING_REVIEW" } });
  await db.transaction.create({ data: { type: "AD", storeId: created[20].id, promotionId: pendingPromo.id, amount: pendingPromo.amount, fee: Math.round(pendingPromo.amount * 0.0099), status: "PAID", method: "PIX", description: "Banner na página inicial — 7 dias", paidAt: daysAgo(0), createdAt: daysAgo(0) } });

  // histórico: 6 meses de destaques já encerrados (receita passada)
  for (let m = 1; m <= 6; m++) {
    const count = int(4, 9 + m);
    for (let k = 0; k < count; k++) {
      const st = pick(created.slice(0, 25));
      const type = pick(["HOME_HERO", "HOME_FEATURED", "SEARCH_TOP", "CATEGORY_TOP"] as const);
      const ad = ads[type];
      const days = pick([7, 10, 15, 30]);
      const start = daysAgo(m * 30 + int(0, 25));
      const amount = ad.pricePerDay * days;
      const promo = await db.promotion.create({ data: { storeId: st.id, adProductId: ad.id, title: st.name, bgColor: "#FFB938", startsAt: start, endsAt: new Date(start.getTime() + days * DAY), days, amount, status: "EXPIRED", impressions: int(500, 5000), clicks: int(40, 500), createdAt: start } });
      await db.transaction.create({ data: { type: "AD", storeId: st.id, promotionId: promo.id, amount, fee: Math.round(amount * 0.0099), status: "PAID", method: pick(["PIX", "PIX", "CARD"]), description: `${ad.name} — ${days} dias`, paidAt: start, createdAt: start } });
    }
  }

  console.log("🧾 despesas…");
  for (let m = 0; m <= 6; m++) {
    const d = (day: number) => new Date(now.getFullYear(), now.getMonth() - m, day);
    if (m === 0 && now.getDate() < 5) continue;
    await db.expense.createMany({ data: [
      { description: "Hospedagem e banco de dados", category: "INFRA", amount: 18900, date: d(5), recurring: true },
      { description: "Domínio e e-mail", category: "INFRA", amount: 4900, date: d(5), recurring: true },
      { description: "Impulsionamento Instagram", category: "MARKETING", amount: int(15000, 45000), date: d(Math.min(12, now.getDate())), recurring: false },
      { description: "Taxas do gateway de pagamento", category: "TAXAS", amount: int(1500, 6000), date: d(Math.min(3, now.getDate())), recurring: true },
    ] });
  }
  await db.expense.create({ data: { description: "Panfletos e adesivos para lojas", category: "MARKETING", amount: 32000, date: daysAgo(40) } });

  console.log("📈 métricas e buscas…");
  const sources = ["HOME", "SEARCH", "SEARCH", "CATEGORY", "AD", "DIRECT", "COUPONS", "FAVORITES"];
  const events: { storeId: string; type: string; source: string; createdAt: Date }[] = [];
  for (const st of created) {
    const pop = st.i < 10 ? 3 : st.i < 20 ? 2 : 1;
    for (let dd = 0; dd < 60; dd++) {
      const views = int(1, 6) * pop;
      for (let v = 0; v < views; v++) {
        const at = new Date(daysAgo(dd).getTime() - int(0, 12) * 3_600_000);
        const source = pick(sources);
        events.push({ storeId: st.id, type: "VIEW", source, createdAt: at });
        const r = rand();
        if (r < 0.22) events.push({ storeId: st.id, type: "WHATSAPP_CLICK", source, createdAt: at });
        else if (r < 0.28) events.push({ storeId: st.id, type: "PHONE_CLICK", source, createdAt: at });
        else if (r < 0.34) events.push({ storeId: st.id, type: "MAP_CLICK", source, createdAt: at });
        else if (r < 0.40) events.push({ storeId: st.id, type: "COUPON_COPY", source, createdAt: at });
        else if (r < 0.43) events.push({ storeId: st.id, type: "INSTAGRAM_CLICK", source, createdAt: at });
      }
    }
  }
  for (let k = 0; k < events.length; k += 500) await db.storeEvent.createMany({ data: events.slice(k, k + 500) });

  const queries = ["pizza", "farmacia", "hamburguer", "açaí", "remedio", "roupa feminina", "pet shop", "mercado", "barbearia", "tenis", "bolo", "conserto celular", "marmita", "dentista", "material de construção", "lanche", "pastel", "salão", "racao", "oculos"];
  const logs = [];
  for (let k = 0; k < 600; k++) {
    const q = pick(queries);
    logs.push({ query: q, normalized: q.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(), resultsCount: int(0, 8), createdAt: daysAgo(int(0, 30)) });
  }
  logs.push({ query: "chaveiro", normalized: "chaveiro", resultsCount: 0, createdAt: daysAgo(1) });
  logs.push({ query: "academia", normalized: "academia", resultsCount: 0, createdAt: daysAgo(2) });
  await db.searchLog.createMany({ data: logs });

  console.log(`✅ pronto: ${created.length} lojas, ${categories.length} categorias, ${events.length} eventos. Admin: ${admin?.email ?? "via /ativar-admin"}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
