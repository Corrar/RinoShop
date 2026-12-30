import type { Metadata } from "next";
import { RIDER_APP } from "@/components/motoboy-app/shell/app";
import { RiderFrame } from "@/components/motoboy-app/shell/frame";
import { GlassRoom } from "@/components/motoboy-app/shell/glass-room";
import { RiderTabBar } from "@/components/motoboy-app/shell/tab-bar";
import { DeviceAccount } from "@/components/site/cart/customer-seed";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: { default: RIDER_APP.name, template: `%s · ${RIDER_APP.name}` },
  applicationName: RIDER_APP.name,
  description: "Entregas, ganhos, trabalhos e perfil de quem entrega.",
  manifest: RIDER_APP.manifest,
  appleWebApp: { capable: true, title: RIDER_APP.shortName, statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

/** O Vitraa Entrega, fora do site do cliente: a moldura e as quatro abas embaixo. Quem entra é decisão de cada página (requireRider) */
export default async function RiderLayout({ children }: LayoutProps<"/motoboy">) {
  const user = await getCurrentUser();
  return (
    <>
      <DeviceAccount user={user && { id: user.id, name: user.name, phone: user.phone }} />
      <GlassRoom>
        <RiderFrame>{children}</RiderFrame>
        <RiderTabBar />
      </GlassRoom>
    </>
  );
}
