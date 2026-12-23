import type { LiveSignalInput } from '@honuware/ui/access';
import { FakePeerLinks } from './fake-peer-links';
import { fakeAudioTrack } from './fake-live-media';

describe('FakePeerLink', () => {
  it('records what it is told, says what a real one says, and connects nothing', () => {
    const sent: LiveSignalInput[] = [];
    const peers = new FakePeerLinks();
    const link = peers.create({
      offers: true, sends: ['audio'], receives: [], iceServers: [], send: (signal) => sent.push(signal),
    });
    expect(peers.links).toEqual([link]);
    expect(link.state()).toBe('connecting');
    const track = fakeAudioTrack();
    link.setTrack('audio', track);
    expect(link.tracks.get('audio')).toBe(track);
    expect(() => link.setTrack('video', null)).toThrowError("This link doesn't send video.");
    link.start();
    link.receive({ kind: 'answer', body: 'a' });
    expect(link.messages).toEqual([{ kind: 'answer', body: 'a' }]);
    link.state.set('failed');
    link.retry();
    expect([link.starts, link.retries, link.state()]).toEqual([1, 1, 'connecting']);
    link.close();
    link.close();
    expect(link.state()).toBe('closed');
    expect(sent.map(({ kind }) => kind)).toEqual(['bye', 'bye']);
  });
});
