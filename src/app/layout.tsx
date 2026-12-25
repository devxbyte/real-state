import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Anek_Latin } from "next/font/google";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const latin = Anek_Latin({ subsets: ["latin", "latin-ext"], axes: ["wdth"], variable: "--font-anek", display: "swap" });
const deva = Anek_Devanagari({ subsets: ["devanagari"], axes: ["wdth"], variable: "--font-anek-deva", display: "swap" });

const title = "Savan, Jaipur: a garden tower you can walk through";
const description = "A 22-storey residential tower in the middle of Jaipur. Open any floor, read its plan and prices, then walk through the furnished flat.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: title, template: "%s | Savan" },
  description,
  alternates: { canonical: "/" },
  openGraph: { title, description, type: "website", locale: "en_IN", images: [{ url: "/scenes/tower.webp", width: 1600, height: 1000, alt: "Savan tower above the city at night" }] },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: "#262a44", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${latin.variable} ${deva.variable}`} data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
