import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "MODUS.LEADS", template: "%s · MODUS.LEADS" },
  description: "Inteligência comercial e gestão de leads da Modus Solutions.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#101110" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
