import { CallScreen } from '@/components/CallScreen';
import { DocumentsPanel } from '@/components/DocumentsPanel';
import { HonestyNote, ProductionMap } from '@/components/HonestyNote';
import { readState } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const state = await readState();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Call the front desk</h1>
        <p className="text-sm text-muted-foreground">
          Robin books, moves and cancels appointments through validated server tools, answers only from the studio’s documents with sources, and hands off to a person when it can’t help.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <CallScreen instructions={state.instructions} />
        <div className="space-y-4">
          <DocumentsPanel compact />
          <HonestyNote />
          <ProductionMap />
        </div>
      </div>
    </div>
  );
}
