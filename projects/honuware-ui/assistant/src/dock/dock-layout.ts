export type AssistantDockSide = 'right' | 'left' | 'top' | 'bottom';

/**
 * `docked` sits beside the page, `floating` lies over it, and `sheet` is the
 * whole screen, on phones and tablets.
 */
export type AssistantDockMode = 'docked' | 'floating' | 'sheet';

export interface AssistantViewport {
  width: number;
  height: number;
}

/** What the person chose. Kept in their browser, and nowhere else. */
export interface AssistantDockPreferences {
  side: AssistantDockSide;
  /** The width on the left or right, and the height at the top or bottom, in px. */
  sideSize: number;
  stackSize: number;
  open: boolean;
}

export interface AssistantDockLayout {
  mode: AssistantDockMode;
  side: AssistantDockSide;
  size: number;
  minSize: number;
  maxSize: number;
}

/** The narrowest a page may be left beside the panel, and the widest screen that gets a sheet. */
export const ASSISTANT_PAGE_MIN_WIDTH = 1024;
export const ASSISTANT_SIDE_MIN_SIZE = 320;
export const ASSISTANT_STACK_MIN_SIZE = 200;

export const DEFAULT_DOCK_PREFERENCES: AssistantDockPreferences = {
  side: 'right',
  sideSize: 400,
  stackSize: 320,
  open: false,
};

export function isBesideThePage(side: AssistantDockSide): boolean {
  return side === 'left' || side === 'right';
}

export function dockLayout(
  preferences: AssistantDockPreferences, viewport: AssistantViewport,
): AssistantDockLayout {
  const { side } = preferences;
  const beside = isBesideThePage(side);
  const minSize = beside ? ASSISTANT_SIDE_MIN_SIZE : ASSISTANT_STACK_MIN_SIZE;
  const maxSize = Math.max(minSize, Math.floor((beside ? viewport.width : viewport.height) / 2));
  const wanted = beside ? preferences.sideSize : preferences.stackSize;
  const size = Math.min(maxSize, Math.max(minSize, Math.round(wanted)));
  let mode: AssistantDockMode = 'docked';
  if (viewport.width < ASSISTANT_PAGE_MIN_WIDTH) mode = 'sheet';
  else if (beside && viewport.width - size < ASSISTANT_PAGE_MIN_WIDTH) mode = 'floating';
  return { mode, side, size, minSize, maxSize };
}

/** The preferences in `saved`, with the default for whatever isn't there or isn't right. */
export function readDockPreferences(saved: string | null): AssistantDockPreferences {
  let json: Partial<Record<keyof AssistantDockPreferences, unknown>> = {};
  try {
    const parsed: unknown = JSON.parse(saved ?? '{}');
    if (typeof parsed === 'object' && parsed !== null) json = parsed;
  } catch {
    // Not ours, or cut short: the defaults will do.
  }
  const size = (value: unknown, otherwise: number) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : otherwise;
  const sides: unknown[] = ['right', 'left', 'top', 'bottom'];
  return {
    side: sides.includes(json.side)
      ? json.side as AssistantDockSide : DEFAULT_DOCK_PREFERENCES.side,
    sideSize: size(json.sideSize, DEFAULT_DOCK_PREFERENCES.sideSize),
    stackSize: size(json.stackSize, DEFAULT_DOCK_PREFERENCES.stackSize),
    open: json.open === true,
  };
}
