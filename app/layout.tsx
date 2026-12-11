import type { Metadata } from "next"
import "./globals.css"

export const metadata: Metadata = {
  title: "鑫泊庄园·图文运营管理中心",
  description: "管理笔记素材、手机发布节奏和五个平台的发布记录。",
  icons: { icon: "/favicon.svg" },
}

const themeBootScript = `(() => {
  try {
    const savedTheme = localStorage.getItem("xinpo-theme");
    const theme = savedTheme === "dark" || savedTheme === "light"
      ? savedTheme
      : (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    document.documentElement.dataset.theme = theme;
    const validStyles = ["swiss", "minimal-gold", "polaris", "bento", "dimensional", "soft-ui"];
    const savedStyle = localStorage.getItem("xinpo-style");
    document.documentElement.dataset.style = savedStyle && validStyles.includes(savedStyle) ? savedStyle : "swiss";
  } catch {}
})();`

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
