import { Suspense } from "react";
import { BookEntry } from "@/frucht-buch/BookEntry";

export default function Page() {
  return (
    <Suspense fallback={<p>Frucht-Buch wird geladen …</p>}>
      <BookEntry />
    </Suspense>
  );
}
