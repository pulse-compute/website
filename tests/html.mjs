import { parse } from 'parse5';

export const attribute = (node, name) => node.attrs?.find((attr) => attr.name === name)?.value;
export function findAll(node, predicate) {
  return (predicate(node) ? [node] : []).concat((node.childNodes || []).flatMap((child) => findAll(child, predicate)));
}
export const textContent = (node) => node.nodeName === '#text' ? node.value : (node.childNodes || []).map(textContent).join('');
export const parseHtml = parse;
export const content = (document) => findAll(document, (node) => attribute(node, 'class')?.split(' ').includes('sl-markdown-content'))[0];
