import { slugify } from "./utils";

/** Endereço (#) de cada seção, na mesma ordem. Nomes parecidos ("Açaí" e "Acai") dariam o mesmo: do segundo em diante leva um número. */
export function sectionIds(names: readonly string[], prefix: string): string[] {
  // o endereço sem número é de quem se chama assim, mesmo que venha depois
  const own = new Set(names.map(slugify));
  const used = new Set<string>();
  return names.map((name) => {
    const base = slugify(name);
    let id = base;
    for (let n = 2; used.has(id) || (id !== base && own.has(id)); n++) id = `${base}-${n}`;
    used.add(id);
    return `${prefix}${id}`;
  });
}
