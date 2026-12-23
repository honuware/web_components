import {
  AssistantDockPreferences, DEFAULT_DOCK_PREFERENCES, dockLayout, readDockPreferences,
} from './dock-layout';

describe('dockLayout', () => {
  const at = (width: number, changes: Partial<AssistantDockPreferences> = {}, height = 900) =>
    dockLayout({ ...DEFAULT_DOCK_PREFERENCES, ...changes }, { width, height });

  it('docks at 1,440, floats at 1,280 and is a sheet at 390', () => {
    expect(at(1440)).toEqual({ mode: 'docked', side: 'right', size: 400, minSize: 320, maxSize: 720 });
    expect(at(1280).mode).toBe('floating');
    expect(at(390).mode).toBe('sheet');
  });

  it('docks beside the page exactly while the page keeps 1,024', () => {
    expect(at(1424).mode).toBe('docked');
    expect(at(1423).mode).toBe('floating');
    expect(at(1440, { sideSize: 417 }).mode).toBe('floating');
  });

  it('is a sheet below 1,024 on any side', () => {
    expect(at(1023, { side: 'bottom' }).mode).toBe('sheet');
    expect(at(1024, { side: 'bottom' }).mode).toBe('docked');
    expect(at(1024, { side: 'left' }).mode).toBe('floating');
  });

  it('keeps a side panel between 320 and half the window', () => {
    expect(at(1600, { sideSize: 10 }).size).toBe(320);
    expect(at(1600, { sideSize: 5000 }).size).toBe(800);
  });

  it('keeps a top or bottom panel between 200 and half the window', () => {
    expect(at(1600, { side: 'top', stackSize: 10 }).size).toBe(200);
    expect(at(1600, { side: 'top', stackSize: 5000 }).size).toBe(450);
    // A window too low for both keeps the least.
    expect(at(1600, { side: 'bottom' }, 300)).toEqual(
      { mode: 'docked', side: 'bottom', size: 200, minSize: 200, maxSize: 200 });
  });
});

describe('readDockPreferences', () => {
  it('reads what was saved', () => {
    const saved = { side: 'left', sideSize: 500, stackSize: 250, open: true } as const;
    expect(readDockPreferences(JSON.stringify(saved))).toEqual(saved);
  });

  it('has the default for anything missing or wrong', () => {
    for (const saved of [null, '', 'not json', 'null', '4', '{"side":"middle","sideSize":"wide","stackSize":-1,"open":1}']) {
      expect(readDockPreferences(saved)).withContext(String(saved)).toEqual(DEFAULT_DOCK_PREFERENCES);
    }
  });
});
