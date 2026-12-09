import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  title: "Teknolikha Business Center",
  description: "Private invoicing, quotations, payments, and expenses for Teknolikha.",
  icons: {
    icon: "/favicon.svg?v=teknolikha",
    shortcut: "/favicon.svg?v=teknolikha",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      {/* Browser extensions such as Grammarly add attributes to <body> before React loads. */}
      <body className="antialiased" suppressHydrationWarning>{children}</body>
    </html>
  );
}
