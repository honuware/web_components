import { Component, ElementRef, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';

import { CSS_COLOR_GROUPS, resolveCssColor } from './css-color-names';

/**
 * A color, three ways: the system's color wheel, the named CSS colors, and a
 * box for the hex. However it's chosen, a finished value is `#rrggbb`, the only
 * form the server takes.
 *
 * `value` may be empty, for "not set". `placeholder` is what's used then, so it
 * can be shown without being chosen.
 */
@Component({
  selector: 'hw-color-picker',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule],
  templateUrl: './color-picker.component.html',
  styleUrls: ['./color-picker.component.scss'],
})
export class ColorPickerComponent {
  @Input() value = '';
  @Input() placeholder = '';
  @Input() ariaLabel = 'Color';
  @Input() disabled = false;

  @Output() valueChange = new EventEmitter<string>();

  @ViewChild('names') private names?: ElementRef<HTMLElement>;

  readonly groups = CSS_COLOR_GROUPS;

  /** What the wheel shows. It has to show something, so black when there's nothing. */
  get effective(): string {
    return resolveCssColor(this.value) || resolveCssColor(this.placeholder) || '#000000';
  }

  hexFor(name: string): string {
    return resolveCssColor(name);
  }

  pick(color: string): void {
    this.set(resolveCssColor(color));
  }

  /** Kept as typed: tidying half a hex would move the text under the cursor. */
  type(text: string): void {
    this.set(text.trim());
  }

  /** Done typing: a name, or a short hex, becomes the full hex. */
  finishTyping(): void {
    const hex = resolveCssColor(this.value);
    if (hex && hex !== this.value.toLowerCase()) this.set(hex);
  }

  // A menu's own keyboard handling is for menu items, and these aren't. Put the
  // keyboard on the first color, and Tab goes on from there.
  focusNames(): void {
    setTimeout(() => this.names?.nativeElement.querySelector('button')?.focus());
  }

  private set(value: string): void {
    this.value = value;
    this.valueChange.emit(value);
  }
}
