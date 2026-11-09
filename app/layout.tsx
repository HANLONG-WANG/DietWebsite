import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "余量 · 每日减脂手记",
  description: "以实际记录为依据，观察饮食、活动和体重变化。",
  icons: { icon: "/favicon.svg" },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
