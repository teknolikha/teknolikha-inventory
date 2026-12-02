import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Teknolikha Invoice Center",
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
      <body className="antialiased">{children}</body>
    </html>
  );
}
