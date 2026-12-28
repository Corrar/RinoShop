import { along, pointAt, type Line } from "@/lib/route-text";
import type { Fix } from "../motoboy-app/nav/ride";

/** metros por leitura, uma por segundo */
export const STEP_M = 9;

/** A leitura que o GPS daria a esta altura do trajeto */
export function fixAt(line: Line, meters: number, at: number, step = STEP_M): Fix {
  const end = meters >= line.total;
  return { ...pointAt(line, Math.min(meters, line.total)), accuracy: 5, heading: along(line, Math.min(meters, line.total)), speed: end ? 0 : step, at };
}
