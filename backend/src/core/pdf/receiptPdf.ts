import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { env } from '../../config/env';
import { formatRentPeriod } from '../utils/rentPeriod';

export interface ReceiptPdfData {
  receiptNo: string;
  type: 'SEWA' | 'DP_BOOKING';
  issuedAt: Date;
  branchName: string;
  branchAddress: string;
  roomNo: string;
  tenantName: string;
  tenantPhone: string;
  amount: number;
  paymentMethod: string;
  periodMonths?: number;
  periodUnit?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
}

/**
 * Penanda versi desain PDF. Berkas lama (tanpa penanda ini) dibuat ulang saat diunduh
 * agar tampilannya sama dengan detail kuitansi di portal owner.
 */
export const RECEIPT_PDF_DESIGN_VERSION = 'v4';

// backend/assets/aprilia-kost-logo.png (salinan identik aset logo frontend); berlaku dari src/ maupun dist/.
const LOGO_PATH = path.resolve(__dirname, '../../../assets/aprilia-kost-logo.png');

export function isCurrentReceiptPdfDesign(relativePath: string | null | undefined): boolean {
  return !!relativePath && relativePath.endsWith(`_${RECEIPT_PDF_DESIGN_VERSION}.pdf`);
}

// Palet warna mengikuti .receipts-* di frontend/src/App.css
const C = {
  border: '#e9dfea',
  brand: '#8a5f8a',
  brandTitle: '#684b6b',
  muted: '#998b9b',
  title: '#59465d',
  pillBg: '#f2e9f3',
  accent: '#805782',
  label: '#9b909d',
  value: '#594d5d',
  amountBg: '#f5eff6',
  amountLabel: '#806c83',
  footer: '#958999',
  sign: '#6d5871'
};

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function formatDateId(date: Date): string {
  // Tanggal ditampilkan dalam zona WIB seperti di portal owner.
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return `${String(wib.getUTCDate()).padStart(2, '0')} ${MONTHS[wib.getUTCMonth()]} ${wib.getUTCFullYear()}`;
}

function formatRupiah(value: number): string {
  return `Rp ${Math.round(Number(value) || 0).toLocaleString('id-ID')}`;
}

export async function generateReceiptPdf(data: ReceiptPdfData): Promise<string> {
  const receiptsDir = path.resolve(env.STORAGE_PATH, 'receipts');
  if (!fs.existsSync(receiptsDir)) {
    fs.mkdirSync(receiptsDir, { recursive: true });
  }

  const filename = `${data.receiptNo.replace(/[^a-zA-Z0-9_-]/g, '_')}_${RECEIPT_PDF_DESIGN_VERSION}.pdf`;
  const relativePath = `receipts/${filename}`;
  const fullPath = path.join(receiptsDir, filename);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0 });
    const writeStream = fs.createWriteStream(fullPath);
    doc.pipe(writeStream);

    const pageW = doc.page.width;
    const cardW = 440;
    const x = (pageW - cardW) / 2;
    const pad = 30;
    const inner = cardW - pad * 2;
    const left = x + pad;
    const top = 60;

    const typeLabel = data.type === 'DP_BOOKING' ? 'DP Booking' : 'Sewa'; // sama dengan getTypeLabel portal owner
    const purpose = data.type === 'DP_BOOKING' ? 'Pembayaran uang muka booking kamar' : 'Pembayaran sewa kamar';

    const details: Array<[string, string]> = [
      ['Telah diterima dari', data.tenantName || '-'],
      ['Cabang', data.branchName || '-'],
      ['Nomor Kamar', data.roomNo || '-'],
      ['Tanggal Terbit', formatDateId(data.issuedAt)],
      ['Keperluan', purpose],
      ['Status Kuitansi', 'Diterbitkan oleh sistem']
    ];
    if (data.periodMonths) {
      details.push(['Periode Sewa', `${formatRentPeriod(data.periodMonths, data.periodUnit)} (${data.startDate || '-'} s/d ${data.endDate || '-'})`]);
    }
    details.push(['Metode Pembayaran', data.paymentMethod || '-']);

    const rows = Math.ceil(details.length / 2);
    const rowH = 44;
    const cardH = 70 + 60 + 30 + 40 + rows * rowH + 70 + 110;

    // Kartu dokumen
    doc.roundedRect(x, top, cardW, cardH, 10).lineWidth(1).fillAndStroke('#ffffff', C.border);

    // Brand
    let y = top + pad;
    if (fs.existsSync(LOGO_PATH)) {
      // Logo resmi (sama dengan logo sidebar portal owner, frontend/src/assets/aprilia-kost-logo.png).
      doc.image(LOGO_PATH, left, y, { height: 43 });
    } else {
      // Cadangan bila berkas logo tidak ikut ter-deploy.
      doc.roundedRect(left, y, 43, 43, 11).fill(C.brand);
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(14).text('AK', left, y + 15, { width: 43, align: 'center' });
      doc.fillColor(C.brandTitle).font('Helvetica-Bold').fontSize(17).text('APRILIA KOST', left + 55, y + 13, { characterSpacing: 1 });
    }

    // Judul + label jenis
    y += 43 + 28;
    doc.fillColor(C.title).font('Helvetica-Bold').fontSize(21).text('KUITANSI', left, y, { characterSpacing: 2 });
    doc.font('Helvetica-Bold').fontSize(10);
    const pillW = doc.widthOfString(typeLabel) + 20;
    doc.roundedRect(left + inner - pillW, y + 2, pillW, 22, 11).fill(C.pillBg);
    doc.fillColor(C.accent).text(typeLabel, left + inner - pillW, y + 8, { width: pillW, align: 'center' });

    // Nomor kuitansi
    y += 21 + 17 + 6;
    doc.fillColor(C.label).font('Helvetica').fontSize(11).text('Nomor Kuitansi', left, y);
    doc.fillColor(C.accent).font('Helvetica-Bold').fontSize(11).text(data.receiptNo, left, y, { width: inner, align: 'right' });

    // Garis pemisah
    y += 14 + 20;
    doc.moveTo(left, y).lineTo(left + inner, y).lineWidth(1).strokeColor(C.border).stroke();
    y += 20;

    // Detail dua kolom
    const colW = (inner - 20) / 2;
    details.forEach(([label, value], idx) => {
      const cx = left + (idx % 2) * (colW + 20);
      const cy = y + Math.floor(idx / 2) * rowH;
      doc.fillColor(C.label).font('Helvetica').fontSize(10).text(label, cx, cy, { width: colW });
      doc.fillColor(C.value).font('Helvetica-Bold').fontSize(12).text(value, cx, cy + 15, { width: colW, height: rowH - 15, ellipsis: true });
    });
    y += rows * rowH + 10;

    // Jumlah pembayaran
    doc.roundedRect(left, y, inner, 50, 9).fill(C.amountBg);
    doc.fillColor(C.amountLabel).font('Helvetica').fontSize(11).text('Jumlah Pembayaran', left + 16, y + 19);
    doc.fillColor(C.accent).font('Helvetica-Bold').fontSize(17).text(formatRupiah(data.amount), left + 16, y + 15, { width: inner - 32, align: 'right' });
    y += 50 + 28;

    // Footer + tanda tangan
    doc.fillColor(C.footer).font('Helvetica').fontSize(10).text(
      'Dokumen PDF resmi tersedia melalui server Aprilia Kost.',
      left,
      y + 20,
      { width: 220, lineGap: 4 }
    );
    const signW = 120;
    const signX = left + inner - signW;
    doc.fillColor(C.sign).font('Helvetica').fontSize(11).text('Aprilia Kost', signX, y, { width: signW, align: 'center' });
    doc.font('Helvetica-Bold').text('Pengelola', signX, y + 48, { width: signW, align: 'center' });

    doc.end();

    writeStream.on('finish', () => resolve(relativePath));
    writeStream.on('error', (err) => reject(err));
  });
}
