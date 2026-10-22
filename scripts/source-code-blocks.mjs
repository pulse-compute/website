// Expected fenced-code order for the existing example tabs. Keep byte-for-byte
// and multiplicity checks: only the named Qualify section changes position.
export function sourceCodeBlocks(source, markdown) {
  let blocks = [...markdown.matchAll(/^```[^\n]*\n([\s\S]*?)^```/gm)]
    .map(match => ({ value: match[1].trimEnd(), start: match.index, end: match.index + match[0].length }));
  if (source.startsWith('examples/') && markdown.includes('<!-- pulse-example-template:v1 -->')) {
    const headings = [...markdown.matchAll(/^## ([^\n]+)\s*$/gm)]
      .filter(match => !blocks.some(block => match.index >= block.start && match.index < block.end));
    const section = name => {
      const index = headings.findIndex(match => match[1].trim() === name);
      return index < 0 ? null : { start: headings[index].index, end: headings[index + 1]?.index ?? markdown.length };
    };
    const qualify = section('Request and response'), code = section('Code');
    if (qualify && code && qualify.start < code.start) {
      const isQualify = block => block.start >= qualify.start && block.start < qualify.end;
      const moved = blocks.filter(isQualify);
      blocks = blocks.filter(block => !isQualify(block));
      const afterCode = blocks.filter(block => block.start < code.end).length;
      blocks.splice(afterCode, 0, ...moved);
    }
  }
  return blocks.map(block => block.value);
}
