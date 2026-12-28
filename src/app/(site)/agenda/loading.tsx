import { AgendaBones, Frame } from "@/components/site/agenda/agenda-screen";

export default function AgendaLoading() {
  return (
    <Frame>
      <div className="mt-4 lg:max-w-[680px]">
        <AgendaBones />
      </div>
    </Frame>
  );
}
