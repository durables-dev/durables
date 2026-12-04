import { expect, test } from "vitest";
import { agents, SERVER_ADDRESS } from "./agent-setups";

const blocksOf = (name: string) =>
  agents.find((agent) => agent.name === name)?.blocks ?? [];

const allBlocks = agents.flatMap((agent) => agent.blocks);

test("the server's address is https://durables.dev/mcp", () => {
  expect(SERVER_ADDRESS).toBe("https://durables.dev/mcp");
});

test("the agents are Claude Code, Codex, Cursor and VS Code, in that order", () => {
  expect(agents.map((agent) => agent.name)).toEqual([
    "Claude Code",
    "Codex",
    "Cursor",
    "VS Code",
  ]);
});

test("Claude Code, Codex and VS Code have a Quickest block then a By hand block", () => {
  for (const name of ["Claude Code", "Codex", "VS Code"]) {
    expect(blocksOf(name).map((block) => block.label)).toEqual([
      "Quickest:",
      "By hand:",
    ]);
  }
});

test("Cursor has one By hand block and no Quickest block", () => {
  expect(blocksOf("Cursor").map((block) => block.label)).toEqual(["By hand:"]);
});

test("each Quickest block is the canvas source's command, with the address filled in", () => {
  const commands = allBlocks
    .filter((block) => block.label === "Quickest:")
    .map((block) => [block.name, block.how, block.code]);

  expect(commands).toEqual([
    [
      "Claude Code command",
      "Run this in your terminal.",
      "claude mcp add --transport http durables https://durables.dev/mcp",
    ],
    [
      "Codex command",
      "Run this in your terminal.",
      "codex mcp add durables --url https://durables.dev/mcp",
    ],
    [
      "VS Code command",
      "Run this in your terminal.",
      `code --add-mcp '{"name":"durables","type":"http","url":"https://durables.dev/mcp"}'`,
    ],
  ]);
});

test("each By hand block names the file its configuration goes in", () => {
  const files = allBlocks
    .filter((block) => block.label === "By hand:")
    .map((block) => [block.name, block.how, block.file, block.tail]);

  expect(files).toEqual([
    [
      "Claude Code configuration",
      "Add it to",
      ".mcp.json",
      " at the root of your project.",
    ],
    ["Codex configuration", "Add it to", "~/.codex/config.toml", undefined],
    ["Cursor configuration", "Add it to", ".cursor/mcp.json", undefined],
    ["VS Code configuration", "Add it to", ".vscode/mcp.json", undefined],
  ]);
});

test("the Claude Code configuration is the canvas source's, with the address filled in", () => {
  expect(blocksOf("Claude Code")[1]?.code).toBe(
    `{
    "mcpServers": {
        "durables": {
            "type": "http",
            "url": "https://durables.dev/mcp"
        }
    }
}`,
  );
});

test("the Codex configuration is the canvas source's, with the address filled in", () => {
  expect(blocksOf("Codex")[1]?.code).toBe(
    `[mcp_servers.durables]
url = "https://durables.dev/mcp"`,
  );
});

test("the Cursor configuration is the canvas source's, with the address filled in", () => {
  expect(blocksOf("Cursor")[0]?.code).toBe(
    `{
    "mcpServers": {
        "durables": {
            "url": "https://durables.dev/mcp"
        }
    }
}`,
  );
});

test("the VS Code configuration is the canvas source's, with the address filled in", () => {
  expect(blocksOf("VS Code")[1]?.code).toBe(
    `{
    "servers": {
        "durables": {
            "type": "http",
            "url": "https://durables.dev/mcp"
        }
    }
}`,
  );
});

test("every block carries the server's address once", () => {
  for (const block of allBlocks) {
    expect(block.code.split(SERVER_ADDRESS)).toHaveLength(2);
  }
});

test("every block is indented in steps of 4 spaces, with no tabs", () => {
  for (const block of allBlocks) {
    expect(block.code).not.toContain("\t");
    for (const line of block.code.split("\n")) {
      const indent = line.length - line.trimStart().length;
      expect(indent % 4).toBe(0);
    }
  }
});

test("no two blocks share a name, so each Copy button is told apart", () => {
  const names = allBlocks.map((block) => block.name);

  expect(new Set(names).size).toBe(names.length);
});
