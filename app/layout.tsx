import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Client1 | Assessment workspace",
  description: "Textbook-grounded assessments shaped by what Kenyan teachers actually taught.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
