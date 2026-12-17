"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./BottomNav.module.css";

type NavTab = {
  href: string;
  id: string;
  label: string;
  shortLabel: string;
  center?: boolean;
};

const TABS: NavTab[] = [
  { id: "karte", href: "/karte", label: "Karte", shortLabel: "Karte" },
  {
    id: "notiz",
    href: "/frucht-buch/notizblock",
    label: "Notizblock",
    shortLabel: "Notiz",
  },
  {
    id: "scanner",
    href: "/scanner",
    label: "Scanner",
    shortLabel: "Scan",
    center: true,
  },
  {
    id: "wunsch",
    href: "/frucht-buch/wunschliste",
    label: "Wunschliste",
    shortLabel: "Wunsch",
  },
  {
    id: "buch",
    href: "/frucht-buch",
    label: "Frucht-Buch",
    shortLabel: "Buch",
  },
];

function TabIcon({ id }: { id: string }) {
  const common = {
    viewBox: "0 0 24 24",
    width: 22,
    height: 22,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  switch (id) {
    case "karte":
      return (
        <svg {...common}>
          <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
          <line x1="9" y1="3" x2="9" y2="18" />
          <line x1="15" y1="6" x2="15" y2="21" />
        </svg>
      );
    case "notiz":
      return (
        <svg {...common}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <path d="M8 13h8" />
          <path d="M8 17h6" />
        </svg>
      );
    case "scanner":
      return (
        <svg {...common}>
          <path d="M3 7V5a2 2 0 0 1 2-2h2" />
          <path d="M17 3h2a2 2 0 0 1 2 2v2" />
          <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
          <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
          <line x1="7" y1="12" x2="17" y2="12" />
        </svg>
      );
    case "wunsch":
      return (
        <svg {...common}>
          <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z" />
        </svg>
      );
    case "buch":
      return (
        <svg {...common}>
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5z" />
        </svg>
      );
    default:
      return null;
  }
}

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav className={styles.nav} aria-label="Hauptnavigation">
      <div className={styles.chrome}>
        <div className={styles.bar}>
          {TABS.map((tab) => {
            const active =
              pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            const className = [
              styles.tab,
              tab.center && styles.tabCenter,
              active && tab.center && styles.tabCenterActive,
              active && !tab.center && styles.tabSideActive,
              !active && tab.center && styles.tabCenterIdle,
              !active && !tab.center && styles.tabSide,
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <Link
                key={tab.id}
                href={tab.href}
                className={className}
                aria-current={active ? "page" : undefined}
                aria-label={tab.label}
              >
                <TabIcon id={tab.id} />
                <span className={styles.label}>
                  <span className={styles.labelShort}>{tab.shortLabel}</span>
                  <span className={styles.labelFull}>{tab.label}</span>
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
