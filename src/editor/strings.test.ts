import { describe, expect, it } from 'vitest';

import { ENGLISH, makeStrings } from './strings.js';

describe('the editor’s words', () => {
  it('can be changed in part, group by group', () => {
    const s = makeStrings({ title: 'Make one', tabs: { start: 'Go' }, penWidths: ['S', 'M', 'L'] });
    expect(s.title).toBe('Make one');
    expect(s.tabs).toEqual({ ...ENGLISH.tabs, start: 'Go' });
    expect(s.penWidths).toEqual(['S', 'M', 'L']);
    expect(s.done).toBe(ENGLISH.done);
    expect(ENGLISH.tabs.start).toBe('Start');
  });

  it('has something to say for everything that goes wrong', () => {
    const { notice } = ENGLISH;
    expect(notice({ what: 'save', code: 'empty' })).toMatch(/nothing/);
    expect(notice({ what: 'save', code: 'failed' })).toMatch(/Couldn’t make/);
    expect(notice({ what: 'open', code: 'memory' })).toMatch(/too big/);
    expect(notice({ what: 'open', code: 'bad-image' })).toMatch(/Couldn’t open/);
    expect(notice({ what: 'full', kind: 'link' })).toMatch(/as many/);
  });
});
