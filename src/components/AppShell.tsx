import { AppNav } from "./AppNav";
import styles from "./AppShell.module.css";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.shell}>
      <AppNav />
      <div className={styles.body}>{children}</div>
    </div>
  );
}
