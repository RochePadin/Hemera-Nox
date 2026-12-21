import { Icon } from "@/components/icon";
import Link from "next/link";
import { Panorama } from "@/scene/panorama";
import "./story.css";

const chapters = [
  {
    id: "dawn",
    title: "Fragrance",
    accent: "Beyond Time.",
    copy: "From the first light of morning to the stillness of midnight, find a fragrance for every hour.",
    action: "Shop fragrances",
    path: "/fragrances",
  },
  {
    id: "hemera",
    title: "Hemera",
    accent: "First light.",
    copy: "First Light opens with calamansi peel and sampaguita, leaving a fine trail of pale cedar.",
    action: "Explore Hemera",
    path: "/collections/hemera",
  },
  {
    id: "eternal",
    title: "Eternal",
    accent: "Between hours.",
    copy: "Rose Meridian carries bergamot, rose and sandalwood from a late lunch to the first dinner toast.",
    action: "Explore Eternal",
    path: "/collections/eternal",
  },
  {
    id: "nox",
    title: "Nox",
    accent: "After dark.",
    copy: "Amber Hour opens with saffron and dark rose. Warm amber lingers long after midnight.",
    action: "Explore Nox",
    path: "/collections/nox",
  },
  {
    id: "discovery",
    title: "Your scent,",
    accent: "your hour.",
    copy: "Find a scent for your mood, occasion and budget in five questions.",
    action: "Start the Finder",
    path: "/finder",
  },
];

export default function Home() {
  return (
    <div className="journey">
      <a className="story-skip" href="#discovery">
        Skip to discovery
      </a>
      <Panorama />
      {chapters.map(({ id, title, accent, copy, action, path }, index) => {
        const Heading = index === 0 ? "h1" : "h2";
        return (
          <section
            key={id}
            className="moment"
            id={id}
            aria-labelledby={id + "-title"}
            tabIndex={-1}
          >
            <div className="story-copy">
              <Heading id={id + "-title"}>
                {title}
                <br />
                <em>{accent}</em>
              </Heading>
              <p>{copy}</p>
              <div className="story-links">
                <Link className="primary" href={path}>
                  {action}
                  <Icon name="next" size={19} />
                </Link>
                {index === 0 && <Link href="/finder">Find my scent</Link>}
                {id === "discovery" && (
                  <Link href="/fragrances">Shop all fragrances</Link>
                )}
              </div>
            </div>
            <a
              className="next-moment"
              href={"#" + (chapters[index + 1]?.id ?? "dawn")}
            >
              <svg
                width="16"
                height="26"
                viewBox="0 0 16 26"
                fill="none"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path d="M8 1v23m-6-6 6 6 6-6" />
              </svg>
              {index === 0
                ? "Scroll to explore"
                : index === 3
                  ? "Discover your scent"
                  : (chapters[index + 1]?.title ?? "Back to dawn")}
            </a>
          </section>
        );
      })}
    </div>
  );
}
