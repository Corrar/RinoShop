/** Um limite do login por senha: no máximo `limit` tentativas por janela de `windowSec` */
export type LoginLimit = { key: string; limit: number; windowSec: number };

/**
 * Limites do login por senha, todos conferidos antes da senha:
 * - por IP: quem testa muitas contas do mesmo lugar;
 * - por conta + IP (apertado, 15 min): quem erra a senha da mesma conta do mesmo lugar;
 * - por conta (mais alto e curto, 5 min): teto para ataque distribuído em vários IPs.
 * O limite só por conta trava também o dono; por isso a janela é curta. Para travar a
 * conta de alguém, o atacante precisa de vários IPs sem parar, e quando ele para o dono
 * volta a entrar em poucos minutos (antes eram 15 com só 8 IPs).
 */
export function loginLimits(email: string, ip: string): LoginLimit[] {
  return [
    { key: `login:ip:${ip}`, limit: 50, windowSec: 15 * 60 },
    { key: `login:email:${email}:${ip}`, limit: 8, windowSec: 15 * 60 },
    { key: `login:email:${email}`, limit: 40, windowSec: 5 * 60 },
  ];
}
