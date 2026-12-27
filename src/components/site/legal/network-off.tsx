/** Os textos da rede de motoboys ficam publicados antes de ela abrir: enquanto está desligada, isto avisa */
export function NotOpenYet({ mode }: { mode: string }) {
  if (mode !== "OFF") return null;
  return (
    <p>
      <b>A rede de motoboys ainda não está aberta.</b> Estas regras passam a valer quando ela abrir.
    </p>
  );
}
