import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { siteUrl } from "@/lib/site";
import { APPLE_SPLASH } from "@/lib/apple-splash";
import { Toaster } from "@/components/ui/toast";
import { NavProgress } from "@/components/ui/nav-progress";
import { Suspense } from "react";
import { PwaRegister } from "@/components/pwa/pwa";
import { PasswordOffNotice } from "@/components/site/password-off-notice";
import { AppModeSync } from "@/components/pwa/app-mode-sync";
import { SiteAnalytics } from "@/components/site/site-analytics";
import { ThemeScript } from "@/components/theme/theme-script";

/** Visitas e velocidade real (Core Web Vitals): só na Vercel, onde o painel mostra os dados */
const onVercel = process.env.VERCEL === "1";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Vitraa — o comércio da Região num só lugar", template: "%s · Vitraa" },
  description:
    "Lojas, restaurantes, farmácias, serviços e cupons do comércio da Região reunidos em um só app. Encontre o que a Região oferece em segundos.",
  applicationName: "Vitraa",
  // startupImage: tela vermelha com o logotipo ao abrir o app instalado no iPhone (sem ela, fica branca)
  appleWebApp: { capable: true, title: "Vitraa", statusBarStyle: "default", startupImage: APPLE_SPLASH },
  formatDetection: { telephone: false },
  // Google Search Console: o código da meta tag vai em GOOGLE_SITE_VERIFICATION (sem ele, nada)
  ...(process.env.GOOGLE_SITE_VERIFICATION?.trim() ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION.trim() } } : {}),
  openGraph: { type: "website", siteName: "Vitraa", locale: "pt_BR" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  // barra do sistema na cor do fundo claro; quem escolhe o tema escuro no Perfil troca na hora (lib/theme)
  themeColor: "#F4F4F2",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: o IntroScript e o ThemeScript marcam o <html> (data-splash/data-onboard/data-theme) antes do React
    <html
      lang="pt-BR"
      className={`${inter.variable} ${jetbrains.variable} h-full`}
      // rolagem suave só para âncoras: na troca de página o Next pula direto para o topo
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body className="min-h-full">
        <ThemeScript />
        <Suspense fallback={null}>
          <NavProgress />
        </Suspense>
        {children}
        <Toaster />
        <PasswordOffNotice />
        <PwaRegister />
        <AppModeSync />
        {onVercel && (
          <>
            <SiteAnalytics />
          </>
        )}
      </body>
    </html>
  );
}
