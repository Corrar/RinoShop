/** Toda ação do admin responde uma vez só: no aviso flutuante ou ao lado do botão, mesmo quando a linha some. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const shown: string[] = [];
vi.mock("@/components/ui/toast", () => {
  const toast = (m: string, tone = "info") => void shown.push(`${tone}: ${m}`);
  toast.error = (m: string) => toast(m, "error");
  toast.success = (m: string) => toast(m, "success");
  return { toast };
});
const { createNotice } = await import("@/components/admin/action-notice");
type Answer = { ok: boolean; message?: string } | null;

const errorsInline = (r: { ok: boolean }) => !r.ok;
const run = (notice: ReturnType<typeof createNotice>, r: Answer, onOk?: () => void) =>
  notice.wrap(async () => r, errorsInline, onOk)(null, new FormData());

beforeEach(() => void (shown.length = 0));

describe("mensagem de uma ação do admin", () => {
  it("deu certo: avisa na hora, sem depender de o botão continuar na tela", async () => {
    const n = createNotice();
    const leave = n.mount();
    const r = { ok: true, message: "Destaque recusado e pagamento estornado. Devolva o Pix à loja." };
    expect(await run(n, r)).toBe(r);
    // a linha saiu da lista no mesmo instante: não repete
    leave();
    expect(shown).toEqual([`success: ${r.message}`]);
  });

  it("erro com o botão na tela: fica ao lado dele, sem aviso flutuante", async () => {
    const n = createNotice();
    const leave = n.mount();
    await run(n, { ok: false, message: "Sem vaga." });
    n.seen();
    leave();
    expect(shown).toEqual([]);
  });

  it("erro, e a linha sumiu junto com a resposta: vira aviso flutuante, uma vez", async () => {
    const n = createNotice();
    const leave = n.mount();
    await run(n, { ok: false, message: "Este destaque não está aguardando análise." });
    leave();
    n.seen();
    expect(shown).toEqual(["error: Este destaque não está aguardando análise."]);
  });

  it("a resposta chegou depois de sair da tela: avisa, e não leva a pessoa para outro lugar", async () => {
    const n = createNotice();
    n.mount()();
    const onOk = vi.fn();
    await run(n, { ok: false, message: "Falhou." });
    await run(n, { ok: true, message: "Salvo." }, onOk);
    expect(shown).toEqual(["error: Falhou.", "success: Salvo."]);
    expect(onOk).not.toHaveBeenCalled();
  });

  it("montado duas vezes (modo estrito): continua contando como na tela", async () => {
    const n = createNotice();
    n.mount()();
    n.mount();
    const onOk = vi.fn();
    await run(n, { ok: true, message: "Plano Básico salvo." }, onOk);
    expect(onOk).toHaveBeenCalledTimes(1);
    await run(n, { ok: false, message: "Em uso." }, onOk);
    expect(onOk).toHaveBeenCalledTimes(1);
    expect(shown).toEqual(["success: Plano Básico salvo."]);
  });

  it("sem mensagem, ou a ação leva para outra página: não inventa aviso", async () => {
    const n = createNotice();
    n.mount();
    await run(n, null);
    await run(n, { ok: true });
    const away = new Error("NEXT_REDIRECT");
    await expect(n.wrap(async () => Promise.reject(away), errorsInline)(null, new FormData())).rejects.toBe(away);
    expect(shown).toEqual([]);
  });
});
