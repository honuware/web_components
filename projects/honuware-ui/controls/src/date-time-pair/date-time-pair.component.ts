import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { ColumnDataInfo } from '@honuware/ui/access';
import {
  clockTextToDate,
  composeLocalDateTime,
  DateTimePairParts,
  dateToMicros,
  dayTextToDate,
  DEFAULT_PAIR_END_TIME,
  DEFAULT_PAIR_START_TIME,
  endAfterStartTimeMove,
  endDateForStartDate,
  isDayText,
  isMicrosecondTimestamp,
  localClockText,
  localDayText,
  microsToDate,
  splitLocalDateTime,
} from '@honuware/ui/foundation';
import { SimpleDateComponent } from '../simple-date/simple-date.component';

type Side = 'start' | 'end';

// The four pickers' starting values, as hw-simple-date takes them.
interface PickerStarts {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
}

/**
 * A start and an end, entered together (`hw-date-time-pair`): the start date
 * beside the end date, then the start time beside the end time. The end
 * follows the start as it's picked (the rules are in foundation's
 * date-time-pair): a blank end date takes the start date, a set one moves as
 * many days as the start date does, and the end time moves by as much as the
 * start time does. A new pair (`newPair`) starts at 10:00 AM – 11:00 AM with
 * no date.
 *
 * The values in and out are what the columns hold: microseconds for a BIGINT
 * column (or one that held microseconds), an ISO string otherwise. A side is
 * announced only once both its date and time are whole.
 */
@Component({
  selector: 'hw-date-time-pair',
  standalone: true,
  imports: [SimpleDateComponent],
  templateUrl: './date-time-pair.component.html',
  styleUrls: ['./date-time-pair.component.scss'],
  // The pickers' Material fields are inside hw-simple-date, out of reach of
  // emulated styles; every rule is under .hw-date-time-pair.
  encapsulation: ViewEncapsulation.None,
})
export class DateTimePairComponent implements OnChanges {
  @Input() startInfo?: ColumnDataInfo;
  @Input() endInfo?: ColumnDataInfo;
  @Input() startValue?: string;
  @Input() endValue?: string;
  @Input() readOnly = false;
  /** A new row: a side with no value starts at 10:00 AM (start) or 11:00 AM (end). */
  @Input() newPair = false;
  @Input() timeIncrementMinutes = 20;

  @Output() startChange = new EventEmitter<string>();
  @Output() endChange = new EventEmitter<string>();

  @ViewChild('startDatePicker') startDatePicker?: SimpleDateComponent;
  @ViewChild('endDatePicker') endDatePicker?: SimpleDateComponent;
  @ViewChild('startTimePicker') startTimePicker?: SimpleDateComponent;
  @ViewChild('endTimePicker') endTimePicker?: SimpleDateComponent;

  parts: DateTimePairParts = { startDate: '', startTime: '', endDate: '', endTime: '' };
  pickerStarts: PickerStarts = { startDate: '', startTime: '', endDate: '', endTime: '' };

  // The last whole start date and time, which the end moves from. Typing can
  // blank the start for a moment; the move waits for a whole one.
  private lastStartDate = '';
  private lastStartTime = '';
  // What was last announced, so the value coming back in isn't read again.
  private announced: Record<Side, string | undefined> = { start: undefined, end: undefined };
  private holdsMicros: Record<Side, boolean> = { start: false, end: false };
  private loaded = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.loaded) {
      this.loaded = true;
      this.load('start', this.startValue ?? this.startInfo?.default_value ?? '');
      this.load('end', this.endValue ?? this.endInfo?.default_value ?? '');
      if (this.newPair && !this.parts.startDate && !this.parts.startTime) {
        this.parts.startTime = DEFAULT_PAIR_START_TIME;
      }
      if (this.newPair && !this.parts.endDate && !this.parts.endTime) {
        this.parts.endTime = DEFAULT_PAIR_END_TIME;
      }
      this.lastStartDate = this.parts.startDate;
      this.lastStartTime = this.parts.startTime;
      this.pickerStarts = this.startsFromParts();
      return;
    }
    // A value set from outside (not one this pair announced) is shown.
    let moved = false;
    if (changes['startValue'] && this.startValue !== this.announced.start) {
      this.load('start', this.startValue ?? '');
      this.lastStartDate = this.parts.startDate;
      this.lastStartTime = this.parts.startTime;
      moved = true;
    }
    if (changes['endValue'] && this.endValue !== this.announced.end) {
      this.load('end', this.endValue ?? '');
      moved = true;
    }
    if (moved) {
      this.pickerStarts = this.startsFromParts();
    }
  }

  /** The start date, picked or typed: the end date follows it. */
  startDatePicked(): void {
    this.parts.startDate = localDayText(this.startDatePicker?.dateControl.value);
    const endDate = endDateForStartDate(this.parts.startDate, this.parts.endDate, this.lastStartDate);
    if (isDayText(this.parts.startDate)) {
      this.lastStartDate = this.parts.startDate;
    }
    if (endDate !== null) {
      this.parts.endDate = endDate;
      this.show(this.endDatePicker, dayTextToDate(endDate));
    }
    this.announce('start');
    this.announce('end');
  }

  /** The start time, picked or typed: the end moves by as much. */
  startTimePicked(): void {
    this.parts.startTime = localClockText(this.startTimePicker?.dateControl.value);
    if (!this.parts.startTime) {
      return;
    }
    const end = endAfterStartTimeMove(this.parts, this.lastStartTime);
    this.lastStartTime = this.parts.startTime;
    if (end) {
      this.parts.endDate = end.endDate;
      this.parts.endTime = end.endTime;
      this.show(this.endDatePicker, dayTextToDate(end.endDate));
      this.show(this.endTimePicker, clockTextToDate(end.endTime));
    }
    this.announce('start');
    this.announce('end');
  }

  endDatePicked(): void {
    this.parts.endDate = localDayText(this.endDatePicker?.dateControl.value);
    this.announce('end');
  }

  endTimePicked(): void {
    this.parts.endTime = localClockText(this.endTimePicker?.dateControl.value);
    this.announce('end');
  }

  private load(side: Side, value: string): void {
    this.holdsMicros[side] = isMicrosecondTimestamp(value)
      || (!value && this.infoFor(side)?.type?.toUpperCase() === 'BIGINT');
    const { date, time } = splitLocalDateTime(this.parse(value));
    if (side === 'start') {
      this.parts.startDate = date;
      this.parts.startTime = time;
    } else {
      this.parts.endDate = date;
      this.parts.endTime = time;
    }
    this.announced[side] = value || undefined;
  }

  private parse(value: string): Date | null {
    if (!value) {
      return null;
    }
    const date = isMicrosecondTimestamp(value) ? microsToDate(value) : new Date(value);
    return isNaN(date.getTime()) ? null : date;
  }

  private infoFor(side: Side): ColumnDataInfo | undefined {
    return side === 'start' ? this.startInfo : this.endInfo;
  }

  private startsFromParts(): PickerStarts {
    const iso = (date: Date | null) => (date ? date.toISOString() : '');
    return {
      startDate: iso(dayTextToDate(this.parts.startDate)),
      startTime: iso(clockTextToDate(this.parts.startTime)),
      endDate: iso(dayTextToDate(this.parts.endDate)),
      endTime: iso(clockTextToDate(this.parts.endTime)),
    };
  }

  // Puts a worked-out value in a picker's box; the picker announces nothing.
  private show(picker: SimpleDateComponent | undefined, value: Date | null): void {
    picker?.dateControl.setValue(value, { emitEvent: false });
  }

  // A side's value, once its date and time are both whole.
  private announce(side: Side): void {
    const at = side === 'start'
      ? composeLocalDateTime(this.parts.startDate, this.parts.startTime)
      : composeLocalDateTime(this.parts.endDate, this.parts.endTime);
    if (!at) {
      return;
    }
    const value = this.holdsMicros[side] ? dateToMicros(at) : at.toISOString();
    if (value === this.announced[side]) {
      return;
    }
    this.announced[side] = value;
    (side === 'start' ? this.startChange : this.endChange).emit(value);
  }
}
