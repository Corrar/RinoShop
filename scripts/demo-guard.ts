/**
 * Trava da demonstração da rede de motoboys: só roda num banco vitraa_moto_… do próprio computador.
 * Não existe opção para pular. Chamada por quem cria e por quem apaga, antes de abrir o banco.
 */
type Env = Record<string, string | undefined>;

const HOSTS = ["localhost", "127.0.0.1"];
const NAME = /^\/vitraa_moto_\w+$/;

/** o que há de errado neste endereço (null = pode); nunca repete o endereço, que tem a senha */
function wrongUrl(raw: string | undefined): string | null {
  if (!raw) return "não existe";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "não é um endereço de banco";
  }
  if (!/^postgres(ql)?:$/.test(url.protocol)) return "não é um endereço de Postgres";
  // o Postgres deixa trocar o endereço por parâmetro
  if (!HOSTS.includes(url.hostname) || url.searchParams.has("host") || url.searchParams.has("hostaddr")) return "não aponta para este computador";
  if (!NAME.test(url.pathname)) return "não aponta para um banco vitraa_moto_…";
  return null;
}

/** null = pode rodar */
export function demoRefusal(env: Env): string | null {
  if (env.VERCEL !== undefined || env.VERCEL_ENV !== undefined) return "a demonstração não roda na Vercel.";
  for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
    const wrong = wrongUrl(env[key]);
    if (wrong) return `${key} ${wrong}.`;
  }
  return new URL(env.DATABASE_URL!).pathname === new URL(env.DIRECT_URL!).pathname ? null : "DATABASE_URL e DIRECT_URL apontam para bancos diferentes.";
}

export function guardDemo(env: Env = process.env): void {
  const refusal = demoRefusal(env);
  if (refusal) throw new Error(`Parado: ${refusal}`);
}
