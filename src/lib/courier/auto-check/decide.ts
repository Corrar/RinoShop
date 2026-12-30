import type { CourierFileKind } from "@prisma/client";
import { localDayKey } from "@/lib/dates";
import { validCpf } from "@/lib/document";
import { storeZone } from "@/lib/store-zone";
import { cleanPlate, fullYears, isDayKey, ITEM_LABEL } from "../rules";
import type { FixAsk, ItemKey } from "../types";

/**
 * Conferência automática do cadastro: a decisão, sem banco e sem modelo. O modelo só lê os documentos (read.ts);
 * quem compara e decide é este arquivo. Decisão do dono: aprova quando tudo o que é obrigatório foi lido e bate,
 * pede correção quando dá para a pessoa resolver, e na suspeita manda para uma pessoa. Nunca recusa nem bloqueia.
 * Ninguém aqui compara rostos: isso é da loja, na porta.
 */

/** PHOTO vale também para a foto nova de quem já está na rede */
export type FileKey = Exclude<CourierFileKind, "PHOTO_NEW">;
export const FLAWS = ["none", "blur", "dark", "cut", "glare", "other"] as const;
export const SIGNS = ["font", "edge", "screen", "sample", "other"] as const;
export type Sign = (typeof SIGNS)[number];
export const SEEN = ["YES", "NO", "UNSEEN"] as const;
type Seen = (typeof SEEN)[number];
export const EAR_ON = ["FRONT", "BACK", "NONE"] as const;

/** O que o modelo leu. Vive só na memória, até a decisão: nada disto é gravado nem registrado. "" = não deu para ler */
export type Reading = {
  files: { file: FileKey; right: boolean; clear: boolean; flaw: (typeof FLAWS)[number]; signs: Sign[] }[];
  /** havia texto na imagem tentando dar ordens a quem lê */
  orders: boolean;
  cnh: { name: string; cpf: string; birth: string; expires: string; categories: string; first: string; catA: string; ear: Seen; /** onde a EAR foi vista */ earOn: (typeof EAR_ON)[number]; regFront: string; regBack: string };
  selfie: { paper: boolean; code: string; people: "ONE" | "MORE" | "NONE" };
  photo: "ONE" | "MORE" | "NONE" | "HIDDEN";
  course: { name: string };
  bike: { plate: string; rental: Seen; inspection: Seen };
};

/** O que está no cadastro e a regra que vale para ele */
export type Typed = {
  name: string; cpf: string; birth: string; code: string | null;
  /** null = não tem moto */
  plate: string | null;
  minAge: number; yearsA: number;
  /** hoje, no relógio da cidade dele */
  today: string;
  /** primeira entrada; false = mudança de quem já está na rede */
  first: boolean;
  /** a CNH veio em PDF, que já traz os dois lados */
  wholeCnh: boolean;
  /** itens que precisam bater (neededRows, em check.ts) */
  need: ItemKey[];
  sent: FileKey[];
};

type Mark = "MATCH" | "NO" | "UNABLE";
export type AutoSheet = Record<ItemKey, Mark>;
/** Por que o cadastro foi para uma pessoa */
export type Why = "TAMPER" | "ORDERS" | "CPF" | "STRANGE" | "FAILED" | "NO_KEY" | "LIMIT" | "REVIEW" | "SUSPECT" | "BARRED" | "RETURN" | "FIXES" | "RULE";
/**
 * A CNH lida mostrou algo que a lei não deixa passar. Só o sinal, nunca o que foi lido: sem o valor não dá para comparar
 * com a próxima CNH, então quem decide depois é uma pessoa (held, em state.ts).
 * AGE sem a idade · TIME sem o tempo de habilitação · DOC vencida, sem EAR ou sem categoria A · WHO como DOC, e o CPF ou o nascimento não era o digitado
 */
export type Bar = "AGE" | "TIME" | "WHO" | "DOC";
export type Verdict =
  | { action: "APPROVE"; sheet: AutoSheet; cnhExpires?: string; catADeclared: boolean; earDeclared: boolean }
  | { action: "FIX"; sheet: AutoSheet; reason: string; badFiles: FileKey[]; asks: FixAsk[]; bar?: Bar }
  | { action: "PERSON"; sheet: AutoSheet; why: Why; bar?: Bar; signs: { file: FileKey; signs: Sign[] }[] };

export const cityDay = (at: Date, uf: string | undefined) => localDayKey(at, storeZone(uf));

/* ---------- comparar ---------- */

/** letra de outro alfabeto parece igual e não é: o nome sairia assim no contrato */
const foreign = (name: string) => /[^a-z\P{L}]|\p{N}/u.test(name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());
const PARTICLES = ["de", "da", "do", "das", "dos", "e"];
const words = (name: string) =>
  name.normalize("NFD").replace(/[\u0300-\u036f'’`´]/g, "").toLowerCase().replace(/[^a-z]+/g, " ").trim().split(" ").filter((w) => w && !PARTICLES.includes(w));

/** Mesmo nome, sem contar acento, maiúscula e "de/da/dos". Só o nome do meio pode vir abreviado, nos dois lados */
export function sameName(a: string, b: string): boolean {
  const [x, y] = [words(a), words(b)];
  if (foreign(a) || foreign(b) || x.length < 2 || x.length !== y.length) return false;
  return x.every((w, i) => w === y[i] || (i > 0 && i < x.length - 1 && (w.length === 1 || y[i].length === 1) && w[0] === y[i][0]));
}

/** "10/05/1995" ou "1995-05-10" → "1995-05-10"; "" = não é data */
function dayOf(text: string): string {
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  const key = br ? `${br[3]}-${br[2]}-${br[1]}` : text.trim();
  return isDayKey(key) ? key : "";
}
const digits = (s: string) => s.replace(/\D/g, "");
const and = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} e ${list.at(-1)}` : (list[0] ?? ""));

/* ---------- textos para ele: curtos, sem nenhum valor lido ---------- */

const FLAW_TEXT: Record<Reading["files"][number]["flaw"], string> = { none: "não dá para ler", blur: "está borrada", dark: "está escura", cut: "está cortada", glare: "está com reflexo", other: "não dá para ler" };
const FILE_NAME: Record<FileKey, string> = { CNH: "A foto da CNH", CNH_BACK: "A foto do verso da CNH", SELFIE: "A selfie", PHOTO: "A foto do perfil", COURSE: "A foto do certificado", BIKE_DOC: "A foto do documento da moto" };
const unclear = (f: Reading["files"][number]) => `${FILE_NAME[f.file]} ${FLAW_TEXT[f.flaw]}. Mande outra, inteira e nítida.`;

/** `bad`: arquivos que não dá para usar. `want`: o que falta mandar, sem nada ruim para apagar */
type Problem = { text: string; bad: FileKey[]; want?: FileKey };

/* ---------- decidir ---------- */

export function decide(r: Reading, t: Typed): Verdict {
  const sheet = Object.fromEntries(Object.keys(ITEM_LABEL).map((k) => [k, "UNABLE"])) as AutoSheet;
  let bar: Bar | undefined;
  const person = (why: Why): Verdict => ({ action: "PERSON", sheet, why, ...(bar ? { bar } : {}), signs: r.files.filter((f) => f.signs.length).map((f) => ({ file: f.file, signs: f.signs })) });

  // suspeita vem antes de tudo: quem tem outra coisa para corrigir também vai para uma pessoa
  if (r.files.some((f) => f.signs.length)) return person("TAMPER");
  if (r.orders) return person("ORDERS");
  if (r.files.length !== t.sent.length || t.sent.some((k) => r.files.filter((f) => f.file === k).length !== 1)) return person("STRANGE");
  if (!t.sent.length) return person("RULE");

  const file = (k: FileKey) => r.files.find((f) => f.file === k);
  const problems: Problem[] = [];
  const add = (text: string, ...bad: FileKey[]) => problems.push({ text, bad: bad.filter((k) => t.sent.includes(k)) });
  const usable = (k: FileKey, wrong: string) => {
    const f = file(k)!;
    if (!f.right) add(wrong, k);
    else if (!f.clear) add(unclear(f), k);
    return f.right && f.clear;
  };
  let cnhExpires: string | undefined;
  let catADeclared = false;
  let earDeclared = false;

  /* CNH */
  const back = file("CNH_BACK");
  const cpf = digits(r.cnh.cpf), birth = dayOf(r.cnh.birth), expires = dayOf(r.cnh.expires);
  const cats = r.cnh.categories.toUpperCase().replace(/ACC/g, "").replace(/[\s,/+]/g, "");
  const catsRead = r.cnh.categories.trim() !== "" && /^[A-E]*$/.test(cats);
  // campo ilegível não é igual ao digitado: não dá para saber de quem é a CNH
  const doc: Bar = cpf === t.cpf && birth === t.birth ? "DOC" : "WHO";
  if (file("CNH")) {
    if (file("CNH")!.right) {
      // vale mesmo com outra coisa ilegível, ou com a idade digitada diferente: o que barra é o que a CNH mostra
      const under = (text: string, years: number) => dayOf(text) !== "" && dayOf(text) <= t.today && fullYears(dayOf(text), t.today) < years;
      if (under(r.cnh.birth, t.minAge)) bar = "AGE";
      else if (under(r.cnh.catA, t.yearsA) || under(r.cnh.first, t.yearsA)) bar = "TIME";
      else if ((expires && expires < t.today) || (catsRead && !cats.includes("A"))) bar = doc;
    }
    if (usable("CNH", "O arquivo da CNH não parece uma CNH. Mande a sua CNH.")) {
      const c = r.cnh;
      const unread = [!validCpf(cpf) && "o CPF", words(c.name).length < 2 && "o nome", !birth && "o nascimento", !expires && "a validade", !catsRead && "a categoria"].filter((x) => x !== false);
      if (unread.length) add(`Não deu para ler ${and(unread)} na CNH. Mande outra foto, inteira e nítida.`, "CNH");
      else {
        const same = { cpf: cpf === t.cpf, name: sameName(c.name, t.name), birth: birth === t.birth };
        sheet.cpf = same.cpf ? "MATCH" : "NO";
        const diff = [!same.cpf && "CPF", !same.name && "nome", !same.birth && "nascimento"].filter((x) => x !== false);
        const expired = expires < t.today;
        sheet.cnh = same.name && same.birth && !expired ? "MATCH" : "NO";
        if (diff.length) {
          const text = `No cadastro, ${and(diff)} ${diff.length > 1 ? "não batem" : "não bate"} com a CNH.`;
          // quem já está na rede não muda estes dados: o que dá para trocar é o arquivo
          if (t.first) add(`${text} Confira o que você digitou.`);
          else add(`${text} Mande a sua CNH. Se o cadastro está errado, fale com a gente.`, "CNH", "CNH_BACK");
        }
        if (expired) add("Esta CNH está vencida. Mande a renovada.", "CNH", "CNH_BACK");
        cnhExpires = expires;

        if (!cats.includes("A")) {
          sheet.catA = "NO";
          add("Esta CNH não mostra a categoria A. Mande a CNH com a categoria A.", "CNH", "CNH_BACK");
        } else {
          const since = dayOf(c.catA), first = dayOf(c.first);
          const early = [since, first].some((d) => d && d <= t.today && fullYears(d, t.today) < t.yearsA);
          sheet.catA = early ? "NO" : "MATCH";
          // sem a data da categoria A na CNH, vale o que ele declarou, e a loja lê "ele declarou"
          catADeclared = !since || since > t.today;
          if (early) add(`Pela CNH, você tem menos de ${t.yearsA} anos na categoria A. A lei pede ${t.yearsA} anos. Mande de novo quando completar.`, "CNH", "CNH_BACK");
        }

        const front = digits(c.regFront), behind = digits(c.regBack);
        if (back?.right && back.clear && front.length >= 9 && behind.length >= 9 && front !== behind) add("A frente e o verso são de CNHs diferentes. Mande o verso desta CNH.", "CNH_BACK");

        if (c.ear === "YES") {
          sheet.ear = "MATCH";
          // sem o número de registro legível nos dois lados, o item fica como declarado
          earDeclared = back !== undefined && c.earOn !== "FRONT" && (front.length < 9 || behind.length < 9);
        }
        else if (back && !back.right) add("O arquivo do verso não parece o verso da CNH. Mande o verso da sua CNH.", "CNH_BACK");
        else if (back && !back.clear) add(unclear(back), "CNH_BACK");
        else if (!back && !t.wholeCnh) problems.push({ text: "Não achamos a observação EAR (exerce atividade remunerada). Mande também a foto do verso da CNH.", bad: [], want: "CNH_BACK" });
        else if (c.ear === "UNSEEN") add("Não deu para ver as observações da CNH. Mande o PDF inteiro do app ou uma foto nítida do verso.", back ? "CNH_BACK" : "CNH");
        else {
          sheet.ear = "NO";
          add("Sua CNH não mostra a observação EAR (exerce atividade remunerada). Peça a inclusão no Detran e mande a CNH nova.", "CNH", "CNH_BACK");
        }
        if (sheet.ear === "NO") bar ??= doc;
        // digitado e lido iguais, e mesmo assim sem a idade: não é erro de foto nem de digitação, só o tempo resolve
        if (same.birth && fullYears(birth, t.today) < t.minAge) {
          // quem já está na rede não deveria chegar aqui: uma pessoa olha
          if (!t.first) return person("RULE");
          sheet.cnh = "NO";
          add(`Pela CNH, você tem menos de ${t.minAge} anos. A lei pede ${t.minAge} anos. Mande de novo quando completar.`, "CNH", "CNH_BACK");
        }
      }
    }
  } else if (back) problems.push({ text: "Mande também a frente da CNH: o verso sozinho não mostra seus dados.", bad: [], want: "CNH" });

  /* selfie com o código (não é mais pedida, mas quem já tinha mandado é conferido) e a foto que a loja vê. O rosto das duas não é comparado */
  let face = false;
  if (file("SELFIE")) {
    if (!t.code) return person("RULE");
    if (usable("SELFIE", "A selfie precisa mostrar seu rosto e o papel com o código.")) {
      const s = r.selfie;
      if (s.people === "MORE") add("Na selfie só pode aparecer você. Mande outra.", "SELFIE");
      else if (s.people === "NONE") add("A selfie precisa mostrar seu rosto e o papel com o código.", "SELFIE");
      else if (!s.paper || !digits(s.code)) add("Não deu para ver o código no papel da selfie. Escreva grande e mande outra.", "SELFIE");
      else if (digits(s.code) !== t.code) add("O código no papel da selfie não é o do seu cadastro. Escreva o código que aparece na tela e mande outra.", "SELFIE");
      else face = true;
    }
    if (!face) sheet.face = "NO";
  } else face = true;
  if (file("PHOTO")) {
    const wrong = "A foto do perfil precisa mostrar só o seu rosto, de frente e sem nada na frente. Mande outra.";
    if (!usable("PHOTO", wrong)) face = false;
    else if (r.photo !== "ONE") {
      add(wrong, "PHOTO");
      face = false;
    }
    if (face) sheet.face = "MATCH";
  } else if (file("SELFIE") && face) sheet.face = "MATCH";

  /* comprovantes que não são obrigatórios: na entrada, arquivo ruim só não conta */
  if (file("COURSE")) {
    const f = file("COURSE")!;
    if (f.right && f.clear && sameName(r.course.name, t.name)) sheet.course = "MATCH";
    else if (!t.first && usable("COURSE", "O arquivo não parece o certificado do curso de motofrete. Mande o certificado.")) add("O nome no certificado do curso não é o do seu cadastro. Mande o seu certificado.", "COURSE");
  }
  if (file("BIKE_DOC") && t.plate) {
    const f = file("BIKE_DOC")!;
    const plate = f.right && f.clear ? cleanPlate(r.bike.plate) : null;
    if (plate && plate !== t.plate) {
      sheet.plate = "NO";
      add("A placa do documento da moto não é a do seu cadastro. Confira a placa ou mande o documento desta moto.", "BIKE_DOC");
    } else if (plate) {
      sheet.plate = "MATCH";
      // "não" aqui só mostra para a loja que falta: nunca impede
      if (r.bike.rental !== "UNSEEN") sheet.redPlate = r.bike.rental === "YES" ? "MATCH" : "NO";
      if (r.bike.inspection === "YES") sheet.inspection = "MATCH";
    } else if (!t.first && usable("BIKE_DOC", "O arquivo não parece o documento da moto. Mande o documento.")) add("Não deu para ler a placa no documento da moto. Mande outra foto, inteira e nítida.", "BIKE_DOC");
  }

  if (problems.length) {
    const texts = [...new Set(problems.map((p) => p.text))];
    const asks = texts.map((text) => ({ text, files: [...new Set(problems.filter((p) => p.text === text).flatMap((p) => (p.want ? [p.want] : p.bad)))] }));
    return { action: "FIX", sheet, reason: texts.join(" "), badFiles: [...new Set(problems.flatMap((p) => p.bad))], asks, ...(bar ? { bar } : {}) };
  }
  // o que precisava bater e não havia arquivo para conferir
  if (t.need.some((k) => sheet[k] !== "MATCH")) return person("RULE");
  return { action: "APPROVE", sheet, ...(cnhExpires ? { cnhExpires } : {}), catADeclared, earDeclared };
}
