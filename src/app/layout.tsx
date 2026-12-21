import type { Metadata, Viewport } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/noto-sans-devanagari";
import "./globals.css";
import { site } from "@/config/site";

export const viewport: Viewport = { themeColor: "#166534" };

export const metadata: Metadata = {
  title: { default: site.name, template: `%s | ${site.name}` },
  description:
    "A local wholesale marketplace for village shops, wholesalers and delivery partners.",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN">
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
