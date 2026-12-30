import { MAX_EXTRA_PHOTOS } from "@/lib/piece-photos";
import { dropColor, type Grid } from "./grid";
import type { PhotoState } from "./flow";
import type { Piece } from "./work";

/** As fotos de uma peça na tela: a principal e as outras. Regras puras. */

/** O que o ajudante leu numa foto. Fica separado do que a pessoa escreveu, que sempre manda */
export type Seen = {
  name?: string;
  section?: string;
  /** centavos, da etiqueta */
  price?: number;
  oneSize?: true;
  /** palavra de cor ("preto") */
  color?: string;
  /** só a etiqueta ou um detalhe: não serve de principal */
  extra?: true;
};
export type Shot = {
  /** a do envio; na foto que já foi uma peça, é também a chave dela */
  key: string;
  /** null = ainda não subiu */
  url: string | null;
  ai?: Seen;
  /** id da cor que a foto mostra */
  c?: string;
  /** o ajudante juntou: "Separar" devolve a peça dela */
  joined?: true;
};

export const isEdited = (p: Piece): boolean => Boolean(p.name || p.price || p.promo || p.section || p.own);

const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
export const mainShot = (p: Piece): Shot => clean({ key: p.shot ?? p.key, url: p.url, ai: p.ai, c: p.c });
/** a principal vem primeiro */
export const shotsOf = (p: Piece): Shot[] => [mainShot(p), ...(p.more ?? [])];

/** A mesma peça com estas fotos; a primeira é a principal */
export function withShots(p: Piece, [main, ...more]: readonly Shot[]): Piece {
  return clean({ ...p, url: main.url, shot: main.key === p.key ? undefined : main.key, ai: main.ai, c: main.c, more: more.length ? more : undefined });
}

/** Muda uma foto pela chave; a lista em que ela não está volta igual */
export function patchShot(list: readonly Piece[], key: string, patch: Partial<Omit<Shot, "key">>): Piece[] {
  return list.map((p) => (shotsOf(p).some((s) => s.key === key) ? withShots(p, shotsOf(p).map((s) => (s.key === key ? { ...s, ...patch } : s))) : p));
}

/** Juntando as leituras das fotos dela: vale a da principal, depois a primeira que souber. "Tamanho único" é da que deu o nome */
export function seenOf(p: Piece): Seen {
  const all = shotsOf(p).flatMap((s) => s.ai ?? []);
  const show = [...all.filter((a) => !a.extra), ...all.filter((a) => a.extra)];
  const first = <K extends keyof Seen>(k: K) => show.find((a) => a[k] !== undefined)?.[k];
  return clean({ name: first("name"), section: first("section"), price: first("price"), oneSize: (show.find((a) => a.name) ?? show[0])?.oneSize });
}

/* ---------------------------- a pessoa mexe nas fotos ---------------------------- */
/* `mine`: ela já decidiu as fotos desta peça, e o ajudante não junta mais nada nela */

/** quantas ainda cabem */
export const shotRoom = (p: Piece): number => MAX_EXTRA_PHOTOS - (p.more?.length ?? 0);
export const addShots = (p: Piece, shots: readonly Shot[]): Piece => ({ ...p, mine: true, more: [...(p.more ?? []), ...shots].slice(0, MAX_EXTRA_PHOTOS) });

export function makeMain(p: Piece, key: string): Piece {
  const all = shotsOf(p);
  const main = all.find((s) => s.key === key);
  if (!main || main === all[0]) return p;
  const { joined, ...rest } = main;
  // a que sai do lugar leva a marca: "Separar" continua separando as duas
  return { ...withShots(p, [rest, ...all.filter((s) => s !== main).map((s, i) => (i === 0 && joined ? { ...s, joined } : s))]), mine: true };
}

/** Tira uma foto; se era a principal, entra a que melhor mostra a peça. A única não sai (para isso há "Tirar da lista") */
export function removeShot(p: Piece, key: string): Piece {
  const all = shotsOf(p);
  const gone = all.find((s) => s.key === key);
  const left = all.filter((s) => s !== gone);
  if (!gone || !left.length) return p;
  const main = gone === all[0] ? bestMain(left) : left[0];
  const { joined: _joined, ...front } = main;
  void _joined;
  const next: Piece = { ...withShots(p, [front, ...left.filter((s) => s !== main)]), mine: true };
  // a cor que o ajudante pôs por causa desta foto sai com ela
  if (!next.colors || !gone.c || next.own || left.some((s) => s.c === gone.c)) return next;
  const colors = next.colors.filter((c) => c.id !== gone.c);
  return colors.length > 1 ? { ...next, colors } : plainColors(next);
}

/** A que mostra a peça inteira e já subiu; senão, a primeira */
export const bestMain = (shots: readonly Shot[]): Shot => shots.find((s) => s.url && !s.ai?.extra) ?? shots.find((s) => s.url) ?? shots[0];

/** Volta a ser uma peça sem as cores do ajudante */
function plainColors(p: Piece): Piece {
  const next = withShots(p, shotsOf(p).map(({ c: _c, ...s }) => (void _c, s)));
  delete next.colors;
  return next;
}

/** Cada foto que o ajudante juntou volta a ser uma peça. O que a pessoa escreveu e as fotos que ela pôs ficam na primeira */
export function separate(p: Piece): Piece[] {
  const out = p.more?.filter((s) => s.joined) ?? [];
  if (!out.length) return [p];
  const main = p.shot ?? p.key;
  const own = p.own && p.colors ? onlyColor(p.own, p.colors.map((c) => c.id), p.c) : p.own;
  const stay: Piece = clean({ ...plainColors(withShots(p, shotsOf(p).filter((s) => !s.joined))), own, mine: true });
  // a chave da peça não muda (é ela que impede a peça repetida): se a foto que sai era a dona dela, leva a da principal
  return [stay, ...out.map((s): Piece => clean({ key: s.key === p.key ? main : s.key, ...(s.key === p.key ? { shot: s.key } : {}), url: s.url, ai: s.ai, mine: true as const }))];
}
/**
 * A grade só com a cor da foto que ficou (e as que a pessoa pôs); sobrando uma só, a quantidade volta a ser da peça.
 * undefined = a pessoa já tinha tirado a cor dela: a quantidade que sobra é de outra, e a peça volta a seguir "Igual para todas"
 */
function onlyColor(g: Grid, helper: readonly string[], keep?: string): Grid | undefined {
  const left = helper.filter((id) => id !== keep).reduce(dropColor, g);
  if (g.colors.length && !left.colors.length) return undefined;
  return left.colors.length === 1 && left.colors[0].id === keep ? dropColor(left, keep) : left;
}

/* ---------------------------- o envio ---------------------------- */

type Photos = Readonly<Record<string, PhotoState | undefined>>;
/** Fotos que faltam subir e não estão subindo */
export const unsent = (p: Piece, photos: Photos): Shot[] => shotsOf(p).filter((s) => !s.url && !photos[s.key]?.busy);
/** Como vai o envio da peça inteira, com a miniatura da principal */
export function photoOf(p: Piece, photos: Photos): PhotoState {
  const all = shotsOf(p).map((s) => ({ url: s.url, ...photos[s.key] }));
  const bad = all.find((s) => !s.url && s.error);
  return { thumb: all[0].thumb, busy: all.some((s) => s.busy), error: bad?.error, blocked: bad?.blocked };
}
