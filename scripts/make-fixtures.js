// Builds the small PDF and Word files the browser test imports.
// Run with: node scripts/make-fixtures.js   (needs the "docx" dev dependency)
const fs = require('node:fs');
const path = require('node:path');
const out = path.join(__dirname, '..', 'tests', 'e2e', 'fixtures');
fs.mkdirSync(out, { recursive: true });

// --- PDF: one page, two paragraphs, written by hand so no PDF library is needed.
function pdf(lines) {
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  let y = 720;
  const ops = ['BT', '/F1 14 Tf'];
  for (const l of lines) {
    if (l === '') { y -= 28; continue; }
    ops.push(`1 0 0 1 72 ${y} Tm (${esc(l)}) Tj`);
    y -= 18;
  }
  ops.push('ET');
  const stream = ops.join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Title (Narra PDF sample) >>'
  ];
  let body = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(body)); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) body += String(off).padStart(10, '0') + ' 00000 n \n';
  body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return body;
}
fs.writeFileSync(path.join(out, 'sample.pdf'), pdf([
  'The lighthouse keeper climbed the stairs at dusk.',
  'She lit the lamp and watched the ships come home.',
  '',
  'By morning the harbour was full and quiet.'
]));

// --- Word file
const { Document, Packer, Paragraph, TextRun } = require('docx');
const doc = new Document({
  sections: [{ children: [
    new Paragraph({ children: [new TextRun('The orchard was heavy with apples in October.')] }),
    new Paragraph({ children: [new TextRun('Everyone in the village came to help with the harvest.')] })
  ] }]
});
Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(path.join(out, 'sample.docx'), buf);
  console.log('fixtures written to', out);
});
