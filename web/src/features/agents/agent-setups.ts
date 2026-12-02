/** Where the Durables MCP server answers. Every setup block on the agents page carries it. */
export const SERVER_ADDRESS = "https://durables.dev/mcp";

/** One block of a coding agent's setup: a line saying what to do, then the text to copy. */
export interface SetupBlock {
  /** "Quickest:" for a terminal command, "By hand:" for configuration. */
  label: "Quickest:" | "By hand:";
  /** What to do with the block, up to the file's name if it has one. */
  how: string;
  /** The file the configuration goes in. A command has none. */
  file?: string;
  /** What follows the file's name, such as where the file lives. */
  tail?: string;
  /** What the block holds, such as "Claude Code command". It names the block's Copy button. */
  name: string;
  /** The text to copy, shown exactly as written here. Indentation is 4 spaces (DUR-2, rule 1). */
  code: string;
}

/** A coding agent the page shows setup steps for. */
export interface Agent {
  /** The agent's name, as its tab shows it. */
  name: string;
  /** Its blocks, in the order shown. */
  blocks: SetupBlock[];
}

const runInTerminal = "Run this in your terminal.";
const addItTo = "Add it to";

// The coding agents, in the order of their tabs. Each block's text is the For Agents canvas
// source's, with the server's address filled in. It is information written on the page, not
// code Durables generates (DUR-122, API map T16).
export const agents: Agent[] = [
  {
    name: "Claude Code",
    blocks: [
      {
        label: "Quickest:",
        how: runInTerminal,
        name: "Claude Code command",
        code: `claude mcp add --transport http durables ${SERVER_ADDRESS}`,
      },
      {
        label: "By hand:",
        how: addItTo,
        file: ".mcp.json",
        tail: " at the root of your project.",
        name: "Claude Code configuration",
        code: [
          "{",
          '    "mcpServers": {',
          '        "durables": {',
          '            "type": "http",',
          `            "url": "${SERVER_ADDRESS}"`,
          "        }",
          "    }",
          "}",
        ].join("\n"),
      },
    ],
  },
  {
    name: "Codex",
    blocks: [
      {
        label: "Quickest:",
        how: runInTerminal,
        name: "Codex command",
        code: `codex mcp add durables --url ${SERVER_ADDRESS}`,
      },
      {
        label: "By hand:",
        how: addItTo,
        file: "~/.codex/config.toml",
        name: "Codex configuration",
        code: ["[mcp_servers.durables]", `url = "${SERVER_ADDRESS}"`].join(
          "\n",
        ),
      },
    ],
  },
  {
    name: "Cursor",
    blocks: [
      {
        label: "By hand:",
        how: addItTo,
        file: ".cursor/mcp.json",
        name: "Cursor configuration",
        code: [
          "{",
          '    "mcpServers": {',
          '        "durables": {',
          `            "url": "${SERVER_ADDRESS}"`,
          "        }",
          "    }",
          "}",
        ].join("\n"),
      },
    ],
  },
  {
    name: "VS Code",
    blocks: [
      {
        label: "Quickest:",
        how: runInTerminal,
        name: "VS Code command",
        code: `code --add-mcp '{"name":"durables","type":"http","url":"${SERVER_ADDRESS}"}'`,
      },
      {
        label: "By hand:",
        how: addItTo,
        file: ".vscode/mcp.json",
        name: "VS Code configuration",
        code: [
          "{",
          '    "servers": {',
          '        "durables": {',
          '            "type": "http",',
          `            "url": "${SERVER_ADDRESS}"`,
          "        }",
          "    }",
          "}",
        ].join("\n"),
      },
    ],
  },
];
