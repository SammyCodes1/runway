import type { Metadata } from "next";
import { Geist_Mono, Inter_Tight } from "next/font/google";

import { Frame } from "@/components/Frame";
import { WalletProviders } from "@/components/WalletProviders";

import "./globals.css";

const interTight = Inter_Tight({
  variable: "--font-display",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Runway",
  description: "Treasury holdings and runway for a Solana address.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${interTight.variable} ${geistMono.variable} h-full`}
    >
      <body className="min-h-full">
        <WalletProviders>
          <Frame>{children}</Frame>
        </WalletProviders>
      </body>
    </html>
  );
}
