import { describe, expect, it, vi } from "vitest";
import { keepValuesOnError, type ActionState } from "@/components/admin/action-state";

/** o React 19 chama form.reset() depois de toda action de formulário; o reset é cancelável */
const resetEvent = () => ({ preventDefault: vi.fn() });

describe("ActionForm: o que foi digitado fica quando o servidor devolve erro", () => {
  it("erro de validação: cancela o reset do formulário", async () => {
    const guard = keepValuesOnError(async (): Promise<ActionState> => ({ ok: false, message: "Já existe uma categoria com esse endereço (slug)." }));
    await guard.action(null, new FormData());
    const e = resetEvent();
    guard.onReset(e);
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it("deu certo: deixa limpar (formulário de criar volta vazio)", async () => {
    let ok = false;
    const guard = keepValuesOnError(async (): Promise<ActionState> => ({ ok }));
    await guard.action(null, new FormData());
    ok = true;
    await guard.action(null, new FormData());
    const e = resetEvent();
    guard.onReset(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });
});
