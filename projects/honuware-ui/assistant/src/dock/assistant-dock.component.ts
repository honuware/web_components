import { A11yModule } from '@angular/cdk/a11y';
import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect,
  inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';

import { AssistantService } from '../assistant.service';
import { AssistantPanelComponent } from '../panel/assistant-panel.component';
import { AssistantDockService } from './assistant-dock.service';
import { AssistantDockSide, isBesideThePage } from './dock-layout';

const KEY_STEP = 16;

/**
 * The assistant's panel, where the person put it: docked beside the page,
 * floating over it, or on a phone a sheet over everything. Closed, it's the
 * button that opens it.
 */
@Component({
  selector: 'hw-assistant-dock',
  standalone: true,
  imports: [A11yModule, MatButtonModule, MatIconModule, MatMenuModule, AssistantPanelComponent],
  templateUrl: './assistant-dock.component.html',
  styleUrls: ['./assistant-dock.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'hostClass()',
    '[style.--assistant-panel-size]': 'layout().size + "px"',
    '(document:keydown.escape)': 'escape($event)',
  },
})
export class AssistantDockComponent {
  /** The studio's privacy page, once it has one. */
  readonly privacyPolicyUrl = input<string | null>(null);

  protected readonly dock = inject(AssistantDockService);
  protected readonly assistant = inject(AssistantService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  private readonly panel = viewChild(AssistantPanelComponent);
  private readonly section = viewChild<ElementRef<HTMLElement>>('section');
  private readonly launcher = viewChild('launcher', { read: ElementRef<HTMLElement> });

  protected readonly layout = this.dock.layout;
  private readonly mode = computed(() => this.layout().mode);
  protected readonly isSheet = computed(() => this.mode() === 'sheet');
  protected readonly isBeside = computed(() => isBesideThePage(this.layout().side));
  protected readonly hostClass = computed(() => {
    const { mode, side } = this.layout();
    return this.dock.isOpen()
      ? `assistant-dock--open assistant-dock--${mode} assistant-dock--${side}` : '';
  });
  protected readonly canStartAgain = computed(
    () => this.assistant.phase() === 'ready' && !this.assistant.working());

  /** Pressing Dock says why it can't, when it can't. */
  protected readonly explaining = signal(false);

  protected readonly sideChoices: { side: AssistantDockSide; label: string }[] = [
    { side: 'right', label: 'Right' },
    { side: 'left', label: 'Left' },
    { side: 'top', label: 'Top' },
    { side: 'bottom', label: 'Bottom' },
  ];

  /** The splitter being dragged. One that goes meanwhile never hears the release, and the next one is new. */
  private dragged: EventTarget | null = null;

  constructor() {
    effect(() => {
      // Not when it's open because it was before a reload: the page has the focus then.
      if (this.dock.timesOpened() === 0) return;
      this.afterRender(() => this.panel()?.focus());
    });
    let wasOpen = false;
    effect(() => {
      const isOpen = this.dock.isOpen();
      if (wasOpen && !isOpen) {
        this.afterRender(() => {
          // Unless what the assistant did on the page has taken it.
          const focused = document.activeElement;
          if (!focused || focused === document.body) {
            this.launcher()?.nativeElement.focus({ preventScroll: true });
          }
        });
      }
      wasOpen = isOpen;
    });
    effect(() => {
      const mode = this.mode();
      if (!untracked(this.dock.isOpen)) return;
      const wasInside = this.host.nativeElement.contains(document.activeElement);
      this.afterRender(() => {
        const focused = document.activeElement;
        if (this.host.nativeElement.contains(focused)) return;
        // The control the keyboard was on may have gone with the old mode (Dock, the splitter).
        const lost = wasInside && (!focused || focused === document.body);
        // A sheet covers the page, and the keyboard with it. A dialog lies over the sheet.
        const covered = mode === 'sheet' && !isInDialog(focused);
        // Not the input, which would open a tablet's keyboard when it's turned.
        if (lost || covered) this.section()?.nativeElement.focus({ preventScroll: true });
      });
    });
  }

  protected escape(event: Event): void {
    if (!this.dock.isOpen() || event.defaultPrevented || (event as KeyboardEvent).isComposing) return;
    // Beside a page, Esc is the page's unless the keyboard is in here.
    const inside = event.target instanceof Node && this.host.nativeElement.contains(event.target);
    // A dialog over the sheet has its own Esc, also when it does nothing with it.
    if (inside || (this.isSheet() && !isInDialog(event.target))) this.dock.close();
  }

  protected moveTo(side: AssistantDockSide): void {
    this.explaining.set(false);
    this.dock.moveTo(side);
  }

  protected dockBeside(): void {
    this.explaining.set(!this.dock.dock() && !this.explaining());
  }

  protected startAgain(): void {
    if (!this.canStartAgain()) return;
    this.assistant.newConversation();
    this.panel()?.focus();
  }

  // ---- The splitter ----

  protected startDrag(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();  // no selecting text on the way
    const splitter = event.target as HTMLElement;
    splitter.setPointerCapture(event.pointerId);
    splitter.focus({ preventScroll: true });
    this.dragged = splitter;
  }

  protected drag(event: PointerEvent): void {
    if (!this.dragged || event.currentTarget !== this.dragged) return;
    const { left, right, top, bottom } = this.host.nativeElement.getBoundingClientRect();
    const size = {
      right: right - event.clientX,
      left: event.clientX - left,
      top: event.clientY - top,
      bottom: bottom - event.clientY,
    }[this.layout().side];
    this.dock.resize(size, { keep: false });
  }

  protected endDrag(): void {
    if (!this.dragged) return;
    this.dragged = null;
    this.dock.resize(this.layout().size);
  }

  /** The arrow keys move the splitter the way they point. */
  protected resizeByKey(event: KeyboardEvent): void {
    const { side, size, minSize, maxSize } = this.layout();
    const grows = { right: 'ArrowLeft', left: 'ArrowRight', top: 'ArrowDown', bottom: 'ArrowUp' }[side];
    const shrinks = { right: 'ArrowRight', left: 'ArrowLeft', top: 'ArrowUp', bottom: 'ArrowDown' }[side];
    let wanted: number;
    if (event.key === grows) wanted = size + KEY_STEP;
    else if (event.key === shrinks) wanted = size - KEY_STEP;
    else if (event.key === 'Home') wanted = minSize;
    else if (event.key === 'End') wanted = maxSize;
    else return;
    event.preventDefault();
    this.dock.resize(wanted);
  }

  private afterRender(then: () => void): void {
    untracked(() => afterNextRender(then, { injector: this.injector }));
  }
}

function isInDialog(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('dialog, [role=dialog], [role=alertdialog]') !== null;
}
