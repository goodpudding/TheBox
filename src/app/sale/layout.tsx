import type { ReactNode } from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sale",
  description:
    "Our fundraising sale: what's for sale, when and where, how to pay, and how to help as a volunteer.",
};

export default function SaleLayout({ children }: { children: ReactNode }) {
  return children;
}
