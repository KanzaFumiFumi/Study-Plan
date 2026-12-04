// メモの書式つき本文（v0.8〜）。Keep と同じく 見出し1・見出し2・太字・斜体・下線 だけを許す。
// 本文は HTML で保存するので、表示・保存の前に必ず sanitizeHtml を通す（許していないタグと、すべての属性を取り除く）。
// DOMParser を使うので、ブラウザの中だけで使う（domain には置かない）。

/** 中身ごと残すタグ（属性はすべて消す） */
const ALLOWED = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'DIV', 'P', 'H1', 'H2'])
/** 中身ごと捨てるタグ */
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'NOSCRIPT', 'SVG', 'MATH', 'IMG', 'VIDEO', 'AUDIO', 'LINK', 'META'])

function clean(node: Element) {
  for (const child of [...node.childNodes]) {
    if (child.nodeType === Node.TEXT_NODE) continue
    if (child.nodeType !== Node.ELEMENT_NODE) {
      child.remove()
      continue
    }
    const el = child as Element
    if (DROP.has(el.tagName)) {
      el.remove()
      continue
    }
    clean(el)
    if (ALLOWED.has(el.tagName)) {
      for (const attr of [...el.attributes]) el.removeAttribute(attr.name)
    } else {
      // 許していないタグ（span・a など）は、タグだけ外して中身を残す
      el.replaceWith(...el.childNodes)
    }
  }
}

/** 許したタグだけの安全な HTML にする */
export function sanitizeHtml(html: string): string {
  if (!html) return ''
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html')
  const root = doc.body.firstElementChild
  if (!root) return ''
  clean(root)
  return root.innerHTML
}

/** 書式なしの文字にする（段落・改行は改行に）。検索とチェックリストへの切り替えに使う */
export function htmlToText(html: string): string {
  if (!html) return ''
  const doc = new DOMParser().parseFromString(`<div>${sanitizeHtml(html)}</div>`, 'text/html')
  const lines: string[] = []
  let current = ''
  const walk = (node: Node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) current += child.textContent ?? ''
      else if (child.nodeName === 'BR') {
        lines.push(current)
        current = ''
      } else {
        const block = ['DIV', 'P', 'H1', 'H2'].includes(child.nodeName)
        if (block && current) {
          lines.push(current)
          current = ''
        }
        walk(child)
        if (block) {
          lines.push(current)
          current = ''
        }
      }
    }
  }
  walk(doc.body)
  if (current) lines.push(current)
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** 書式なしの文字を、本文の HTML にする（1行を1段落に） */
export function textToHtml(text: string): string {
  const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return text
    .split('\n')
    .map((line) => `<div>${line ? escape(line) : '<br>'}</div>`)
    .join('')
}
