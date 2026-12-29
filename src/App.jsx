import { useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import experiences from "./store/data/experiences.json";
import majorProjects from "./store/data/majorProjects.json";
import notes from "./store/data/notes.json";
import products from "./store/data/products.json";
import skills from "./store/data/skills.json";
import books from "./store/data/books.json";
import architectures from "./store/data/architectures.json";
import PageRail from "./components/PageRail.jsx";
import ContactRail from "./components/ContactRail.jsx";
import useStreamReveal from "./components/useStreamReveal.js";
import brandIcons from "./components/brandIcons.js";
import ArchitectureExplorer from "./components/ArchitectureExplorer.jsx";
import SketchDiagram from "./components/SketchDiagram.jsx";

// Hand-drawn architecture diagrams redrawn as interactive SVG (src/store/data/sketches/*.json), keyed by project name.
const sketches = Object.fromEntries(
  Object.values(import.meta.glob("./store/data/sketches/*.json", { eager: true, import: "default" })).map((meta) => [meta.name, meta]),
);
const hasArchitecture = (name) => Boolean(sketches[name] || architectures[name]);

// A project's architecture: the interactive SVG sketch when there is one, otherwise the annotated image.
// `initial` is where to start (a tour step for images, a mode for sketches); `onExpand` gets the current one.
function Architecture({ name, immersive = false, initial, onExpand }) {
  if (sketches[name]) return <SketchDiagram meta={sketches[name]} immersive={immersive} initialMode={initial ?? undefined} onExpand={onExpand} />;
  return <ArchitectureExplorer diagram={architectures[name]} immersive={immersive} initialStep={initial ?? -1} onExpand={onExpand} />;
}

function ArrowIcon() {
  return (
    <svg className="align-[-3px]" width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M12 10V4m0 0H6m6 0l-7.833 7.833" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ThemeToggle() {
  const [isDarkMode, setIsDarkMode] = useState(() => window.localStorage.getItem("portfolio-theme") === "dark");
  const ref = useRef(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDarkMode);
    window.localStorage.setItem("portfolio-theme", isDarkMode ? "dark" : "light");
  }, [isDarkMode]);

  const toggleDarkMode = async () => {
    const nextIsDarkMode = !isDarkMode;
    const startViewTransition = document.startViewTransition;

    if (
      !ref.current ||
      !startViewTransition ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setIsDarkMode(nextIsDarkMode);
      return;
    }

    const transition = document.startViewTransition(() => {
      flushSync(() => {
        document.documentElement.classList.toggle("dark", nextIsDarkMode);
        setIsDarkMode(nextIsDarkMode);
      });
    });

    await transition.ready;

    const { top, left, width, height } = ref.current.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    const right = window.innerWidth - left;
    const bottom = window.innerHeight - top;
    const maxRadius = Math.hypot(Math.max(left, right), Math.max(top, bottom));

    document.documentElement.animate(
      {
        clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${maxRadius}px at ${x}px ${y}px)`],
      },
      {
        duration: 500,
        easing: "ease-in-out",
        pseudoElement: "::view-transition-new(root)",
      },
    );
  };

  return (
    <button
      ref={ref}
      type="button"
      className="fixed right-4 top-4 z-20 grid h-11 w-11 cursor-pointer place-items-center rounded-full border-0 bg-white text-zinc-600 transition-colors duration-200 hover:bg-zinc-50 hover:text-zinc-900 focus-visible:outline-offset-2"
      aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={isDarkMode}
      title={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
      onClick={toggleDarkMode}
    >
      {isDarkMode ? (
        <svg key="moon" className="theme-toggle-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20.1 15.4A8.5 8.5 0 0 1 8.6 3.9 8.5 8.5 0 1 0 20.1 15.4Z" />
        </svg>
      ) : (
        <svg key="sun" className="theme-toggle-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
        </svg>
      )}
    </button>
  );
}

// Shared type scale and layout so every page reads the same.
// Kept as literal Tailwind classes because dark mode overrides target them in index.css.
const styles = {
  page: "flex flex-col gap-16 pt-14 max-[640px]:gap-12 max-[640px]:pt-10",
  // Contrast on white: zinc-900 ~17:1, zinc-700 ~10:1, zinc-600 ~7.7:1, zinc-500 ~4.8:1 (all pass WCAG AA).
  sectionTitle: "mb-5 text-xl font-medium leading-8 tracking-[-.015em] text-zinc-900",
  meta: "m-0 text-sm leading-6 tabular-nums text-zinc-500",
  title: "m-0 text-[17px] font-medium leading-7 tracking-[-.01em] text-zinc-900",
  lead: "text-lg leading-[1.75] text-zinc-700 [&_p]:m-0 [&_p+p]:mt-5",
  body: "m-0 text-base leading-[1.7] text-zinc-600",
  link: "underline decoration-zinc-300 decoration-1 underline-offset-4 transition-colors hover:decoration-zinc-500",
  row: "grid grid-cols-[168px_minmax(0,1fr)] gap-x-6 border-t border-zinc-200 py-6 max-[640px]:grid-cols-1 max-[640px]:gap-y-1.5",
};

// One link style everywhere. `arrow` marks standalone links that leave the site.
function TextLink({ href, children, className = "", arrow = false }) {
  const external = href.startsWith("http") || href.endsWith(".pdf");

  return (
    <a
      className={`font-medium text-zinc-900 ${styles.link} [&_svg]:ml-0.5 [&_svg]:inline-block [&_svg]:text-zinc-500 ${className}`}
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
    >
      {children}{arrow && external && <ArrowIcon />}
    </a>
  );
}

// "A · B · C" that never starts a wrapped line with "·" or splits a multi-word tag.
function joinTags(tags) {
  return tags.map((tag) => tag.replaceAll(" ", "\u00a0")).join("\u00a0· ");
}

function BackLink({ href, children }) {
  return <a data-reveal className="inline-block self-start text-base text-zinc-600 no-underline transition-colors hover:text-zinc-900" href={href}>← {children}</a>;
}

// `action` is an optional link shown at the right end of the heading row.
function Section({ id, title, action, children }) {
  const heading = <h2 data-reveal id={`${id}-heading`} className={action ? styles.sectionTitle.replace("mb-5", "m-0") : styles.sectionTitle}>{title}</h2>;

  return (
    <section id={id} className="scroll-mt-8" aria-labelledby={`${id}-heading`}>
      {action ? (
        <div className="mb-5 flex items-baseline justify-between gap-4">
          {heading}
          <span data-reveal className="shrink-0 text-[15px] leading-6">{action}</span>
        </div>
      ) : heading}
      {children}
    </section>
  );
}

// Each paragraph streams in on its own, top to bottom.
function Lead({ paragraphs }) {
  return (
    <div className={styles.lead}>
      {paragraphs.map((paragraph) => <p data-reveal key={paragraph}>{paragraph}</p>)}
    </div>
  );
}

// Opens every page the same way: heading + lead paragraph(s).
function PageHeading({ title, paragraphs }) {
  return (
    <header>
      <h2 data-reveal className={styles.sectionTitle}>{title}</h2>
      <Lead paragraphs={paragraphs} />
    </header>
  );
}

function Experience() {
  return (
    <Section id="experience" title="Work Experience">
      {experiences.map((experience) => (
        <article data-reveal className={styles.row} key={`${experience.company}-${experience.period}`}>
          <p className={styles.meta}>{experience.period}</p>
          <div className="min-w-0">
            <h3 className={styles.title}>
              {experience.role} at <TextLink href={experience.url}>{experience.company}</TextLink>
            </h3>
            {(experience.location || experience.employmentType) && (
              <p className={`mt-0.5 ${styles.meta}`}>
                {[experience.location, experience.employmentType].filter(Boolean).join(" · ")}
              </p>
            )}
            <p className={`mt-2 ${styles.body}`}>{experience.summary}</p>
          </div>
        </article>
      ))}
    </Section>
  );
}

// Full-screen viewer for a project's demo video or architecture diagram.
// `item.media` is "video" or "diagram"; shared by ProjectGallery and Products.
function MediaDialog({ item, onClose }) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  const isDiagram = item.media === "diagram";
  const label = isDiagram ? `${item.title} architecture` : `${item.title} demo`;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] grid grid-cols-[minmax(0,1fr)] place-items-center overflow-y-auto bg-zinc-950/85 p-4 backdrop-blur-sm"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section className={isDiagram ? "w-full min-w-0 max-w-[1400px]" : "w-fit max-w-full"} role="dialog" aria-modal="true" aria-label={label}>
        <div className="mb-3 flex items-center justify-between gap-4 text-white">
          <h3 className="m-0 text-base font-medium">{label}</h3>
          <button type="button" autoFocus className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/25 bg-white/10 text-2xl leading-none text-white transition hover:bg-white/20" onClick={onClose} aria-label={`Close ${isDiagram ? "diagram" : "video"}`}>×</button>
        </div>
        {isDiagram && hasArchitecture(item.title) ? (
          <Architecture name={item.title} immersive initial={item.initial} />
        ) : isDiagram ? (
          // Scrolls both ways so the diagram stays readable on small screens.
          <div className="max-h-[calc(100dvh-8rem)] overflow-auto rounded-lg">
            <img className="block h-auto w-full min-w-[960px]" src={item.diagram} alt={`${label} diagram`} />
          </div>
        ) : (
          <video key={item.videoLink} className="mx-auto block h-auto w-auto max-h-[calc(100dvh-8rem)] max-w-[calc(100vw-2rem)] rounded-lg bg-black object-contain" src={item.videoLink} poster={item.image} controls autoPlay muted playsInline />
        )}
      </section>
    </div>,
    document.body,
  );
}

function PlayGlyph() {
  return <svg width="16" height="16" viewBox="0 0 18 18" fill="currentColor"><path d="M6 3.9c0-.6.65-.96 1.15-.63l7.1 4.6a1.35 1.35 0 0 1 0 2.26l-7.1 4.6A.75.75 0 0 1 6 14.1V3.9Z" /></svg>;
}

function ExpandGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 2.5h3.5V6M6 13.5H2.5V10M13.5 2.5 9 7M2.5 13.5 7 9" />
    </svg>
  );
}

// Clickable cover image: plays the demo video, or opens the architecture diagram when there is no video.
// `coverFit: "contain"` shows the whole image (e.g. a full diagram) on a `coverBg` backdrop instead of cropping it.
function MediaCover({ item, title, onOpen, aspect }) {
  const media = item.videoLink ? "video" : "diagram";
  const fit = item.coverFit === "contain" ? "object-contain" : `object-cover ${media === "diagram" ? "object-left-top" : ""}`;

  return (
    <button
      type="button"
      className={`group relative block w-full cursor-pointer overflow-hidden rounded-lg border border-zinc-200 p-0 ${item.coverBg ? "" : "bg-zinc-100"} ${aspect}`}
      style={item.coverBg ? { backgroundColor: item.coverBg } : undefined}
      onClick={() => onOpen({ ...item, title, media })}
      aria-label={media === "video" ? `Play ${title} demo` : `View ${title} architecture`}
    >
      <img className={`h-full w-full ${fit} transition-transform duration-300 group-hover:scale-[1.02]`} src={item.image} alt="" loading="lazy" />
      <span className="absolute inset-0 grid place-items-center bg-zinc-950/0 transition-colors group-hover:bg-zinc-950/20">
        <span className="grid h-11 w-11 place-items-center rounded-full bg-white text-zinc-900 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true">
          {media === "video" ? <PlayGlyph /> : <ExpandGlyph />}
        </span>
      </span>
    </button>
  );
}

// "Live" / "Source" links. Demos and diagrams open from the cover image instead.
// `onArchitecture` adds an "Architecture" button that opens the interactive diagram.
function ProjectLinks({ item, className = "mt-3", onArchitecture }) {
  if (!item.live && !item.github && !onArchitecture) return null;

  return (
    <p className={`m-0 flex flex-wrap gap-x-5 gap-y-1 text-[15px] leading-6 ${className}`}>
      {item.live && <TextLink arrow href={item.live}>Live</TextLink>}
      {item.github && <TextLink arrow href={item.github}>Source</TextLink>}
      {onArchitecture && (
        <button type="button" className={`cursor-pointer border-0 bg-transparent p-0 text-[15px] font-medium leading-6 text-zinc-900 ${styles.link} [&_svg]:ml-1 [&_svg]:inline-block [&_svg]:align-[-2px] [&_svg]:text-zinc-500`} onClick={onArchitecture}>
          Architecture<ExpandGlyph />
        </button>
      )}
    </p>
  );
}

// Opens a project's architecture in the full-screen dialog, optionally at a tour step.
const architectureItem = (name, initial) => ({ title: name, media: "diagram", initial });

const cardGrid = "grid grid-cols-2 gap-x-6 gap-y-12 max-[640px]:grid-cols-1 max-[640px]:gap-y-10";

// Group the entries for projects that have multiple apps.
const projectGroups = Object.values(
  majorProjects.reduce((groups, app) => {
    (groups[app.group] ??= { name: app.group, apps: [] }).apps.push(app);
    return groups;
  }, {}),
).map((group) => {
  const web = group.apps.find((app) => app.platform === "Web") ?? group.apps[0];
  return {
    ...group,
    kind: web.kind,
    description: web.description,
    platforms: group.apps.map((app) => app.platform).join(" + "),
    links: { live: web.live, github: web.github },
  };
});

function ProjectMedia({ apps, onOpen, showAction = false }) {
  const hasMultipleApps = apps.length > 1;

  return (
    <div className={hasMultipleApps ? "grid grid-cols-2 gap-x-4 gap-y-6 max-[640px]:grid-cols-1" : ""}>
      {apps.map((app) => (
        <figure className="m-0 min-w-0" key={app.title}>
          <MediaCover item={app} title={app.title} onOpen={onOpen} aspect="aspect-[1.6]" />
          {hasMultipleApps && (
            <figcaption className={`mt-2 ${styles.meta}`}>
              {app.platform}{showAction && (app.videoLink ? " · play demo" : " · view architecture")}
            </figcaption>
          )}
        </figure>
      ))}
    </div>
  );
}

function ProjectGallery() {
  const [activeItem, setActiveItem] = useState(null);

  return (
    <>
      <div className={cardGrid}>
        {projectGroups.map((group) => (
          <article data-reveal className={`min-w-0 ${group.apps.length > 1 ? "col-span-full" : ""}`} key={group.name}>
            <ProjectMedia apps={group.apps} onOpen={setActiveItem} />
            <h3 className={`mt-4 ${styles.title}`}>{group.name}</h3>
            <p className={`mt-0.5 ${styles.meta}`}>{group.kind} · {group.platforms}</p>
            <p className={`mt-2 ${styles.body}`}>{group.description}</p>
            <p className={`mt-2 ${styles.meta}`}>{joinTags([...new Set(group.apps.flatMap((app, index) => app.tech.slice(0, index === 0 ? 3 : 2)))])}</p>
            <ProjectLinks
              item={group.links}
              onArchitecture={hasArchitecture(group.name) ? () => setActiveItem(architectureItem(group.name)) : undefined}
            />
          </article>
        ))}
      </div>

      {activeItem && <MediaDialog item={activeItem} onClose={() => setActiveItem(null)} />}
    </>
  );
}

// Home "Products": cover, name, role and a one-line description.
function Products() {
  const [activeItem, setActiveItem] = useState(null);

  return (
    <Section id="products" title="Products">
      <div className={cardGrid}>
        {products.map((product) => (
          <article data-reveal className="min-w-0" key={product.name}>
            <MediaCover item={product} title={product.name} onOpen={setActiveItem} aspect="aspect-[1.6]" />
            <h3 className={`mt-4 ${styles.title}`}>{product.name}</h3>
            <p className={`mt-0.5 ${styles.meta}`}>{product.role} · {product.kind}</p>
            <p className={`mt-2 ${styles.body}`}>{product.description}</p>
            <ProjectLinks item={product} />
          </article>
        ))}
      </div>

      {activeItem && <MediaDialog item={activeItem} onClose={() => setActiveItem(null)} />}
    </Section>
  );
}

function FeaturedWork() {
  return (
    <Section id="work" title="Major Projects" action={<a className={`font-medium text-zinc-900 ${styles.link}`} href="/projects">All projects →</a>}>
      <ProjectGallery />
    </Section>
  );
}

function Notes() {
  return (
    <Section id="notes" title="Notes">
      <ul className="m-0 grid list-none grid-cols-2 gap-x-6 p-0 max-[640px]:grid-cols-1">
        {notes.map((note) => (
          <li data-reveal className="min-w-0 border-t border-zinc-200 py-3" key={note.url}>
            <TextLink href={note.url} arrow>{note.title}</TextLink>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* ---------- /projects: one consistent "showcase" layout for products and projects ---------- */

// Name on the left, links on the right, then "meta" and the description.
function ShowcaseHeader({ name, meta, description, links }) {
  return (
    <>
      <div className="mt-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="m-0 text-xl font-medium leading-8 tracking-[-.015em] text-zinc-900">{name}</h3>
        <ProjectLinks item={links} className="shrink-0" />
      </div>
      <p className={`mt-0.5 ${styles.meta}`}>{meta}</p>
      <p className={`mt-3 ${styles.body}`}>{description}</p>
    </>
  );
}

// The products' four key points, as a numbered 2 × 2 grid.
function KeyPoints({ points }) {
  return (
    <ol className="m-0 mt-6 grid list-none grid-cols-2 gap-x-6 gap-y-6 p-0 max-[640px]:grid-cols-1">
      {points.map((point, index) => (
        <li className="min-w-0 border-t border-zinc-200 pt-4" key={point.title}>
          <p className={styles.meta}>{String(index + 1).padStart(2, "0")}</p>
          <h4 className="m-0 mt-1 text-base font-medium leading-6 text-zinc-900">{point.title}</h4>
          <p className="m-0 mt-1 text-[15px] leading-[1.65] text-zinc-600">{point.copy}</p>
        </li>
      ))}
    </ol>
  );
}

function StackLine({ label, tech }) {
  return (
    <p className={`mt-2 ${styles.meta}`}>
      <span className="font-medium text-zinc-700">{label}</span>{"  "}{joinTags(tech)}
    </p>
  );
}

const showcaseList = "flex flex-col gap-16 max-[640px]:gap-12";
const showcaseItem = "min-w-0 border-t border-zinc-200 pt-10 first:border-t-0 first:pt-0 max-[640px]:pt-8";

function ProductShowcase() {
  const [activeItem, setActiveItem] = useState(null);

  return (
    <Section id="products" title="Products">
      <p data-reveal className={`-mt-2 mb-8 ${styles.body}`}>Built and run for clients and users.</p>
      <div className={showcaseList}>
        {products.map((product) => (
          <article data-reveal className={showcaseItem} key={product.name}>
            {hasArchitecture(product.name) ? (
              <Architecture name={product.name} onExpand={(initial) => setActiveItem(architectureItem(product.name, initial))} />
            ) : (
              <MediaCover item={product} title={product.name} onOpen={setActiveItem} aspect="aspect-[1.8]" />
            )}
            <ShowcaseHeader name={product.name} meta={`${product.role} · ${product.kind}`} description={product.description} links={product} />
            <KeyPoints points={product.stages} />
            <div className="mt-6"><StackLine label="Built with" tech={product.tech} /></div>
          </article>
        ))}
      </div>

      {activeItem && <MediaDialog item={activeItem} onClose={() => setActiveItem(null)} />}
    </Section>
  );
}

function ProjectShowcase() {
  const [activeItem, setActiveItem] = useState(null);

  return (
    <Section id="projects" title="Projects">
      <p data-reveal className={`-mt-2 mb-8 ${styles.body}`}>Built end to end to learn how real systems work.</p>
      <div className={showcaseList}>
        {projectGroups.map((group) => (
          <article data-reveal className={showcaseItem} key={group.name}>
            <ProjectMedia apps={group.apps} onOpen={setActiveItem} showAction />
            <ShowcaseHeader name={group.name} meta={`${group.kind} · ${group.platforms}`} description={group.description} links={group.links} />
            <div className="mt-4">
              {group.apps.map((app) => <StackLine key={app.title} label={app.platform} tech={app.tech} />)}
            </div>
            {hasArchitecture(group.name) && (
              <div className="mt-8">
                <h4 className="m-0 mb-3 text-base font-medium leading-6 text-zinc-900">Architecture</h4>
                <Architecture name={group.name} onExpand={(initial) => setActiveItem(architectureItem(group.name, initial))} />
              </div>
            )}
          </article>
        ))}
      </div>

      {activeItem && <MediaDialog item={activeItem} onClose={() => setActiveItem(null)} />}
    </Section>
  );
}

function ProjectsPage() {
  return (
    <div className={styles.page}>
      <ProductShowcase />
      <ProjectShowcase />
    </div>
  );
}

function BrandIcon({ name }) {
  return (
    <svg className="shrink-0 text-zinc-900" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <path d={brandIcons[name]} />
    </svg>
  );
}

function Skills() {
  return (
    <Section id="skills" title="Skills">
      {skills.map((item) => (
        <div data-reveal className="border-t border-zinc-200 py-6" key={item.title}>
          <h3 className={styles.title}>{item.title}</h3>
          <ul className="m-0 mt-4 grid list-none grid-cols-3 gap-x-6 gap-y-3.5 p-0 max-[640px]:grid-cols-2">
            {item.tools.map((tool) => (
              <li className="flex min-w-0 items-center gap-2.5 text-base leading-6 text-zinc-700" key={tool}>
                <BrandIcon name={tool} />
                {tool}
              </li>
            ))}
          </ul>
          {item.also.length > 0 && (
            <p className={`mt-4 ${styles.body}`}>
              <span className="font-medium text-zinc-900">Also: </span>
              {joinTags(item.also)}
            </p>
          )}
        </div>
      ))}
    </Section>
  );
}

function HomePage() {
  return (
    <div className={styles.page}>
      <PageHeading
        title="About"
        paragraphs={["A curious builder with a habit of going down every rabbit hole. I work across web, mobile, infra and AI agents, whatever it takes to turn an idea into a working product."]}
      />
      <Products />
      <Experience />
      <FeaturedWork />
      <Notes />
      <Skills />
    </div>
  );
}

const story = [
  ["2022–2023", "Finding a direction", "I started learning by building projects in college. Coming from a commerce background, I worked through the maths behind machine learning and deep learning, then built a language translator app with a local NLP model."],
  ["2025", "Building for the web", "I moved into the MERN stack and learned how authentication, APIs, interfaces, and deployment come together in real products."],
  ["Super30", "Going deeper", "Being part of Super30 pushed me to ship more and learn about backend design, DevOps, AI engineering, real-time systems, and system design."],
  ["Now", "Working on products", "I moved from Delhi to Bangalore, helped build FOZO from the ground up, and now work on test automation at Testsigma. I care about polished interfaces, understandable systems, and work that lasts beyond a demo."],
];

function AboutPage() {
  return (
    <div className={styles.page}>
      <PageHeading title="About" paragraphs={["A little about me. The curiosity that pulled me into software, and the interests that keep me exploring beyond it."]} />
      <Section id="curious" title="What keeps me curious">
        <Lead
          paragraphs={[
            "I’m a developer who loves building things, experimenting with everything, breaking a few of them and learning along the way.",
            "I have a bit of a polymath streak: code, AI and design, but also philosophy, psychology and politics. That breadth is why I’m comfortable across the whole stack, and I still go all the way down every rabbit hole I pick.",
            "I love being a developer, but life is more than code. I want to be the 60-year-old who is still figuring out something new and living every bit of it.",
          ]}
        />
      </Section>
      <Section id="story" title="How I got here">
        {story.map(([period, title, copy]) => (
          <article data-reveal className={styles.row} key={period}>
            <span className={styles.meta}>{period}</span>
            <div>
              <h3 className={styles.title}>{title}</h3>
              <p className={`mt-2 ${styles.body}`}>{copy}</p>
            </div>
          </article>
        ))}
      </Section>
    </div>
  );
}

function BookshelfPage() {
  return (
    <div className={styles.page}>
      <PageHeading title="Bookshelf" paragraphs={["Ideas I keep close. A small collection of books I’ve read and the ideas I took from them."]} />
      <Section id="books" title="Books">
        {books.map((book) => (
          <article data-reveal className={`${styles.row} max-[640px]:grid-cols-[80px_minmax(0,1fr)] max-[640px]:gap-x-5`} key={book.id}>
            <img className="block w-28 max-h-[170px] object-contain object-top max-[640px]:w-20 max-[640px]:max-h-[120px]" src={book.cover} alt={`Cover of ${book.title}`} loading="lazy" />
            <div>
              <p className={`mb-1 ${styles.meta}`}>{book.category === "Phylosohy" ? "Philosophy" : book.category}</p>
              <h3 className={styles.title}>{book.title}</h3>
              <p className={`mt-0.5 ${styles.body}`}>by {book.author}</p>
              <p className={`mt-2 mb-4 ${styles.body}`}>{book.description}</p>
              <TextLink arrow href={book.amazonLink}>View book</TextLink>
            </div>
          </article>
        ))}
      </Section>
    </div>
  );
}

/*
 * Blog — parked until the blog section is rebuilt. To bring it back:
 *   1. uncomment BlogsPage and BlogPostPage below,
 *   2. restore the "/blog" routes in App(),
 *   3. re-add { label: "Blogs", href: "/blog" } to pages in PageRail.jsx.
 * Posts still live in public/blog/.

function BlogsPage() {
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch("/blog/blog.json")
      .then((response) => { if (!response.ok) throw new Error("Could not load posts"); return response.json(); })
      .then((data) => setPosts(Object.entries(data).flatMap(([category, items]) => items.map((item) => ({ ...item, category })))))
      .catch(() => setError(true));
  }, []);

  return (
    <div className={styles.page}>
      <PageHeading title="Blogs" paragraphs={["Notes from building, deploying, and learning software."]} />
      <Section id="posts" title="Posts">
        {error && <p data-reveal className={styles.body}>Could not load the posts right now.</p>}
        {!error && !posts && <p className={styles.body}>Loading posts…</p>}
        {posts?.length === 0 && <p data-reveal className={styles.body}>No posts yet.</p>}
        {posts?.map((post) => (
          <article data-reveal className={styles.row} key={post.link}>
            <p className={styles.meta}>{post.date}</p>
            <div>
              <h3 className={styles.title}><TextLink href={post.link}>{post.title}</TextLink></h3>
              <p className={`mt-1 ${styles.meta}`}>{post.category}</p>
            </div>
          </article>
        ))}
      </Section>
    </div>
  );
}

function BlogPostPage({ slug }) {
  const [content, setContent] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch(`/blog/${encodeURIComponent(slug)}.md`)
      .then((response) => { if (!response.ok) throw new Error("Post not found"); return response.text(); })
      .then(setContent)
      .catch(() => setError(true));
  }, [slug]);

  const body = content?.replace(/^---\s*\n[\s\S]*?\n---\s*\n/, "").trim();
  const blocks = body?.split(/\n\s*\n/);

  return (
    <div className={styles.page}>
      <BackLink href="/blog">All blogs</BackLink>
      <article>
        {error && <p data-reveal className={styles.body}>This post could not be found.</p>}
        {!error && !content && <p className={styles.body}>Loading post…</p>}
        {blocks?.map((block, index) => {
          if (block.startsWith("# ")) return <h1 data-reveal className="mb-6 text-[28px] font-medium leading-9 tracking-[-.025em] text-zinc-900" key={index}>{block.slice(2)}</h1>;
          if (block.startsWith("## ")) return <h2 data-reveal className={`mt-10 mb-3 ${styles.title}`} key={index}>{block.slice(3)}</h2>;
          if (/^\d+\. /m.test(block)) return <ol data-reveal className={`mb-5 list-decimal pl-5 ${styles.lead}`} key={index}>{block.split("\n").map((line) => <li key={line}>{line.replace(/^\d+\. /, "")}</li>)}</ol>;
          return <p data-reveal className={`mb-5 ${styles.lead}`} key={index}>{block}</p>;
        })}
      </article>
    </div>
  );
}
*/

function SiteHeader() {
  const current = experiences[0];

  return (
    <header data-reveal>
      <h1 className="m-0 text-[28px] font-medium leading-9 tracking-[-.035em] text-zinc-900">
        <a className="no-underline" href="/">Lakshay Goyal</a>
      </h1>
      <p className="m-0 mt-1 text-base leading-6 text-zinc-600">
        {current.role} at <TextLink href={current.url}>{current.company}</TextLink>
        <span className="text-zinc-500 max-[640px]:hidden"> · {current.location}</span>
      </p>
    </header>
  );
}

function App() {
  const contentRef = useRef(null);
  useStreamReveal(contentRef);

  const path = window.location.pathname.replace(/\/$/, "") || "/";
  const page = path === "/" ? <HomePage />
    : path === "/about" ? <AboutPage />
    : path === "/bookshelf" ? <BookshelfPage />
    : path === "/projects" ? <ProjectsPage />
    // Blog parked for now (see the commented-out BlogsPage above):
    // : path === "/blog" ? <BlogsPage />
    // : path.startsWith("/blog/") ? <BlogPostPage slug={path.slice(6)} />
    : <div className={styles.page}><BackLink href="/">Back home</BackLink><PageHeading title="Page not found" paragraphs={["There’s nothing at this address."]} /></div>;

  return (
    <main className="mx-auto grid w-full grid-cols-[minmax(152px,1fr)_minmax(0,672px)_minmax(64px,1fr)] gap-8 px-[clamp(24px,3vw,64px)] py-24 max-[1150px]:grid-cols-[minmax(0,672px)_48px] max-[1150px]:justify-center max-[1150px]:gap-6 max-[1150px]:px-6 max-[1150px]:py-12 max-[640px]:grid-cols-[minmax(0,1fr)] max-[640px]:gap-12">
      <ThemeToggle />
      <PageRail path={path} />
      <div ref={contentRef} className="col-start-2 min-w-0 max-[1150px]:col-start-1">
        <SiteHeader />
        {page}
      </div>
      <ContactRail showHint={path === "/"} />
    </main>
  );
}

export default App;
