// @vitest-environment happy-dom
// CollapsiblePanel controlled-disclosure tests plus collapsible-panel-storage round-trip coverage.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CollapsiblePanel } from "./CollapsiblePanel";
import {
  collapsiblePanelStorageKey,
  readCollapsiblePanelExpanded,
  writeCollapsiblePanelExpanded
} from "./collapsible-panel-storage";

// happy-dom v20's built-in localStorage is file-backed and inert without a configured path, so tests run
// against a deterministic in-memory Storage shim installed on window (the helper reads window.localStorage).
function createStorageMock(): Storage {
  const store = new Map<string, string>();
  return {
    get length(): number {
      return store.size;
    },
    clear(): void {
      store.clear();
    },
    getItem(key: string): string | null {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number): string | null {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    setItem(key: string, value: string): void {
      store.set(key, String(value));
    }
  };
}

beforeEach(() => {
  Object.defineProperty(window, "localStorage", { configurable: true, value: createStorageMock() });
});

afterEach(() => {
  cleanup();
});

test("expanded panel exposes the heading disclosure, aria wiring, and visible children", () => {
  render(
    <CollapsiblePanel contentId="panel-content" expanded onToggle={vi.fn()} title="Persona contacts" titleTestId="panel-title">
      <div>Body content</div>
    </CollapsiblePanel>
  );

  const title = screen.getByTestId("panel-title");
  expect(title.textContent).toBe("Persona contacts");

  const button = screen.getByRole("button");
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(button.getAttribute("aria-controls")).toBe("panel-content");
  expect(document.getElementById("panel-content")).not.toBeNull();
  expect(screen.getByText("Body content")).toBeTruthy();
});

test("collapsed panel reports aria-expanded false", () => {
  render(
    <CollapsiblePanel contentId="panel-content" expanded={false} onToggle={vi.fn()} title="Memory context" titleTestId="panel-title">
      <div>Body content</div>
    </CollapsiblePanel>
  );

  expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("false");
});

test("clicking the heading calls onToggle once and never mutates its own state (controlled)", () => {
  const onToggle = vi.fn();
  render(
    <CollapsiblePanel contentId="panel-content" expanded onToggle={onToggle} title="Persona contacts" titleTestId="panel-title">
      <div>Body content</div>
    </CollapsiblePanel>
  );

  const button = screen.getByRole("button");
  fireEvent.click(button);

  expect(onToggle).toHaveBeenCalledTimes(1);
  // Controlled: aria-expanded stays whatever the parent-owned prop dictates.
  expect(button.getAttribute("aria-expanded")).toBe("true");
});

test("summary stays in the disclosure while a required action remains a sibling control", () => {
  const onToggle = vi.fn();
  const onCreate = vi.fn();
  render(
    <CollapsiblePanel
      actions={<button onClick={onCreate} type="button">Create person</button>}
      contentId="panel-content"
      expanded
      onToggle={onToggle}
      summary={<span>2 target people</span>}
      title="Workspace people"
      titleTestId="panel-title"
    >
      <div>Body content</div>
    </CollapsiblePanel>
  );

  expect(screen.getByRole("button", { name: /workspace people/i }).textContent).toContain("2 target people");
  fireEvent.click(screen.getByRole("button", { name: "Create person" }));
  expect(onCreate).toHaveBeenCalledTimes(1);
  expect(onToggle).not.toHaveBeenCalled();
});

test("storage helper round-trips the expanded boolean and reports undefined when unset", () => {
  const key = collapsiblePanelStorageKey("chat", "workspace_test", "contacts");
  expect(key).toBe("pm:collapsible-panel:chat:workspace_test:contacts");

  expect(readCollapsiblePanelExpanded(key)).toBeUndefined();

  writeCollapsiblePanelExpanded(key, false);
  expect(readCollapsiblePanelExpanded(key)).toBe(false);

  writeCollapsiblePanelExpanded(key, true);
  expect(readCollapsiblePanelExpanded(key)).toBe(true);

  expect(collapsiblePanelStorageKey("roles", "workspace_test", "people-overview")).toBe("pm:collapsible-panel:roles:workspace_test:people-overview");
  expect(collapsiblePanelStorageKey("profile-build", "workspace_test", "readiness-scope")).toBe(
    "pm:collapsible-panel:profile-build:workspace_test:readiness-scope"
  );
});
