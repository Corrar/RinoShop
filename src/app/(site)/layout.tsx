import { SiteChrome } from "@/components/site/site-chrome";
import { IntroScript } from "@/components/intro/intro-script";
import { AppIntro } from "@/components/intro/app-intro";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* abertura (tela vermelha + boas-vindas): decidida antes da primeira pintura */}
      <IntroScript />
      <AppIntro />
      <SiteChrome>{children}</SiteChrome>
    </>
  );
}
