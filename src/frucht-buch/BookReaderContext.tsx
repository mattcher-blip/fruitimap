"use client";

import { createContext, useContext } from "react";

export type BookReaderNav = {
  jumpToSpecies: (speciesId: string) => void;
  openPageJump?: () => void;
};

export const BookReaderContext = createContext<BookReaderNav | null>(null);

export function useBookReaderNav() {
  return useContext(BookReaderContext);
}
