import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { CatalogSessionProvider } from "@/components/CatalogSession";

export default function MainLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <Suspense fallback={null}>
      <CatalogSessionProvider>
        <AppShell>{children}</AppShell>
      </CatalogSessionProvider>
    </Suspense>
  );
}
