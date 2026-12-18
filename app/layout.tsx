import type { Metadata, Viewport } from "next";
import "./globals.css";
import Script from "next/script";
import { themeScript } from "./app-preferences";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
  themeColor: "#6436e8",
};

export const metadata: Metadata = {
  title: "Teknolikha Business Center",
  description: "Private invoicing, quotations, payments, and expenses for Teknolikha.",
  icons: {
    icon: "/favicon.svg?v=teknolikha",
    shortcut: "/favicon.svg?v=teknolikha",
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "Teknolikha", statusBarStyle: "default" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The theme script may add the "dark" class before React loads.
    <html lang="en" suppressHydrationWarning>
      {/* Browser extensions such as Grammarly add attributes to <body> before React loads. */}
      <body className="antialiased" suppressHydrationWarning>
        <Script id="theme" strategy="beforeInteractive">{themeScript}</Script>
        {children}
      </body>
    </html>
  );
}
