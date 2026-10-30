import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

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
    icon: "/ionx-logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`dark h-full ${materialSymbols.variable}`}>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta content="web_dashboard" name="shell-type" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Geist:wght@100..900&family=JetBrains+Mono:wght@100..900&display=swap"
        />
      </head>
      <body className="bg-surface-container-lowest font-body-md text-on-surface antialiased h-full overflow-hidden">
        {children}
      </body>
    </html>
  );
}
