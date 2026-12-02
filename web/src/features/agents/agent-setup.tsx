import { CodeBlock } from "@/components/code-block";
import type { Agent } from "./agent-setups";
import styles from "./agent-setup.module.css";

export interface AgentSetupProps {
  /** The coding agent whose setup blocks to show. */
  agent: Agent;
}

// One coding agent's setup, as its tab shows it: for each block, a line saying what to do,
// then the text in the shared code block. No language is named, so the text is plain.
export function AgentSetup({ agent }: AgentSetupProps) {
  return (
    <div className={styles["setup"]}>
      {agent.blocks.map((block) => (
        <div key={block.name} className={styles["block"]}>
          <p className={styles["how"]}>
            <strong className={styles["label"]}>{block.label}</strong>{" "}
            {block.how}
            {block.file === undefined ? null : (
              <>
                {" "}
                <code className={styles["file"]}>{block.file}</code>
              </>
            )}
            {block.tail}
          </p>
          <CodeBlock code={block.code} label={block.name} />
        </div>
      ))}
    </div>
  );
}
