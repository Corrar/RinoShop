/** O que a IA leu em cada foto da tela "Novas peças". Igual na tela e no servidor. */
export type PhotoReading = {
  /** "Blusa longa preta listrada"; null = não reconheceu */
  name: string | null;
  /** uma das seções que a tela mandou, escrita igual */
  section: string | null;
  /** centavos, só de etiqueta legível na foto */
  price: number | null;
  /** peça que não tem tamanho (bolsa, cinto, boné) */
  oneSize: boolean;
  /** palavra da nossa lista de cores ("preto") */
  color: string | null;
  /** posição (0…), neste pedido, da PRIMEIRA foto da mesma peça; null = é outra peça */
  same: number | null;
  /** posição da primeira foto do mesmo modelo em OUTRA cor; null = não há */
  otherColor: number | null;
  /** a foto é só da etiqueta ou de um detalhe: não serve de foto principal */
  extra: boolean;
};
/** `off` = não adianta pedir de novo agora (a tela segue sem o ajudante) */
export type NamesAnswer = { items: (PhotoReading | null)[]; off?: true };
/** seções que a tela manda para a IA escolher */
export const MAX_NAME_SECTIONS = 40;
