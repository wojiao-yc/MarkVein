import { Marked } from 'marked';
import katex from 'katex';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

// Navigation titles keep inline formatting, but never create links, load images,
// or inherit document HTML attributes/styles in the application chrome.
const parser = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    link: (_href, _title, text) => text,
    image: (_href, _title, text) => escapeHtml(text),
    br: () => ' ',
    html(html) {
      const tag = /^<\s*(\/?)\s*(strong|b|em|i|u|s|del|mark|sub|sup|code)\b[^>]*>$/i.exec(html);
      return tag ? `<${tag[1]}${tag[2].toLowerCase()}>` : '';
    }
  }
});

parser.use({ extensions: [
  {
    name: 'headingMath', level: 'inline',
    start: source => source.search(/\$|\\\(/),
    tokenizer(source) {
      const match = /^(\${1,2})(?!\$)([^\n]+?)\1(?!\$)/.exec(source);
      const parenthesized = !match && /^\\\(([^\n]+?)\\\)/.exec(source);
      if (match || parenthesized) return {
        type: 'headingMath', raw: (match || parenthesized)[0], text: match ? match[2] : parenthesized[1]
      };
    },
    renderer(token) {
      try {
        return katex.renderToString(token.text, {
          displayMode: false, throwOnError: false, trust: false, output: 'html', maxSize: 10, maxExpand: 1000
        });
      } catch {
        return escapeHtml(token.raw);
      }
    }
  },
  {
    name: 'headingMark', level: 'inline',
    start: source => source.indexOf('=='),
    tokenizer(source) {
      const match = /^==(?=\S)(.+?\S|\S)==/.exec(source);
      if (match) return { type: 'headingMark', raw: match[0], tokens: this.lexer.inlineTokens(match[1]) };
    },
    renderer(token) { return `<mark>${this.parser.parseInline(token.tokens)}</mark>`; }
  }
] });

export function renderHeadingToHtml(source) {
  const text = String(source ?? '');
  try {
    return parser.parseInline(text);
  } catch {
    return escapeHtml(text);
  }
}
