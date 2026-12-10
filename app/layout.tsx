import type { Metadata } from "next"
import "./globals.css"

export const metadata: Metadata = {
  title: "鑫泊庄园·图文运营管理中心",
  description: "管理笔记素材、手机发布节奏和五个平台的发布记录。",
  icons: { icon: "/favicon.svg" },
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>
}
