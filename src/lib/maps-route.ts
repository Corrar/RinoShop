import { hoodKey } from "./cart";

/** O Maps aceita links de até 2.048 letras, e cada acento vira 6 */
const MAX_ADDRESS = 250;

/**
 * Link do Google Maps com a rota traçada até o cliente, de moto, saindo de onde o celular está (sem `origin`).
 * É o link universal do Google: abre o app se houver, não usa chave e não custa nada.
 * `city`: "Rinópolis - SP". Sem ela, a rua de mesmo nome de outra cidade poderia ganhar.
 */
export function routeLink({ address, neighborhood, city }: { address: string; neighborhood: string; city: string }): string {
  const parts = address
    .replace(/\s+/g, " ")
    .split(/\s+—\s+|,/)
    .map((p) => p.trim())
    .filter(Boolean);
  const hood = neighborhood.trim();
  if (hood && !parts.some((p) => hoodKey(p) === hoodKey(hood))) parts.push(hood);
  const destination = `${parts.join(", ").slice(0, MAX_ADDRESS)}, ${city}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=two-wheeler`;
}

/** Sem o número da casa o Maps leva só até a rua: a tela avisa para confirmar com o cliente */
export function missingNumber(address: string): boolean {
  const [street = "", ...rest] = address.split(/\s+—\s+|,/).map((p) => p.trim());
  // "123", "nº 8", "100A" depois da vírgula
  if (rest.some((p) => /^(n[º°o.]*\s*)?\d+\s*[a-z]?\b/i.test(p))) return false;
  // "Rua 7 de Setembro 45": o número no fim, sem ser o nome da rua ("Rua 5")
  return !/^\S+\s+\S.*\s(n[º°o.]*\s*)?\d+[a-z]?$/i.test(street);
}
