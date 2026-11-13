import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Syslog Shadow | Network Operations",
  description: "Monitor syslog events and SNMPv3 device health across your network infrastructure.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
