import type { Metadata } from "next";
import { Fraunces, Noto_Sans_JP, Plus_Jakarta_Sans } from "next/font/google";
import { cookies } from "next/headers";
import { LocaleDocumentSync } from "@/components/LocaleDocumentSync";
import { APP_LOCALE_KEY, headerLocaleOrDefault } from "@/lib/app-locale";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
  weight: ["400", "500", "600", "700", "800"],
});

const notoSansJp = Noto_Sans_JP({
  subsets: ["latin"],
  variable: "--font-jp",
  display: "swap",
  preload: false,
  weight: ["400", "500", "700"],
});

export const metadata: Metadata = {
  title: "Fruitimap",
  description: "Frucht-Buch, Weltkarte, Galerie und Memory für die Welt der Früchte.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover" as const,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const jar = await cookies();
  const lang = headerLocaleOrDefault(jar.get(APP_LOCALE_KEY)?.value);

  return (
    <html lang={lang}>
      <body
        className={`${fraunces.variable} ${plusJakarta.variable} ${notoSansJp.variable}`}
      >
        <LocaleDocumentSync />
        {children}
      </body>
    </html>
  );
}
