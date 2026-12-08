import { describe as suite, expect, it } from 'vitest';
import { parseChord } from '../core/chords';
import { cleanSpec, defaultSpec, formOf, fromTemplate, type VoicingSpec } from '../core/customVoicings';
import { LH_RANGE, WIDE_RANGE } from '../core/voicings';
import { blockedHtml, blockedReason, glanceHtml, applyControl, intervalWords, widthName, isDefault, resetSpec, preview, previewHtml, spanText, statusHtml, susNote, tryControl, voicerForm, widthAt, WIDTH_SIZES, widthPicker } from './voicer';

const iiVI = ['Dm7', 'G7', 'Cmaj7'].map(parseChord);
const LH = { ...LH_RANGE, reach: 14 };
const pressed = (html: string, k: string) => [...html.matchAll(new RegExp(`data-k="${k}" data-v="([^"]+)" aria-pressed="true"`, 'g'))].map((m) => m[1]);

suite('the form', () => {
  it('shows the spec: each choice pressed', () => {
    const html = voicerForm(defaultSpec('a'));
    expect(pressed(html, 'hands')).toEqual(['1']);
    expect(pressed(html, 'notes')).toEqual(['4']);
    expect(pressed(html, 'root')).toEqual(['any']); // a new voicing: the root optional
    expect(pressed(html, 'tone:3')).toEqual(['must']);
    expect(pressed(html, 'tone:5')).toEqual(['may']);
    expect(html).not.toContain('data-k="lhNotes"'); // one hand: no split
  });
  it('the root on the bottom takes the bottom row over; two hands add the split', () => {
    const html = voicerForm(fromTemplate('a', 'spread'));
    expect(html).not.toContain('data-k="bottom"');
    expect(html).toContain('data-k="top"');
    expect(pressed(html, 'lhNotes')).toEqual(['2']);
    expect(html).toContain('data-k="handGap"');
  });
  it('names the band\'s ends', () => {
    expect([10, 11, 12, 13, 15, 27].map(widthName)).toEqual(['m7', 'M7', '8ve', 'm9', 'm10', '27']);
    expect(widthPicker({ ...defaultSpec('a'), minSpan: 10, maxSpan: 16 })).toMatch(/class="mk at"[^>]*>m7</);
  });
  it('names widths', () => {
    expect(spanText(14)).toBe('14 · a 9th');
    expect(spanText(13)).toBe('13');
  });
});

suite('the controls', () => {
  const s = defaultSpec('a');
  it('toggles chips and keeps at least one interval', () => {
    expect(applyControl(s, 'top', '3').top).toEqual(['3']);
    expect(applyControl(applyControl(s, 'top', '3'), 'top', '3').top).toEqual([]);
    const one: VoicingSpec = { ...s, steps: [5] };
    expect(applyControl(one, 'steps', '5').steps).toEqual([5]);
    expect(applyControl(s, 'stepsPreset', 'fourths').steps).toEqual([5, 6]);
  });
  it('keeps the width\'s ends in order', () => {
    const wide = applyControl(s, 'minSpan', '15');
    expect(wide).toMatchObject({ minSpan: 15, maxSpan: 15 });
    expect(applyControl(wide, 'maxSpan', '9')).toMatchObject({ minSpan: 9, maxSpan: 9 });
  });
  it('switching to two hands opens the width and the split', () => {
    const two = applyControl(s, 'hands', '2');
    expect(two).toMatchObject({ hands: 2, maxSpan: 28, lhNotes: 2 });
    expect(two.steps).toContain(12);
    expect(applyControl(two, 'hands', '1').steps).not.toContain(12);
  });
  it('gives a tone to one hand, taking it from the other', () => {
    const two = applyControl(s, 'hands', '2');
    const l = applyControl(applyControl(two, 'lh', '3'), 'lh', '7');
    expect(l).toMatchObject({ lh: ['3', '7'], rh: [] });
    expect(applyControl(l, 'rh', '3')).toMatchObject({ lh: ['7'], rh: ['3'] });
    expect(applyControl(l, 'lh', '3').lh).toEqual(['7']);
    expect(pressed(voicerForm(l), 'lh')).toEqual(['3', '7']);
    expect(voicerForm(s)).not.toContain('data-k="lh"'); // one hand: no hands to choose
    expect(tryControl({ ...two, tones: { ...two.tones, 5: 'never' } }, 'lh', '5').blocked).toMatch(/Never/);
  });
  it('Forms: A only, B only, or both; the preview shows the hands and, for both, the other form', () => {
    expect(applyControl(s, 'forms', 'B').forms).toBe('B');
    expect(pressed(voicerForm(s), 'forms')).toEqual(['A']);
    expect(pressed(voicerForm(fromTemplate('a', 'rootless')), 'forms')).toEqual(['AB']);
    const p = preview({ ...s, bottom: ['3'], forms: 'AB', maxSpan: 11 }, [...iiVI, parseChord('Dm7')], LH);
    expect(p.tone).toBe('good');
    expect(p.pics.some((x) => x.tag.includes('(B)'))).toBe(true);
    expect(p.pics.every((x) => x.alt)).toBe(true);
    expect(previewHtml(p)).toContain('vb-alt-name');
    const b = preview({ ...s, forms: 'B' }, iiVI, LH);
    expect(b.pics.map((x) => formOf(x.chord, x.notes))).toEqual(['B', 'B', 'B']);
    expect(b.pics.some((x) => x.alt)).toBe(false);
    expect(b.pics.every((x) => x.left === x.notes.length)).toBe(true); // one hand: all the left hand's
    const two = preview(fromTemplate('a', 'guide-lh'), iiVI, WIDE_RANGE);
    expect(two.pics.every((x) => x.left === 2)).toBe(true);
    expect(previewHtml(two)).toContain('right hand');
    expect(previewHtml(two)).toMatch(/class="w on lh"|class="b on lh"/);
  });
  it('sets tones, the root, dominants and the avoid toggles', () => {
    expect(applyControl(s, 'tone:9', 'must').tones[9]).toBe('must');
    expect(applyControl(s, 'root', 'top').root).toBe('top');
    expect(applyControl(s, 'dominants', 'alter').dominants).toBe('alter');
    expect(applyControl(s, 'noTopHalf', 'false').noTopHalf).toBe(false);
  });
  it('sets both ends of the width at once', () => {
    expect(applyControl(s, 'width', '10-16')).toMatchObject({ minSpan: 10, maxSpan: 16 });
    expect(tryControl({ ...s, steps: [1, 2] }, 'width', '14-16').blocked).toMatch(/at most/);
  });
});

suite('reset', () => {
  it('puts every rule back to the defaults for its hand count, keeping id and name', () => {
    for (const h of [1, 2] as const) {
      const s = { ...fromTemplate('x', h === 2 ? 'spread' : 'quartal'), name: 'Mine' };
      expect(isDefault(s)).toBe(false);
      const r = resetSpec(s);
      expect(r).toEqual({ ...defaultSpec('x', h), name: 'Mine' });
      expect(isDefault(r)).toBe(true);
    }
  });
});

suite('the width keyboard', () => {
  it('lights the band between the ends, the bottom key gold, a handle at each end', () => {
    const svg = widthPicker({ ...defaultSpec('a'), minSpan: 3, maxSpan: 10 });
    expect(svg.match(/class="(?:wk|bk) base"/g)).toHaveLength(1);
    expect(svg.match(/class="(?:wk|bk) in"/g)).toHaveLength(8); // 3..10
    expect(svg.match(/class="(?:wk|bk) near"/g)).toHaveLength(2); // 1, 2
    expect(svg.match(/class="hd (min|max)"/g)).toHaveLength(2);
    expect(svg).toContain('3–10 semitones');
    expect(widthPicker(defaultSpec('a'))).not.toContain('hd min'); // no minimum: one handle
    expect(widthPicker({ ...defaultSpec('a', 2), minSpan: 14, maxSpan: 28 })).toContain('a 9th to two octaves and a 3rd');
  });
  it('names the band\'s ends', () => {
    expect([10, 11, 12, 13, 15, 27].map(widthName)).toEqual(['m7', 'M7', '8ve', 'm9', 'm10', '27']);
    expect(widthPicker({ ...defaultSpec('a'), minSpan: 10, maxSpan: 16 })).toMatch(/class="mk at"[^>]*>m7</);
  });
  it('names widths', () => {
    expect([7, 12, 15, 26, 36].map(intervalWords)).toEqual(['a 5th', 'an octave', 'a minor 10th', 'two octaves and a 2nd', 'three octaves']);
  });
  it('reads a key back from a point', () => {
    const s = defaultSpec('a');
    const x = (n: number) => +widthPicker({ ...s, minSpan: 0, maxSpan: n }).match(/class="hd max"><path d="M([\d.]+)/)![1];
    for (const n of [1, 5, 7, 12, 16]) expect(widthAt(s, x(n))).toBe(n);
  });
  it('offers sizes that fit each hand count, pressed when set', () => {
    for (const h of [1, 2] as const) for (const [lo, hi] of WIDTH_SIZES[h]) expect(applyControl(defaultSpec('a', h), 'width', `${lo}-${hi}`)).toMatchObject({ minSpan: lo, maxSpan: hi });
    expect(pressed(voicerForm({ ...defaultSpec('a'), minSpan: 0, maxSpan: 12 }), 'width')).toEqual(['0-12']);
  });
  it('the avoid toggles send the other value', () => {
    const html = voicerForm({ ...defaultSpec('a'), noTopHalf: true, noMinor9: false });
    expect(html).toMatch(/data-k="noTopHalf" data-v="false" aria-pressed="true"/);
    expect(html).toMatch(/data-k="noMinor9" data-v="true" aria-pressed="false"/);
  });
});

suite('the preview', () => {
  it('plans the changes and says how many shapes', () => {
    const p = preview(fromTemplate('a', 'rootless'), iiVI, LH);
    expect(p.tone).toBe('good');
    expect(p.pics.map((x) => x.chord.sym)).toEqual(['Dm7', 'G7', 'Cmaj7']);
    expect(p.pics[1].tag).toMatch(/moved \d+/);
    expect(previewHtml(p).match(/class="rx-pic ok vb-pic/g)).toHaveLength(3);
  });
  it('warns when rules can\'t all hold, or a chord has nothing', () => {
    const conflict = { ...defaultSpec('a'), notes: 2, tones: { ...defaultSpec('a').tones, 9: 'must' as const } };
    expect(preview(conflict, iiVI, LH)).toMatchObject({ tone: 'bad', status: expect.stringContaining('3 tones are Must, but there are only 2 notes') });
    const none = { ...defaultSpec('a'), notes: 2, steps: [1], tones: { 3: 'must', 5: 'never', 7: 'must', 9: 'never', 11: 'never', 13: 'never' } } as VoicingSpec;
    expect(preview(none, iiVI, LH)).toMatchObject({ tone: 'warn', status: expect.stringContaining('Nothing keeps these rules on Dm7') });
  });
  it('two hands preview in the two-hand range; a chord with fewer tones to give takes fewer', () => {
    const p = preview(fromTemplate('a', 'big'), iiVI, WIDE_RANGE);
    expect(p.pics.map((x) => x.notes.length)).toEqual([6, 5, 6]); // a natural G7, rootless, has no 11 to give
  });
});

suite('no way into rules that can\'t hold', () => {
  const s: VoicingSpec = { ...defaultSpec('a'), root: 'none' }; // 4 notes, rootless, 3rd and 7th Must
  const blocked = (html: string, k: string, v: string) => new RegExp(`data-k="${k}" data-v="${v}" aria-pressed="false" aria-disabled="true"`).test(html);
  it('making a tone Must with too few notes raises the notes, and says so', () => {
    const t = tryControl({ ...s, notes: 2 }, 'tone:9', 'must');
    expect(t.blocked).toBe(null);
    expect(t.spec.notes).toBe(3);
    expect(t.note).toMatch(/Notes: 3/);
    expect(voicerForm({ ...s, notes: 2 })).toMatch(/Must: the 9th" data-tip-body="[^"]*Choosing it also sets Notes: 3/);
  });
  it('fewer notes than Musts is greyed out, with the reason', () => {
    const html = voicerForm({ ...s, root: 'bottom' }); // three Musts
    expect(blocked(html, 'notes', '2')).toBe(true);
    expect(blocked(html, 'notes', '3')).toBe(false);
    expect(html).toMatch(/2 notes: not now" data-tip-body="Can&#39;t|2 notes: not now" data-tip-body="Can't: 3 tones are Must/);
  });
  it('a bottom note that\'s a Never tone, the last interval: greyed out; a gap past an octave, in one hand, not offered', () => {
    const html = voicerForm({ ...s, tones: { ...s.tones, 5: 'never' }, steps: [5] });
    expect(blocked(html, 'bottom', '5')).toBe(true);
    expect(blocked(html, 'bottom', 'R')).toBe(true); // rootless
    expect(html).toMatch(/data-k="steps" data-v="5" aria-pressed="true" aria-disabled="true"/);
    expect(html).not.toContain('data-k="steps" data-v="12"');
    expect(voicerForm({ ...s, hands: 2 })).toContain('data-k="steps" data-v="12"');
    // one hand wider than an octave (a 9th) may leave a gap over one; at an octave or less, it isn't offered
    expect(voicerForm({ ...s, steps: [5] }, 'all', [], 14)).toContain('data-k="steps" data-v="12"');
    expect(voicerForm({ ...s, steps: [5] }, 'all', [], 12)).not.toContain('data-k="steps" data-v="12"');
    expect(tryControl(s, 'bottom', '5').blocked).toBe(null);
  });
  it('every option has a card', () => {
    const html = voicerForm(fromTemplate('a', 'spread'));
    const buttons = html.match(/<button [^>]*>/g)!;
    expect(buttons.length).toBeGreaterThan(40);
    for (const b of buttons) expect(b, b).toMatch(/data-tip="[^"]+" data-tip-body="[^"]+"/);
  });
  it('a chord nothing fits offers fixes as buttons', () => {
    const tight = { ...s, steps: [1] };
    const p = preview(tight, iiVI, LH);
    expect(p.tone).toBe('warn');
    expect(p.fixes.length).toBeGreaterThan(0);
    expect(statusHtml(p)).toContain('data-fix="0"');
  });
});

suite('May go sus, in the preview', () => {
  const chords = ['Dm7', 'G7', 'Cmaj7'].map(parseChord);
  it('says which dominants may go sus and spells a voicing it adds; nothing when off', () => {
    const s = cleanSpec({ ...defaultSpec('t'), sus: true });
    expect(susNote({ ...s, sus: false }, chords)).toBeUndefined();
    expect(susNote(s, chords)).toMatch(/^May go sus: G7 may also be played sus, the 4th for the 3rd \(\d+ more voicings on G7, e\.g\. [A-G♭♯ ]+: [^)]*4[^)]*\)/);
    expect(susNote(s, ['Dm7', 'G7b9', 'Cmaj7'].map(parseChord))).toMatch(/no plain dominant/);
  });
});

suite('Spacing and Never together', () => {
  it('toggles drops; Any clears them; a drop that takes more notes raises the count', () => {
    const s = cleanSpec({ ...defaultSpec('t'), hands: 2, notes: 3 });
    const t = tryControl(s, 'drop', 'drop3');
    expect(t.spec.drops).toEqual(['drop3']);
    expect(t.spec.notes).toBe(4);
    expect(t.note).toMatch(/Notes: 4/);
    expect(applyControl(applyControl(t.spec, 'drop', 'drop2'), 'dropsAny', '').drops).toEqual([]);
    expect(pressed(voicerForm(t.spec), 'drop')).toEqual(['drop3']);
  });
  it('a drop widens a one-hand voicing past the octave', () => {
    const t = tryControl(cleanSpec({ ...defaultSpec('t'), hands: 1, notes: 4, maxSpan: 12 }), 'drop', 'drop2');
    expect(t.blocked).toBeNull();
    expect(t.spec.maxSpan).toBe(16);
    expect(t.note).toMatch(/wider than an octave/);
  });
  it('pairs: for All or a kind, shown as chips', () => {
    const s = applyControl(cleanSpec(defaultSpec('t')), 'apart', 'R-9');
    expect(s.apart).toEqual(['R-9']);
    const m = applyControl(s, 'ka:minor', '5-13');
    expect(m.kinds.minor?.apart).toEqual(['R-9', '5-13']);
    expect(m.apart).toEqual(['R-9']);
    expect(applyControl(s, 'apart', 'R-9').apart).toEqual([]);
    expect(voicerForm(m, 'minor')).toContain('data-k="ka:minor" data-v="5-13"');
  });
});

suite('Stacks per kind', () => {
  const base = cleanSpec({ ...defaultSpec('t'), hands: 2, notes: 4, root: 'any', maxSpan: 28, stacks: [[5, 5, 5]] });
  it('a kind\'s tab adds, takes away and turns off its own stacks; As All goes back', () => {
    const a = applyControl(base, 'stackAdd:minor', '5,5,4');
    expect(a.kinds.minor?.stacks).toEqual([[5, 5, 5], [5, 5, 4]]);
    expect(a.stacks).toEqual([[5, 5, 5]]);
    const off = applyControl(a, 'stacksOff:dominant', '');
    expect(off.kinds.dominant?.stacks).toEqual([]);
    expect(applyControl(off, 'stacksAll:minor', '').kinds.minor).toBeUndefined();
    expect(applyControl(a, 'stackDel:minor', '5,5,5').kinds.minor?.stacks).toEqual([[5, 5, 4]]);
  });
  it('the tab shows its own stacks, marked, with As All', () => {
    const a = applyControl(base, 'stackAdd:minor', '5,5,4');
    const html = voicerForm(a, 'minor');
    expect(html).toContain('data-k="stackDel:minor" data-v="5,5,4"');
    expect(html).toContain('data-k="stacksAll:minor"');
    expect(voicerForm(a, 'major')).toContain('data-k="stackDel:major" data-v="5,5,5"');
  });
});

suite('at a glance', () => {
  it('every rule on a line, each naming its row', () => {
    const s = cleanSpec({ ...defaultSpec('t'), hands: 2, notes: 4, drops: ['drop2'], apart: ['R-9'], kinds: { half: { 9: 'never' } } });
    const html = glanceHtml(s);
    for (const row of ['Hands', 'Root', 'Tones', 'Width', 'Spacing', 'Keep apart', 'Left hand', 'Each hand', 'Avoid', 'Forms', 'Dominants', 'Smoothness']) expect(html).toContain(`data-go="${row}"`);
    expect(html).toContain('drop 2');
    expect(html).toContain('R+9');
    expect(html).toContain('half-diminished'); // a kind set apart gets its own line
    expect(html).toContain('class="vg-t never"');
    expect(glanceHtml(cleanSpec(defaultSpec('t')))).not.toContain('data-go="Each hand"'); // one hand
  });
  it('greyed-out choices grouped by what blocks them', () => {
    expect(blockedReason('Can\'t: the root is set to None: pick another Root first.')).toBe('the root is set to None: pick another Root first');
    expect(blockedReason('P4 P4 spans 10. Can\'t: a half step on top.')).toBe('a half step on top');
    const html = blockedHtml([
      { row: 'Bottom note', label: 'R', reason: 'the root is set to None' },
      { row: 'Top note', label: 'R', reason: 'the root is set to None' },
      { row: 'Notes', label: '6', reason: 'only 5 tones are allowed' },
    ]);
    expect(html).toContain('3 choices, 2 reasons');
    expect(html).toContain('<b>Bottom note</b> R · <b>Top note</b> R');
    expect(html).toContain('data-why="1"');
    expect(blockedHtml([])).toBe('');
  });
});
