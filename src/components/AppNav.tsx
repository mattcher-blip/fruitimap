"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./AppNav.module.css";

const LINKS = [
  { href: "/karte", label: "Karte" },
  { href: "/scanner", label: "Scanner" },
  { href: "/frucht-buch", label: "Frucht-Buch" },
  { href: "/kladogramm", label: "Kladogramm" },
  { href: "/rezepte", label: "Rezepte" },
  { href: "/frucht-pairing", label: "Pairing" },
] as const;

export function AppNav() {
  const pathname = usePathname();

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href="/" className={styles.brand}>
          Fruitimap
        </Link>
        <nav className={styles.nav} aria-label="Hauptnavigation">
          {LINKS.map((link) => {
            const active =
              pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={active ? `${styles.link} ${styles.active}` : styles.link}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
