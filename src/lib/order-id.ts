import { z } from "zod";

/** Id de pedido vindo de fora: só o que um id tem. Byte nulo, por exemplo, faria o banco recusar a consulta com erro */
export const orderIdSchema = z.string().regex(/^[\w-]{8,40}$/);
