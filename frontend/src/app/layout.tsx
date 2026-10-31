import type { Metadata } from "next";
import localFont from "next/font/local";
import { Geist, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const materialSymbols = localFont({
  src: "../../public/icons/material-symbols-outlined.woff2",
  display: "swap",
  weight: "100 700",
  variable: "--font-material-symbols",
});

export const metadata: Metadata = {
  title: "Ionx",
  description: "Ionx - Autonomous AI workspace with Groq, Tavily, and Supabase Memory.",
  icons: {
    icon: "/icons/Ionx.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`dark h-full ${materialSymbols.variable} ${geist.variable} ${jetbrainsMono.variable}`}>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta content="web_dashboard" name="shell-type" />
      </head>
      <body className="bg-surface-container-lowest font-body-md text-on-surface antialiased h-full overflow-hidden">
        {children}
      </body>
    </html>
  );
}
