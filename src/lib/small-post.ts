import "server-only";

/** Só a tela do próprio site. O navegador sempre manda Origin num POST */
export function sameOrigin(request: Request): boolean {
  try {
    return new URL(request.headers.get("origin") ?? "").host === request.headers.get("host");
  } catch {
    return false;
  }
}

/** Corpo JSON pequeno. O número é o status da recusa */
export async function smallJson(request: Request, max = 1_000): Promise<{ value: unknown } | 400 | 413> {
  try {
    const text = await request.text();
    return text.length > max ? 413 : { value: JSON.parse(text) };
  } catch {
    return 400;
  }
}
