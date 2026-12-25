import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VideoTranscriptLine } from '@honuware/ui/access';
import { FakeVideoElement } from '@honuware/ui/testing';

import { Html5PlayerAdapter } from '../player/html5-player-adapter';
import { VideoPlayerAdapter } from '../player/video-player-adapter';
import { HwTranscriptPanelComponent, TranscriptPlayer } from './transcript-panel.component';

const said = (start: number, text: string): VideoTranscriptLine => ({ start_ms: start * 1000, end_ms: start * 1000 + 3000, text });
const LINES = [
  said(5, 'Today is all about the hollow body.'),
  said(9, "It's what holds a handstand together."),
  said(65, 'Squeeze, and keep that body hollow.'),
  said(3723, 'See you next time.'),
];
/** Ten seconds apart, and far more than fit. */
const MANY = Array.from({ length: 100 }, (_, index) => said(index * 10, `Line ${index}, with something said in it.`));

describe('TranscriptPanelComponent', () => {
  let video: FakeVideoElement;
  let adapter: ReturnType<typeof signal<VideoPlayerAdapter | null>>;
  let played: number[];
  let fixture: ComponentFixture<HwTranscriptPanelComponent>;
  let page: HTMLElement;

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 0, 1));
  });

  afterEach(() => {
    fixture.destroy();
    jasmine.clock().uninstall();
  });

  function show(lines: VideoTranscriptLine[], { ready = true, language = 'en', width = 400 } = {}): void {
    video = new FakeVideoElement();
    adapter = signal<VideoPlayerAdapter | null>(new Html5PlayerAdapter(video.element));
    played = [];
    const player: TranscriptPlayer = {
      adapter,
      playFrom: (seconds) => {
        played.push(seconds);
        adapter()!.seek(seconds);
        adapter()!.play();
      },
    };
    fixture = TestBed.createComponent(HwTranscriptPanelComponent);
    page = fixture.nativeElement;
    page.style.width = `${width}px`;
    // The list scrolls only once it is laid out.
    document.body.appendChild(page);
    fixture.componentRef.setInput('lines', lines);
    fixture.componentRef.setInput('language', language);
    fixture.componentRef.setInput('player', player);
    if (ready) {
      video.load(5000);
    }
    // As in an app, where the list is rendered before anything scrolls it.
    fixture.autoDetectChanges();
  }

  const lines = () => Array.from(page.querySelectorAll<HTMLButtonElement>('.transcript__line'));
  const words = (line: Element) => line.textContent!.replace(/\s+/g, ' ').trim();
  const current = () => lines().filter((line) => line.getAttribute('aria-current') === 'true').map(words);
  const scroller = () => page.querySelector<HTMLElement>('.transcript__scroller')!;
  const back = () => page.querySelector<HTMLButtonElement>('.transcript__back');
  const count = () => page.querySelector('.transcript__count')!;
  function playTo(seconds: number): void {
    video.playTo(seconds);
    fixture.detectChanges();
  }
  function click(target: HTMLElement): void {
    target.click();
    fixture.detectChanges();
  }
  /** Playing answers a moment later, and Angular renders nothing in between. */
  async function clickToPlay(line: HTMLElement): Promise<void> {
    line.click();
    await new Promise<void>((done) => queueMicrotask(done));
    fixture.detectChanges();
  }
  function search(text: string): void {
    const box = page.querySelector<HTMLInputElement>('input[type=search]')!;
    box.value = text;
    box.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }
  function press(key: string, options: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options });
    document.activeElement!.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }
  /** The viewer scrolls the list. The browser says so a frame later, so it is said here. */
  function scrollTo(top: number): void {
    scroller().scrollTop = top;
    scroller().dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
  }
  function isInView(line: HTMLElement): boolean {
    const [box, list] = [line.getBoundingClientRect(), scroller().getBoundingClientRect()];
    return box.top >= list.top && box.bottom <= list.bottom;
  }

  it('lists what is said with its times, in its own language', () => {
    show(LINES, { language: 'pt-BR' });
    expect(lines().map(words)).toEqual([
      '0:05 Today is all about the hollow body.', "0:09 It's what holds a handstand together.",
      '1:05 Squeeze, and keep that body hollow.', '1:02:03 See you next time.',
    ]);
    expect(page.querySelector('ol')!.getAttribute('lang')).toBe('pt-BR');
    expect(page.querySelector('section')!.getAttribute('aria-label')).toBe('Transcript');
    expect(page.querySelector('h2')!.textContent).toBe('Transcript');
    expect(back()).toBeNull();
  });

  it('marks the line being said as the video plays', () => {
    show(LINES);
    expect(current()).toEqual([]);
    playTo(5);
    expect(current()).toEqual([words(lines()[0])]);
    playTo(30);
    expect(current()).toEqual([words(lines()[1])]);
    playTo(4000);
    expect(current()).toEqual([words(lines()[3])]);
    playTo(1);
    expect(current()).toEqual([]);
  });

  it('starts at the place where the video opens', () => {
    show(LINES, { ready: false });
    adapter()!.openAt(70);
    fixture.detectChanges();
    expect(current()).toEqual([words(lines()[2])]);
  });

  it('takes a line from the second it starts in, as an address that opens the video there has it', () => {
    show([said(1, 'One.'), said(5.9, 'Two.')], { ready: false });
    adapter()!.openAt(5);
    fixture.detectChanges();
    expect(current()).toEqual(['0:05 Two.']);
  });

  it('marks a line only from when it is said, as the video plays', () => {
    show([said(5.2, 'One.'), said(9.9, 'Two.')]);
    adapter()!.play();
    for (const [seconds, line] of [[5.1, []], [5.2, ['0:05 One.']], [9, ['0:05 One.']], [9.89, ['0:05 One.']], [9.9, ['0:09 Two.']]] as const) {
      playTo(seconds);
      expect(current()).withContext(`${seconds}`).toEqual([...line]);
    }
  });

  it('marks each of two lines that start in the same second, played or clicked', () => {
    show([said(65.1, 'One.'), said(65.8, 'Two.')]);
    adapter()!.play();
    playTo(65.1);
    expect(current()).toEqual(['1:05 One.']);
    playTo(65.8);
    expect(current()).toEqual(['1:05 Two.']);
    click(lines()[0]);
    jasmine.clock().tick(600);
    playTo(65.7);
    expect(current()).toEqual(['1:05 One.']);
    playTo(65.8);
    expect(current()).toEqual(['1:05 Two.']);
  });

  it('stays at the line that an address opened the video at, until another is said', () => {
    show([said(1, 'One.'), said(5.4, 'Two.'), said(5.9, 'Three.')], { ready: false });
    adapter()!.openAt(5);
    video.load(5000);
    fixture.detectChanges();
    expect(current()).toEqual(['0:05 Two.']);
    adapter()!.play();
    playTo(5.2);
    expect(current()).toEqual(['0:05 Two.']);
    playTo(5.6);
    expect(current()).toEqual(['0:05 Two.']);
    playTo(5.9);
    expect(current()).toEqual(['0:05 Three.']);
    // Played back to there, it is as any other line.
    playTo(5.2);
    expect(current()).toEqual(['0:01 One.']);
  });

  it('plays from a line when it is clicked', () => {
    show(LINES);
    click(lines()[2]);
    expect(played).toEqual([65]);
    expect(adapter()!.state).toBe('playing');
    expect(current()).toEqual([words(lines()[2])]);
  });

  it('keeps the line that was chosen while the player lands a little before it, and no longer', () => {
    show(LINES);
    playTo(30);
    click(lines()[2]);
    // Still where it was, for a moment.
    playTo(30);
    expect(current()).toEqual([words(lines()[2])]);
    jasmine.clock().tick(600);
    playTo(64.4);
    expect(current()).toEqual([words(lines()[2])]);
    playTo(65.5);
    playTo(64.4);
    expect(current()).toEqual([words(lines()[1])]);
  });

  it('can be read, and moves nothing, while there is no video to play', () => {
    show(LINES, { ready: false });
    expect(lines().every((line) => line.getAttribute('aria-disabled') === 'true' && !line.disabled)).toBeTrue();
    click(lines()[2]);
    expect(played).toEqual([]);
    video.load(5000);
    fixture.detectChanges();
    expect(lines().some((line) => line.hasAttribute('aria-disabled'))).toBeFalse();
    adapter.set(null);
    fixture.detectChanges();
    expect(lines().length).toBe(4);
    expect(current()).toEqual([]);
    click(lines()[0]);
    expect(played).toEqual([]);
  });

  it('follows the video, scrolling its list and never the page', () => {
    show(MANY);
    page.style.marginTop = '3000px';
    window.scrollTo(0, 0);
    playTo(505);
    expect(isInView(lines()[50])).toBeTrue();
    expect(isInView(lines()[0])).toBeFalse();
    // The browser tells of the scrolling that the panel did, too.
    scroller().dispatchEvent(new Event('scroll'));
    playTo(805);
    expect(isInView(lines()[80])).toBeTrue();
    expect(back()).toBeNull();
    expect(window.scrollY).toBe(0);
  });

  it('stops following when somebody scrolls, and goes back when asked', () => {
    show(MANY);
    playTo(505);
    scrollTo(0);
    playTo(605);
    expect(scroller().scrollTop).toBe(0);
    expect(current()).toEqual([words(lines()[60])]);
    expect(back()!.textContent).toBe('Follow the video');

    click(back()!);
    expect(isInView(lines()[60])).toBeTrue();
    expect(back()).toBeNull();
    // The button is gone, and the focus has somewhere to be.
    expect(document.activeElement).toBe(lines()[60]);
    playTo(705);
    expect(isInView(lines()[70])).toBeTrue();
  });

  it('goes back to the first line before anything has been said', () => {
    show(MANY.slice(1));
    scrollTo(500);
    click(back()!);
    expect(scroller().scrollTop).toBe(0);
    expect(document.activeElement).toBe(lines()[0]);
  });

  it('follows again from a line that is clicked', async () => {
    show(MANY);
    scrollTo(1500);
    expect(back()).not.toBeNull();
    await clickToPlay(lines()[40]);
    expect(back()).toBeNull();
    expect(isInView(lines()[40])).toBeTrue();
    jasmine.clock().tick(600);
    playTo(905);
    expect(isInView(lines()[90])).toBeTrue();
  });

  it('keeps the line in view when the list changes size', async () => {
    jasmine.clock().uninstall();
    show(MANY, { width: 900 });
    playTo(505);
    page.style.width = '200px';
    await new Promise((done) => setTimeout(done, 100));
    fixture.detectChanges();
    expect(isInView(lines()[50])).toBeTrue();
    expect(back()).toBeNull();
  });

  it('is one stop for Tab, at the line being said, with the arrow keys from there', () => {
    show(MANY);
    playTo(505);
    const stops = () => lines().filter((line) => line.tabIndex === 0).map((line) => lines().indexOf(line));
    expect(stops()).toEqual([50]);
    const hint = page.querySelector(`#${lines()[50].getAttribute('aria-describedby')}`)!;
    expect(hint.textContent).toBe('The up and down arrow keys go from line to line.');

    lines()[50].focus();
    expect(press('ArrowDown').defaultPrevented).toBeTrue();
    expect(document.activeElement).toBe(lines()[51]);
    expect(stops()).toEqual([51]);
    expect(isInView(lines()[51])).toBeTrue();
    // Said once: not again at every line.
    expect(page.querySelector('[aria-describedby]')).toBeNull();
    // It no longer moves away from under them.
    expect(back()).not.toBeNull();
    playTo(905);
    expect(isInView(lines()[51])).toBeTrue();

    press('ArrowUp');
    press('ArrowUp');
    expect(document.activeElement).toBe(lines()[49]);
    press('Home');
    expect(document.activeElement).toBe(lines()[0]);
    press('ArrowUp');
    expect(document.activeElement).toBe(lines()[0]);
    press('End');
    expect(document.activeElement).toBe(lines()[99]);
    expect(press('ArrowDown', { ctrlKey: true }).defaultPrevented).toBeFalse();
    expect(press('a').defaultPrevented).toBeFalse();
  });

  it('leaves the lines that have the words of a search, with the words marked', () => {
    show(LINES);
    search('hollow bodies');
    expect(lines().map(words)).toEqual(['0:05 Today is all about the hollow body.', '1:05 Squeeze, and keep that body hollow.']);
    expect(Array.from(page.querySelectorAll('mark'), (mark) => mark.textContent)).toEqual(['hollow', 'body', 'body', 'hollow']);
    expect(count().textContent).toBe('2 lines found.');
    expect(count().getAttribute('aria-live')).toBe('polite');
    search('handstand');
    expect(count().textContent).toBe('1 line found.');
    search('elbow');
    expect(lines()).toEqual([]);
    expect(count().textContent).toBe('No lines found.');
    for (const none of ['', ' ', '?']) {
      search(none);
      expect(lines().length).withContext(none).toBe(4);
      expect(count().textContent).withContext(none).toBe('');
      expect(page.querySelector('mark')).withContext(none).toBeNull();
    }
  });

  it('plays from a line that a search found, and is back with the video once the search is cleared', async () => {
    show(MANY);
    playTo(305);
    search('line');
    expect(scroller().scrollTop).toBe(0);
    // The list of what was found stays where it is while the video goes on.
    playTo(505);
    expect(scroller().scrollTop).toBe(0);
    scrollTo(800);
    expect(back()).toBeNull();
    search('70');
    expect(lines().map(words)).toEqual(['11:40 Line 70, with something said in it.']);
    await clickToPlay(lines()[0]);
    expect(played).toEqual([700]);
    expect(count().textContent).toBe('1 line found.');
    search('');
    expect(isInView(lines()[70])).toBeTrue();
    expect(back()).toBeNull();
  });

  for (const width of [280, 320, 768, 2560]) {
    it(`fits ${width} px, whatever is said`, () => {
      show([...MANY, said(4000, 'x'.repeat(300))], { width });
      search('x');
      search('');
      scrollTo(100);
      expect(page.scrollWidth).toBeLessThanOrEqual(width);
      expect(scroller().scrollWidth).toBeLessThanOrEqual(scroller().clientWidth);
      expect(page.querySelector('section')!.scrollHeight).toBeLessThanOrEqual(page.offsetHeight);
      expect(Math.min(...lines().map((line) => line.offsetHeight))).toBeGreaterThanOrEqual(44);
      expect(scroller().clientHeight).toBeGreaterThanOrEqual(44);
    });
  }
});
