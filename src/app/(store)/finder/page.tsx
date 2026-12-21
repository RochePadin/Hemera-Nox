import { Finder } from "@/features/catalog/finder";
import "./finder.css";

export const metadata = { title: "Fragrance Finder" };

export default function FinderPage() {
  return (
    <section className="catalog finder">
      <h1>
        Fragrance <em>Finder</em>
      </h1>
      <Finder />
    </section>
  );
}
