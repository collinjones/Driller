import { describe as suite, expect, it } from 'vitest';
import { parseChord } from '../core/chords';
import { defaultSpec, formOf, fromTemplate, type VoicingSpec } from '../core/customVoicings';
import { LH_RANGE, WIDE_RANGE } from '../core/voicings';
import { applyControl, intervalWords, widthName, isDefault, resetSpec, preview, previewHtml, spanText, statusHtml, tryControl, voicerForm, widthAt, WIDTH_SIZES, widthPicker } from './voicer';

const iiVI = ['Dm7', 'G7', 'Cmaj7'].map(parseChord);
const LH = { ...LH_RANGE, reach: 14 };
const pressed = (html: string, k: string) => [...html.matchAll(new RegExp(`data-k="${k}" data-v="([^"]+)" aria-pressed="true"`, 'g'))].map((m) => m[1]);

suite('the form', () => {
  it('shows the spec: each choice pressed', () => {
    const html = voicerForm(defaultSpec('a'));
    expect(pressed(html, 'hands')).toEqual(['1']);
    expect(pressed(html, 'notes')).toEqual(['4']);
    expect(pressed(html, 'root')).toEqual(['none']);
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
  const s = defaultSpec('a'); // 4 notes, 3rd and 7th Must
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
  it('a bottom note that\'s a Never tone, the last interval, a gap past an octave in one hand: greyed out', () => {
    const html = voicerForm({ ...s, tones: { ...s.tones, 5: 'never' }, steps: [5] });
    expect(blocked(html, 'bottom', '5')).toBe(true);
    expect(blocked(html, 'bottom', 'R')).toBe(true); // rootless
    expect(html).toMatch(/data-k="steps" data-v="5" aria-pressed="true" aria-disabled="true"/);
    expect(blocked(html, 'steps', '12')).toBe(true);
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
