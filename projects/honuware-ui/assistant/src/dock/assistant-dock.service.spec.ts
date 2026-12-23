import { TestBed } from '@angular/core/testing';

import { ASSISTANT_DOCK_STORAGE_KEY, AssistantDockService } from './assistant-dock.service';

describe('AssistantDockService', () => {
  const saved = () => JSON.parse(localStorage.getItem(ASSISTANT_DOCK_STORAGE_KEY) ?? 'null');

  /** As on a page load in a window this wide. */
  function load(width: number, height = 900): AssistantDockService {
    TestBed.resetTestingModule();
    spyOnProperty(window, 'innerWidth').and.returnValue(width);
    spyOnProperty(window, 'innerHeight').and.returnValue(height);
    return TestBed.inject(AssistantDockService);
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('starts closed, on the right', () => {
    const dock = load(1440);
    expect(dock.isOpen()).toBeFalse();
    expect(dock.layout().side).toBe('right');
  });

  it('saves the side, the size and whether it is open', () => {
    const dock = load(1440);
    dock.open();
    dock.moveTo('left');
    dock.resize(380);
    dock.moveTo('bottom');
    dock.resize(250);
    expect(saved()).toEqual({ side: 'bottom', sideSize: 380, stackSize: 250, open: true });
    dock.close();
    expect(saved().open).toBeFalse();
  });

  it('restores them, without taking the focus', () => {
    localStorage.setItem(ASSISTANT_DOCK_STORAGE_KEY,
      '{"side":"left","sideSize":350,"stackSize":300,"open":true}');
    const dock = load(1440);
    expect(dock.isOpen()).toBeTrue();
    expect(dock.layout()).toEqual(jasmine.objectContaining({ side: 'left', size: 350, mode: 'docked' }));
    expect(dock.timesOpened()).toBe(0);
  });

  it('never restores a sheet over the page', () => {
    localStorage.setItem(ASSISTANT_DOCK_STORAGE_KEY, '{"open":true}');
    expect(load(390).isOpen()).toBeFalse();
  });

  it('keeps the size within its limits, and saves a drag only when it ends', () => {
    const dock = load(1440);
    dock.resize(5000, { keep: false });
    expect(dock.layout().size).toBe(720);
    expect(saved()).toBeNull();
    dock.resize(1);
    expect(dock.layout().size).toBe(320);
    expect(saved().sideSize).toBe(320);
  });

  it('follows the window', () => {
    const dock = load(1440);
    expect(dock.layout().mode).toBe('docked');
    (Object.getOwnPropertyDescriptor(window, 'innerWidth')!.get as jasmine.Spy).and.returnValue(800);
    window.dispatchEvent(new Event('resize'));
    expect(dock.layout().mode).toBe('sheet');
  });

  it('narrows a floating panel to dock it, where there is room', () => {
    const roomy = load(1400);
    expect(roomy.layout().mode).toBe('floating');
    expect(roomy.dock()).toBeTrue();
    expect(roomy.layout()).toEqual(jasmine.objectContaining({ mode: 'docked', size: 376 }));
    roomy.setViewport({ width: 1280, height: 900 });
    expect(roomy.dock()).toBeFalse();
    expect(roomy.layout().mode).toBe('floating');
  });

  it('steps aside only as a sheet, and says so until it is opened again', () => {
    const dock = load(1440);
    dock.open();
    dock.stepAside();
    expect(dock.isOpen()).toBeTrue();
    dock.setViewport({ width: 390, height: 800 });
    dock.stepAside();
    expect(dock.isOpen()).toBeFalse();
    expect(dock.isSteppedAside()).toBeTrue();
    dock.open();
    expect(dock.isSteppedAside()).toBeFalse();
    dock.close();
    dock.stepAside();
    expect(dock.isSteppedAside()).toBeFalse();
  });
});
