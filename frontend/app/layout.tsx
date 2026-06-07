import type { Metadata } from "next";
import { Fraunces, Hanken_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Nav } from "@/components/Nav";

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["opsz", "SOFT", "WONK"],
});

const hanken = Hanken_Grotesk({
  variable: "--font-hanken",
  subsets: ["latin"],
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Mesa — Neutral Deliberation Layer",
  description:
    "A neutral deliberation layer for AI agents: typed events, real-time policy enforcement, human escalation, and a tamper-evident audit trail.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body
        className={`${fraunces.variable} ${hanken.variable} ${jetbrains.variable} antialiased`}
      >
        <Nav />
        <main className="mx-auto w-full max-w-[1400px] px-6 pb-24 pt-8">
          {children}
        </main>
      </body>
    </html>
  );
}
