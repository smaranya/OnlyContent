import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OnlyContent — Creator knowledge base",
  description:
    "Creators sync YouTube and Instagram into a cited knowledge base. Fans explore through AI.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
