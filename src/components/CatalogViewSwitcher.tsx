"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CATALOG_VIEWS,
  CATALOG_VIEW_LABEL,
  catalogViewFromPath,
  catalogViewHref,
} from "@/lib/catalog-view";
import { useCatalogSession } from "./CatalogSession";
import { useAppLocale } from "@/lib/use-app-locale";
import styles from "./CatalogViewSwitcher.module.css";

function ViewIcon({ id }: { id: (typeof CATALOG_VIEWS)[number] }) {
  const common = {
    viewBox: "0 0 24 24",
    width: 20,
    height: 20,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  switch (id) {
    case "book":
      return (
        <svg {...common}>
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5z" />
        </svg>
      );
    case "map":
      return (
        <svg {...common}>
          <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
          <line x1="9" y1="3" x2="9" y2="18" />
          <line x1="15" y1="6" x2="15" y2="21" />
        </svg>
      );
    case "gallery":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <circle cx="8.5" cy="10" r="1.4" />
          <path d="M21 16.5 16 12l-4.5 4.5L9 14l-6 6" />
        </svg>
      );
    case "memory":
      return (
        <svg {...common}>
          <rect x="3" y="4" width="7" height="9" rx="1.2" />
          <rect x="14" y="4" width="7" height="9" rx="1.2" />
          <rect x="3" y="15" width="7" height="5" rx="1.2" />
          <rect x="14" y="15" width="7" height="5" rx="1.2" />
        </svg>
      );
    default:
      return null;
  }
}

export function CatalogViewSwitcher() {
  const pathname = usePathname();
  const { activeSpeciesId } = useCatalogSession();
  const language = useAppLocale();
  const current = catalogViewFromPath(pathname);

  return (
    <nav className={styles.nav} aria-label="Katalog-Ansichten">
      <div className={styles.chrome}>
        <div className={styles.bar}>
          {CATALOG_VIEWS.map((view) => {
            const active = current === view;
            return (
              <Link
                key={view}
                href={catalogViewHref(view, activeSpeciesId, language)}
                className={`${styles.tab} ${active ? styles.tabActive : ""}`}
                aria-current={active ? "page" : undefined}
              >
                <ViewIcon id={view} />
                <span className={styles.label}>{CATALOG_VIEW_LABEL[view]}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
