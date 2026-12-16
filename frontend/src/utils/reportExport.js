import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import toast from 'react-hot-toast';
import { CREST, INSTITUTE } from './branding';
import { chartHeight, drawChart } from './pdfCharts';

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

const PAGE = { left: 14, top: 36, bottom: 20 };
const BRAND = '#0f4f8c';

let crestPromise = null;

const loadCrest = () => {
  crestPromise ??= new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => {
      crestPromise = null;
      reject(new Error('Could not load the IGMIS logo'));
    };
    image.src = CREST.url;
  });
  return crestPromise;
};

/** Letterhead, watermark and page number on every page. */
const addLetterhead = (doc, crest) => {
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const right = width - PAGE.left;
  const pages = doc.getNumberOfPages();
  const addCrest = (x, y, crestHeight) =>
    doc.addImage(crest, 'PNG', x, y, (crestHeight * CREST.width) / CREST.height, crestHeight, 'crest', 'SLOW');

  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);

    doc.saveGraphicsState();
    doc.setGState(doc.GState({ opacity: 0.06 }));
    const markHeight = 130;
    addCrest((width - (markHeight * CREST.width) / CREST.height) / 2, (height - markHeight) / 2, markHeight);
    doc.restoreGraphicsState();

    addCrest(PAGE.left, 7, 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(BRAND);
    doc.text(`${INSTITUTE.name} (${INSTITUTE.shortName})`, PAGE.left + 19, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(102);
    doc.text(`${INSTITUTE.affiliation}  |  College Code: ${INSTITUTE.collegeCode}`, PAGE.left + 19, 20.5);
    doc.setDrawColor(BRAND);
    doc.setLineWidth(0.6);
    doc.line(PAGE.left, 29.5, right, 29.5);

    doc.setLineWidth(0.2);
    doc.line(PAGE.left, height - 14, right, height - 14);
    doc.setFontSize(8);
    doc.text(`${INSTITUTE.website}  |  ${INSTITUTE.email}  |  ${INSTITUTE.phone}`, PAGE.left, height - 9);
    doc.text(`Page ${page} of ${pages}`, right, height - 9, { align: 'right' });
  }
};

const addStats = (doc, stats, y, width) => {
  const gap = 4;
  const tile = (width - gap * (stats.length - 1)) / stats.length;
  stats.forEach(([label, value], index) => {
    const x = PAGE.left + index * (tile + gap);
    doc.setFillColor('#eef5fd');
    doc.roundedRect(x, y, tile, 17, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(102);
    doc.text(label, x + 4, y + 6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(25);
    doc.text(String(value), x + 4, y + 13);
  });
};

/**
 * Save a PDF on IGMIS letterhead.
 *
 * `stats` is [[label, value]], shown as tiles at the top.
 * `sections` is a list of charts, { title, chart } (see pdfCharts.js), and
 * tables, { title, head, body, foot, fontSize, columnStyles }. Empty ones are skipped.
 */
export const createPdf = async ({ title, details = [], stats = [], sections }) => {
  const crest = await loadCrest();
  const doc = new jsPDF({ compress: true });
  const width = doc.internal.pageSize.getWidth() - PAGE.left * 2;
  const limit = doc.internal.pageSize.getHeight() - PAGE.bottom;
  let y = PAGE.top + 4;

  const heading = (section, needed) => {
    if (y + needed > limit) {
      doc.addPage();
      y = PAGE.top + 4;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(BRAND);
    doc.text(section.title, PAGE.left, y);
    y += 3;
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(25);
  doc.text(title, PAGE.left, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(80);
  [...details, `Generated: ${formatDate(today())}`].forEach((line) => {
    const lines = doc.splitTextToSize(line, width);
    doc.text(lines, PAGE.left, y);
    y += lines.length * 4.6;
  });
  y += 2;

  if (stats.length > 0) {
    addStats(doc, stats, y, width);
    y += 26;
  } else {
    y += 4;
  }

  sections.forEach((section) => {
    if (section.chart) {
      if ((section.chart.points ?? section.chart.rows).length === 0) return;
      const height = chartHeight(section.chart);
      heading(section, height + 5);
      drawChart(doc, section.chart, { x: PAGE.left, y: y + 1, width });
      y += height + 10;
      return;
    }
    if (section.body.length === 0) return;
    heading(section, 25);
    autoTable(doc, {
      startY: y,
      head: [section.head],
      body: section.body,
      foot: section.foot ? [section.foot] : undefined,
      showFoot: 'lastPage',
      margin: { left: PAGE.left, right: PAGE.left, top: PAGE.top, bottom: PAGE.bottom },
      headStyles: { fillColor: BRAND },
      footStyles: { fillColor: [229, 231, 235], textColor: 20 },
      alternateRowStyles: { fillColor: [245, 248, 252] },
      styles: { fontSize: section.fontSize ?? 8, overflow: 'linebreak' },
      columnStyles: section.columnStyles,
    });
    y = doc.lastAutoTable.finalY + 11;
  });

  addLetterhead(doc, crest);
  return doc;
};

/** Build the PDF and save it, telling the user how it went. */
export const downloadPdf = async (fileName, report) => {
  try {
    const doc = await createPdf(report);
    doc.save(`${fileName}.pdf`);
    toast.success(`${report.title} downloaded`);
  } catch (error) {
    console.error('Error creating PDF:', error);
    toast.error('Could not create the PDF. Please try again.');
  }
};
