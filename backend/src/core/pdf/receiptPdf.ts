import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { env } from '../../config/env';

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
  startDate?: string;
  endDate?: string;
  description?: string;
}

export async function generateReceiptPdf(data: ReceiptPdfData): Promise<string> {
  const receiptsDir = path.resolve(env.STORAGE_PATH, 'receipts');
  if (!fs.existsSync(receiptsDir)) {
    fs.mkdirSync(receiptsDir, { recursive: true });
  }

  const filename = `${data.receiptNo.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  const relativePath = `receipts/${filename}`;
  const fullPath = path.join(receiptsDir, filename);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A5', layout: 'landscape', margin: 40 });
    const writeStream = fs.createWriteStream(fullPath);

    doc.pipe(writeStream);

    // Header
    doc.fontSize(18).font('Helvetica-Bold').text('APRILIA KOST', { align: 'center' });
    doc.fontSize(10).font('Helvetica').text(data.branchAddress, { align: 'center' });
    doc.moveDown(0.5);
    doc.strokeColor('#aaaaaa').lineWidth(1).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
    doc.moveDown(0.8);

    // Judul Kuitansi
    const title = data.type === 'DP_BOOKING' ? 'KUITANSI UANG MUKA (DP) BOOKING' : 'KUITANSI PELUNASAN SEWA';
    doc.fontSize(14).font('Helvetica-Bold').text(title, { align: 'center' });
    doc.fontSize(10).font('Helvetica').text(`Nomor: ${data.receiptNo}`, { align: 'center' });
    doc.moveDown(1);

    // Detail Transaksi
    const startY = doc.y;
    doc.fontSize(10).font('Helvetica');

    const labels = [
      ['Cabang', `: ${data.branchName}`],
      ['Nomor Kamar', `: Kamar ${data.roomNo}`],
      ['Diterima Dari', `: ${data.tenantName} (${data.tenantPhone})`],
      ['Metode Pembayaran', `: ${data.paymentMethod}`],
      ['Tanggal Terbit', `: ${data.issuedAt.toISOString().slice(0, 10)}`]
    ];

    if (data.periodMonths) {
      labels.push(['Periode Sewa', `: ${data.periodMonths} Bulan (${data.startDate || '-'} s/d ${data.endDate || '-'})`]);
    }

    labels.forEach(([lbl, val], idx) => {
      const y = startY + idx * 18;
      doc.font('Helvetica-Bold').text(lbl, 45, y, { width: 140 });
      doc.font('Helvetica').text(val, 190, y);
    });

    const totalY = startY + labels.length * 18 + 10;
    doc.rect(45, totalY, 505, 30).fillAndStroke('#f0f0f0', '#333333');
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(12).text(
      `JUMLAH: Rp ${Number(data.amount).toLocaleString('id-ID')}`,
      60,
      totalY + 8
    );

    // Tanda Tangan
    doc.fontSize(9).font('Helvetica').text('Pengelola Aprilia Kost', 400, totalY + 45, { align: 'center' });
    doc.moveDown(2.5);
    doc.text('( Pemilik Aprilia Kost )', 400, totalY + 85, { align: 'center' });

    doc.end();

    writeStream.on('finish', () => resolve(relativePath));
    writeStream.on('error', (err) => reject(err));
  });
}
