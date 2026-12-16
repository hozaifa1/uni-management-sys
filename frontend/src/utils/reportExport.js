import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

/** Format an API date (YYYY-MM-DD) for display without shifting time zones. */
export const formatDate = (value) =>
  value
    ? new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '-';

export const formatAmount = (value) => Number(value || 0).toLocaleString();

const today = () => {
  const now = new Date();
  const pad = (number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** Build "name_part_2026-01-31" with characters that are safe in file names. */
export const reportFileName = (...parts) =>
  [...parts, today()]
    .filter(Boolean)
    .join('_')
    .replace(/[^\w-]+/g, '-');

const csvCell = (value) => {
  let text = String(value ?? '');
  // Stop spreadsheets from running text cells as formulas.
  if (typeof value !== 'number' && text !== '-' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const downloadCsv = (fileName, head, rows) => {
  const csv = [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  // The byte order mark makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(
    new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/**
 * Save a PDF made of titled tables.
 * `sections` is [{ title, head, body, foot }]; empty tables are skipped.
 */
export const downloadPdf = (fileName, { title, details = [], sections }) => {
  const doc = new jsPDF();
  const width = doc.internal.pageSize.getWidth() - 28;
  let y = 20;

  doc.setFontSize(16);
  doc.text(title, 14, y);
  y += 8;

  doc.setFontSize(10);
  [...details, `Generated: ${formatDate(today())}`].forEach((line) => {
    const lines = doc.splitTextToSize(line, width);
    doc.text(lines, 14, y);
    y += lines.length * 5;
  });
  y += 5;

  sections
    .filter((section) => section.body.length > 0)
    .forEach((section) => {
      if (y > 255) {
        doc.addPage();
        y = 20;
      }
      doc.setFontSize(12);
      doc.text(section.title, 14, y);
      autoTable(doc, {
        startY: y + 3,
        head: [section.head],
        body: section.body,
        foot: section.foot ? [section.foot] : undefined,
        showFoot: 'lastPage',
        headStyles: { fillColor: [37, 99, 235] },
        footStyles: { fillColor: [229, 231, 235], textColor: 20 },
        styles: { fontSize: 8 },
      });
      y = doc.lastAutoTable.finalY + 12;
    });

  doc.save(`${fileName}.pdf`);
};
