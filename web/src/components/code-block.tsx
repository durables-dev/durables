import { Fragment, Suspense, use } from "react";
import {
  codeLanguage,
  highlighter as sharedHighlighter,
  type CodeLanguage,
  type HighlightedToken,
  type Highlighter,
} from "@/lib/highlighter";
import { codeLines } from "@/lib/code-lines";
import { CopyButton } from "./copy-button";
import styles from "./code-block.module.css";

export { COPY_FAILED_MESSAGE } from "./copy-button";

export interface CodeBlockProps {
  /** The code. It is shown exactly as given, never reindented or rewritten. */
  code: string;
  /**
   * A language Durables highlights, as the SDK catalog's `highlightLanguage` names it: "python",
   * "typescript", "csharp", "go", "java", "ruby", "php" or "rust". Any other value, or none,
   * shows plain text.
   */
  language?: string | undefined;
  /**
   * What the code is, such as "install command". It names the copy button
   * ("Copy install command") and the scrolling code region.
   */
  label: string;
  /**
   * A line of text at the top of the block, left of Copy, such as the file name and its
   * line count. None shows only Copy.
   */
  caption?: string | undefined;
  /**
   * Whether each line shows its number. Defaults to true. False is for a single value that
   * is not code, such as an address: no gutter, and Copy still copies `code` exactly.
   */
  lineNumbers?: boolean | undefined;
  /** Defaults to the app's shared highlighter. Tests pass their own. */
  highlighter?: Highlighter;
}

// Every block of code on the site (web/CONVENTIONS.md, Code display): line numbers, and the
// shared Copy button with its "Copied" status region. The code is plain until its language's
// grammar has loaded, then coloured.
export function CodeBlock({
  code,
  language,
  label,
  caption,
  lineNumbers = true,
  highlighter = sharedHighlighter,
}: CodeBlockProps) {
  const lines = codeLines(code);
  const known = codeLanguage(language);

  const plain = <CodeLines lines={lines} />;

  return (
    <div className={styles["block"]}>
      <div className={styles["toolbar"]}>
        {caption === undefined ? null : (
          <p className={styles["caption"]}>{caption}</p>
        )}
        <CopyButton text={code} accessibleName={`Copy ${label}`} />
      </div>
      <div
        className={styles["scroller"]}
        role="region"
        aria-label={label}
        // Long lines scroll sideways and the region holds nothing focusable, so it takes
        // focus itself for keyboard scrolling (WCAG 2.1.1, axe scrollable-region-focusable).
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- see above.
        tabIndex={0}
      >
        {lineNumbers && (
          <div className={styles["gutter"]} aria-hidden="true">
            {lines.map((_line, index) => (
              <span key={index} className={styles["number"]}>
                {index + 1}
              </span>
            ))}
          </div>
        )}
        <pre
          className={
            lineNumbers
              ? styles["code"]
              : `${styles["code"]} ${styles["ungutted"]}`
          }
        >
          <code>
            {known ? (
              <Suspense fallback={plain}>
                <HighlightedLines
                  code={code}
                  lines={lines}
                  language={known}
                  highlighter={highlighter}
                />
              </Suspense>
            ) : (
              plain
            )}
          </code>
        </pre>
      </div>
    </div>
  );
}

interface HighlightedLinesProps {
  code: string;
  lines: string[];
  language: CodeLanguage;
  highlighter: Highlighter;
}

function HighlightedLines({
  code,
  lines,
  language,
  highlighter,
}: HighlightedLinesProps) {
  const ready = use(highlighter.load(language));
  const tokens = ready ? highlighter.highlight(code, language) : undefined;
  return <CodeLines lines={lines} tokens={tokens} />;
}

interface CodeLinesProps {
  lines: string[];
  tokens?: HighlightedToken[][] | undefined;
}

// Lines are joined by "\n" text nodes, so the code element's text is exactly the input.
// A line is coloured only when its tokens rejoin to exactly that line; otherwise it is
// shown as given.
function CodeLines({ lines, tokens }: CodeLinesProps) {
  return lines.map((line, index) => {
    const lineTokens = tokens?.[index];
    const exact =
      lineTokens?.map((token) => token.content).join("") === line
        ? lineTokens
        : undefined;
    return (
      <Fragment key={index}>
        {index > 0 && "\n"}
        <span className={styles["line"]}>
          {exact
            ? exact.map((token, at) =>
                token.color ? (
                  <span key={at} style={{ color: token.color }}>
                    {token.content}
                  </span>
                ) : (
                  token.content
                ),
              )
            : line}
        </span>
      </Fragment>
    );
  });
}
