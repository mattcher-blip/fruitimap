import { AppNav } from "./AppNav";
import { CatalogViewSwitcher } from "./CatalogViewSwitcher";
import styles from "./AppShell.module.css";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.shell}>
      <AppNav />
      <main className={styles.body}>{children}</main>
      <CatalogViewSwitcher />
    </div>
  );
}
