import { NoahCardGallery } from "@/components/noah-featured-cards";
import { NOAH_PUBLIC_ORIGIN } from "@/lib/noah-public-origin";

const title = "Agentの見本帳 — Nöah";
const description = "12種類の動くカードからAgentの詳細を開いて、Nöahの操作例を試せます。";
const url = NOAH_PUBLIC_ORIGIN + "/noah/cards";
const images = [
  {
    url: NOAH_PUBLIC_ORIGIN + "/noah/cards/trip.jpg",
    width: 1200,
    height: 630,
    alt: "旅行計画の切符",
  },
];
export const metadata = {
  title,
  description,
  alternates: { canonical: url },
  openGraph: { title, description, images, url, type: "website" },
  twitter: { card: "summary_large_image", title, description, images },
};

export default function Page() {
  return <NoahCardGallery />;
}
