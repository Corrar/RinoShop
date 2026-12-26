/** Primeiro campo com erro, na ordem em que os campos aparecem na tela ("options.0.name" leva ao campo "options") */
export function firstErrorName(names: string[], errors: Record<string, string[] | undefined> | undefined): string | null {
  if (!errors) return null;
  const wrong = new Set(Object.entries(errors).filter(([, v]) => v?.length).map(([k]) => k.split(".")[0]));
  return names.find((n) => wrong.has(n)) ?? null;
}

const visible = (el: Element) => el.getClientRects().length > 0;

/**
 * Leva a tela (e o cursor) ao primeiro campo com erro do formulário. Campo escondido (fotos, opções de
 * um toque) leva à parte da tela em que ele está. Devolve falso quando o campo não está na tela.
 */
export function focusFirstError(form: HTMLFormElement, errors: Record<string, string[] | undefined> | undefined): boolean {
  const fields = [...form.elements].filter((el): el is HTMLInputElement => "name" in el && Boolean((el as HTMLInputElement).name));
  const name = firstErrorName(fields.map((f) => f.name), errors);
  if (!name) return false;
  const same = fields.filter((f) => f.name === name);
  const field = same.find((f) => f.type !== "hidden" && visible(f));
  const target = field ?? same[0]?.closest<HTMLElement>("section, fieldset");
  if (!target || !visible(target)) return false;
  field?.focus({ preventScroll: true });
  // campo no meio da tela; parte inteira (fotos) pelo começo dela
  target.scrollIntoView({ block: field ? "center" : "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return true;
}
