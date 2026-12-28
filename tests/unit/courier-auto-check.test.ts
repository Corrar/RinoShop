import { describe, expect, it } from "vitest";
import { cityDay, decide, sameName, type Reading, type Typed } from "@/lib/courier/auto-check/decide";

/** Conferência automática: o modelo só lê; aqui é a comparação, linha por linha da tabela da decisão do dono. */

const CPF = "52998224725";
const OTHER_CPF = "11144477735";

type FileRow = Reading["files"][number];
const row = (file: FileRow["file"], more: Partial<FileRow> = {}): FileRow => ({ file, right: true, clear: true, flaw: "none", signs: [], ...more });

const reading = (more: Partial<Reading> = {}): Reading => ({
  files: [row("CNH"), row("CNH_BACK"), row("SELFIE"), row("PHOTO")],
  orders: false,
  cnh: { name: "JOSÉ CARLOS DA SILVA", cpf: "529.982.247-25", birth: "10/05/1995", expires: "09/01/2030", categories: "AB", first: "20/06/2015", catA: "", ear: "YES", earOn: "FRONT", regFront: "01234567890", regBack: "01234567890" },
  selfie: { paper: true, code: "0427", people: "ONE" },
  photo: "ONE",
  course: { name: "" },
  bike: { plate: "", rental: "UNSEEN", inspection: "UNSEEN" },
  ...more,
});
const typed = (more: Partial<Typed> = {}): Typed => ({
  name: "Jose Carlos da Silva", cpf: CPF, birth: "1995-05-10", code: "0427", plate: "ABC1D23", minAge: 21, yearsA: 2, today: "2027-01-09", first: true, wholeCnh: false,
  need: ["cpf", "cnh", "face", "catA", "ear"], sent: ["CNH", "CNH_BACK", "SELFIE", "PHOTO"], ...more,
});
const cnh = (more: Partial<Reading["cnh"]>) => reading({ cnh: { ...reading().cnh, ...more } });
/** troca a ficha de um arquivo */
const file = (kind: FileRow["file"], more: Partial<FileRow>) => reading({ files: reading().files.map((f) => (f.file === kind ? { ...f, ...more } : f)) });
const fix = (r: Reading, t: Typed = typed()) => {
  const d = decide(r, t);
  if (d.action !== "FIX") throw new Error(`esperava correção, veio ${JSON.stringify(d)}`);
  return d;
};
const person = (r: Reading, t: Typed = typed()) => {
  const d = decide(r, t);
  if (d.action !== "PERSON") throw new Error(`esperava fila, veio ${JSON.stringify(d)}`);
  return d.why;
};

describe("aprova sozinho", () => {
  it("tudo lido com clareza e igual ao digitado", () => {
    const d = decide(reading(), typed());
    expect(d).toMatchObject({ action: "APPROVE", cnhExpires: "2030-01-09", catADeclared: true, sheet: { cpf: "MATCH", cnh: "MATCH", face: "MATCH", catA: "MATCH", ear: "MATCH", phone: "UNABLE", plate: "UNABLE", course: "UNABLE", redPlate: "UNABLE", inspection: "UNABLE" } });
  });
  it("com a data da categoria A na CNH, o tempo é conferido, e não só declarado", () => {
    expect(decide(cnh({ catA: "2016-02-01" }), typed())).toMatchObject({ action: "APPROVE", catADeclared: false });
  });
  it("curso, placa vermelha e vistoria que faltam nunca impedem", () => {
    expect(decide(reading(), typed({ plate: null })).action).toBe("APPROVE");
    expect(decide(reading(), typed()).action).toBe("APPROVE");
  });
  it("certificado ruim ou de outra pessoa, e documento da moto ilegível, também não impedem quem está entrando", () => {
    const sent: Typed["sent"] = [...typed().sent, "COURSE", "BIKE_DOC"];
    for (const [course, bike] of [[{ clear: false }, { clear: false }], [{ right: false }, { right: false }]]) {
      const r = reading({ files: [...reading().files, row("COURSE", course), row("BIKE_DOC", bike)] });
      expect(decide(r, typed({ sent }))).toMatchObject({ action: "APPROVE", sheet: { course: "UNABLE", plate: "UNABLE" } });
    }
    const other = reading({ files: [...reading().files, row("COURSE")], course: { name: "Maria Souza" } });
    expect(decide(other, typed({ sent: [...typed().sent, "COURSE"] }))).toMatchObject({ action: "APPROVE", sheet: { course: "UNABLE" } });
  });
  it("comprovantes certos contam: curso, placa, placa vermelha e vistoria", () => {
    const r = reading({ files: [...reading().files, row("COURSE"), row("BIKE_DOC")], course: { name: "José C. da Silva" }, bike: { plate: "abc-1d23", rental: "YES", inspection: "YES" } });
    expect(decide(r, typed({ sent: [...typed().sent, "COURSE", "BIKE_DOC"] }))).toMatchObject({ action: "APPROVE", sheet: { course: "MATCH", plate: "MATCH", redPlate: "MATCH", inspection: "MATCH" } });
  });
  it("documento da moto sem categoria aluguel: não tem placa vermelha, e entra assim mesmo", () => {
    const r = reading({ files: [...reading().files, row("BIKE_DOC")], bike: { plate: "ABC1D23", rental: "NO", inspection: "UNSEEN" } });
    expect(decide(r, typed({ sent: [...typed().sent, "BIKE_DOC"] }))).toMatchObject({ action: "APPROVE", sheet: { redPlate: "NO", inspection: "UNABLE" } });
  });
  it("verso ruim não importa quando a frente já mostra tudo", () => {
    expect(decide(file("CNH_BACK", { clear: false, flaw: "blur" }), typed()).action).toBe("APPROVE");
  });
});

describe("nome", () => {
  it.each([
    ["José Antônio de Souza", "JOSE ANTONIO SOUZA"],
    ["  joão   da  conceição ", "JOÃO CONCEICAO"],
    ["Ana B. Pereira Lima", "ANA BEATRIZ PEREIRA LIMA"],
    ["Ana Beatriz Pereira Lima", "ANA B PEREIRA LIMA"],
    ["Maria D'Ávila Sant'Anna", "MARIA DAVILA SANTANNA"],
  ])("%s = %s", (a, b) => expect(sameName(a, b)).toBe(true));
  it.each([
    ["José Carlos Silva", "JOSE CARLOS SOUZA"],
    ["J. Carlos Silva", "JOSE CARLOS SILVA"],
    ["José Carlos S.", "JOSE CARLOS SILVA"],
    ["José Silva", "JOSE CARLOS SILVA"],
    ["Ana C. Lima", "ANA BEATRIZ LIMA"],
    ["José Silva Carlos", "JOSE CARLOS SILVA"],
    // letra de outro alfabeto e número não somem da comparação: o nome iria para o contrato assim
    ["José Carlos Silva", "JOSE CARLOS SILVА"],
    ["José Carlos Silva 2", "JOSE CARLOS SILVA"],
    ["José Carlos Silva Иван", "JOSE CARLOS SILVA"],
    ["", ""],
  ])("%s ≠ %s", (a, b) => expect(sameName(a, b)).toBe(false));
  it("nome social só vale no nome que a loja vê: no nome da CNH, pede correção", () => {
    const d = fix(cnh({ name: "CARLOS SILVA PEREIRA" }), typed({ name: "Carla Silva Pereira" }));
    expect(d).toMatchObject({ badFiles: [], sheet: { cpf: "MATCH", cnh: "NO" } });
    expect(d.reason).toMatch(/nome/);
    expect(d.reason).not.toMatch(/Carl/i);
  });
});

describe("pede correção sozinho", () => {
  it.each([
    ["CNH", "blur", /CNH.*borrada/],
    ["CNH", "dark", /CNH.*escura/],
    ["CNH", "cut", /CNH.*cortada/],
    ["CNH", "glare", /CNH.*reflexo/],
    ["SELFIE", "blur", /selfie.*borrada/],
    ["PHOTO", "dark", /foto do perfil.*escura/],
  ] as const)("ilegível: %s %s", (kind, flaw, text) => {
    const d = fix(file(kind, { clear: false, flaw }));
    expect(d.badFiles).toEqual([kind]);
    expect(d.reason).toMatch(text);
  });
  it.each(["CNH", "SELFIE", "PHOTO"] as const)("arquivo errado: %s", (kind) => expect(fix(file(kind, { right: false })).badFiles).toEqual([kind]));
  it("código errado, ou papel que não aparece", () => {
    const d = fix(reading({ selfie: { paper: true, code: "9999", people: "ONE" } }));
    expect(d).toMatchObject({ badFiles: ["SELFIE"], sheet: { face: "NO", cpf: "MATCH" } });
    // o código é segredo dele: não vai para o texto, que fica guardado no registro
    expect(d.reason).not.toMatch(/9999|0427/);
    expect(fix(reading({ selfie: { paper: false, code: "", people: "ONE" } })).badFiles).toEqual(["SELFIE"]);
  });
  it("mais de uma pessoa na selfie ou na foto; rosto coberto", () => {
    expect(fix(reading({ selfie: { paper: true, code: "0427", people: "MORE" } })).reason).toMatch(/só pode aparecer você/);
    expect(fix(reading({ photo: "MORE" })).badFiles).toEqual(["PHOTO"]);
    expect(fix(reading({ photo: "HIDDEN" })).reason).toMatch(/rosto/);
    expect(fix(reading({ photo: "NONE" })).badFiles).toEqual(["PHOTO"]);
  });
  it("CNH vencida", () => {
    const d = fix(cnh({ expires: "08/01/2027" }));
    expect(d.badFiles).toEqual(["CNH", "CNH_BACK"]);
    expect(d.reason).toMatch(/vencida/);
  });
  it("CPF, nome ou nascimento digitado diferente: os arquivos ficam, ele corrige o que digitou", () => {
    expect(fix(cnh({ cpf: OTHER_CPF }))).toMatchObject({ badFiles: [], sheet: { cpf: "NO", cnh: "MATCH" } });
    expect(fix(cnh({ birth: "1995-10-05" })).reason).toMatch(/nascimento/);
    const all = fix(cnh({ cpf: OTHER_CPF, birth: "1990-01-01", name: "OUTRA PESSOA QUALQUER" }));
    expect(all.reason).toMatch(/CPF, nome e nascimento/);
    expect(all.reason).not.toMatch(/\d/);
  });
  it("CPF que não existe foi mal lido: pede outra foto, e não acusa quem digitou", () => {
    const d = fix(cnh({ cpf: "529.982.247-99" }));
    expect(d.badFiles).toEqual(["CNH"]);
    expect(d.reason).toMatch(/ler o CPF/);
  });
  it("data ou nome que não deu para ler", () => {
    expect(fix(cnh({ expires: "99/99/2030", birth: "" })).reason).toMatch(/nascimento e a validade/);
    expect(fix(cnh({ name: "" })).badFiles).toEqual(["CNH"]);
  });
  it("falta EAR: sem o verso, pede o verso; com os dois lados, manda ao Detran", () => {
    const front = fix(reading({ files: reading().files.filter((f) => f.file !== "CNH_BACK"), cnh: { ...reading().cnh, ear: "UNSEEN" } }), typed({ sent: ["CNH", "SELFIE", "PHOTO"] }));
    expect(front).toMatchObject({ badFiles: [], sheet: { ear: "UNABLE" } });
    expect(front.reason).toMatch(/verso/);
    const both = fix(cnh({ ear: "NO" }));
    expect(both).toMatchObject({ badFiles: ["CNH", "CNH_BACK"], sheet: { ear: "NO" } });
    expect(both.reason).toMatch(/Detran/);
    // o PDF do app já traz os dois lados
    expect(fix(reading({ files: reading().files.filter((f) => f.file !== "CNH_BACK"), cnh: { ...reading().cnh, ear: "NO" } }), typed({ sent: ["CNH", "SELFIE", "PHOTO"], wholeCnh: true })).reason).toMatch(/Detran/);
    expect(fix(reading({ files: file("CNH_BACK", { clear: false, flaw: "blur" }).files, cnh: { ...reading().cnh, ear: "UNSEEN" } })).badFiles).toEqual(["CNH_BACK"]);
  });
  it("não deu para ver as observações: pede imagem melhor, sem mandar ao Detran, e só cai o arquivo delas", () => {
    const text = "Não deu para ver as observações da CNH. Mande o PDF inteiro do app ou uma foto nítida do verso.";
    expect(fix(cnh({ ear: "UNSEEN" }))).toMatchObject({ reason: text, badFiles: ["CNH_BACK"], sheet: { ear: "UNABLE" } });
    const pdf = reading({ files: reading().files.filter((f) => f.file !== "CNH_BACK"), cnh: { ...reading().cnh, ear: "UNSEEN" } });
    expect(fix(pdf, typed({ sent: ["CNH", "SELFIE", "PHOTO"], wholeCnh: true }))).toMatchObject({ reason: text, badFiles: ["CNH"] });
  });
  it("cada frase sai com os arquivos que respondem a ela", () => {
    const two = fix(reading({ files: file("CNH", { clear: false, flaw: "dark" }).files, photo: "MORE" }));
    expect(two.asks).toEqual([{ text: "A foto da CNH está escura. Mande outra, inteira e nítida.", files: ["CNH"] }, { text: expect.stringContaining("A foto do perfil"), files: ["PHOTO"] }]);
    expect(two.asks.map((a) => a.text).join(" ")).toBe(two.reason);
    // pedir o verso que não veio não apaga nada, mas quem responde é o verso; dado digitado não tem arquivo
    const back = fix(reading({ files: reading().files.filter((f) => f.file !== "CNH_BACK"), cnh: { ...reading().cnh, ear: "UNSEEN" } }), typed({ sent: ["CNH", "SELFIE", "PHOTO"] }));
    expect(back).toMatchObject({ badFiles: [], asks: [{ files: ["CNH_BACK"] }] });
    expect(fix(cnh({ cpf: OTHER_CPF })).asks).toMatchObject([{ files: [] }]);
  });
  it("EAR lida só no verso: sem o número para ligar à frente, fica como ele declarou", () => {
    expect(decide(reading(), typed())).toMatchObject({ action: "APPROVE", earDeclared: false });
    expect(decide(cnh({ earOn: "BACK" }), typed())).toMatchObject({ action: "APPROVE", earDeclared: false });
    expect(decide(cnh({ earOn: "FRONT", regBack: "" }), typed())).toMatchObject({ action: "APPROVE", earDeclared: false });
    for (const more of [{ regBack: "" }, { regFront: "" }, { regBack: "0123" }]) expect(decide(cnh({ earOn: "BACK", ...more }), typed())).toMatchObject({ action: "APPROVE", earDeclared: true });
    // no PDF do app os dois lados são do mesmo documento
    const pdf = reading({ files: reading().files.filter((f) => f.file !== "CNH_BACK"), cnh: { ...reading().cnh, earOn: "BACK", regBack: "" } });
    expect(decide(pdf, typed({ sent: ["CNH", "SELFIE", "PHOTO"], wholeCnh: true }))).toMatchObject({ action: "APPROVE", earDeclared: false });
  });
  it("categoria com outra coisa escrita não vira categoria A", () => {
    for (const categories of ["CATEGORIA B", "NADA", "B*", "A?", "AB1"]) expect(fix(cnh({ categories })), categories).toMatchObject({ badFiles: ["CNH"], reason: expect.stringContaining("a categoria") });
    for (const categories of ["A/B", "A + D", "ACC, AB"]) expect(decide(cnh({ categories }), typed()).action, categories).toBe("APPROVE");
  });
  it("vencida ou sem categoria A deixa o sinal mesmo com outro campo ilegível; sem ler de quem é, conta como de outra pessoa", () => {
    const old = { expires: "09/01/2020" };
    expect(fix(cnh({ ...old, name: "" })).bar).toBe("DOC");
    expect(fix(cnh({ categories: "B", expires: "" })).bar).toBe("DOC");
    expect(fix(cnh({ ...old, cpf: "" })).bar).toBe("WHO");
    expect(fix(cnh({ ...old, name: "", birth: "11/05/1995" })).bar).toBe("WHO");
    // o que não foi lido não vira sinal
    for (const c of [{ name: "" }, { categories: "" }, { categories: "?" }, { expires: "" }]) expect(fix(cnh(c)).bar, JSON.stringify(c)).toBeUndefined();
    // a idade continua valendo mais
    expect(fix(cnh({ ...old, name: "", birth: "10/05/2010" })).bar).toBe("AGE");
  });
  it("falta a categoria A; ACC não é categoria A", () => {
    for (const categories of ["B", "ACC", "ACC B", "D"]) expect(fix(cnh({ categories })).reason, categories).toMatch(/categoria A/);
    for (const categories of ["A", "ab", "A, D", "ACC AB"]) expect(decide(cnh({ categories }), typed()).action, categories).toBe("APPROVE");
    expect(fix(cnh({ categories: "" })).badFiles).toEqual(["CNH"]);
  });
  it("menos de 2 anos na categoria A, pela data dela ou pela da primeira habilitação", () => {
    expect(fix(cnh({ catA: "10/01/2025" })).reason).toMatch(/2 anos/);
    expect(decide(cnh({ catA: "09/01/2025" }), typed())).toMatchObject({ action: "APPROVE", catADeclared: false });
    expect(fix(cnh({ first: "10/01/2025" })).reason).toMatch(/2 anos/);
  });
  it("frente e verso de CNHs diferentes", () => {
    const d = fix(cnh({ regBack: "99999999999" }));
    expect(d.badFiles).toEqual(["CNH_BACK"]);
    expect(d.reason).not.toMatch(/\d/);
  });
  it("placa do documento da moto diferente da digitada; sem o documento, ele pode mandar de novo e entrar", () => {
    const d = fix(reading({ files: [...reading().files, row("BIKE_DOC")], bike: { plate: "XYZ9A88", rental: "YES", inspection: "NO" } }), typed({ sent: [...typed().sent, "BIKE_DOC"] }));
    expect(d).toMatchObject({ badFiles: ["BIKE_DOC"], sheet: { plate: "NO" } });
    expect(d.reason).not.toMatch(/XYZ|ABC/);
  });
  it("vários problemas: um texto só, e caem só os arquivos ruins", () => {
    const d = fix(reading({ files: [row("CNH"), row("CNH_BACK"), row("SELFIE", { clear: false, flaw: "blur" }), row("PHOTO")], cnh: { ...reading().cnh, cpf: OTHER_CPF }, photo: "MORE" }));
    expect(d.badFiles).toEqual(["SELFIE", "PHOTO"]);
    expect(d.reason).toMatch(/CPF/);
    expect(d.reason).toMatch(/selfie/i);
    expect(d.reason).toMatch(/perfil/);
    expect(d.reason.length).toBeLessThanOrEqual(600);
  });
});

describe("meia-noite e os dois fusos", () => {
  // 09/01/2027 23h30 em Três Lagoas = 10/01 0h30 em São Paulo
  const at = new Date("2027-01-10T03:30:00.000Z");
  it("a CNH vale até o fim do último dia, no relógio da cidade dele", () => {
    expect([cityDay(at, "SP"), cityDay(at, "MS")]).toEqual(["2027-01-10", "2027-01-09"]);
    const last = cnh({ expires: "09/01/2027" });
    expect(decide(last, typed({ today: cityDay(at, "MS") })).action).toBe("APPROVE");
    expect(fix(last, typed({ today: cityDay(at, "SP") })).reason).toMatch(/vencida/);
    expect(cityDay(new Date("2027-01-10T02:59:59.999Z"), "SP")).toBe("2027-01-09");
    expect(cityDay(new Date("2027-01-10T04:00:00.000Z"), "MS")).toBe("2027-01-10");
  });
  it("faz 21 anos hoje: pode", () => {
    const r = cnh({ birth: "2006-01-10", first: "2024-02-01", catA: "2024-02-01" });
    const t = (today: string) => typed({ birth: "2006-01-10", today });
    expect(decide(r, t("2027-01-10")).action).toBe("APPROVE");
    // lida e digitada iguais, um dia antes: a resposta é clara e sai na hora, sem dizer a data
    expect(fix(r, t("2027-01-09"))).toMatchObject({ badFiles: ["CNH", "CNH_BACK"], sheet: { cnh: "NO" }, reason: "Pela CNH, você tem menos de 21 anos. A lei pede 21 anos. Mande de novo quando completar." });
    // digitou errado: primeiro ele confere o que digitou
    expect(fix(r, { ...t("2027-01-09"), birth: "2000-01-10" }).reason).not.toMatch(/21 anos/);
    // quem já está na rede e aparece sem a idade é caso de uma pessoa
    expect(person(r, { ...t("2027-01-09"), first: false })).toBe("RULE");
  });
});

describe("fila do admin", () => {
  it.each(["font", "edge", "screen", "sample", "other"] as const)("sinal de montagem: %s, mesmo com outra coisa para corrigir", (sign) => {
    const d = decide({ ...file("CNH", { signs: [sign], clear: false, flaw: "blur" }), photo: "MORE" }, typed());
    expect(d).toMatchObject({ action: "PERSON", why: "TAMPER", signs: [{ file: "CNH", signs: [sign] }] });
  });
  it("sem a idade e com sinal de montagem: uma pessoa, como sempre", () =>
    expect(person({ ...file("CNH", { signs: ["font"] }), cnh: { ...reading().cnh, birth: "2006-01-10" } }, typed({ birth: "2006-01-10" }))).toBe("TAMPER"));
  it("texto na imagem tentando dar ordens nunca aprova", () => expect(person(reading({ orders: true }))).toBe("ORDERS"));
  it("resposta que não bate com o que foi mandado: faltou, sobrou ou repetiu arquivo", () => {
    expect(person(reading({ files: reading().files.slice(1) }))).toBe("STRANGE");
    expect(person(reading({ files: [...reading().files, row("COURSE")] }))).toBe("STRANGE");
    expect(person(reading({ files: [...reading().files, row("CNH")] }))).toBe("STRANGE");
  });
  it("sem código guardado, ou sem CNH para conferir o que precisa de CNH", () => {
    expect(person(reading(), typed({ code: null }))).toBe("RULE");
    expect(person(reading({ files: [row("COURSE")], course: { name: "José Carlos da Silva" } }), typed({ first: false, sent: ["COURSE"], need: ["cnh"] }))).toBe("RULE");
    expect(person(reading({ files: [] }), typed({ first: false, sent: [], need: [] }))).toBe("RULE");
  });
});

describe("mudança de quem já está na rede", () => {
  const member = (more: Partial<Typed>) => typed({ first: false, code: null, ...more });
  it("CNH nova: confere tudo da CNH, e CPF diferente derruba o arquivo, porque ele não muda o CPF", () => {
    const t = member({ sent: ["CNH", "CNH_BACK"], need: ["cnh", "catA", "ear"] });
    const files = [row("CNH"), row("CNH_BACK")];
    expect(decide(reading({ files }), t)).toMatchObject({ action: "APPROVE", cnhExpires: "2030-01-09", sheet: { cnh: "MATCH", face: "UNABLE" } });
    const d = fix(reading({ files, cnh: { ...reading().cnh, cpf: OTHER_CPF } }), t);
    expect(d.badFiles).toEqual(["CNH", "CNH_BACK"]);
    expect(d.reason).toMatch(/fale com a gente/i);
  });
  it("só o verso: pede a frente e guarda o que veio", () => {
    const d = fix(reading({ files: [row("CNH_BACK")] }), member({ sent: ["CNH_BACK"], need: ["cnh", "catA", "ear"] }));
    expect(d.badFiles).toEqual([]);
    expect(d.reason).toMatch(/frente/);
  });
  it("foto nova: um rosto nítido basta; o rosto quem confere é a loja", () => {
    const t = member({ sent: ["PHOTO"], need: ["face"] });
    expect(decide(reading({ files: [row("PHOTO")] }), t)).toMatchObject({ action: "APPROVE", sheet: { face: "MATCH", cpf: "UNABLE" } });
    expect(fix(reading({ files: [row("PHOTO")], photo: "MORE" }), t).badFiles).toEqual(["PHOTO"]);
  });
  it("só o curso ou só a moto: arquivo ruim é pedido de novo, porque é a única coisa que ele mandou", () => {
    const course = member({ sent: ["COURSE"], need: [] });
    expect(decide(reading({ files: [row("COURSE")], course: { name: "Jose Carlos da Silva" } }), course)).toMatchObject({ action: "APPROVE", sheet: { course: "MATCH" } });
    expect(fix(reading({ files: [row("COURSE", { clear: false, flaw: "blur" })] }), course).badFiles).toEqual(["COURSE"]);
    expect(fix(reading({ files: [row("COURSE")], course: { name: "Outra Pessoa" } }), course).badFiles).toEqual(["COURSE"]);
    expect(fix(reading({ files: [row("BIKE_DOC", { right: false })] }), member({ sent: ["BIKE_DOC"], need: [] })).badFiles).toEqual(["BIKE_DOC"]);
  });
});
