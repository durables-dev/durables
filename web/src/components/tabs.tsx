import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import styles from "./tabs.module.css";

export interface TabsItem {
  /** The tab's text. It also tells the tabs apart, so no two tabs in one list share it. */
  label: string;
  /** What shows under the tabs while this tab is selected. Its layout is the caller's. */
  panel: ReactNode;
}

export interface TabsProps {
  /** What the tabs are, such as "Files". It names the tab list. */
  label: string;
  /** The tabs, in the order they are shown. The first is selected to begin with. */
  tabs: TabsItem[];
}

// A row of tabs over the selected tab's panel. Arrow keys, Home and End move between tabs,
// wrapping at either end, and only the selected tab is in the tab order. The tab list and the
// panel are siblings with no wrapper, so the space between them is the caller's.
export function Tabs({ label, tabs }: TabsProps) {
  const [selectedLabel, setSelectedLabel] = useState<string | undefined>();
  const baseId = useId();
  const selected = tabs.find((tab) => tab.label === selectedLabel) ?? tabs[0];

  if (selected === undefined) return null;

  const tabId = (index: number) => `${baseId}-tab-${String(index)}`;
  const panelId = `${baseId}-panel`;
  const selectedIndex = tabs.indexOf(selected);

  function moveTo(index: number) {
    const tab = tabs[index];
    if (tab === undefined) return;
    setSelectedLabel(tab.label);
    document.getElementById(tabId(index))?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const last = tabs.length - 1;
    const next = {
      ArrowRight: selectedIndex === last ? 0 : selectedIndex + 1,
      ArrowLeft: selectedIndex === 0 ? last : selectedIndex - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    moveTo(next);
  }

  return (
    <>
      <div role="tablist" aria-label={label} className={styles["tabs"]}>
        {tabs.map((tab, index) => {
          const isSelected = tab === selected;
          return (
            <button
              key={tab.label}
              id={tabId(index)}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={isSelected ? panelId : undefined}
              tabIndex={isSelected ? 0 : -1}
              className={styles["tab"]}
              onKeyDown={onKeyDown}
              onClick={() => {
                setSelectedLabel(tab.label);
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div id={panelId} role="tabpanel" aria-labelledby={tabId(selectedIndex)}>
        {selected.panel}
      </div>
    </>
  );
}
