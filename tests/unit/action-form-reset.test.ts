import { describe, expect, it, vi } from "vitest";
import { keepValuesOnError, type ActionState } from "@/components/admin/action-state";
import { Select } from "@/components/ui/field";
import { safeAction } from "@/lib/safe-action";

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

  it("sem internet (o envio nem chegou): também cancela", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const guard = keepValuesOnError(
      safeAction(async (): Promise<ActionState> => {
        throw new TypeError("Failed to fetch");
      }),
    );
    expect(await guard.action(null, new FormData())).toMatchObject({ ok: false });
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

describe("Select solto (defaultValue): mostra o que ficou salvo", () => {
  // um <select> montado não acompanha a troca do defaultValue: a chave nova é que o monta de novo
  const keyOf = (props: Parameters<typeof Select>[0]) => Select(props).key;

  it("salvou outro valor: o campo é montado de novo com ele", () => {
    expect(keyOf({ name: "plano", defaultValue: "pro" })).not.toBe(keyOf({ name: "plano", defaultValue: "gratis" }));
    // filtro limpo pela barra de endereço ou pelas abas
    expect(keyOf({ name: "status", defaultValue: "" })).not.toBe(keyOf({ name: "status", defaultValue: "ACTIVE" }));
  });

  it("mesmo valor: continua o mesmo campo (não perde o foco)", () => {
    expect(keyOf({ name: "plano", defaultValue: "pro" })).toBe(keyOf({ name: "plano", defaultValue: "pro" }));
  });

  it("campo controlado (value) não ganha chave: remontar fecharia a lista a cada troca", () => {
    expect(keyOf({ value: "a", onChange: () => undefined })).toBeNull();
  });
});
