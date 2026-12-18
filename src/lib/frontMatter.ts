// A leading front matter block (`---` / name: value lines / `---`), as in task
// files and SKILL.md, is metadata rather than reading text. Blanking it keeps every
// character offset, so source ranges and inline edits still point into the file.
const block = /^---\r?\n(?=[A-Za-z_][\w-]*:)[\s\S]*?\r?\n---[ \t]*(?=\r?\n|$)/

export function hideFrontMatter(text: string) {
  const match = block.exec(text)
  return match ? match[0].replace(/[^\r\n]/g, ' ') + text.slice(match[0].length) : text
}
