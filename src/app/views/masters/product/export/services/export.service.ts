import { Injectable } from '@angular/core';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ProductRow } from '../../models/product.model';
import { ExportOptions } from '../models/export.model';

@Injectable({
  providedIn: 'root'
})
export class ProductExportService {

  exportCatalog(products: ProductRow[], options: ExportOptions): void {
    const timestamp = new Date().toISOString().slice(0, 10);

    if (options.format === 'EXCEL') {
      this.exportToExcel(products, options, timestamp);
    } else {
      this.exportToPdf(products, options, timestamp);
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  // EXCEL EXPORT
  // ════════════════════════════════════════════════════════════════════════════
  private exportToExcel(products: ProductRow[], options: ExportOptions, timestamp: string): void {
    const rows = products.map((p, idx) => ({
      '#': idx + 1,
      'Product Name': p.Product_Name || '-',
      'Short Name': p.Short_Name || '-',
      'Product Code': p.Product_Code || '-',
      'Barcode': p.Barcode || '-',
      'Category': p.Category_Name || '-',
      'Unit': p.UOM_Name || '-',
      'Selling Price': Number(p.Selling_Price) || 0,
      'MRP': Number(p.MRP_Price) || 0,
      'Cost Price': Number(p.Cost_Price) || 0,
      'Takeaway Price': Number(p.Takeaway_Price) || Number(p.Selling_Price) || 0,
      'HSN Code': p.HSN_Code || '-',
      'GST %': p.GST_Name || '-',
      'Status': p.Is_Active === 'A' ? 'Active' : 'Inactive'
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);

    // Auto-fit column widths
    worksheet['!cols'] = [
      { wch: 6 },   // #
      { wch: 28 },  // Product Name
      { wch: 18 },  // Short Name
      { wch: 14 },  // Product Code
      { wch: 16 },  // Barcode
      { wch: 16 },  // Category
      { wch: 10 },  // Unit
      { wch: 14 },  // Selling Price
      { wch: 12 },  // MRP
      { wch: 12 },  // Cost Price
      { wch: 14 },  // Takeaway Price
      { wch: 12 },  // HSN Code
      { wch: 10 },  // GST %
      { wch: 10 }   // Status
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Products');

    const fileName = `SmartPOS_Product_Catalog_${timestamp}.xlsx`;
    XLSX.writeFile(workbook, fileName);
  }

  // ════════════════════════════════════════════════════════════════════════════
  // PDF EXPORT (Landscape A4, Full-Width Professional Layout)
  // ════════════════════════════════════════════════════════════════════════════
  private exportToPdf(products: ProductRow[], options: ExportOptions, timestamp: string): void {
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'pt',
      format: 'a4'
    });

    const pageWidth = doc.internal.pageSize.width;   // 841.89 pt
    const pageHeight = doc.internal.pageSize.height; // 595.28 pt
    const marginLeft = 36;
    const marginRight = 36;
    const branch = options.branchName || 'SmartPOS Enterprise';
    const totalCount = products.length;
    const generatedOn = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    // ── Header Title & Branding ──
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42); // #0f172a
    doc.text('SmartPOS - Product Catalog Report', marginLeft, 36);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139); // #64748b
    doc.text(
      `Branch: ${branch}   |   Generated on: ${generatedOn}   |   Total Products: ${totalCount}`,
      marginLeft,
      52
    );

    // ── Prepare table headers and rows ──
    const head = [
      [
        '#',
        'Product Name',
        'Barcode',
        'Category',
        'Unit',
        'Sale Price (Rs.)',
        'MRP (Rs.)',
        'HSN Code',
        'GST %',
        'Status'
      ]
    ];

    const body = products.map((p, idx) => {
      const salePrice = Number(p.Selling_Price || 0);
      const mrpPrice = Number(p.MRP_Price || 0);

      const hsn = (p.HSN_Code && p.HSN_Code.trim().toLowerCase() !== 'null') ? p.HSN_Code.trim() : '-';
      const gst = (p.GST_Name && p.GST_Name.trim().toLowerCase() !== 'null') ? p.GST_Name.trim() : '-';

      return [
        String(idx + 1),
        p.Product_Name || '-',
        p.Barcode || '-',
        p.Category_Name || '-',
        p.UOM_Name || '-',
        salePrice > 0 ? salePrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00',
        mrpPrice > 0 ? mrpPrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00',
        hsn,
        gst,
        p.Is_Active === 'A' ? 'Active' : 'Inactive'
      ];
    });

    // ── AutoTable Configuration (Total available width: 769.89 pt) ──
    autoTable(doc, {
      head: head,
      body: body,
      startY: 66,
      margin: { left: marginLeft, right: marginRight, bottom: 35 },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        textColor: [30, 41, 59], // #1e293b
        cellPadding: { top: 5, right: 6, bottom: 5, left: 6 },
        lineColor: [226, 232, 240], // #e2e8f0
        lineWidth: 0.5,
        valign: 'middle'
      },
      headStyles: {
        fillColor: [30, 64, 175], // #1e40af Professional Navy Blue
        textColor: [255, 255, 255],
        fontSize: 8.5,
        fontStyle: 'bold',
        halign: 'left',
        lineColor: [30, 64, 175],
        cellPadding: { top: 6, right: 6, bottom: 6, left: 6 }
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252] // #f8fafc subtle zebra row
      },
      columnStyles: {
        0: { cellWidth: 32, halign: 'center' },                 // #
        1: { cellWidth: 200, halign: 'left' },                  // Product Name
        2: { cellWidth: 85, halign: 'left' },                   // Barcode
        3: { cellWidth: 95, halign: 'left' },                   // Category
        4: { cellWidth: 45, halign: 'center' },                 // Unit
        5: { cellWidth: 85, halign: 'right', fontStyle: 'bold' }, // Sale Price (Rs.)
        6: { cellWidth: 80, halign: 'right' },                  // MRP (Rs.)
        7: { cellWidth: 58, halign: 'center' },                 // HSN Code
        8: { cellWidth: 45, halign: 'center' },                 // GST %
        9: { cellWidth: 44, halign: 'center' }                  // Status
      },
      didParseCell: (data) => {
        // Center-align header for centered/right columns
        if (data.section === 'head') {
          if ([0, 4, 7, 8, 9].includes(data.column.index)) {
            data.cell.styles.halign = 'center';
          } else if ([5, 6].includes(data.column.index)) {
            data.cell.styles.halign = 'right';
          }
        }
        // Status column badge styling
        if (data.section === 'body' && data.column.index === 9) {
          const val = String(data.cell.raw).toLowerCase();
          if (val === 'active') {
            data.cell.styles.textColor = [22, 101, 52]; // #166534 Dark Green
            data.cell.styles.fontStyle = 'bold';
          } else {
            data.cell.styles.textColor = [153, 27, 27]; // #991b1b Dark Red
          }
        }
      },
      didDrawPage: (data) => {
        // Clean professional footer
        const pageCount = (doc as any).internal.getNumberOfPages();
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(148, 163, 184); // #94a3b8

        doc.text(
          'SmartPOS - Product Master Catalog',
          marginLeft,
          pageHeight - 16
        );

        const pageStr = `Page ${data.pageNumber} of ${pageCount}`;
        doc.text(
          pageStr,
          pageWidth - marginRight - doc.getTextWidth(pageStr),
          pageHeight - 16
        );
      }
    });

    const fileName = `SmartPOS_Product_Catalog_${timestamp}.pdf`;
    doc.save(fileName);
  }
}
