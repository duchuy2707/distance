import type { Metadata } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "leaflet/dist/leaflet.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Đo khoảng cách đường chim bay",
  description: "Tìm hai địa điểm hoặc chọn trên bản đồ để đo khoảng cách đường chim bay.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="vi"><body>{children}</body></html>;
}
