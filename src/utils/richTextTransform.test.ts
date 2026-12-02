import assert from 'node:assert/strict';
import test from 'node:test';
import { parseInlineTokens, parseMarkdownBlocks } from './markdownEngine';
import { applyRichTextAction, stripRichFormatting } from './richTextTransform';

test('applyRichTextAction applies inline styles (bold, italic, underline, strike, doubleStrike, sup, sub, code)', () => {
  const base = 'Halo dunia VZ Desk';
  const start = 5;
  const end = 10; // "dunia"

  assert.equal(
    applyRichTextAction({ value: base, selectionStart: start, selectionEnd: end, kind: 'bold' }).nextValue,
    'Halo **dunia** VZ Desk'
  );
  assert.equal(
    applyRichTextAction({ value: base, selectionStart: start, selectionEnd: end, kind: 'italic' }).nextValue,
    'Halo *dunia* VZ Desk'
  );
  assert.equal(
    applyRichTextAction({ value: base, selectionStart: start, selectionEnd: end, kind: 'underline' }).nextValue,
    'Halo <u>dunia</u> VZ Desk'
  );
  assert.equal(
    applyRichTextAction({ value: base, selectionStart: start, selectionEnd: end, kind: 'strike' }).nextValue,
    'Halo ~~dunia~~ VZ Desk'
  );
  assert.equal(
    applyRichTextAction({ value: base, selectionStart: start, selectionEnd: end, kind: 'doubleStrike' }).nextValue,
    'Halo <span style="text-decoration:line-through double">dunia</span> VZ Desk'
  );
  assert.equal(
    applyRichTextAction({ value: base, selectionStart: start, selectionEnd: end, kind: 'sup' }).nextValue,
    'Halo <sup>dunia</sup> VZ Desk'
  );
  assert.equal(
    applyRichTextAction({ value: base, selectionStart: start, selectionEnd: end, kind: 'sub' }).nextValue,
    'Halo <sub>dunia</sub> VZ Desk'
  );
  assert.equal(
    applyRichTextAction({ value: base, selectionStart: start, selectionEnd: end, kind: 'code' }).nextValue,
    'Halo `dunia` VZ Desk'
  );
});

test('applyRichTextAction applies fontFamily, fontSize, color, highlight, case transforms, alignment, indent, and lists', () => {
  const base = 'halo dunia';
  const colored = applyRichTextAction({
    value: base,
    selectionStart: 0,
    selectionEnd: 4,
    kind: 'color',
    arg: '#dc2626',
  });
  assert.equal(colored.nextValue, '<span style="color:#dc2626">halo</span> dunia');

  const highlighted = applyRichTextAction({
    value: base,
    selectionStart: 5,
    selectionEnd: 10,
    kind: 'highlight',
    arg: '#fef08a',
  });
  assert.equal(
    highlighted.nextValue,
    'halo <mark style="background:#fef08a;padding:0 3px;border-radius:3px">dunia</mark>'
  );

  const sized = applyRichTextAction({
    value: base,
    selectionStart: 0,
    selectionEnd: 4,
    kind: 'fontSize',
    arg: '18',
  });
  assert.equal(sized.nextValue, '<span style="font-size:18pt">halo</span> dunia');

  const fonted = applyRichTextAction({
    value: base,
    selectionStart: 0,
    selectionEnd: 4,
    kind: 'fontFamily',
    arg: 'serif',
  });
  assert.match(fonted.nextValue, /^<span data-vz-font="serif" style="font-family:[^"]+">halo<\/span> dunia$/);

  const upper = applyRichTextAction({
    value: base,
    selectionStart: 0,
    selectionEnd: 10,
    kind: 'case',
    arg: 'upper',
  });
  assert.equal(upper.nextValue, 'HALO DUNIA');

  const centered = applyRichTextAction({
    value: base,
    selectionStart: 0,
    selectionEnd: 10,
    kind: 'align',
    arg: 'center',
  });
  assert.equal(centered.nextValue, '<p data-vz-align="center">halo dunia</p>');

  const indented = applyRichTextAction({
    value: centered.nextValue,
    selectionStart: 0,
    selectionEnd: centered.nextValue.length,
    kind: 'indent',
    arg: '1',
  });
  assert.equal(indented.nextValue, '<p data-vz-align="center" data-vz-indent="1">halo dunia</p>');

  const arrowList = applyRichTextAction({
    value: 'Satu\nDua',
    selectionStart: 0,
    selectionEnd: 8,
    kind: 'bulletStyle',
    arg: 'arrow',
  });
  assert.equal(arrowList.nextValue, '→ Satu\n→ Dua');
});

test('clearFormat and stripRichFormatting cleanly restore plain text', () => {
  const formatted =
    '<p data-vz-align="center"><span style="color:#dc2626">**Halo**</span> <mark style="background:#fef08a"><u>dunia</u></mark> <sup>2</sup></p>';
  assert.equal(stripRichFormatting(formatted), 'Halo dunia 2');
});

test('parseInlineTokens & parseMarkdownBlocks parse nested color, font, size, sup, sub, alignment, and styled bullets', () => {
  const tokens = parseInlineTokens(
    '<span style="color:#dc2626">**Merah**</span> dan <sup>2</sup> serta <sub>x</sub>'
  );
  assert.equal(tokens[0].type, 'color');
  if (tokens[0].type === 'color') {
    assert.equal(tokens[0].color, '#dc2626');
    assert.equal(tokens[0].value, '**Merah**');
  }
  assert.equal(tokens.some((t) => t.type === 'sup' && t.value === '2'), true);
  assert.equal(tokens.some((t) => t.type === 'sub' && t.value === 'x'), true);

  const blocks = parseMarkdownBlocks('<p data-vz-align="right" data-vz-indent="2">Catatan kanan</p>\n\n→ Poin A\n→ Poin B');
  assert.equal(blocks[0].type, 'paragraph');
  if (blocks[0].type === 'paragraph') {
    assert.equal(blocks[0].align, 'right');
    assert.equal(blocks[0].indent, 2);
  }
  assert.equal(blocks[1].type, 'ul');
  if (blocks[1].type === 'ul') {
    assert.equal(blocks[1].bulletStyle, 'arrow');
    assert.deepEqual(blocks[1].items, ['Poin A', 'Poin B']);
  }
});
