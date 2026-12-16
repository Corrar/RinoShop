/** Estado padrão de formulários com server actions + useActionState */
export type ActionState = { ok: boolean; message?: string; errors?: Record<string, string[]> } | null;

export type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * O React 19 limpa o formulário (form.reset()) depois de toda action, com sucesso ou erro: um
 * erro de validação do servidor apagava o que o admin digitou. Guarda o resultado da última
 * ação e cancela esse reset (o evento "reset" é cancelável) quando ela deu erro.
 */
export function keepValuesOnError(action: FormAction) {
  let lastOk = true;
  return {
    action: async (prev: ActionState, formData: FormData): Promise<ActionState> => {
      const result = await action(prev, formData);
      lastOk = Boolean(result?.ok);
      return result;
    },
    onReset: (e: { preventDefault(): void }) => {
      if (!lastOk) e.preventDefault();
    },
  };
}
