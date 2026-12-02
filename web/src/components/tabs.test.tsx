import "@/styles/global.css";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Tabs, type TabsItem } from "./tabs";

const agents: TabsItem[] = [
  { label: "Claude Code", panel: <p>Run the Claude Code command.</p> },
  { label: "Codex", panel: <p>Run the Codex command.</p> },
  { label: "Cursor", panel: <p>Edit the Cursor file.</p> },
  { label: "VS Code", panel: <p>Run the VS Code command.</p> },
];

const panelTexts = [
  "Run the Claude Code command.",
  "Run the Codex command.",
  "Edit the Cursor file.",
  "Run the VS Code command.",
];

async function renderTabs(tabs: TabsItem[] = agents, label = "Coding agent") {
  const screen = await render(<Tabs label={label} tabs={tabs} />);
  if (tabs.length > 0) {
    await expect
      .element(screen.getByRole("tablist", { name: label }))
      .toBeVisible();
  }
  return screen;
}

type Screen = Awaited<ReturnType<typeof renderTabs>>;

/** The label of every selected tab. */
const selectedTabs = (screen: Screen) =>
  screen
    .getByRole("tab", { selected: true })
    .elements()
    .map((tab) => tab.textContent);

test("a tab list named by its label holds one tab per item, in order, with the first selected", async () => {
  const screen = await renderTabs();

  const tabs = screen
    .getByRole("tablist", { name: "Coding agent" })
    .getByRole("tab")
    .elements();
  expect(tabs.map((tab) => tab.textContent)).toEqual([
    "Claude Code",
    "Codex",
    "Cursor",
    "VS Code",
  ]);
  expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual([
    "true",
    "false",
    "false",
    "false",
  ]);
});

test("one panel shows, named for the selected tab and holding only that tab's content", async () => {
  const screen = await renderTabs();

  expect(screen.getByRole("tabpanel").elements()).toHaveLength(1);
  const panel = screen.getByRole("tabpanel", { name: "Claude Code" });
  await expect.element(panel).toBeVisible();
  await expect
    .element(panel.getByText("Run the Claude Code command."))
    .toBeVisible();
  for (const text of panelTexts.slice(1)) {
    await expect.element(screen.getByText(text)).not.toBeInTheDocument();
  }
});

test("the selected tab names the panel it controls, and the other tabs name none", async () => {
  const screen = await renderTabs();

  const panel = screen.getByRole("tabpanel").element();
  const tabs = screen.getByRole("tab").elements();
  expect(panel.id).not.toBe("");
  expect(tabs.map((tab) => tab.getAttribute("aria-controls"))).toEqual([
    panel.id,
    null,
    null,
    null,
  ]);
  expect(panel.getAttribute("aria-labelledby")).toBe(tabs[0]?.id);
});

test("clicking a tab selects it and swaps the panel to its content", async () => {
  const screen = await renderTabs();

  for (const [index, { label }] of [...agents.entries()].reverse()) {
    const tab = screen.getByRole("tab", { name: label });
    await tab.click();

    await expect.element(tab).toHaveAttribute("aria-selected", "true");
    expect(selectedTabs(screen)).toEqual([label]);
    expect(screen.getByRole("tabpanel").elements()).toHaveLength(1);
    const panel = screen.getByRole("tabpanel", { name: label });
    await expect
      .element(panel.getByText(panelTexts[index] ?? ""))
      .toBeVisible();
  }
});

test("ArrowRight and ArrowLeft select the next and previous tab and move focus to it", async () => {
  const screen = await renderTabs();

  await screen.getByRole("tab", { name: "Claude Code" }).click();
  await userEvent.keyboard("{ArrowRight}");
  const codex = screen.getByRole("tab", { name: "Codex" });
  await expect.element(codex).toHaveAttribute("aria-selected", "true");
  await expect.element(codex).toHaveFocus();
  await expect
    .element(screen.getByRole("tabpanel", { name: "Codex" }))
    .toHaveTextContent("Run the Codex command.");

  await userEvent.keyboard("{ArrowRight}");
  const cursor = screen.getByRole("tab", { name: "Cursor" });
  await expect.element(cursor).toHaveAttribute("aria-selected", "true");
  await expect.element(cursor).toHaveFocus();

  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(codex).toHaveAttribute("aria-selected", "true");
  await expect.element(codex).toHaveFocus();
  expect(selectedTabs(screen)).toEqual(["Codex"]);
});

test("ArrowLeft on the first tab goes to the last, and ArrowRight on the last goes to the first", async () => {
  const screen = await renderTabs();
  const first = screen.getByRole("tab", { name: "Claude Code" });
  const last = screen.getByRole("tab", { name: "VS Code" });

  await first.click();
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(last).toHaveAttribute("aria-selected", "true");
  await expect.element(last).toHaveFocus();
  await expect
    .element(screen.getByRole("tabpanel", { name: "VS Code" }))
    .toHaveTextContent("Run the VS Code command.");

  await userEvent.keyboard("{ArrowRight}");
  await expect.element(first).toHaveAttribute("aria-selected", "true");
  await expect.element(first).toHaveFocus();
  expect(selectedTabs(screen)).toEqual(["Claude Code"]);
});

test("End selects the last tab and Home the first, from anywhere in the list", async () => {
  const screen = await renderTabs();
  const first = screen.getByRole("tab", { name: "Claude Code" });
  const last = screen.getByRole("tab", { name: "VS Code" });

  await screen.getByRole("tab", { name: "Codex" }).click();
  await userEvent.keyboard("{End}");
  await expect.element(last).toHaveAttribute("aria-selected", "true");
  await expect.element(last).toHaveFocus();
  await expect
    .element(screen.getByRole("tabpanel", { name: "VS Code" }))
    .toBeVisible();

  await userEvent.keyboard("{Home}");
  await expect.element(first).toHaveAttribute("aria-selected", "true");
  await expect.element(first).toHaveFocus();
  await expect
    .element(screen.getByRole("tabpanel", { name: "Claude Code" }))
    .toBeVisible();
});

test("only the selected tab is in the tab order", async () => {
  const screen = await renderTabs();
  const tabStops = () =>
    screen
      .getByRole("tab")
      .elements()
      .map((tab) => tab.tabIndex);

  expect(tabStops()).toEqual([0, -1, -1, -1]);

  const cursor = screen.getByRole("tab", { name: "Cursor" });
  await cursor.click();
  await expect.element(cursor).toHaveAttribute("aria-selected", "true");
  expect(tabStops()).toEqual([-1, -1, 0, -1]);
});

test("a key the tabs don't use leaves the selection where it was", async () => {
  const screen = await renderTabs();
  const codex = screen.getByRole("tab", { name: "Codex" });

  await codex.click();
  await userEvent.keyboard("{ArrowDown}{ArrowUp}{PageDown}a");

  await expect.element(codex).toHaveFocus();
  expect(selectedTabs(screen)).toEqual(["Codex"]);
});

test("one tab alone renders a tab list, its tab selected, and its panel", async () => {
  const screen = await renderTabs(
    [{ label: "activities.py", panel: <p>The activity itself.</p> }],
    "Files",
  );

  const tabs = screen
    .getByRole("tablist", { name: "Files" })
    .getByRole("tab")
    .elements();
  expect(tabs.map((tab) => tab.textContent)).toEqual(["activities.py"]);
  expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual([
    "true",
  ]);
  expect(tabs.map((tab) => tab.tabIndex)).toEqual([0]);
  await expect
    .element(
      screen
        .getByRole("tabpanel", { name: "activities.py" })
        .getByText("The activity itself."),
    )
    .toBeVisible();
});

test("with one tab alone, a click and every key leave it selected and focused", async () => {
  const screen = await renderTabs(
    [{ label: "activities.py", panel: <p>The activity itself.</p> }],
    "Files",
  );
  const only = screen.getByRole("tab", { name: "activities.py" });

  await only.click();
  for (const key of ["{ArrowRight}", "{ArrowLeft}", "{Home}", "{End}"]) {
    await userEvent.keyboard(key);

    await expect.element(only).toHaveAttribute("aria-selected", "true");
    await expect.element(only).toHaveFocus();
    await expect
      .element(screen.getByRole("tabpanel", { name: "activities.py" }))
      .toHaveTextContent("The activity itself.");
  }
});

test("no tabs at all renders nothing", async () => {
  const screen = await renderTabs([]);

  await expect.element(screen.getByRole("tablist")).not.toBeInTheDocument();
  await expect.element(screen.getByRole("tabpanel")).not.toBeInTheDocument();
  expect(screen.container.childElementCount).toBe(0);
});

test("two sets of tabs on one page each keep their own selection and panel", async () => {
  const screen = await render(
    <>
      <section aria-label="Agents">
        <Tabs label="Coding agent" tabs={agents} />
      </section>
      <section aria-label="Implement">
        <Tabs
          label="Files"
          tabs={[
            { label: "activities.py", panel: <p>The activity itself.</p> },
            { label: "worker.py", panel: <p>Runs a worker.</p> },
          ]}
        />
      </section>
    </>,
  );
  const agentsRegion = screen.getByRole("region", { name: "Agents" });
  const filesRegion = screen.getByRole("region", { name: "Implement" });

  await filesRegion.getByRole("tab", { name: "worker.py" }).click();

  await expect
    .element(filesRegion.getByRole("tabpanel", { name: "worker.py" }))
    .toHaveTextContent("Runs a worker.");
  await expect
    .element(agentsRegion.getByRole("tabpanel", { name: "Claude Code" }))
    .toHaveTextContent("Run the Claude Code command.");
  const ids = [...screen.container.querySelectorAll("[id]")].map(
    (element) => element.id,
  );
  expect(new Set(ids).size).toBe(ids.length);
});
