import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  LATEX_SYMBOL_PALETTE,
  mathExprToLatex,
  renderLatexToHtml,
} from './latexEngine';

describe('VZ Math LaTeX Conversion & KaTeX Render Engine', () => {
  it('converts algebraic fractions, roots, powers, trig, and Greek letters to valid LaTeX', () => {
    assert.equal(mathExprToLatex('x^2 + 2*x + 1'), 'x^{2} + 2 \\cdot x + 1');
    assert.equal(
      mathExprToLatex('sqrt(x^2 + 1) / (2*pi)'),
      '\\frac{\\sqrt{x^{2} + 1}}{2 \\cdot \\pi}'
    );
    assert.equal(
      mathExprToLatex('sin(theta) + cos(alpha)'),
      '\\sin\\left(\\theta\\right) + \\cos\\left(\\alpha\\right)'
    );
    assert.equal(
      mathExprToLatex('cbrt(27) + abs(-x)'),
      '\\sqrt[3]{27} + \\left|-x\\right|'
    );
    assert.equal(
      mathExprToLatex('E = m*c^2'),
      'E = m \\cdot c^{2}'
    );
  });

  it('handles implicit multiplication, subscripts, scientific notation, and passthrough LaTeX', () => {
    assert.equal(mathExprToLatex('2x + 3(x-1)'), '2\\,x + 3\\left(x - 1\\right)');
    assert.equal(mathExprToLatex('v_0 + a*t'), 'v_{0} + a \\cdot t');
    assert.equal(mathExprToLatex('1.5e-4'), '1.5 \\times 10^{-4}');
    assert.equal(mathExprToLatex('ncr(n, k)'), '\\binom{n}{k}');

    const rawLatex = '\\int_{0}^{\\infty} e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}';
    assert.equal(mathExprToLatex(rawLatex), rawLatex);
  });

  it('renders valid LaTeX in block and inline modes using KaTeX without errors', () => {
    const blockRes = renderLatexToHtml('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', true);
    assert.equal(blockRes.ok, true);
    assert.equal(blockRes.error, undefined);
    assert.ok(blockRes.html.includes('katex-display'));
    assert.ok(blockRes.html.includes('katex'));

    const inlineRes = renderLatexToHtml('e^{i\\pi} + 1 = 0', false);
    assert.equal(inlineRes.ok, true);
    assert.equal(inlineRes.html.includes('katex-display'), false);
    assert.ok(inlineRes.html.includes('katex'));

    const emptyRes = renderLatexToHtml('   ', true);
    assert.equal(emptyRes.ok, true);
    assert.equal(emptyRes.html, '');
  });

  it('returns graceful error diagnostics and safe fallback HTML on invalid LaTeX syntax', () => {
    const badRes = renderLatexToHtml('\\frac{a}{', true);
    assert.equal(badRes.ok, false);
    assert.ok(typeof badRes.error === 'string' && badRes.error.length > 0);
    assert.ok(badRes.html.length > 0);
  });

  it('ensures every built-in symbol palette snippet renders cleanly in KaTeX', () => {
    assert.ok(LATEX_SYMBOL_PALETTE.length >= 5);
    for (const category of LATEX_SYMBOL_PALETTE) {
      assert.ok(category.items.length > 0);
      for (const item of category.items) {
        const res = renderLatexToHtml(item.latex, false);
        assert.equal(
          res.ok,
          true,
          `Palette item "${item.label}" (${item.latex}) failed KaTeX render: ${res.error}`
        );
      }
    }
  });
});
