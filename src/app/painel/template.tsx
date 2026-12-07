/** Remonta a cada navegação: entrada com fade suave (só opacidade, não prende elementos fixos) */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-in">{children}</div>;
}
