import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Providers } from "@/components/providers";
import { NAVY } from "@/lib/theme";
import { PwaRegister } from "@/components/pwa-register";
import "./globals.css";

const SPLASH_SIZES = [
  { width: 750, height: 1334, ratio: 2, css: [375, 667] },
  { width: 828, height: 1792, ratio: 2, css: [414, 896] },
  { width: 1170, height: 2532, ratio: 3, css: [390, 844] },
  { width: 1179, height: 2556, ratio: 3, css: [393, 852] },
  { width: 1290, height: 2796, ratio: 3, css: [430, 932] },
] as const;

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "RMS", template: "%s | RMS" },
  description: "Rental Management System for a housing complex",
  applicationName: "RMS",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: {
    capable: true,
    title: "RMS",
    statusBarStyle: "default",
    startupImage: SPLASH_SIZES.map(({ width, height, css: [w, h], ratio }) => ({
      url: `/splash/${width}x${height}.png`,
      media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait)`,
    })),
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: NAVY,
  width: "device-width",
  initialScale: 1,
  // Lets the layout extend under notches, safe-area insets keep controls clear of them.
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <Providers>{children}</Providers>
        <PwaRegister />
      </body>
    </html>
  );
}
