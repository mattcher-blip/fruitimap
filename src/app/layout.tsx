import type { Metadata } from "next";
import { Archivo, Fraunces, Source_Sans_3 } from "next/font/google";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const sourceSans = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

const archivo = Archivo({
  subsets: ["latin"],
  variable: "--font-atlas",
  display: "swap",
  weight: ["500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Fruitimap",
  description: "Frucht-Buch, Weltkarte, Galerie und Memory für die Welt der Früchte.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de">
      <body className={`${fraunces.variable} ${sourceSans.variable} ${archivo.variable}`}>
        {children}
      </body>
    </html>
  );
}
