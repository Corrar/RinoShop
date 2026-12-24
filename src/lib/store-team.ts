import "server-only";
import { db } from "./db";

/** Trabalha na loja agora (convite aceito e não retirada)? Não avalia, não indica e não junta selo nela, igual ao dono */
export const isStaffOf = async (userId: string, storeId: string, client: Pick<typeof db, "storeStaff"> = db) =>
  (await client.storeStaff.count({ where: { userId, storeId, removedAt: null } })) > 0;
