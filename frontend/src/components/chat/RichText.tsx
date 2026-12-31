import type { ReactNode } from 'react'

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/).map((part, i) =>
    /^\*\*[^*]+\*\*$/.test(part) ? <strong key={i}>{part.slice(2, -2)}</strong> : part)
}

/** Renders ## headings, **bold**, and lists. Anything else, including HTML, stays plain text. */
export default function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  const lines = text.split(/\r?\n/)
  const bullet = /^\s*[-*]\s+(.*)$/
  const numbered = /^\s*(\d{1,3})\.\s+(.*)$/
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const heading = /^\s*#{1,6}\s+(.*)$/.exec(line)
    const number = numbered.exec(line)
    if (!line.trim()) continue
    if (heading) {
      blocks.push(<h3 key={i} className="font-bold text-action">{inline(heading[1])}</h3>)
    } else if (number || bullet.test(line)) {
      const pattern = number ? numbered : bullet
      const key = i
      const items: ReactNode[] = []
      let match = pattern.exec(line)
      while (match) {
        items.push(<li key={i}>{inline(match[match.length - 1])}</li>)
        match = pattern.exec(lines[++i] ?? '')
      }
      i--
      // Keep the written number, so a list split by other text does not restart at 1.
      blocks.push(number
        ? <ol key={key} start={Number(number[1])} className="list-decimal pl-6">{items}</ol>
        : <ul key={key} className="list-disc pl-5">{items}</ul>)
    } else {
      blocks.push(<p key={i}>{inline(line)}</p>)
    }
  }
  return <div className="grid gap-2">{blocks}</div>
}
