import { Component, signal } from '@angular/core';
import { TestBed, fakeAsync, flush } from '@angular/core/testing';
import { of } from 'rxjs';

import { FAKE_CATALOG, FakeAdapters, FakeAssistantApi } from '../assistant-fakes';
import { ASSISTANT_API, ASSISTANT_NAVIGATION } from '../assistant-tokens';
import { AssistantService } from '../assistant.service';
import { AssistantTextComponent } from './assistant-text.component';

@Component({
  selector: 'hw-text-host',
  imports: [AssistantTextComponent],
  template: '<hw-assistant-text [text]="text()"></hw-assistant-text>',
})
class HostComponent {
  readonly text = signal('');
}

describe('AssistantTextComponent', () => {
  function render(text: string, { catalog = true } = {}) {
    localStorage.clear();
    const api = new FakeAssistantApi();
    const adapters = new FakeAdapters();
    api.routes = of(catalog ? FAKE_CATALOG : { routes: [], forms: [] });
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        { provide: ASSISTANT_API, useValue: api },
        { provide: ASSISTANT_NAVIGATION, useValue: adapters },
      ],
    });
    TestBed.inject(AssistantService).start();
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.text.set(text);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return { element, adapters, link: () => element.querySelector('a') };
  }

  it('shows the marks a reply may use', () => {
    const { element } = render('**Bold** and *italic* and `code`\n\n- one\n- two\n\n3. three');
    expect(element.querySelector('strong')?.textContent).toBe('Bold');
    expect(element.querySelector('em')?.textContent).toBe('italic');
    expect(element.querySelector('code')?.textContent).toBe('code');
    expect(element.querySelectorAll('ul li').length).toBe(2);
    expect(element.querySelector('ol')?.getAttribute('start')).toBe('3');
  });

  it('shows HTML as text', () => {
    const html = '<img src=x onerror="alert(1)"> <b>hi</b> <script>alert(2)</script>';
    const { element } = render(`${html}\n\n- **${html}**`);
    expect(element.textContent).toContain(html);
    expect(element.querySelector('img, b, script')).toBeNull();
  });

  it('links to a page of the catalog', () => {
    const { link } = render('See [the calendar](/calendar?date=2026-12-29).');
    expect(link()?.textContent).toBe('the calendar');
    expect(link()?.getAttribute('href')).toBe('/calendar?date=2026-12-29');
  });

  it('shows any other link as text', () => {
    for (const path of ['/manage', 'https://evil.example/calendar', '//evil.example', 'javascript:alert(1)']) {
      TestBed.resetTestingModule();
      const { element, link } = render(`See [this page](${path}).`);
      expect(link()).withContext(path).toBeNull();
      expect(element.textContent).withContext(path).toContain('See this page.');
    }
  });

  it('shows every link as text when this person has no such page', () => {
    expect(render('See [the calendar](/calendar).', { catalog: false }).link()).toBeNull();
  });

  it("opens a link through the app's navigation, and leaves new tabs to the browser", fakeAsync(() => {
    const { adapters, link } = render('[calendar](/calendar)');
    const click = (init: MouseEventInit) => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
      // Keeps the test's own page where it is, after the component has decided.
      let kept = false;
      const keep = (one: Event) => { kept = one.defaultPrevented; one.preventDefault(); };
      window.addEventListener('click', keep, { once: true });
      link()!.dispatchEvent(event);
      flush();
      return kept;
    };
    expect(click({ ctrlKey: true })).toBeFalse();
    expect(adapters.done).toEqual([]);
    expect(click({})).toBeTrue();
    expect(adapters.done).toEqual(['open /calendar']);
  }));
});
