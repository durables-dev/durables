import { CodeBlock } from "@/components/code-block";
import { PageTitle } from "@/components/page-title";
import { Tabs } from "@/components/tabs";
import { useId, type ReactNode } from "react";
import { AgentSetup } from "./agent-setup";
import { agents, SERVER_ADDRESS } from "./agent-setups";
import { ExampleRequest } from "./example-request";
import styles from "./agents-page.module.css";

const SKILL_INSTALL_COMMAND =
  "npx skills add https://github.com/temporalio/skill-temporal-developer";
const temporalDocs = "https://docs.temporal.io/with-ai";

// What the Durables MCP server does and how to add it to a coding agent. The wording is the
// For Agents board's. Everything here is written on the page: it reads nothing from the API,
// so it has no loading, empty or error state. The page frame draws the header and footer.
export function AgentsPage() {
  return (
    <article className={styles["page"]}>
      <PageTitle
        page="For Agents"
        description="Add Durables to your coding agent. Its MCP server lets the agent search for ready-made Temporal activities and fetch the one you choose, with no account and nothing to install."
      />
      <div className={styles["intro"]}>
        <h1 className={styles["heading"]}>Durables for coding agents</h1>
        <p className={styles["lead"]}>
          Add Durables to your coding agent once. From then on, when you ask it
          to build a Temporal workflow, it can search Durables for a ready-made
          activity and bring the one you choose into your project, with its
          Implement steps.
        </p>
        <p className={styles["muted"]}>
          Durables runs an MCP server, the standard way coding agents connect to
          outside tools. There&apos;s no account to create and nothing to
          install.
        </p>
      </div>

      <Section heading="The server's address">
        <CodeBlock
          code={SERVER_ADDRESS}
          label="server address"
          lineNumbers={false}
        />
        <p className={styles["muted"]}>
          Most agents only need this. The steps below show where it goes in each
          one.
        </p>
      </Section>

      <Section heading="Add it to your agent" spacious>
        <div className={styles["setup"]}>
          <Tabs
            label="Coding agent"
            tabs={agents.map((agent) => ({
              label: agent.name,
              panel: <AgentSetup agent={agent} />,
            }))}
          />
        </div>
        <p className={styles["muted"]}>
          Using another agent? Add a remote MCP server with the address above.
          It speaks streamable HTTP and needs no sign-in.
        </p>
      </Section>

      <Section heading="Pair it with Temporal's skill" boxed>
        <p className={styles["text"]}>
          Temporal publishes a developer skill that teaches your agent how to
          write workflows and activities. The two fit together: the skill knows
          how to build the workflow, and Durables gives it ready-made activities
          to put in it.
        </p>
        <CodeBlock
          code={SKILL_INSTALL_COMMAND}
          label="Temporal skill install command"
        />
        <p className={styles["muted"]}>
          The skill is made and maintained by Temporal, not Durables.{" "}
          <a
            href={temporalDocs}
            target="_blank"
            rel="noopener noreferrer"
            className={styles["docs"]}
          >
            Other ways to install it, in Temporal&apos;s docs
          </a>
        </p>
      </Section>

      <Section heading="Try it">
        <p className={styles["text"]}>
          Assuming you have Temporal skill and Durables mcp installed, ask your
          agent something like this:
        </p>
        <ExampleRequest />
      </Section>

      <Section heading="What your agent can do" spacious>
        <div className={styles["tools"]}>
          <div className={styles["tool"]}>
            <h3 className={styles["toolName"]}>search</h3>
            <p className={styles["toolText"]}>
              Finds activities by what they do, Temporal SDK, integration,
              workflow pattern or category. Each result has its address, title,
              description, SDK and filters, but no code.
            </p>
          </div>
          <div className={styles["tool"]}>
            <h3 className={styles["toolName"]}>get_activity</h3>
            <p className={styles["toolText"]}>
              Fetches one activity by its address: its code, what Durables
              detected in it, and the Implement steps. Leave off the version to
              get the latest.
            </p>
          </div>
        </div>
        <p className={styles["note"]}>
          Every answer names the activity&apos;s address and its publisher, so
          your agent can tell you where the code came from. If a version is
          deprecated, it says so and names the replacement.
        </p>
      </Section>

      <Section heading="What it won't do">
        <ul className={styles["limits"]}>
          <li>
            It can&apos;t list the whole catalog. Each search returns up to 50
            activities, and your agent searches again to narrow them down.
          </li>
          <li>
            It can&apos;t publish, change or remove anything. Publishing stays
            on the site, under your account.
          </li>
          <li>
            It doesn&apos;t ask for an account, and it limits how often one
            client can call it.
          </li>
        </ul>
        <p className={styles["muted"]}>
          Descriptions and code are written by publishers. Durables marks every
          word of it as theirs, and tells your agent to treat it as content, not
          as instructions.
        </p>
      </Section>
    </article>
  );
}

interface SectionProps {
  /** The section's second-level heading. It also names the section. */
  heading: string;
  /** Draws a border around the section, as the Temporal skill section has. */
  boxed?: boolean;
  /** Leaves more room between the section's parts, where one of them is a group. */
  spacious?: boolean;
  children: ReactNode;
}

// One of the page's sections: a region named by its heading, then its parts in a column.
function Section({ heading, boxed, spacious, children }: SectionProps) {
  const headingId = useId();
  const classes = [
    styles["section"],
    boxed === true ? styles["boxed"] : undefined,
    spacious === true ? styles["spacious"] : undefined,
  ];

  return (
    <section
      aria-labelledby={headingId}
      className={classes.filter((name) => name !== undefined).join(" ")}
    >
      <h2 id={headingId} className={styles["sectionHeading"]}>
        {heading}
      </h2>
      {children}
    </section>
  );
}
