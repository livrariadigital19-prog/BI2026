import * as pdfjsLib from 'pdfjs-dist';
import type { PaginaTexto } from '../types';

// PDF.js worker carregado via CDN para garantir funcionamento em qualquer deploy.
// Isso contorna problemas com vite-plugin-singlefile que não consegue inlinear o worker corretamente.
pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@5.6.205/build/pdf.worker.min.mjs';

export { pdfjsLib };

export async function extrairTextoPDF(file: File, cacheArquivos: Map<string, ArrayBuffer>): Promise<PaginaTexto[]> {
  const arrayBuffer = cacheArquivos.get(file.name) || await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer.slice(0) }).promise;
  const paginas: PaginaTexto[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();

    if (!content.items || content.items.length === 0) {
      paginas.push({ pageNum: p, lines: [] });
      continue;
    }

    const items = content.items
      .filter((item: any) => item.str && item.str.trim().length > 0)
      .map((item: any) => ({
        text: item.str,
        x: item.transform[4],
        y: item.transform[5],
        width: item.width || 0
      }));

    if (items.length === 0) {
      paginas.push({ pageNum: p, lines: [] });
      continue;
    }

    const lineGroups: { y: number; items: typeof items }[] = [];
    items.sort((a, b) => b.y - a.y);

    for (const item of items) {
      let addedToGroup = false;
      for (const group of lineGroups) {
        if (Math.abs(group.y - item.y) <= 5) {
          group.items.push(item);
          addedToGroup = true;
          break;
        }
      }
      if (!addedToGroup) lineGroups.push({ y: item.y, items: [item] });
    }

    lineGroups.sort((a, b) => b.y - a.y);
    const lines: string[] = [];

    for (const group of lineGroups) {
      group.items.sort((a, b) => a.x - b.x);
      let lineText = '';
      for (let i = 0; i < group.items.length; i++) {
        const item = group.items[i];
        if (i > 0) {
          const prev = group.items[i - 1];
          const gap = item.x - (prev.x + prev.width);
          if (gap > 2) lineText += ' ';
        }
        lineText += item.text;
      }
      lineText = lineText.replace(/\s+/g, ' ').trim();
      if (lineText.length > 0) lines.push(lineText);
    }

    paginas.push({ pageNum: p, lines });
    if (p % 3 === 0) await new Promise(r => setTimeout(r, 1));
  }

  return paginas;
}