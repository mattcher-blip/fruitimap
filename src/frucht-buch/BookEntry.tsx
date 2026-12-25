"use client";

import { useSearchParams } from "next/navigation";
import { BookFlow } from "./BookFlow";
import { FruchtBuchPage } from "./FruchtBuchPage";

export function BookEntry() {
  const params = useSearchParams();
  if (params.get("inhalt") === "1") {
    return <FruchtBuchPage />;
  }
  return <BookFlow start="cover" />;
}
