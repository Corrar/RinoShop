import { Switch } from "@/components/ui/field";

/** Aparece só antes da primeira anotação da loja */
export function TermsSwitch({ one, error }: { /** "cliente" ou "paciente" */ one: string; error?: string[] }) {
  return (
    <div className="grid gap-1.5 rounded-[14px] border border-line-2 px-3.5 py-1">
      <Switch name="terms" label={`Só anoto o que o ${one} autorizou`} className="min-h-11 items-center!" aria-invalid={error ? true : undefined} />
      {error && <p className="pb-1 text-xs text-danger">{error[0]}</p>}
    </div>
  );
}
