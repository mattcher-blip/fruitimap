import { Suspense } from "react";
import { MemoryView } from "@/memory/MemoryView";

export default function Page() {
  return (
    <Suspense fallback={<p>Memory wird geladen …</p>}>
      <MemoryView />
    </Suspense>
  );
}
