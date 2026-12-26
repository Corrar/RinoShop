import { PageEnter } from "@/components/site/page-enter";

/** Remonta a cada navegação entre páginas do site */
export default function SiteTemplate({ children }: { children: React.ReactNode }) {
  return <PageEnter>{children}</PageEnter>;
}
