import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AgentSense Platform",
  description: "AdSense for the agent web",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
