/** Estado padrão de formulários com server actions + useActionState */
export type ActionState = { ok: boolean; message?: string; errors?: Record<string, string[]> } | null;

export type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;
