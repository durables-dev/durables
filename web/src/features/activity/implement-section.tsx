import { CodeBlock } from "@/components/code-block";
import { Tabs } from "@/components/tabs";
import { useSdkProfile } from "@/lib/use-sdk-profile";
import {
  filesHeading,
  implementSteps,
  type ImplementVersion,
} from "./implement-steps";
import styles from "./implement-section.module.css";

export interface ImplementSectionProps {
  /** The version: its address, published code, activity file name and Implement snippets. */
  version: ImplementVersion;
  /** The activity's SDK, named as the api names it. Its catalog profile picks the highlighting. */
  sdk: string;
}

// The Implement section: install the dependencies, add the files, then run them. Every block is
// the shared code block, so each has line numbers and Copy, and none is reindented. The files in
// the SDK's language are highlighted in the language the SDK catalog names, and are plain text
// without one. Any other file the worker needs is plain text. The files are the shared tabs,
// the activity file first and selected.
export function ImplementSection({ version, sdk }: ImplementSectionProps) {
  const { installCommand, files, runCommands } = implementSteps(version);
  const language = useSdkProfile(sdk)?.highlightLanguage;

  return (
    <>
      <h2 className={styles["title"]}>Implement</h2>
      <div className={styles["step"]}>
        <h3 className={styles["heading"]}>1. Install the dependencies</h3>
        {installCommand === undefined ? null : (
          <CodeBlock code={installCommand} label="install command" />
        )}
      </div>
      <div className={styles["step"]}>
        <h3 className={styles["heading"]}>{filesHeading(files.length)}</h3>
        <Tabs
          label="Files"
          tabs={files.map((file) => ({
            label: file.name,
            panel: (
              <div className={styles["file"]}>
                <p className={styles["description"]}>{file.description}</p>
                <CodeBlock
                  code={file.code}
                  language={file.inSdkLanguage ? language : undefined}
                  label={file.name}
                />
              </div>
            ),
          }))}
        />
      </div>
      <div className={styles["step"]}>
        <h3 className={styles["heading"]}>3. Run it</h3>
        {runCommands === undefined ? null : (
          <CodeBlock code={runCommands} label="run commands" />
        )}
      </div>
    </>
  );
}
