import { Component, EventEmitter, Input, Output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';

import { LoadProblem } from '../theme-errors';

/** What an editor shows in place of itself when it couldn't load. Not exported from the library. */
@Component({
  selector: 'hw-theming-load-problem',
  standalone: true,
  imports: [MatButtonModule],
  templateUrl: './load-problem.component.html',
  styleUrls: ['./load-problem.component.scss'],
})
export class LoadProblemComponent {
  @Input({ required: true }) problem!: LoadProblem;
  /** What couldn't be loaded: "The site's look", "The fonts". */
  @Input({ required: true }) what!: string;
  @Output() retry = new EventEmitter<void>();
}
