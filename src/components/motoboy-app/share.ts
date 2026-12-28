import { startShareAction, stopShareAction } from "@/app/motoboy/track-actions";
import { gps } from "./gps";
import { browserEnv, createSharer } from "./use-position";

/** O envio da posição ao cliente: um por página, o mesmo no cartão e na faixa */
export const sharer = createSharer(browserEnv({ start: startShareAction, stop: stopShareAction }, gps));
