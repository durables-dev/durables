import { Link, NavLink } from "react-router";
import { currentYear } from "./current-year";
import styles from "./site-footer.module.css";

// Terms, Privacy and Security, in that order, then For Agents, then the durables-dev
// organization on GitHub. About and Contact are out of scope, and the footer carries no
// disclaimer (DUR-2, rule 4).
const links = [
  { to: "/terms", label: "Terms" },
  { to: "/privacy", label: "Privacy" },
  { to: "/security", label: "Security" },
] as const;

const githubOrganization = "https://github.com/durables-dev";
const kisasa = "https://kisasa.io/temporal";

// The copyright at the left, the credit in the centre, the links at the right. On a narrow
// screen the three stack, centred. For Agents is the one link that marks the current page:
// on /agents it carries aria-current, which the stylesheet shows in the main text colour.
export function SiteFooter() {
  return (
    <footer className={styles["footer"]}>
      <span className={styles["copyright"]}>© {currentYear()} Durables</span>
      <p className={styles["credit"]}>
        Free for the Temporal community, maintained with love by{" "}
        <a
          href={kisasa}
          target="_blank"
          rel="noopener noreferrer"
          className={styles["creditLink"]}
        >
          Kisasa
        </a>
        .
      </p>
      <nav aria-label="Footer" className={styles["links"]}>
        {links.map((link) => (
          <Link key={link.to} to={link.to} className={styles["link"]}>
            {link.label}
          </Link>
        ))}
        {/* NavLink's className takes a string or a function, and a CSS module's class is
            typed as possibly missing, so it is given as a function. */}
        <NavLink to="/agents" end className={() => styles["link"]}>
          For Agents
        </NavLink>
        <a
          href={githubOrganization}
          aria-label="Durables on GitHub"
          className={styles["link"]}
        >
          {/* GitHub's mark (Octicons, mark-github). */}
          <svg
            className={styles["icon"]}
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
          </svg>
        </a>
      </nav>
    </footer>
  );
}
