import Link from "next/link";
import moduleStyles from "@/components/ModulePage.module.css";
import { NotizblockView } from "./NotizblockView";

export function NotizblockPage() {
  return (
    <main className={moduleStyles.page}>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Notizblock</h1>
        <p className={moduleStyles.lead}>
          Persönliche Notizen zu Fruchtarten — Verkostung, Kultivierung und Beobachtungen.
        </p>
      </header>

      <nav className={moduleStyles.subnav} aria-label="Frucht-Buch Bereiche">
        <Link href="/frucht-buch" className={moduleStyles.sublink}>
          Arten
        </Link>
        <Link
          href="/frucht-buch/notizblock"
          className={`${moduleStyles.sublink} ${moduleStyles.sublinkActive}`}
        >
          Notizblock
        </Link>
        <Link href="/frucht-buch/wunschliste" className={moduleStyles.sublink}>
          Wunschliste
        </Link>
      </nav>

      <NotizblockView />
    </main>
  );
}
