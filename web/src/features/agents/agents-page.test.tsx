import { routes } from "@/app/router";
import { COPY_FAILED_MESSAGE } from "@/components/copy-button";
import "@/styles/global.css";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { TestProviders } from "../../../test/test-providers";
import { worker } from "../../../test/worker";
import { AgentsPage } from "./agents-page";

const ADDRESS = "https://durables.dev/mcp";
const HEADING = "Durables for coding agents";
const SKILL_COMMAND =
  "npx skills add https://github.com/temporalio/skill-temporal-developer";
const EXAMPLE_REQUEST =
  "Set up a new Temporal project in Python with a workflow that charges a customer's card with Stripe and then emails them a receipt. Look on Durables for activities that already do each step, and tell me which ones you used and who published them.";

const CLAUDE_CODE_COMMAND =
  "claude mcp add --transport http durables https://durables.dev/mcp";
const CLAUDE_CODE_CONFIGURATION = `{
    "mcpServers": {
        "durables": {
            "type": "http",
            "url": "https://durables.dev/mcp"
        }
    }
}`;
const CODEX_COMMAND = "codex mcp add durables --url https://durables.dev/mcp";
const CODEX_CONFIGURATION = `[mcp_servers.durables]
url = "https://durables.dev/mcp"`;
const CURSOR_CONFIGURATION = `{
    "mcpServers": {
        "durables": {
            "url": "https://durables.dev/mcp"
        }
    }
}`;
const VS_CODE_COMMAND = `code --add-mcp '{"name":"durables","type":"http","url":"https://durables.dev/mcp"}'`;
const VS_CODE_CONFIGURATION = `{
    "servers": {
        "durables": {
            "type": "http",
            "url": "https://durables.dev/mcp"
        }
    }
}`;

/** Each tab, the line above each of its blocks, and the block's name and exact text. */
const setups = [
  {
    agent: "Claude Code",
    blocks: [
      {
        how: "Quickest: Run this in your terminal.",
        name: "Claude Code command",
        code: CLAUDE_CODE_COMMAND,
      },
      {
        how: "By hand: Add it to .mcp.json at the root of your project.",
        name: "Claude Code configuration",
        code: CLAUDE_CODE_CONFIGURATION,
      },
    ],
  },
  {
    agent: "Codex",
    blocks: [
      {
        how: "Quickest: Run this in your terminal.",
        name: "Codex command",
        code: CODEX_COMMAND,
      },
      {
        how: "By hand: Add it to ~/.codex/config.toml",
        name: "Codex configuration",
        code: CODEX_CONFIGURATION,
      },
    ],
  },
  {
    agent: "Cursor",
    blocks: [
      {
        how: "By hand: Add it to .cursor/mcp.json",
        name: "Cursor configuration",
        code: CURSOR_CONFIGURATION,
      },
    ],
  },
  {
    agent: "VS Code",
    blocks: [
      {
        how: "Quickest: Run this in your terminal.",
        name: "VS Code command",
        code: VS_CODE_COMMAND,
      },
      {
        how: "By hand: Add it to .vscode/mcp.json",
        name: "VS Code configuration",
        code: VS_CODE_CONFIGURATION,
      },
    ],
  },
] as const;

const stopRecording: (() => void)[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const stop of stopRecording.splice(0)) stop();
  await page.viewport(414, 896);
});

// The real route tree, opened at /agents as if typed into the browser. The header reads the
// session, which the default MSW handler answers as an anonymous visitor.
async function openPage() {
  const router = createMemoryRouter(routes, { initialEntries: ["/agents"] });
  const screen = await render(<RouterProvider router={router} />, {
    wrapper: TestProviders,
  });
  await expect
    .element(screen.getByRole("heading", { level: 1, name: HEADING }))
    .toBeVisible();
  return { screen, router };
}

type Screen = Awaited<ReturnType<typeof openPage>>["screen"];

function acceptCopies() {
  return vi
    .spyOn(navigator.clipboard, "writeText")
    .mockResolvedValue(undefined);
}

function refuseCopies() {
  return vi
    .spyOn(navigator.clipboard, "writeText")
    .mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
}

/** Every request to the API from here on, by path. */
function recordApiRequests() {
  const paths: string[] = [];
  const record = ({ request }: { request: Request }) => {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api")) paths.push(pathname);
  };
  worker.events.on("request:start", record);
  stopRecording.push(() => {
    worker.events.removeListener("request:start", record);
  });
  return paths;
}

// Text with its runs of whitespace collapsed, as a reader sees it.
function tidy(text: string | null) {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

/** What a reader reads in an element, block by block. A Copy button's status is left out. */
function blocksIn(element: Element) {
  return [
    ...element.querySelectorAll('p:not([role="status"]), li, h3, blockquote'),
  ].map((block) => tidy(block.textContent));
}

/** One of the page's sections, found by its heading. */
function section(screen: Screen, heading: string) {
  return screen.getByRole("region", { name: heading, exact: true });
}

/** A code block's scrolling region, found by what the block holds. */
function codeRegion(screen: Screen, name: string) {
  return screen.getByRole("region", { name, exact: true });
}

const codeIn = (region: Element) => region.querySelector("code")?.textContent;

const lineNumbersIn = (region: Element) =>
  [...region.querySelectorAll('[aria-hidden="true"] > *')].map(
    (number) => number.textContent,
  );

/** The status region of the Copy button with this name: the two are siblings. */
function statusBeside(screen: Screen, copyName: string) {
  const holder = screen
    .getByRole("button", { name: copyName, exact: true })
    .element().parentElement;
  if (holder === null) throw new Error(`Expected "${copyName}" in a holder`);
  return page.elementLocator(holder).getByRole("status");
}

const selectedTabs = (screen: Screen) =>
  screen
    .getByRole("tab", { selected: true })
    .elements()
    .map((tab) => tab.textContent);

describe("the page at /agents", () => {
  test("is registered inside the page frame, as a lazy route", () => {
    const [frame] = routes;
    const route = frame?.children?.find((child) => child.path === "/agents");

    expect(frame?.id).toBe("frame");
    expect(route?.lazy).toBeTypeOf("function");
  });

  test('shows the heading "Durables for coding agents" inside the site\'s header and footer', async () => {
    const { screen } = await openPage();

    await expect
      .element(
        screen.getByRole("main").getByRole("heading", {
          level: 1,
          name: HEADING,
        }),
      )
      .toBeVisible();
    expect(screen.getByRole("heading", { level: 1 }).elements()).toHaveLength(
      1,
    );
    await expect.element(screen.getByRole("banner")).toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "Durables home" }))
      .toBeVisible();
    await expect.element(screen.getByRole("contentinfo")).toBeInTheDocument();
  });

  test("keeps Sign in and Contribute in the header", async () => {
    const { screen } = await openPage();

    const header = screen.getByRole("banner");
    await expect
      .element(header.getByRole("link", { name: "Sign in" }))
      .toBeVisible();
    await expect
      .element(header.getByRole("link", { name: "Contribute" }))
      .toBeVisible();
  });

  test('sets the tab title to "For Agents · Durables"', async () => {
    await openPage();

    await expect.poll(() => document.title).toBe("For Agents · Durables");
  });
});

describe("the sections", () => {
  test("come in the board's order, under the heading", async () => {
    const { screen } = await openPage();

    const headings = [
      ...screen.getByRole("article").element().querySelectorAll("h1, h2"),
    ].map((heading) => `${heading.tagName} ${tidy(heading.textContent)}`);
    expect(headings).toEqual([
      `H1 ${HEADING}`,
      "H2 The server's address",
      "H2 Add it to your agent",
      "H2 Pair it with Temporal's skill",
      "H2 Try it",
      "H2 What your agent can do",
      "H2 What it won't do",
    ]);
  });

  test("the intro is the board's two paragraphs, right under the heading", async () => {
    const { screen } = await openPage();

    const intro = screen
      .getByRole("heading", { level: 1, name: HEADING })
      .element().parentElement;
    if (intro === null) throw new Error("Expected the heading in the intro");
    expect(blocksIn(intro)).toEqual([
      "Add Durables to your coding agent once. From then on, when you ask it to build a Temporal workflow, it can search Durables for a ready-made activity and bring the one you choose into your project, with its Implement steps.",
      "Durables runs an MCP server, the standard way coding agents connect to outside tools. There's no account to create and nothing to install.",
    ]);
  });

  test("The server's address holds the address, then the line under it", async () => {
    const { screen } = await openPage();

    const address = section(screen, "The server's address");
    expect(codeIn(codeRegion(screen, "server address").element())).toBe(
      ADDRESS,
    );
    expect(blocksIn(address.element())).toEqual([
      "Most agents only need this. The steps below show where it goes in each one.",
    ]);
  });

  test("Add it to your agent holds the tabs, the chosen agent's blocks, then the line for other agents", async () => {
    const { screen } = await openPage();

    const add = section(screen, "Add it to your agent");
    const tabs = add
      .getByRole("tablist", { name: "Coding agent" })
      .getByRole("tab")
      .elements();
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Claude Code",
      "Codex",
      "Cursor",
      "VS Code",
    ]);
    expect(blocksIn(add.element())).toEqual([
      "Quickest: Run this in your terminal.",
      "By hand: Add it to .mcp.json at the root of your project.",
      "Using another agent? Add a remote MCP server with the address above. It speaks streamable HTTP and needs no sign-in.",
    ]);
  });

  test("Pair it with Temporal's skill holds the board's words, the install command and who makes the skill", async () => {
    const { screen } = await openPage();

    const skill = section(screen, "Pair it with Temporal's skill");
    expect(blocksIn(skill.element())).toEqual([
      "Temporal publishes a developer skill that teaches your agent how to write workflows and activities. The two fit together: the skill knows how to build the workflow, and Durables gives it ready-made activities to put in it.",
      "The skill is made and maintained by Temporal, not Durables. Other ways to install it, in Temporal's docs",
    ]);
    expect(
      codeIn(codeRegion(screen, "Temporal skill install command").element()),
    ).toBe(SKILL_COMMAND);
    // Temporal's own MCP server is not mentioned: the only MCP on the page is Durables'.
    expect(tidy(skill.element().textContent)).not.toMatch(/mcp/i);
  });

  test("Pair it with Temporal's skill is boxed with the site's border and corner", async () => {
    const { screen } = await openPage();

    const skill = section(screen, "Pair it with Temporal's skill").element();
    const plain = section(screen, "Try it").element();
    expect(getComputedStyle(skill).borderTopStyle).toBe("solid");
    expect(getComputedStyle(skill).borderTopLeftRadius).toBe("12px");
    expect(getComputedStyle(plain).borderTopStyle).toBe("none");
  });

  test("Try it holds its line, then the example request in a bordered box", async () => {
    const { screen } = await openPage();

    const tryIt = section(screen, "Try it");
    expect(blocksIn(tryIt.element())).toEqual([
      "Assuming you have Temporal skill and Durables mcp installed, ask your agent something like this:",
      EXAMPLE_REQUEST,
    ]);
    const box = tryIt.element().querySelector("blockquote")?.parentElement;
    if (!box) throw new Error("Expected the request in a box");
    expect(getComputedStyle(box).borderTopStyle).toBe("solid");
  });

  test("What your agent can do holds a card for search and one for get_activity, then the line under them", async () => {
    const { screen } = await openPage();

    const canDo = section(screen, "What your agent can do");
    expect(blocksIn(canDo.element())).toEqual([
      "search",
      "Finds activities by what they do, Temporal SDK, integration, workflow pattern or category. Each result has its address, title, description, SDK and filters, but no code.",
      "get_activity",
      "Fetches one activity by its address: its code, what Durables detected in it, and the Implement steps. Leave off the version to get the latest.",
      "Every answer names the activity's address and its publisher, so your agent can tell you where the code came from. If a version is deprecated, it says so and names the replacement.",
    ]);
  });

  test("What it won't do holds three bullets, then the line about publishers", async () => {
    const { screen } = await openPage();

    const wontDo = section(screen, "What it won't do");
    expect(
      [...wontDo.element().querySelectorAll("li")].map((item) =>
        tidy(item.textContent),
      ),
    ).toHaveLength(3);
    expect(blocksIn(wontDo.element())).toEqual([
      "It can't list the whole catalog. Each search returns up to 50 activities, and your agent searches again to narrow them down.",
      "It can't publish, change or remove anything. Publishing stays on the site, under your account.",
      "It doesn't ask for an account, and it limits how often one client can call it.",
      "Descriptions and code are written by publishers. Durables marks every word of it as theirs, and tells your agent to treat it as content, not as instructions.",
    ]);
  });

  test('the word "chips" appears on no tab of the page', async () => {
    const { screen } = await openPage();

    for (const { agent } of setups) {
      await screen.getByRole("tab", { name: agent }).click();
      await expect
        .element(screen.getByRole("tabpanel", { name: agent }))
        .toBeVisible();
      expect(screen.getByRole("main").element().textContent).not.toMatch(
        /chip/i,
      );
    }
  });
});

describe("the server's address", () => {
  test("is one value with no line numbers", async () => {
    const { screen } = await openPage();

    const region = codeRegion(screen, "server address").element();
    expect(codeIn(region)).toBe(ADDRESS);
    expect(lineNumbersIn(region)).toEqual([]);
  });

  test('Copy copies the address and announces "Copied"', async () => {
    const writeText = acceptCopies();
    const { screen } = await openPage();

    await screen
      .getByRole("button", { name: "Copy server address", exact: true })
      .click();

    const status = statusBeside(screen, "Copy server address");
    await expect.element(status).toHaveTextContent(/^Copied$/);
    await expect.element(status.getByText("Copied")).toBeVisible();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(ADDRESS);
  });
});

describe("the agent tabs", () => {
  test("the page opens on Claude Code", async () => {
    const { screen } = await openPage();

    expect(selectedTabs(screen)).toEqual(["Claude Code"]);
    await expect
      .element(screen.getByRole("tabpanel", { name: "Claude Code" }))
      .toBeVisible();
  });

  test.each(setups)(
    "$agent shows its blocks, each under its line, with the canvas source's text",
    async ({ agent, blocks }) => {
      const { screen } = await openPage();

      await screen.getByRole("tab", { name: agent }).click();

      const panel = screen.getByRole("tabpanel", { name: agent });
      await expect.element(panel).toBeVisible();
      expect(blocksIn(panel.element())).toEqual(
        blocks.map((block) => block.how),
      );
      const regions = panel.getByRole("region").elements();
      expect(
        regions.map((region) => region.getAttribute("aria-label")),
      ).toEqual(blocks.map((block) => block.name));
      expect(regions.map(codeIn)).toEqual(blocks.map((block) => block.code));
    },
  );

  test('Cursor shows one "By hand" block and no "Quickest" block', async () => {
    const { screen } = await openPage();

    await screen.getByRole("tab", { name: "Cursor" }).click();

    const panel = screen.getByRole("tabpanel", { name: "Cursor" });
    await expect.element(panel).toBeVisible();
    expect(panel.getByRole("region").elements()).toHaveLength(1);
    await expect
      .element(panel.getByText("By hand:", { exact: true }))
      .toBeVisible();
    await expect
      .element(screen.getByText("Quickest:", { exact: true }))
      .not.toBeInTheDocument();
  });

  test.each(setups)(
    "each $agent block has a number on every line and a Copy button named for what it copies",
    async ({ agent, blocks }) => {
      const writeText = acceptCopies();
      const { screen } = await openPage();

      await screen.getByRole("tab", { name: agent }).click();
      const panel = screen.getByRole("tabpanel", { name: agent });
      await expect.element(panel).toBeVisible();

      for (const block of blocks) {
        const region = codeRegion(screen, block.name).element();
        expect(lineNumbersIn(region)).toEqual(
          block.code.split("\n").map((_line, index) => String(index + 1)),
        );

        await panel
          .getByRole("button", { name: `Copy ${block.name}`, exact: true })
          .click();
        await expect
          .element(statusBeside(screen, `Copy ${block.name}`))
          .toHaveTextContent(/^Copied$/);
        expect(writeText).toHaveBeenLastCalledWith(block.code);
      }
      expect(writeText).toHaveBeenCalledTimes(blocks.length);
    },
  );

  test("the setup blocks and the skill's command are plain text, with no colouring", async () => {
    const { screen } = await openPage();

    for (const { agent } of setups) {
      await screen.getByRole("tab", { name: agent }).click();
      await expect
        .element(screen.getByRole("tabpanel", { name: agent }))
        .toBeVisible();
      expect(
        screen.getByRole("main").element().querySelectorAll("code span[style]"),
      ).toHaveLength(0);
    }
  });

  test("the configuration blocks are indented by 4 spaces", async () => {
    const { screen } = await openPage();

    const lines = (
      codeIn(codeRegion(screen, "Claude Code configuration").element()) ?? ""
    ).split("\n");
    expect(lines[1]).toBe('    "mcpServers": {');
    expect(lines[2]).toBe('        "durables": {');
    expect(lines[3]).toBe('            "type": "http",');
  });

  test("arrow keys, Home and End move between the agent tabs", async () => {
    const { screen } = await openPage();
    const tab = (name: string) => screen.getByRole("tab", { name });

    await tab("Claude Code").click();
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(tab("Codex")).toHaveAttribute("aria-selected", "true");
    await expect.element(tab("Codex")).toHaveFocus();
    await expect
      .element(codeRegion(screen, "Codex command"))
      .toHaveTextContent(CODEX_COMMAND);

    await userEvent.keyboard("{End}");
    await expect
      .element(tab("VS Code"))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(tab("VS Code")).toHaveFocus();
    await expect.element(codeRegion(screen, "VS Code command")).toBeVisible();

    await userEvent.keyboard("{ArrowLeft}");
    await expect
      .element(tab("Cursor"))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(tab("Cursor")).toHaveFocus();
    await expect
      .element(codeRegion(screen, "Cursor configuration"))
      .toBeVisible();

    await userEvent.keyboard("{Home}");
    await expect
      .element(tab("Claude Code"))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(tab("Claude Code")).toHaveFocus();
    expect(selectedTabs(screen)).toEqual(["Claude Code"]);
  });

  test("choosing a tab leaves the page's address as it was", async () => {
    const { screen, router } = await openPage();

    await screen.getByRole("tab", { name: "Cursor" }).click();
    await expect
      .element(screen.getByRole("tabpanel", { name: "Cursor" }))
      .toBeVisible();

    expect(router.state.location.pathname).toBe("/agents");
    expect(router.state.location.search).toBe("");
    expect(router.state.location.hash).toBe("");
  });

  test("opening the page again after choosing Cursor opens it on Claude Code", async () => {
    const first = await openPage();
    await first.screen.getByRole("tab", { name: "Cursor" }).click();
    await expect
      .element(first.screen.getByRole("tabpanel", { name: "Cursor" }))
      .toBeVisible();
    await first.screen.unmount();

    const { screen } = await openPage();

    expect(selectedTabs(screen)).toEqual(["Claude Code"]);
    await expect
      .element(codeRegion(screen, "Claude Code command"))
      .toBeVisible();
  });
});

describe("the Temporal skill section", () => {
  test("the install command has a line number and a Copy button named for it", async () => {
    const writeText = acceptCopies();
    const { screen } = await openPage();

    const region = codeRegion(screen, "Temporal skill install command");
    expect(lineNumbersIn(region.element())).toEqual(["1"]);
    await screen
      .getByRole("button", {
        name: "Copy Temporal skill install command",
        exact: true,
      })
      .click();

    await expect
      .element(statusBeside(screen, "Copy Temporal skill install command"))
      .toHaveTextContent(/^Copied$/);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(SKILL_COMMAND);
  });

  test("the Temporal docs link opens Temporal's docs in a new tab", async () => {
    const { screen } = await openPage();

    const link = screen.getByRole("link", {
      name: "Other ways to install it, in Temporal's docs",
      exact: true,
    });
    await expect.element(link).toBeVisible();
    await expect
      .element(link)
      .toHaveAttribute("href", "https://docs.temporal.io/with-ai");
    await expect.element(link).toHaveAttribute("target", "_blank");
    expect(link.element().getAttribute("rel")).toContain("noopener");
  });

  test("shows no Temporal logo: the page's content holds no image", async () => {
    const { screen } = await openPage();

    expect(
      screen.getByRole("article").element().querySelectorAll("img, svg"),
    ).toHaveLength(0);
  });
});

describe("the example request", () => {
  test('Copy copies the request exactly as written and announces "Copied"', async () => {
    const writeText = acceptCopies();
    const { screen } = await openPage();

    await screen
      .getByRole("button", { name: "Copy example request", exact: true })
      .click();

    await expect
      .element(statusBeside(screen, "Copy example request"))
      .toHaveTextContent(/^Copied$/);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(EXAMPLE_REQUEST);
    expect(
      section(screen, "Try it").element().querySelector("blockquote")
        ?.textContent,
    ).toBe(EXAMPLE_REQUEST);
  });

  test("the Copy button sits in the top-right corner of the request's box", async () => {
    await page.viewport(1024, 900);
    const { screen } = await openPage();

    const button = screen
      .getByRole("button", { name: "Copy example request", exact: true })
      .element();
    const quote = section(screen, "Try it")
      .element()
      .querySelector("blockquote");
    const box = quote?.parentElement;
    if (!quote || !box) throw new Error("Expected the request in a box");
    const boxEdges = box.getBoundingClientRect();
    const buttonEdges = button.getBoundingClientRect();

    expect(box.contains(button)).toBe(true);
    expect(buttonEdges.top - boxEdges.top).toBeLessThan(24);
    expect(boxEdges.right - buttonEdges.right).toBeLessThan(24);
    expect(buttonEdges.left).toBeGreaterThan(
      boxEdges.left + boxEdges.width / 2,
    );
  });
});

describe("a copy the clipboard refuses", () => {
  test.each([
    "Copy server address",
    "Copy Claude Code command",
    "Copy Claude Code configuration",
    "Copy Temporal skill install command",
    "Copy example request",
  ])('"%s" shows the site\'s failure message', async (name) => {
    refuseCopies();
    const { screen } = await openPage();

    await screen.getByRole("button", { name, exact: true }).click();

    const status = statusBeside(screen, name);
    await expect.element(status).toHaveTextContent(COPY_FAILED_MESSAGE);
    await expect.element(status.getByText(COPY_FAILED_MESSAGE)).toBeVisible();
    await expect.element(status).not.toHaveTextContent("Copied");
  });

  test("the failure message under the example request stays inside its box and off the request", async () => {
    await page.viewport(360, 800);
    refuseCopies();
    const { screen } = await openPage();

    await screen
      .getByRole("button", { name: "Copy example request", exact: true })
      .click();

    const status = statusBeside(screen, "Copy example request");
    await expect.element(status).toHaveTextContent(COPY_FAILED_MESSAGE);
    const quote = section(screen, "Try it")
      .element()
      .querySelector("blockquote");
    const box = quote?.parentElement;
    if (!quote || !box) throw new Error("Expected the request in a box");
    const boxEdges = box.getBoundingClientRect();
    const statusEdges = status.element().getBoundingClientRect();
    expect(statusEdges.left).toBeGreaterThanOrEqual(boxEdges.left);
    expect(statusEdges.right).toBeLessThanOrEqual(boxEdges.right);
    expect(statusEdges.bottom).toBeLessThanOrEqual(boxEdges.bottom);
    // No line of the request's text shares any space with the message.
    const text = document.createRange();
    text.selectNodeContents(quote);
    const lines = [...text.getClientRects()];
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      const apart =
        line.top >= statusEdges.bottom ||
        line.bottom <= statusEdges.top ||
        line.left >= statusEdges.right ||
        line.right <= statusEdges.left;
      expect(apart).toBe(true);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
  });

  test.each(setups)(
    "every Copy button on the $agent tab shows the site's failure message",
    async ({ agent, blocks }) => {
      refuseCopies();
      const { screen } = await openPage();

      await screen.getByRole("tab", { name: agent }).click();
      const panel = screen.getByRole("tabpanel", { name: agent });
      await expect.element(panel).toBeVisible();

      for (const block of blocks) {
        const name = `Copy ${block.name}`;
        await panel.getByRole("button", { name, exact: true }).click();

        const status = statusBeside(screen, name);
        await expect.element(status).toHaveTextContent(COPY_FAILED_MESSAGE);
        await expect.element(status).not.toHaveTextContent("Copied");
      }
    },
  );
});

describe("on a narrow screen", () => {
  const toolCards = (screen: Screen) =>
    ["search", "get_activity"].map((name) => {
      const card = screen
        .getByRole("heading", { level: 3, name, exact: true })
        .element().parentElement;
      if (card === null) throw new Error(`Expected the ${name} card`);
      return card.getBoundingClientRect();
    });

  test("at 640px and wider the two tool cards sit side by side", async () => {
    await page.viewport(700, 900);
    const { screen } = await openPage();

    const [search, getActivity] = toolCards(screen);
    expect(getActivity?.top).toBe(search?.top);
    expect(getActivity?.left).toBeGreaterThanOrEqual(search?.right ?? Infinity);
  });

  test("under 640px the two tool cards stack in one column", async () => {
    await page.viewport(600, 900);
    const { screen } = await openPage();

    const [search, getActivity] = toolCards(screen);
    expect(getActivity?.left).toBe(search?.left);
    expect(getActivity?.width).toBe(search?.width);
    expect(getActivity?.top).toBeGreaterThanOrEqual(search?.bottom ?? Infinity);
  });

  test("under 640px the tabs wrap onto more than one row and stay on the screen", async () => {
    await page.viewport(320, 800);
    const { screen } = await openPage();

    const tabs = screen
      .getByRole("tab")
      .elements()
      .map((tab) => tab.getBoundingClientRect());
    expect(tabs).toHaveLength(4);
    expect(new Set(tabs.map((tab) => tab.top)).size).toBeGreaterThan(1);
    for (const tab of tabs) {
      expect(tab.left).toBeGreaterThanOrEqual(0);
      expect(tab.right).toBeLessThanOrEqual(320);
    }
  });

  test("a long command scrolls sideways inside its block, and the page does not", async () => {
    await page.viewport(320, 800);
    const { screen } = await openPage();

    for (const { agent, blocks } of setups) {
      await screen.getByRole("tab", { name: agent }).click();
      await expect
        .element(screen.getByRole("tabpanel", { name: agent }))
        .toBeVisible();
      const [first] = blocks;
      const region = codeRegion(screen, first.name).element();
      const edges = region.getBoundingClientRect();
      expect(edges.left).toBeGreaterThanOrEqual(0);
      expect(edges.right).toBeLessThanOrEqual(320);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
    }

    const command = codeRegion(screen, "VS Code command").element();
    expect(command.scrollWidth).toBeGreaterThan(command.clientWidth);
    expect(getComputedStyle(command).overflowX).toBe("auto");
    const skill = codeRegion(
      screen,
      "Temporal skill install command",
    ).element();
    expect(skill.scrollWidth).toBeGreaterThan(skill.clientWidth);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
  });
});

describe("requests to the API", () => {
  test("the page on its own sends none, whichever tab is chosen", async () => {
    const requests = recordApiRequests();
    const screen = await render(<AgentsPage />);
    await expect
      .element(screen.getByRole("heading", { level: 1, name: HEADING }))
      .toBeVisible();

    for (const { agent } of setups) {
      await screen.getByRole("tab", { name: agent }).click();
      await expect
        .element(screen.getByRole("tabpanel", { name: agent }))
        .toBeVisible();
    }

    expect(requests).toEqual([]);
  });

  test("inside the frame, the only request is the header's read of the session", async () => {
    const requests = recordApiRequests();
    const { screen } = await openPage();
    await expect
      .element(
        screen.getByRole("banner").getByRole("link", { name: "Sign in" }),
      )
      .toBeVisible();

    for (const { agent } of setups) {
      await screen.getByRole("tab", { name: agent }).click();
      await expect
        .element(screen.getByRole("tabpanel", { name: agent }))
        .toBeVisible();
    }

    expect(requests).toEqual(["/api/session"]);
  });

  test("shows no loading, empty or error state", async () => {
    const { screen } = await openPage();

    const main = screen.getByRole("main");
    expect(main.getByRole("alert").elements()).toEqual([]);
    expect(main.getByRole("progressbar").elements()).toEqual([]);
    expect(main.getByRole("button", { name: /try again/i }).elements()).toEqual(
      [],
    );
    expect(main.element().textContent).not.toMatch(/loading/i);
  });
});
