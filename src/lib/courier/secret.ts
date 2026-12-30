import "server-only";
import { makeVault, vaultReady } from "@/lib/vault";

/**
 * Cofre da rede de motoboys: cifra CPF, chave Pix, contrato e arquivos (ver lib/vault.ts).
 * `field` é o nome do lugar onde o valor mora ("cpf", "pix", "contract"…).
 */
const vault = makeVault("vitraa-courier");

/** Dá para ligar a rede? */
export const courierSecretReady = vaultReady;

export const { seal, open, sealBytes, openBytes } = vault;

/** Código do CPF, para achar repetido sem abrir nenhum. Só com os 11 números: com pontuação daria outro código */
export function cpfHash(cpfDigits: string): string {
  if (!/^\d{11}$/.test(cpfDigits)) throw new Error("cpfHash espera os 11 números do CPF.");
  return vault.code("cpf", cpfDigits);
}

/** Código de 6 números do e-mail. Leva a conta junto: duas pessoas com o mesmo número não se cruzam */
export const emailCodeHash = (userId: string, emailCode: string): string => vault.code("code", `${userId}:${emailCode}`);
