/** Remonta a cada navegação entre páginas do site: entrada com fade suave */
export default function SiteTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-in">{children}</div>;
}
