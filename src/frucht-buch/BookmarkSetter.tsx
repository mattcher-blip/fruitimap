"use client";

import { useEffect } from "react";
import { writeBookmark } from "./book-storage";

type BookmarkSetterProps = {
  speciesId: string;
  scientificName: string;
};

/** Merkt die zuletzt gelesene Art als Lesezeichen. */
export function BookmarkSetter({ speciesId, scientificName }: BookmarkSetterProps) {
  useEffect(() => {
    writeBookmark({ speciesId, scientificName });
  }, [speciesId, scientificName]);

  return null;
}
