// Shared action dispatch table. Two consumers build it: the App-level keydown
// dispatcher (App.tsx wires it per keyboard shortcut) and the native-menu event
// listener (App.tsx, on `menu://action`). Registry action ids (tab.new, split.*,
// …) match shortcuts/registry.ts so the keyboard path looks them up directly; the
// extra menu-only ids (tab.duplicate, app.quit, …) are invoked only from the menu
// and are simply ignored by the keyboard loop.
//
// Handlers read fresh store state via getState(); modal-open side effects go
// through the ActionContext setters owned by App. Every handler guards on the
// relevant active id, so menu items can stay enabled and become no-ops when not
// applicable (no dynamic menu enable/disable needed).

import { invoke } from "@tauri-apps/api/core";
import { useAppStore } from "../store/appStore";
import { openScratchWindow, quitApp } from "../utils/appLifecycle";
import { firstLeafOf } from "../utils/mosaic";
import { cwdLabel } from "../utils/path";
import { getTerminal } from "../utils/terminalRegistry";
import { nearestPromptLine } from "../utils/promptMarks";
import { orderProjectSections } from "../utils/projectOrder";
import { randomProjectColor } from "../components/ColorPicker";
import { IS_SCRATCH } from "../utils/windowContext";
import { bindingToAccelerator, formatBinding } from "./binding";
import { resolveBindings, SHORTCUT_ACTIONS } from "./registry";

// Last payload sent to the native menu — skip redundant rebuilds.
let lastPushedMenu = "";

/** Push the user's current shortcut combos to the native menu so each item shows
 *  its key combo (right-aligned native accelerator on macOS, plain text on
 *  Linux/Windows). Sent as { menuItemId: { accel, text } } reflecting any
 *  rebindings, so the menu stays in sync after the user remaps a shortcut in
 *  Settings. Call on startup and on every keybindings change. No-op off Tauri. */
export function pushMenuShortcuts(): void {
  const { keybindings, distractionFreeMode } = useAppStore.getState().settings;
  const resolved = resolveBindings(keybindings);
  const shortcuts: Record<string, { accel: string; text: string }> = {};
  for (const action of SHORTCUT_ACTIONS) {
    // The recent-terminal switcher (Ctrl+Tab) has no menu item.
    if (action.id === "switcher.next" || action.id === "switcher.prev") continue;
    const b = resolved[action.id][0];
    shortcuts[`menu.${action.id}`] = {
      accel: b ? bindingToAccelerator(b) : "",
      text: b ? formatBinding(b) : "",
    };
  }
  const payload = { shortcuts, distractionFreeMode };
  const json = JSON.stringify(payload);
  if (json === lastPushedMenu) return;
  lastPushedMenu = json;
  void invoke("set_menu_shortcuts", payload).catch(() => {
    /* off-Tauri or menu unavailable — ignore */
  });
}

export async function toggleDistractionFree(): Promise<void> {
  const { settings, updateSettings, showError } = useAppStore.getState();
  try {
    await updateSettings({ distractionFreeMode: !settings.distractionFreeMode });
  } catch (error) {
    console.error("Could not save distraction-free mode:", error);
    showError("Could not save distraction-free mode.");
  }
}

/** Quit the whole app: every window flushes its session state, then the
 *  process exits (see utils/appLifecycle). Both quit entry points (menu/shortcut
 *  Quit and the main window's close button) funnel here. */
export async function performQuit(): Promise<void> {
  await quitApp();
}

/** Route a quit request through the confirmBeforeQuitting setting: open the
 *  confirmation dialog when on, otherwise quit immediately. */
export function requestQuit(): void {
  const store = useAppStore.getState();
  if (store.settings.confirmBeforeQuitting) {
    store.setPendingQuit(true);
  } else {
    void performQuit();
  }
}

/** The modal-open callbacks App owns (React state setters). */
export type ActionContext = {
  openSettings: () => void;
  openPalette: () => void;
  openAddProject: (groupId?: string | null) => void;
  openAbout: () => void;
  openGlobalSearch: () => void;
  openRunningApps: () => void;
  openShortcuts: () => void;
};

// The focused panel's leaf, falling back to the first leaf in the active tab.
function activeAnchor(): string | null {
  const store = useAppStore.getState();
  const tab = store.tabs.find((t) => t.id === store.activeTabId);
  return tab?.focusedLeafId ?? (tab?.mosaic ? firstLeafOf(tab.mosaic) : null);
}

/** Open a new scratch window in the focused terminal's cwd (home when
 *  unknown). Shared by the `window.newScratch` action and the command palette. */
export function openScratchFromFocused(): void {
  const store = useAppStore.getState();
  const leafId = activeAnchor();
  const cwd = (leafId ? store.terminals[leafId]?.cwd : undefined) ?? null;
  void openScratchWindow(cwd);
}

// Scroll the focused panel to the nearest OSC 133 prompt mark above/below
// the current viewport top. No-op when shell integration is off or the
// shell hasn't emitted marks yet.
function jumpPrompt(dir: -1 | 1): void {
  const leafId = activeAnchor();
  if (!leafId) return;
  const xterm = getTerminal(leafId);
  if (!xterm) return;
  const line = nearestPromptLine(leafId, xterm.buffer.active.viewportY, dir);
  if (line !== null) xterm.scrollToLine(line);
}

function zoom(delta: 1 | -1 | 0): void {
  const store = useAppStore.getState();
  store.setZoomOffset(delta === 0 ? 0 : store.zoomOffset + delta);
}

let switchingProject = false;

async function switchProject(direction: -1 | 1): Promise<void> {
  if (IS_SCRATCH || switchingProject) return;
  const store = useAppStore.getState();
  const { projectsByGroup, ungrouped, autoCwdProjects } = orderProjectSections(
    store.projects,
    store.groups,
    store.settings.sortProjectsByName,
  );
  const ordered = [...projectsByGroup.values()].flat().concat(ungrouped, autoCwdProjects);
  if (ordered.length < 2) return;
  const current = ordered.findIndex((project) => project.id === store.activeProjectId);
  const next = current === -1
    ? (direction === 1 ? 0 : ordered.length - 1)
    : (current + direction + ordered.length) % ordered.length;

  switchingProject = true;
  try {
    await store.openProject(ordered[next].id);
  } finally {
    switchingProject = false;
  }
}

export function createActionHandlers(
  ctx: ActionContext,
): Record<string, () => void> {
  return {
    // ── Tabs ──
    "tab.new": () => void useAppStore.getState().addTab(),
    "tab.duplicate": () => {
      const store = useAppStore.getState();
      if (store.activeTabId) void store.duplicateTab(store.activeTabId);
    },
    "tab.close": () => {
      const store = useAppStore.getState();
      if (store.activeTabId) store.requestCloseTab(store.activeTabId);
    },
    "tab.reopen": () => void useAppStore.getState().reopenClosedTab(),
    "tab.closeOthers": () => {
      const store = useAppStore.getState();
      if (store.activeTabId) void store.closeOtherTabs(store.activeTabId);
    },
    "tab.closeRight": () => {
      const store = useAppStore.getState();
      if (store.activeTabId) void store.closeTabsToRight(store.activeTabId);
    },
    "tab.rename": () => {
      const store = useAppStore.getState();
      store.requestTabRename(store.activeTabId);
    },
    "tab.next": () => useAppStore.getState().nextTab(),
    "tab.prev": () => useAppStore.getState().prevTab(),

    // ── Panels / splits / focus ──
    "panel.close": () => void useAppStore.getState().closeActivePanel(),
    "split.vertical": () =>
      void useAppStore.getState().splitActiveTerminal("row"),
    "split.horizontal": () =>
      void useAppStore.getState().splitActiveTerminal("column"),
    "split.left": () => {
      const a = activeAnchor();
      if (a) void useAppStore.getState().splitPanel(a, "left");
    },
    "split.right": () => {
      const a = activeAnchor();
      if (a) void useAppStore.getState().splitPanel(a, "right");
    },
    "split.up": () => {
      const a = activeAnchor();
      if (a) void useAppStore.getState().splitPanel(a, "up");
    },
    "split.down": () => {
      const a = activeAnchor();
      if (a) void useAppStore.getState().splitPanel(a, "down");
    },
    "focus.left": () => useAppStore.getState().moveFocus("left"),
    "focus.right": () => useAppStore.getState().moveFocus("right"),
    "focus.up": () => useAppStore.getState().moveFocus("up"),
    "focus.down": () => useAppStore.getState().moveFocus("down"),

    // ── Terminal ──
    "search.terminal": () => {
      const store = useAppStore.getState();
      const tab = store.tabs.find((t) => t.id === store.activeTabId);
      if (tab?.focusedLeafId) store.setSearchingTerminal(tab.focusedLeafId);
    },
    "search.global": () => ctx.openGlobalSearch(),
    "prompt.prev": () => jumpPrompt(-1),
    "prompt.next": () => jumpPrompt(1),
    "apps.running": () => ctx.openRunningApps(),
    "zoom.in": () => zoom(1),
    "zoom.out": () => zoom(-1),
    "zoom.reset": () => zoom(0),
    "broadcast.toggle": () => {
      const store = useAppStore.getState();
      if (store.activeTabId) store.toggleBroadcast(store.activeTabId);
    },

    // ── Projects ──
    // Scratch windows have no projects or sidebar — these are no-ops there.
    "project.prev": () => void switchProject(-1),
    "project.next": () => void switchProject(1),
    "project.add": () => {
      if (IS_SCRATCH) return;
      ctx.openAddProject(null);
    },
    // Quick-add the focused terminal's cwd as an ungrouped project. Caption
    // shows `parent/basename` and tracks cwd via OSC 7.
    "project.quickAdd": () => {
      if (IS_SCRATCH) return;
      const store = useAppStore.getState();
      const leafId = activeAnchor();
      const cwd = leafId ? store.terminals[leafId]?.cwd : undefined;
      if (!cwd) return;
      // Remember where we came from so closing the quick-add project's last
      // tab (e.g. `exit`) lands back here instead of on the first project.
      const origin = store.activeProjectId
        ? { projectId: store.activeProjectId, tabId: store.activeTabId, leafId }
        : null;
      void (async () => {
        const project = await store.addProject({
          path: cwd,
          name: cwdLabel(cwd),
          color: randomProjectColor(),
          autoCwdName: true,
        });
        // Null = spawning the first terminal failed; toast already shown.
        if (!project) return;
        if (origin) useAppStore.getState().setQuickAddReturn(project.id, origin);
        await store.openProject(project.id);
      })();
    },

    // ── App / chrome ──
    "sidebar.toggle": () => {
      if (IS_SCRATCH) return;
      void useAppStore.getState().toggleSidebar();
    },
    "settings.open": () => ctx.openSettings(),
    "palette.open": () => ctx.openPalette(),
    "distractionFree.toggle": () => void toggleDistractionFree(),
    "app.about": () => ctx.openAbout(),
    "help.shortcuts": () => ctx.openShortcuts(),
    // Bridge to TopBar's chrome light/dark toggle without lifting its localStorage
    // / per-mode logic out of the component (TopBar listens for this event).
    "theme.toggle": () =>
      window.dispatchEvent(new CustomEvent("shellboard:toggle-chrome-theme")),
    // Honor confirmBeforeQuitting and flush the debounced session save before
    // tearing the window down, mirroring the onCloseRequested path so a menu
    // Quit can't lose in-flight state.
    "app.quit": () => requestQuit(),
    // New scratch window, starting in the focused terminal's cwd (home when
    // unknown). Works from both main and scratch windows.
    "window.newScratch": () => openScratchFromFocused(),
  };
}
