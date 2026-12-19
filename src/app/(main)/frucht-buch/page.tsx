import { Suspense } from "react";
import { FruchtBuchPage } from "@/frucht-buch/FruchtBuchPage";

export default function Page() {
  return (
    <Suspense fallback={<p>Frucht-Buch wird geladen …</p>}>
      <FruchtBuchPage />
    </Suspense>
  );
}
