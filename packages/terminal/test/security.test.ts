import { describe, expect, it } from 'vitest';
import { exec } from '../src/exec.js';
const ctx = { host: 'fixture.iz', user: 'player', now: '2026-11-02T09:00:00Z' };
describe('simulated terminal security boundaries', () => {
  it('rejects unbounded regular-expression repetition without evaluating it', () => {
    expect(() => exec({ '/note': 'aaaa' }, {}, '/', 'grep "(a+)+$" /note', ctx)).toThrow(/unsupported.*pattern|pattern.*unsupported/i);
  });
  it('an overlay note never shadows a world file, and only real reads count', () => {
    const result = exec({ '/proof': 'world text' }, { proof: 'player text' }, '/', 'cat /proof', ctx);
    expect(result.output).toBe('world text');
    expect(result.events).toEqual([{ type: 'TerminalRead', host: 'fixture.iz', path: '/proof' }]);
    // Listing or stat-ing a file never counts as reading its content.
    expect(exec({ '/proof': 'world text' }, {}, '/', 'ls /proof', ctx).events).toEqual([]);
    expect(exec({ '/proof': 'world text' }, {}, '/', 'stat /proof', ctx).events).toEqual([]);
    // Overlay-only files never emit reads.
    expect(exec({}, { mine: 'player text' }, '/', 'cat mine', ctx).events).toEqual([]);
  });
  it('redirection cannot overwrite a world file (no softlock)', () => {
    expect(() => exec({ '/etc/motd': 'hi' }, {}, '/', 'pwd > etc/motd', ctx)).toThrow(/read-only/);
    expect(() => exec({ '/etc/motd': 'hi' }, {}, '/etc', 'pwd > motd', ctx)).toThrow(/read-only/);
    expect(() => exec({ '/etc/motd': 'hi' }, {}, '/', 'pwd > etc', ctx)).toThrow(/read-only/);
  });
  it('escaped metacharacters are literals; unescaped ones stay refused', () => {
    expect(exec({ '/q': 'what?\nno' }, {}, '/', 'grep "what\\?" /q', ctx).output).toBe('what?');
    expect(() => exec({ '/q': 'x' }, {}, '/', 'grep "a?" /q', ctx)).toThrow(/unsupported/);
  });
});
