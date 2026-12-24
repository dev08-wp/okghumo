import type { Metadata, Viewport } from "next";
import { Archivo_Narrow, Hind } from "next/font/google";
import "./globals.css";
import { StaticDemoBar } from "@/components/StaticDemo";
import { STATIC_DEMO } from "@/lib/static/demo";

// Hind covers Latin + Devanagari, so Hindi/Hinglish replies render properly.
const hind = Hind({ variable: "--font-hind", subsets: ["latin", "devanagari"], weight: ["400", "500", "600"] });
// Narrow display face for the day header and numbers: reads like a slot whiteboard.
const archivo = Archivo_Narrow({ variable: "--font-archivo", subsets: ["latin"], weight: ["500", "600", "700"] });

export const metadata: Metadata = {
  title: "OkGhumo AI Desk (concept)",
  description: "AI front desk for adventure operators: The Next Bet × Bucketlistt (concept demo)",
};

export const viewport: Viewport = { themeColor: "#0E3B43" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${hind.variable} ${archivo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {STATIC_DEMO && <StaticDemoBar />}
        {children}
      </body>
    </html>
  );
}
