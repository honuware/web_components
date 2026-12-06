import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ColumnDataInfo } from '@honuware/ui/access';
import { DateTimePairComponent } from './date-time-pair.component';

function column(columnName: string, label: string, type = 'BIGINT'): ColumnDataInfo {
  return {
    column_name: columnName,
    type,
    primary_key: false,
    unique: false,
    nullable: true,
    label,
    html_input_type: 'date',
  };
}

const STARTS = column('starts_at_us', 'Starts');
const ENDS = column('ends_at_us', 'Ends');

// Local wall-clock time → microseconds, as a BIGINT column holds it.
function micros(year: number, month: number, day: number, hour: number, minute = 0): string {
  return String(new Date(year, month - 1, day, hour, minute).getTime() * 1000);
}

describe('DateTimePairComponent', () => {
  let fixture: ComponentFixture<DateTimePairComponent>;
  let pair: DateTimePairComponent;
  let element: HTMLElement;
  let starts: string[];
  let ends: string[];

  function create(inputs: Partial<Record<'startValue' | 'endValue', string>> & {
    newPair?: boolean;
    startInfo?: ColumnDataInfo;
    endInfo?: ColumnDataInfo;
  } = {}) {
    fixture = TestBed.createComponent(DateTimePairComponent);
    pair = fixture.componentInstance;
    element = fixture.nativeElement;
    fixture.componentRef.setInput('startInfo', inputs.startInfo ?? STARTS);
    fixture.componentRef.setInput('endInfo', inputs.endInfo ?? ENDS);
    fixture.componentRef.setInput('startValue', inputs.startValue);
    fixture.componentRef.setInput('endValue', inputs.endValue);
    fixture.componentRef.setInput('newPair', inputs.newPair ?? false);
    starts = [];
    ends = [];
    pair.startChange.subscribe((value) => starts.push(value));
    pair.endChange.subscribe((value) => ends.push(value));
    fixture.detectChanges();
  }

  // The four boxes: start date, end date, start time, end time.
  const inputs = () => Array.from(element.querySelectorAll('input')) as HTMLInputElement[];
  // What a box shows, with the narrow space before AM/PM made plain.
  const shown = () => inputs().map((input) => input.value.replace(/\s+/g, ' '));

  function typeInto(index: number, value: string): void {
    const input = inputs()[index];
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [DateTimePairComponent] }).compileComponents();
  });

  it('puts the start date beside the end date, then the start time beside the end time', () => {
    create();
    const lines = Array.from(element.querySelectorAll('.hw-date-time-pair__line')).map((line) =>
      Array.from(line.querySelectorAll('mat-label')).map((label) => label.textContent!.trim()),
    );
    expect(lines).toEqual([
      ['Starts date', 'Ends date'],
      ['Starts time', 'Ends time'],
    ]);
  });

  it('starts a new pair at 10 AM – 11 AM, with no date, and announces nothing yet', () => {
    create({ newPair: true });
    expect(shown()).toEqual(['', '', '10:00 AM', '11:00 AM']);
    expect(starts).toEqual([]);
    expect(ends).toEqual([]);
  });

  it('leaves a pair being edited blank where its row is', () => {
    create();
    expect(shown()).toEqual(['', '', '', '']);
  });

  it('gives a blank end date the start date, and announces both sides', () => {
    create({ newPair: true });
    typeInto(0, '12/18/2026');
    expect(shown()).toEqual(['12/18/2026', '12/18/2026', '10:00 AM', '11:00 AM']);
    expect(starts).toEqual([micros(2026, 12, 18, 10)]);
    expect(ends).toEqual([micros(2026, 12, 18, 11)]);
  });

  it('moves the end time by as much as the start time moves', () => {
    create({ newPair: true });
    typeInto(0, '12/18/2026');
    // 10–11, start to 2 PM: ends at 3 PM.
    typeInto(2, '2:00 PM');
    expect(shown().slice(2)).toEqual(['2:00 PM', '3:00 PM']);
    // 10–11:30, start to 3 PM: ends at 4:30 PM.
    typeInto(2, '10:00 AM');
    typeInto(3, '11:30 AM');
    typeInto(2, '3:00 PM');
    expect(shown()).toEqual(['12/18/2026', '12/18/2026', '3:00 PM', '4:30 PM']);
    expect(ends[ends.length - 1]).toBe(micros(2026, 12, 18, 16, 30));
  });

  it('takes the end into the next day when the start moves late', () => {
    create({ newPair: true });
    typeInto(0, '12/18/2026');
    typeInto(2, '11:30 PM');
    expect(shown()).toEqual(['12/18/2026', '12/19/2026', '11:30 PM', '12:30 AM']);
    expect(ends[ends.length - 1]).toBe(micros(2026, 12, 19, 0, 30));
  });

  it('shows a row’s start and end, and keeps the end’s distance when the start date moves', () => {
    create({ startValue: micros(2026, 12, 4, 21), endValue: micros(2026, 12, 5, 2) });
    expect(shown()).toEqual(['12/4/2026', '12/5/2026', '9:00 PM', '2:00 AM']);
    typeInto(0, '12/11/2026');
    expect(shown().slice(0, 2)).toEqual(['12/11/2026', '12/12/2026']);
    expect(starts).toEqual([micros(2026, 12, 11, 21)]);
    expect(ends).toEqual([micros(2026, 12, 12, 2)]);
    // An hour later: so is the end, still the next morning.
    typeInto(2, '10:00 PM');
    expect(shown()).toEqual(['12/11/2026', '12/12/2026', '10:00 PM', '3:00 AM']);
  });

  it('moves the end date from the last whole start date while one is typed', () => {
    create({ startValue: micros(2026, 12, 18, 10), endValue: micros(2026, 12, 20, 11) });
    typeInto(0, '');
    typeInto(0, '12/22/2026');
    expect(shown().slice(0, 2)).toEqual(['12/22/2026', '12/24/2026']);
  });

  it('announces an end typed on its own', () => {
    create({ startValue: micros(2026, 12, 18, 10), endValue: micros(2026, 12, 18, 11) });
    typeInto(1, '12/19/2026');
    typeInto(3, '1:00 AM');
    expect(ends[ends.length - 1]).toBe(micros(2026, 12, 19, 1));
    expect(starts).toEqual([]);
  });

  it('announces ISO text for a column that holds it', () => {
    const at = new Date(2026, 11, 18, 10).toISOString();
    create({
      startInfo: column('start_time', 'Start', 'TIMESTAMP'),
      endInfo: column('end_time', 'End', 'TIMESTAMP'),
      startValue: at,
      endValue: new Date(2026, 11, 18, 11).toISOString(),
    });
    typeInto(2, '2:00 PM');
    expect(starts).toEqual([new Date(2026, 11, 18, 14).toISOString()]);
    expect(ends).toEqual([new Date(2026, 11, 18, 15).toISOString()]);
  });

  it('shows a value set from outside, but not its own coming back', () => {
    create({ startValue: micros(2026, 12, 18, 10), endValue: micros(2026, 12, 18, 11) });
    typeInto(2, '2:00 PM');
    // The row hands back what the pair announced: nothing changes.
    fixture.componentRef.setInput('startValue', starts[0]);
    fixture.detectChanges();
    expect(shown()).toEqual(['12/18/2026', '12/18/2026', '2:00 PM', '3:00 PM']);
    // A different value from outside is shown.
    fixture.componentRef.setInput('endValue', micros(2026, 12, 20, 9));
    fixture.detectChanges();
    expect(shown()).toEqual(['12/18/2026', '12/20/2026', '2:00 PM', '9:00 AM']);
  });

  it('can be read-only', () => {
    create({ startValue: micros(2026, 12, 18, 10), endValue: micros(2026, 12, 18, 11) });
    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();
    expect(inputs().every((input) => input.disabled)).toBeTrue();
  });
});
