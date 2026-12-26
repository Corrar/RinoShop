import { Suspense } from "react";
import { FavoriteResume } from "@/components/site/favorite-resume";
import { SiteChrome } from "@/components/site/site-chrome";
import { ForgetPosition } from "@/components/site/store-distance";
import { IntroScript } from "@/components/intro/intro-script";
import { AppIntro } from "@/components/intro/app-intro";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* abertura (tela vermelha + boas-vindas): decidida antes da primeira pintura */}
      <IntroScript />
      <AppIntro />
      <SiteChrome>{children}</SiteChrome>
      <ForgetPosition />
      <Suspense fallback={null}>
        <FavoriteResume />
      </Suspense>
    </>
  );
}
