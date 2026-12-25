import { Suspense } from "react";
import { GalerieView } from "@/galerie/GalerieView";

export default function Page() {
  return (
    <Suspense fallback={<p>Galerie wird geladen …</p>}>
      <GalerieView />
    </Suspense>
  );
}
