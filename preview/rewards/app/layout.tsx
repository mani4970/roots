import type { Metadata } from "next";
import "./preview.css";
export const metadata:Metadata={title:"Roots · 보상 맵 미리보기",robots:{index:false,follow:false}};
export default function PreviewLayout({children}:{children:React.ReactNode}){
  return <html lang="ko" suppressHydrationWarning><body>{children}</body></html>;
}
