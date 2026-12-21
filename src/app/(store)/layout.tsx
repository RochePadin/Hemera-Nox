import { ComparisonTray } from "@/features/catalog/compare-button";
import "./compare.css";

export default function StoreLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      {children}
      <ComparisonTray />
    </>
  );
}
