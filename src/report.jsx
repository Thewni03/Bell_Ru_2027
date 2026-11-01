import { useState } from 'react';
const file = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
async function make(type, title, head, rows) {
  const name = `BellRu_${title.replace(/\W+/g, '_')}`;
  if (type === 'PDF') {
    const { jsPDF } = await import('jspdf'); const { autoTable } = await import('jspdf-autotable');
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.text(`Bell-Ru Guest House: ${title}`, 14, 14);
    autoTable(doc, { head: [head], body: rows, startY: 20 });
    doc.save(name + '.pdf');
  } else if (type === 'Excel') {
    const { default: X } = await import('exceljs');
    const book = new X.Workbook(), s = book.addWorksheet('Report');
    s.addRows([head, ...rows]); s.getRow(1).font = { bold: true }; s.columns.forEach(c => c.width = 20);
    file(new Blob([await book.xlsx.writeBuffer()]), name + '.xlsx');
  } else {
    const d = await import('docx');
    const row = cells => new d.TableRow({ children: cells.map(c => new d.TableCell({ children: [new d.Paragraph(String(c))] })) });
    const doc = new d.Document({ sections: [{ children: [
      new d.Paragraph({ text: `Bell-Ru Guest House: ${title}`, heading: d.HeadingLevel.HEADING_1 }),
      new d.Table({ width: { size: 100, type: d.WidthType.PERCENTAGE }, rows: [head, ...rows].map(row) })] }] });
    file(await d.Packer.toBlob(doc), name + '.docx');
  }
}
export default function Download({ title, head, rows }) {
  const [type, setType] = useState('PDF');
  return <div className="row">
    {['PDF', 'Excel', 'Word'].map(t => <label key={t} className="chip"><input type="radio" checked={type === t} onChange={() => setType(t)} />{t}</label>)}
    <button type="button" onClick={() => make(type, title, head, rows).catch(() => alert('Download failed. Try again.'))}>Download report</button>
  </div>;
}
