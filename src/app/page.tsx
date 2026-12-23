import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import styles from "./page.module.css";

const MODULES = [
  { href: "/karte", label: "Karte" },
  { href: "/scanner", label: "Scanner" },
  { href: "/frucht-buch", label: "Frucht-Buch" },
  { href: "/kladogramm", label: "Kladogramm" },
  { href: "/rezepte", label: "Rezepte" },
  { href: "/frucht-pairing", label: "Frucht-Pairing" },
] as const;

export default function HomePage() {
  return (
    <AppShell>
      <main className={styles.hero}>
        <div className={styles.orb} aria-hidden="true" />
        <div className={styles.orbSoft} aria-hidden="true" />

        <p className={styles.brand}>Fruitimap</p>
        <h1 className={styles.headline}>
          Die Welt der Früchte — kartiert, gescannt, entdeckt.
        </h1>
        <p className={styles.lead}>
          Karte mit Spots, Scanner, Frucht-Buch, Kladogramm, Rezepte und Pairing.
        </p>
        <div className={styles.cta}>
          <Link className={styles.primary} href="/karte">
            Zur Karte
          </Link>
          <Link className={styles.secondary} href="/frucht-buch">
            Frucht-Buch
          </Link>
        </div>
        <ul className={styles.modules}>
          {MODULES.map((item) => (
            <li key={item.href}>
              <Link href={item.href}>{item.label}</Link>
            </li>
          ))}
        </ul>
      </main>
    </AppShell>
  );
}
