import { CHANGE_HOURS, SUGGESTED_CHANGE_HOURS, type Booking, type ChangeHours } from "@/lib/booking";

/** 0 = só falando com a loja */
export const CHANGE_OPTIONS: readonly { value: 0 | ChangeHours; text: string }[] = [
  { value: 0, text: "Só falando comigo" },
  ...CHANGE_HOURS.map((h) => ({ value: h, text: h < 24 ? `${h} h` : h === 24 ? "1 dia" : `${h / 24} dias` })),
];

// na mesma ordem do parseBooking e sem campo vazio: a tela compara o texto para saber se algo mudou
const build = ({ mode, step, pros }: Booking, auto: boolean, hours: 0 | ChangeHours | undefined): Booking => ({
  mode,
  step,
  pros,
  ...(auto ? { auto: true as const } : {}),
  ...(hours ? { changeHours: hours } : {}),
});

/** Ligar com o prazo vazio sugere um; desligar tira o que só a chave preencheu (`filled`), não o que a loja escolheu */
export const withAuto = (b: Booking, on: boolean, filled = false): Booking => build(b, on, on ? (b.changeHours ?? SUGGESTED_CHANGE_HOURS) : filled ? 0 : b.changeHours);

export const withChangeHours = (b: Booking, hours: 0 | ChangeHours): Booking => build(b, b.auto === true, hours);
