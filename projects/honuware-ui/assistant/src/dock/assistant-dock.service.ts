import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

import { readStored, store } from '../browser-storage';
import {
  ASSISTANT_PAGE_MIN_WIDTH,
  ASSISTANT_SIDE_MIN_SIZE,
  AssistantDockPreferences,
  AssistantDockSide,
  AssistantViewport,
  dockLayout,
  isBesideThePage,
  readDockPreferences,
} from './dock-layout';

/**
 * Where the side, the sizes and whether the panel is open are kept. An app that
 * loads the panel's code on first open can read `open` from here to know whether
 * to load it with the page.
 */
export const ASSISTANT_DOCK_STORAGE_KEY = 'hw.assistant.dock';

/** Where the panel is, how big it is, and whether it's open. */
@Injectable({ providedIn: 'root' })
export class AssistantDockService {
  private readonly preferences = signal<AssistantDockPreferences>(
    readDockPreferences(readStored(ASSISTANT_DOCK_STORAGE_KEY)));
  private readonly viewport = signal<AssistantViewport>(windowSize());

  readonly layout = computed(() => dockLayout(this.preferences(), this.viewport()));

  private readonly opened = signal(false);
  readonly isOpen = this.opened.asReadonly();

  private readonly steppedAside = signal(false);
  /** The sheet closed to show the page: the launcher then reads "Back to chat". */
  readonly isSteppedAside = this.steppedAside.asReadonly();

  private readonly openings = signal(0);
  /** Goes up each time someone opens the panel, which is when focus moves into it. */
  readonly timesOpened = this.openings.asReadonly();

  constructor() {
    // A reload never puts a sheet over the page the person came for.
    this.opened.set(this.preferences().open && this.layout().mode !== 'sheet');
    const resized = () => this.setViewport(windowSize());
    window.addEventListener('resize', resized);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('resize', resized));
  }

  open(): void {
    this.steppedAside.set(false);
    this.opened.set(true);
    this.openings.update((count) => count + 1);
    this.change({ open: true });
  }

  close(): void {
    this.steppedAside.set(false);
    this.opened.set(false);
    this.change({ open: false });
  }

  /** Before the assistant acts on the page: a sheet covers it, so it closes. */
  stepAside(): void {
    if (!this.isOpen() || this.layout().mode !== 'sheet') return;
    this.close();
    this.steppedAside.set(true);
  }

  moveTo(side: AssistantDockSide): void {
    this.change({ side });
  }

  /** `keep: false` while a drag is still going: the size is saved when it ends. */
  resize(size: number, { keep = true } = {}): void {
    const { side, minSize, maxSize } = this.layout();
    const fitted = Math.min(maxSize, Math.max(minSize, Math.round(size)));
    this.change(isBesideThePage(side) ? { sideSize: fitted } : { stackSize: fitted }, keep);
  }

  /** Narrows a floating panel until it docks. False when the window is too narrow for both. */
  dock(): boolean {
    if (this.layout().mode !== 'floating') return this.layout().mode === 'docked';
    const room = this.viewport().width - ASSISTANT_PAGE_MIN_WIDTH;
    if (room < ASSISTANT_SIDE_MIN_SIZE) return false;
    this.resize(room);
    return true;
  }

  /** Follows the window by itself. */
  setViewport(viewport: AssistantViewport): void {
    this.viewport.set(viewport);
  }

  private change(changes: Partial<AssistantDockPreferences>, keep = true): void {
    this.preferences.update((preferences) => ({ ...preferences, ...changes }));
    if (keep) store(ASSISTANT_DOCK_STORAGE_KEY, JSON.stringify(this.preferences()));
  }
}

function windowSize(): AssistantViewport {
  return { width: window.innerWidth, height: window.innerHeight };
}
