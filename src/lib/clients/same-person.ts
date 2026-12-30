import { firstName } from "@/lib/first-name";
import { normalize } from "@/lib/utils";

/** DDD e os 8 últimos: o mesmo número com ou sem 55 e nono dígito */
export const phoneKey = (raw: string): string | null => {
  const d = raw.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : null;
};

const first = (name: string) => normalize(firstName(name) ?? name.trim());
const words = (name: string) => normalize(name).split(" ").filter((w) => w && !["de", "da", "do", "das", "dos", "e"].includes(w));
/** pai e filho com o mesmo nome: o que muda é o fim */
const kin = (all: string[]) => all.filter((w) => ["filho", "junior", "jr", "neto", "sobrinho"].includes(w)).join();

/** Um nome cabe no outro: "Nina" e "Nina Rocha", "Maria S." e "Maria Souza". "Maria Clara" e "Maria Eduarda", não */
function namesAgree(a: string, b: string): boolean {
  const [short, long] = [words(a), words(b)].sort((x, y) => x.length - y.length);
  return short.length > 0 && first(a) === first(b) && kin(short) === kin(long) && short.every((w) => long.some((l) => l === w || (w.length === 1 && l.startsWith(w)) || (l.length === 1 && w.startsWith(l))));
}

/** O mesmo telefone e nomes que não se contradizem: mãe e filho dividem o número e não são a mesma pessoa */
export function samePerson(a: { name: string; phone: string }, b: { name: string; phone: string }): boolean {
  const key = phoneKey(a.phone);
  return key !== null && key === phoneKey(b.phone) && namesAgree(a.name, b.name);
}
