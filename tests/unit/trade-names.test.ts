/** Nomes inventados, certos e errados: citar uma profissão não é exercê-la, e nome carinhoso não tira o pacote de ninguém. */
import { describe, expect, it } from "vitest";
import { guessServiceKind } from "@/lib/service-kinds";
import { packOf, type PackId } from "@/lib/trade-packs";
import { tradeFromText } from "@/lib/trade-kits";

type Row = readonly [name: string, slug: string, tagline?: string];
const id = ([name, categorySlug, tagline]: Row) => packOf({ name, categorySlug, tagline })?.id ?? null;

const RIGHT: Partial<Record<PackId, readonly Row[]>> = {
  nutri: [["Nutricionista Lia Moura", "saude"], ["Lia Moura Nutrição para Atletas", "saude"], ["Nutrição para toda a família", "saude"], ["Consultório Moura", "saude", "Nutricionista para crianças e adultos"], ["Cantinho da Nutricionista", "saude"]],
  psico: [
    ["Consultório Lia", "saude", "Psicóloga clínica para adultos"], ["Neuropsicóloga Bianca", "saude"], ["Neuropsicologia Bianca Reis", "servicos"], ["Neuro-psicólogo Davi", "saude"], ["Bianca Reis", "servicos", "Neuropsicóloga infantil"],
    ["Psicóloga para mulheres Nina", "saude"], ["Cantinho da Psicóloga", "saude"], ["Psicóloga Rainha Alves", "saude"], ["Psicologia para casais", "saude"],
  ],
  fisio: [["Fisioterapia para idosos Reis", "saude"], ["Cantinho da Fisioterapia", "saude"], ["Espaço Reis", "saude", "Fisioterapeuta em casa, para idosos"]],
  dentist: [["Dentista para crianças Téo", "saude"], ["Odontopediatra Clara", "saude"], ["Sorriso Reis", "saude", "Dentista para toda a família"]],
  fono: [["Cantinho da Fono", "saude"], ["Fonoaudióloga para bebês Lia", "saude"]],
  veterinaria: [["Cantinho da Veterinária", "pet"], ["Veterinária para gatos Nina", "pet"]],
  "banho-tosa": [["Cantinho do Banho e Tosa", "pet"], ["Rainha da Tosa", "pet"], ["Banho e tosa para gatos", "pet"]],
  barbeiro: [["Cantinho do Barbeiro", "beleza"], ["Império da Barba", "beleza"], ["Rei da Barba", "beleza"], ["Barbearia para crianças Téo", "beleza"], ["Téo Reis", "beleza", "Para homens de estilo, barbearia"]],
  cabelo: [["Rainha das Tranças", "beleza"], ["Cantinho do Cabelo", "beleza"], ["Reino das Tranças", "beleza"], ["Cantinho da Cabeleireira", "beleza"], ["Salão para cacheadas", "beleza"]],
  unhas: [["Cantinho da Manicure", "beleza"], ["Rainha das Unhas", "beleza"], ["Unhas para noivas Rê", "beleza"], ["Cantinho das Unhas", "beleza"], ["Rê Lima", "beleza", "Para mãos e pés, manicure em casa"]],
  cilios: [["Rainha dos Cílios", "beleza"], ["Cantinho dos Cílios e da Sobrancelha", "beleza"]],
  sobrancelhas: [["Cantinho da Sobrancelha", "beleza"], ["Rainha das Sobrancelhas", "beleza"], ["Sobrancelhas para noivas Gabi", "beleza"]],
  estetica: [["Cantinho da Estética", "beleza"], ["Esteticista para homens Cléo", "beleza"]],
  maquiagem: [["Maquiadora para noivas Sol", "beleza"], ["Cantinho da Maquiadora", "beleza"]],
  depilacao: [["Cantinho da Depilação", "beleza"]],
  massagem: [["Cantinho da Massagem", "saude"], ["Massagista para atletas Iara", "saude"]],
  tatuagem: [["Cantinho da Tatuagem", "outros"], ["Tatuagem para mulheres Kim", "outros"]],
  personal: [["Personal Trainer para idosos Ivo", "saude"], ["Personal para mulheres Nina", "servicos"]],
  aulas: [["Cantinho das Aulas", "servicos"], ["Aulas para vestibular Vera", "servicos"]],
  eletricista: [["Beto Reis", "servicos", "Para sua casa, eletricista de confiança"], ["Eletricista para sua casa", "servicos"], ["Precisa de eletricista? Beto", "servicos"]],
  encanador: [["Zeca Lima", "servicos", "Para emergências, encanador 24 horas"]],
  pintor: [["Pintor para casas e prédios Raul", "servicos"]],
  pedreiro: [["Pedreiro para pequenos reparos", "servicos"]],
  marceneiro: [["Marcenaria para apartamentos Otto", "casa-e-construcao"]],
  costureira: [["Cantinho da Costureira", "servicos"], ["Costureira para noivas Nair", "servicos"]],
  mecanico: [["Mecânica do Jota", "automotivo"], ["Oficina do Mecânico Jota", "automotivo"], ["Mecânico para motos Jota", "automotivo"]],
  "decoracao-festa": [["Rainha da Decoração de Festas", "presentes"]],
  projeto: [["Engenharia do Ivan", "servicos"], ["Arquitetura para pequenos espaços Lara", "servicos"], ["Arquiteta da Vila", "servicos"]],
  som: [["DJ Pepe para casamentos", "servicos"]],
  contador: [["Contabilidade para dentistas", "servicos"], ["Contador para MEI Lima", "servicos"]],
  design: [["Marketing digital para barbearias", "servicos"]],
};

const WRONG: readonly Row[] = [
  // figura de linguagem
  ["Engenharia do Corpo", "saude"], ["Engenharia do Corpo", "servicos"], ["Engenharia da Beleza", "beleza"], ["Mecânica da Beleza", "beleza"], ["Mecânica do Corpo", "saude"], ["Mecânica do Movimento", "servicos"], ["Mecânica do Movimento", "saude"],
  ["Arquitetura do Sabor", "outros"], ["Arquitetura do Sorriso", "saude"], ["Arquitetura do Olhar", "beleza"], ["Arquiteto do Sorriso", "servicos"], ["Engenheiro do Corpo", "servicos"], ["Pintor de Sonhos", "outros"], ["Jardineiro da Alma", "servicos"], ["Engenharia do Sabor", "outros"], ["Oficina Mecânica do Corpo", "saude"], ["Hidráulica do Rosto", "beleza"], ["Mudanças de Vida Lia", "saude"], ["Mudanças de hábitos", "servicos"],
  // iniciais e comida
  ["DJ Burger", "outros"], ["DJ Celulares", "eletronicos"], ["DJ Motos", "automotivo"], ["DJ Variedades", "outros"], ["DJ Construções", "casa-e-construcao"], ["DJ Hamburgueria", "servicos"], ["Barbeiro de Sevilha Pizzaria", "outros"], ["Marcenaria Gastrobar", "outros"], ["Cabelo de Anjo", "outros"], ["Unha de Gato Plantas", "outros"], ["Bolos do Mecânico", "outros"],
  // aparelho e coisa
  ["Medidor contador de energia", "servicos"], ["Contador de moedas", "servicos"], ["Contador de água e gás", "servicos"], ["Estética do Lar", "servicos"], ["Estética de Estofados", "servicos"], ["Chaveiro de pelúcia", "outros"], ["Personal Presentes", "outros"],
  // quem vende para a profissão
  ["Parceiro do Mecânico", "automotivo"], ["O parceiro do mecânico", "servicos"], ["Amigo do Pedreiro", "casa-e-construcao"], ["Amigo do Eletricista", "servicos"], ["Depósito do Pedreiro", "casa-e-construcao"], ["Armazém do Pintor", "casa-e-construcao"], ["Ponto do Marceneiro", "casa-e-construcao"], ["Esquina do Encanador", "casa-e-construcao"], ["Cantinho do Pintor", "casa-e-construcao"], ["Rainha das Costureiras", "outros"], ["Império do Eletricista", "servicos"], ["Central do Serralheiro", "casa-e-construcao"], ["Clube do Barbeiro", "outros"], ["Casa da Manicure", "beleza"], ["Shopping da Costureira", "servicos"],
  ["Tudo para barbeiros, cabeleireiros e manicures", "beleza"], ["Tudo para o pintor", "servicos"], ["Tudo pro pedreiro", "servicos"], ["Tudo pra manicure", "beleza"], ["Soluções para sua barbearia", "servicos"], ["Móveis para salão e barbearia", "beleza"], ["Espaço para psicólogos", "saude"], ["Salas para nutricionistas", "saude"], ["Coworking para dentistas", "saude"], ["Ideal para fisioterapeutas", "saude"], ["Tudo para seu consultório de psicologia", "saude"],
  // a frase só cita
  ["Depósito Sol", "casa-e-construcao", "O parceiro do pedreiro"], ["Depósito Sol", "casa-e-construcao", "Preço bom para o pintor"], ["Depósito Sol", "casa-e-construcao", "Do pedreiro ao arquiteto"], ["Casa Sol", "casa-e-construcao", "Indicamos eletricista"], ["Mundo Sol", "outros", "Presentes para a manicure"], ["Peças Lua", "automotivo", "O parceiro do mecânico"], ["Lua Parafusos", "servicos", "O parceiro do mecânico"], ["Lua Parafusos", "servicos", "Amiga dos marceneiros"], ["Sol Cremes", "beleza", "Indicado por esteticistas"], ["Sol Cremes", "beleza", "Aprovado pelas manicures"], ["Sol Chás", "saude", "Recomendado por nutricionistas"], ["Vida Leve", "saude", "Chás que todo nutricionista ama"], ["Sol Tintas", "servicos", "A tinta que os pintores preferem"], ["Bem Viver", "saude", "Espaço para psicólogos"], ["Bem Viver", "saude", "Engenharia do seu corpo"], ["Lua Cell", "eletronicos", "Conserto de celular e capinha"], ["Pet Sol", "pet", "Ração, banho e tosa"],
  // outra categoria e nada dito
  ["Arquitetura Reis", "beleza"], ["Mecânica Reis", "saude"], ["Elétrica Reis", "beleza"], ["Lia Reis", "saude"], ["Espaço Luz", "beleza"], ["Neurociência Reis", "saude"],
];

describe("o pacote pelo nome", () => {
  const right = Object.entries(RIGHT).flatMap(([pack, rows]) => rows.map((r) => [pack, r] as const));
  it("são pelo menos 150 nomes", () => expect(right.length + WRONG.length).toBeGreaterThanOrEqual(150));
  it.each(right)("%s: %j", (pack, row) => expect(id(row)).toBe(pack));
  it.each(WRONG.map((r) => [r] as const))("nenhum pacote: %j", (row) => expect(id(row)).toBeNull());
});

describe("a profissão e o ramo pelo texto", () => {
  it("“para” só corta quando vem antes da profissão", () => {
    for (const [t, want] of [["Psicóloga clínica para adultos", "psico"], ["Neuropsicóloga Bianca", "psico"], ["Nutrição para atletas", "nutri"], ["Tudo para nutricionistas", null], ["Salas para a sua clínica de fisioterapia", null]] as const) expect(tradeFromText(t), t).toBe(want);
  });
  it("“Outra” gravada vale também contra a frase", () => {
    expect(packOf({ name: "Consultório Lia", categorySlug: "saude", trade: "other", tagline: "Psicóloga clínica para adultos" })).toBeNull();
  });
  it("em Serviços, a figura de linguagem não vira ramo de projetos", () => {
    expect(guessServiceKind({ categorySlug: "servicos", name: "Engenharia do Corpo" })).not.toBe("project");
    expect(guessServiceKind({ categorySlug: "servicos", name: "Engenharia Souza" })).toBe("project");
    expect(guessServiceKind({ categorySlug: "servicos", name: "Neuropsicóloga Bianca para adultos" })).toBe("health");
  });
});
