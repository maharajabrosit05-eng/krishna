import { Injectable } from '@angular/core';
import * as XLSX from 'xlsx';
import {
  ProductFieldDefinition,
  ColumnMapping,
  ParsedExcelGrid,
  ParsedProductItem,
  DuplicateCriterionOption,
  DuplicateMatchInfo
} from '../models/bulk-import.model';

@Injectable({
  providedIn: 'root'
})
export class BulkImportService {

  // ── BILLMAN FIELD DEFINITIONS & SYNONYM DICTIONARY ───────────────────────────
  readonly FIELD_DEFINITIONS: ProductFieldDefinition[] = [
    {
      key: 'Product_Name',
      label: 'Product Name',
      required: true,
      example: 'Black Forest Cake 1Kg',
      description: 'Display and billing name',
      synonyms: [
        'name', 'product', 'item', 'item name', 'product name', 'description of goods',
        'particulars', 'item_name', 'product_name', 'product title', 'item title'
      ]
    },
    {
      key: 'Barcode',
      label: 'Barcode / EAN',
      required: false,
      example: '8901234567890',
      description: 'Barcode number for scanner search',
      synonyms: [
        'barcode', 'ean', 'upc', 'bar code', 'item code', 'code', 'label barcode',
        'sku', 'product code', 'barcode number', 'barcode_number'
      ]
    },
    {
      key: 'Category_Name',
      label: 'Category',
      required: false,
      example: 'Cakes',
      description: 'Product category',
      synonyms: [
        'category', 'cat', 'group', 'product group', 'department', 'item category',
        'category name', 'category_name', 'cat name'
      ]
    },
    {
      key: 'UOM_Name',
      label: 'Unit / UOM',
      required: false,
      example: 'KG',
      description: 'Unit of measure (KG, PCS, NOS, BOX)',
      synonyms: [
        'unit', 'uom', 'unit of measure', 'measure', 'pkg', 'unit name',
        'uom name', 'unit_name', 'units'
      ]
    },
    {
      key: 'Selling_Price',
      label: 'Selling Price (Rate)',
      required: false,
      example: '450.00',
      description: 'Standard sale price (auto-falls back to MRP if omitted)',
      type: 'number',
      synonyms: [
        'sale price', 'selling price', 'price', 'rate', 'sale rate', 'retail price',
        'sp', 'sales rate', 'selling_price', 'sale_price', 'amount', 'unit price',
        'frate', 'fsalrate', 'fsalerate', 'fprice', 'salerate', 'srate', 'sales_rate'
      ]
    },
    {
      key: 'MRP_Price',
      label: 'MRP Price',
      required: false,
      example: '500.00',
      description: 'Maximum retail price',
      type: 'number',
      synonyms: [
        'mrp', 'max retail price', 'maximum retail price', 'mrp price',
        'mrp_price', 'max price', 'm.r.p', 'fmrp'
      ]
    },
    {
      key: 'Cost_Price',
      label: 'Cost / Purchase Price',
      required: false,
      example: '320.00',
      description: 'Purchase cost price',
      type: 'number',
      synonyms: [
        'cost price', 'purchase price', 'cost', 'buy price', 'purchase rate',
        'cost_price', 'cp', 'buying price', 'fcost', 'fcostrate', 'purrate', 'pur_rate'
      ]
    },
    {
      key: 'Takeaway_Price',
      label: 'Takeaway Price',
      required: false,
      example: '450.00',
      description: 'Special takeaway price',
      type: 'number',
      synonyms: [
        'takeaway price', 'take away price', 'parcel price', 'takeaway',
        'takeaway_price', 'take away', 'parcel rate', 'parcel_rate'
      ]
    },
    {
      key: 'HSN_Code',
      label: 'HSN / SAC Code',
      required: false,
      example: '1905',
      description: 'Tax classification code',
      synonyms: ['hsn', 'hsn code', 'sac', 'hsn/sac', 'hsn_code', 'sac code', 'fhsn']
    },
    {
      key: 'GST_Name',
      label: 'GST %',
      required: false,
      example: '5%',
      description: 'GST tax rate applied to item',
      synonyms: [
        'gst', 'gst%', 'tax', 'tax%', 'tax percent', 'tax rate', 'gst rate',
        'gst_name', 'gst percentage', 'tax rate %', 'fgst', 'ftax', 'ftaxper'
      ]
    },
    {
      key: 'Short_Name',
      label: 'Short Name / Alias',
      required: false,
      example: 'BF Cake',
      description: 'Short alias for thermal KOT and quick search',
      synonyms: ['short name', 'alias', 'nick name', 'short_name', 'alt name', 'print name', 'fprintname', 'fshortname']
    },
    {
      key: 'Kitchen_Name',
      label: 'Kitchen / Department',
      required: false,
      example: 'Bakery Kitchen',
      description: 'Preparation station for KOT routing',
      synonyms: ['kitchen', 'kitchen name', 'kitchen_name', 'dept', 'department', 'station', 'kot kitchen', 'prep station']
    },
    {
      key: 'Variant_Name',
      label: 'Variant / Portion',
      required: false,
      example: '500gm / 1Kg / Full',
      description: 'Product size or portion variant',
      synonyms: ['variant', 'variant name', 'variant_name', 'portion', 'size', 'type', 'weight']
    }
  ];

  // ── BILLMAN DJB2 HEADER FINGERPRINT HASH ─────────────────────────────────────
  /**
   * Produces a stable hash of the uploaded column headers.
   * If the user re-uploads an Excel file with the same layout later,
   * their previously approved mapping is automatically remembered!
   */
  headerFingerprint(headers: string[]): string {
    const normalized = headers
      .map(h => String(h || '').toLowerCase().trim().replace(/\s+/g, ' '))
      .join('|');
    let hash = 5381;
    for (let i = 0; i < normalized.length; i++) {
      hash = ((hash << 5) + hash + normalized.charCodeAt(i)) >>> 0;
    }
    return `${hash.toString(16)}-${headers.length}`;
  }

  // ── BILLMAN FUZZY AUTO-MAPPING ALGORITHM ─────────────────────────────────────
  /**
   * Automatically pairs Excel columns to SmartPOS database fields using
   * multi-tier fuzzy synonym matching and score ranking.
   */
  autoMatchColumns(headers: string[]): { mapping: ColumnMapping; matchCount: number } {
    const normalize = (val: string) =>
      String(val || '')
        .toLowerCase()
        .trim()
        .replace(/[_\-./]+/g, ' ')
        .replace(/\s+/g, ' ');

    const normHeaders = headers.map(normalize);
    const candidateMatches: Array<{ fieldKey: string; colIdx: number; score: number }> = [];

    for (const field of this.FIELD_DEFINITIONS) {
      for (let c = 0; c < normHeaders.length; c++) {
        const header = normHeaders[c];
        if (!header) continue;

        let bestScore = 0;
        for (const synonym of field.synonyms) {
          const normSyn = normalize(synonym);
          if (header === normSyn) {
            // Exact 100% match
            bestScore = Math.max(bestScore, 100);
          } else if (header.startsWith(normSyn) || normSyn.startsWith(header)) {
            // Prefix match
            bestScore = Math.max(bestScore, 85);
          } else if (header.includes(normSyn) || normSyn.includes(header)) {
            // Substring match
            bestScore = Math.max(bestScore, 60 + Math.min(25, normSyn.length));
          }
        }

        if (bestScore > 0) {
          candidateMatches.push({
            fieldKey: field.key,
            colIdx: c,
            score: bestScore
          });
        }
      }
    }

    // Sort by highest score first
    candidateMatches.sort((a, b) => b.score - a.score);

    const mapping: ColumnMapping = {};
    for (const field of this.FIELD_DEFINITIONS) {
      mapping[field.key] = null;
    }

    const assignedColumns = new Set<number>();
    let matchCount = 0;

    for (const match of candidateMatches) {
      if (mapping[match.fieldKey] === null && !assignedColumns.has(match.colIdx)) {
        mapping[match.fieldKey] = match.colIdx;
        assignedColumns.add(match.colIdx);
        matchCount++;
      }
    }

    return { mapping, matchCount };
  }

  // ── MAPPING PERSISTENCE (LocalStorage) ───────────────────────────────────────
  saveMapping(fingerprint: string, mapping: ColumnMapping): void {
    if (typeof localStorage === 'undefined' || !fingerprint) return;
    try {
      localStorage.setItem(`smartpos_import_map_${fingerprint}`, JSON.stringify(mapping));
    } catch (_) { }
  }

  getSavedMapping(fingerprint: string): ColumnMapping | null {
    if (typeof localStorage === 'undefined' || !fingerprint) return null;
    try {
      const saved = localStorage.getItem(`smartpos_import_map_${fingerprint}`);
      return saved ? JSON.parse(saved) : null;
    } catch (_) {
      return null;
    }
  }

  // ── EXCEL & CSV FILE PARSER ──────────────────────────────────────────────────
  async parseExcelFile(file: File): Promise<ParsedExcelGrid> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = (e: any) => {
        try {
          const buffer = e.target.result;
          const workbook = XLSX.read(buffer, { type: 'binary', cellDates: true });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];

          // Parse raw rows as 2D array
          const rawGrid: any[][] = XLSX.utils.sheet_to_json(worksheet, {
            header: 1,
            defval: '',
            blankrows: false
          });

          if (!rawGrid || rawGrid.length === 0) {
            return reject(new Error('Uploaded file is completely empty!'));
          }

          // First row = headers
          const rawHeaders = (rawGrid[0] || []).map(h => String(h || '').trim());
          const rows = rawGrid.slice(1).filter(r => r.some((c: any) => String(c || '').trim() !== ''));

          if (rows.length === 0) {
            return reject(new Error('File contains headers but has zero data rows!'));
          }

          const fingerprint = this.headerFingerprint(rawHeaders);

          resolve({
            headers: rawHeaders,
            rows: rows,
            fingerprint: fingerprint,
            fileName: file.name,
            totalRows: rows.length
          });
        } catch (err) {
          reject(new Error('Failed to read Excel/CSV file: ' + (err as any)?.message));
        }
      };

      reader.onerror = () => reject(new Error('Failed to open file.'));
      reader.readAsBinaryString(file);
    });
  }

  // ── ROW TRANSFORMATION & LOOKUP RESOLUTION ──────────────────────────────────
  transformRows(
    grid: ParsedExcelGrid,
    mapping: ColumnMapping,
    lookups: {
      categories: any[];
      uoms: any[];
      gsts: any[];
      hsns: any[];
      defaultBranchCodes: string;
    }
  ): ParsedProductItem[] {
    const results: ParsedProductItem[] = [];

    // Helper to safely get properties case-insensitively
    const getValCase = (obj: any, ...keys: string[]): string => {
      if (!obj) return '';
      for (const k of keys) {
        if (obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '') {
          return String(obj[k]).trim();
        }
      }
      for (const k of Object.keys(obj)) {
        for (const target of keys) {
          if (k.toLowerCase() === target.toLowerCase()) {
            const v = obj[k];
            if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
          }
        }
      }
      return '';
    };

    // 1. Resolve Default UOM (PCS / NOS / or first active UOM)
    let defaultUomObj = (lookups.uoms || []).find(u => {
      const n = getValCase(u, 'Uom_Name', 'UOM_Name', 'Name').toLowerCase();
      const c = getValCase(u, 'Uom_Code', 'UOM_Code', 'Code').toLowerCase();
      return n === 'pcs' || c === 'pcs' || n === 'nos' || c === 'nos' || n === 'pieces' || n === 'piece';
    }) || ((lookups.uoms && lookups.uoms.length > 0) ? lookups.uoms[0] : null);

    const defaultUomCode = (defaultUomObj ? getValCase(defaultUomObj, 'Uom_Code', 'UOM_Code', 'Code') : '') || 'U00001';
    const defaultUomName = (defaultUomObj ? getValCase(defaultUomObj, 'Uom_Name', 'UOM_Name', 'Name') : '') || 'PCS';

    // 2. Resolve Default Category (General / Others / or first active category)
    let defaultCatObj = (lookups.categories || []).find(c => {
      const n = getValCase(c, 'Category_Name', 'Name').toLowerCase();
      return n === 'general' || n === 'others' || n === 'all' || n === 'misc' || n === 'sweets';
    }) || ((lookups.categories && lookups.categories.length > 0) ? lookups.categories[0] : null);

    const defaultCatCode = (defaultCatObj ? getValCase(defaultCatObj, 'Category_Code', 'Code') : '') || 'C00001';
    const defaultCatName = (defaultCatObj ? getValCase(defaultCatObj, 'Category_Name', 'Name') : '') || 'General';

    grid.rows.forEach((row, idx) => {
      const getVal = (fieldKey: string): string => {
        const colIdx = mapping[fieldKey];
        if (colIdx === null || colIdx === undefined) return '';
        const val = row[colIdx];
        return val !== null && val !== undefined ? String(val).trim() : '';
      };

      const getNum = (fieldKey: string, fallback = 0): number => {
        const str = getVal(fieldKey);
        if (!str) return fallback;
        const cleaned = str.replace(/[₹$,]/g, '').trim();
        const num = parseFloat(cleaned);
        return isNaN(num) ? fallback : num;
      };

      const errors: string[] = [];
      const prodName = getVal('Product_Name');

      let sellingPrice = getNum('Selling_Price', -1);
      const mrp = getNum('MRP_Price', -1);

      // Auto-fallback: if Selling Price is omitted, derive from MRP, or default to 0
      if (sellingPrice < 0 && mrp >= 0) {
        sellingPrice = mrp;
      } else if (sellingPrice < 0) {
        sellingPrice = 0;
      }

      const finalMrp = mrp >= 0 ? mrp : sellingPrice;

      if (!prodName) {
        errors.push('Product Name is required');
      }
      if (sellingPrice < 0) {
        errors.push('Selling Price cannot be negative');
      }

      // Match Category (falls back safely to default Category so backend never rejects)
      const catText = getVal('Category_Name').toLowerCase();
      let matchedCategory = null;
      if (catText) {
        matchedCategory = (lookups.categories || []).find(c => {
          const n = getValCase(c, 'Category_Name', 'Name').toLowerCase();
          const cCode = getValCase(c, 'Category_Code', 'Code').toLowerCase();
          return n === catText || cCode === catText;
        });
      }
      const finalCategoryCode = (matchedCategory ? getValCase(matchedCategory, 'Category_Code', 'Code') : '') || defaultCatCode || 'C00001';
      const finalCategoryName = (matchedCategory ? getValCase(matchedCategory, 'Category_Name', 'Name') : '') || getVal('Category_Name') || defaultCatName || 'General';

      // Match UOM (falls back safely to PCS/default UOM so backend never rejects)
      const uomText = getVal('UOM_Name').toLowerCase();
      let matchedUOM = null;
      if (uomText) {
        matchedUOM = (lookups.uoms || []).find(u => {
          const n = getValCase(u, 'Uom_Name', 'UOM_Name', 'Name').toLowerCase();
          const cCode = getValCase(u, 'Uom_Code', 'UOM_Code', 'Code').toLowerCase();
          return n === uomText || cCode === uomText;
        });
      }
      const finalUomCode = (matchedUOM ? getValCase(matchedUOM, 'Uom_Code', 'UOM_Code', 'Code') : '') || defaultUomCode || 'U00001';
      const finalUomName = (matchedUOM ? getValCase(matchedUOM, 'Uom_Name', 'UOM_Name', 'Name') : '') || getVal('UOM_Name') || defaultUomName || 'PCS';

      // Match GST
      const cleanGstStr = getVal('GST_Name').replace(/[^\d.]/g, '').trim();
      const gstText = getVal('GST_Name').toLowerCase().replace('%', '').trim();
      let matchedGST = (lookups.gsts || []).find(g => {
        const n = getValCase(g, 'Gst_Name', 'Name').toLowerCase().replace('%', '').trim();
        const pct = (g.Gst_Percentage ?? g.Percentage ?? '').toString().replace('%', '').trim();
        return (cleanGstStr && (n === cleanGstStr || pct === cleanGstStr)) || n === gstText;
      });

      const cost = getNum('Cost_Price', 0);
      const takeaway = getNum('Takeaway_Price', sellingPrice > 0 ? sellingPrice : 0);

      results.push({
        rowNum: idx + 1,
        isValid: errors.length === 0,
        errors: errors,
        product: {
          Product_Name: prodName,
          Short_Name: getVal('Short_Name') || prodName,
          Barcode: getVal('Barcode') || null,
          Category_Code: finalCategoryCode,
          Category_Name: finalCategoryName,
          UOM_Code: finalUomCode,
          UOM_Name: finalUomName,
          Selling_Price: sellingPrice > 0 ? sellingPrice : 0,
          MRP_Price: finalMrp,
          Cost_Price: cost,
          Takeaway_Price: takeaway,
          Zomato_Price: sellingPrice > 0 ? sellingPrice : 0,
          Swiggy_Price: sellingPrice > 0 ? sellingPrice : 0,
          HSN_Code: getVal('HSN_Code') || null,
          GST_Code: matchedGST ? getValCase(matchedGST, 'Gst_Code', 'Code') : null,
          GST_Name: matchedGST ? getValCase(matchedGST, 'Gst_Name', 'Name') : (getVal('GST_Name') || null),
          Kitchen_Name: getVal('Kitchen_Name') || null,
          Variant_Name: getVal('Variant_Name') || null,
          Is_Taxable: matchedGST ? 'Y' : 'N',
          Tax_Inclusive: 'N',
          Is_Stock_Item: 'N',
          Is_Available: 'Y',
          Is_Active: 'A',
          Branch_Codes: lookups.defaultBranchCodes || 'ALL'
        }
      });
    });

    return results;
  }

  // ── DOWNLOAD PROFESSIONAL SAMPLE EXCEL TEMPLATE ──────────────────────────────
  generateSampleExcelTemplate(): void {
    const templateData = [
      {
        'Product Name *': 'Black Forest Cake 1Kg',
        'Barcode': '8901234567890',
        'Category': 'Cakes',
        'Unit': 'KG',
        'Selling Price *': 450.00,
        'MRP': 500.00,
        'Cost Price': 320.00,
        'Takeaway Price': 450.00,
        'Zomato Price': 520.00,
        'Swiggy Price': 520.00,
        'HSN Code': '1905',
        'GST %': '5%',
        'Short Name': 'BF Cake'
      },
      {
        'Product Name *': 'Chocolate Truffle Pastry',
        'Barcode': '8901234567891',
        'Category': 'Pastries',
        'Unit': 'PCS',
        'Selling Price *': 80.00,
        'MRP': 90.00,
        'Cost Price': 45.00,
        'Takeaway Price': 80.00,
        'Zomato Price': 95.00,
        'Swiggy Price': 95.00,
        'HSN Code': '1905',
        'GST %': '5%',
        'Short Name': 'Choc Truffle'
      },
      {
        'Product Name *': 'Special Veg Puff',
        'Barcode': '8901234567892',
        'Category': 'Snacks',
        'Unit': 'PCS',
        'Selling Price *': 25.00,
        'MRP': 25.00,
        'Cost Price': 14.00,
        'Takeaway Price': 25.00,
        'Zomato Price': 30.00,
        'Swiggy Price': 30.00,
        'HSN Code': '1905',
        'GST %': '5%',
        'Short Name': 'Veg Puff'
      },
      {
        'Product Name *': 'South Indian Filter Coffee',
        'Barcode': '8901234567893',
        'Category': 'Beverages',
        'Unit': 'CUP',
        'Selling Price *': 35.00,
        'MRP': 35.00,
        'Cost Price': 12.00,
        'Takeaway Price': 40.00,
        'Zomato Price': 45.00,
        'Swiggy Price': 45.00,
        'HSN Code': '2101',
        'GST %': '5%',
        'Short Name': 'Filter Coffee'
      }
    ];

    const worksheet = XLSX.utils.json_to_sheet(templateData);

    // Auto-fit column widths
    worksheet['!cols'] = [
      { wch: 30 }, // Product Name
      { wch: 18 }, // Barcode
      { wch: 16 }, // Category
      { wch: 10 }, // Unit
      { wch: 16 }, // Selling Price
      { wch: 12 }, // MRP
      { wch: 12 }, // Cost Price
      { wch: 16 }, // Takeaway Price
      { wch: 15 }, // Zomato Price
      { wch: 15 }, // Swiggy Price
      { wch: 12 }, // HSN Code
      { wch: 10 }, // GST %
      { wch: 18 }  // Short Name
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Products');

    XLSX.writeFile(workbook, 'SmartPOS_Product_Bulk_Import_Template.xlsx');
  }

  // ── DYNAMIC COMPOSITE DUPLICATE CRITERIA & ENGINE ────────────────────────────
  getDefaultDuplicateCriteria(): DuplicateCriterionOption[] {
    return [
      {
        key: 'Product_Name',
        fieldKey: 'Product_Name',
        label: 'Product Name',
        description: 'Match product name (case-insensitive)',
        checked: true
      },
      {
        key: 'UOM_Code',
        fieldKey: 'UOM_Name',
        label: 'Unit / UOM',
        description: 'Match unit of measure (KG, PCS)',
        checked: true
      },
      {
        key: 'Selling_Price',
        fieldKey: 'Selling_Price',
        label: 'Selling Price (Rate)',
        description: 'Match selling price (Tea ₹15 vs ₹20)',
        checked: false
      },
      {
        key: 'Barcode',
        fieldKey: 'Barcode',
        label: 'Barcode / EAN',
        description: 'Match product barcode / EAN',
        checked: false
      },
      {
        key: 'Category_Code',
        fieldKey: 'Category_Name',
        label: 'Category',
        description: 'Match category classification',
        checked: false
      },
      {
        key: 'MRP_Price',
        fieldKey: 'MRP_Price',
        label: 'MRP Price',
        description: 'Match maximum retail price',
        checked: false
      },
      {
        key: 'HSN_Code',
        fieldKey: 'HSN_Code',
        label: 'HSN / SAC Code',
        description: 'Match HSN / SAC taxation code',
        checked: false
      },
      {
        key: 'GST_Code',
        fieldKey: 'GST_Name',
        label: 'GST Rate',
        description: 'Match GST tax percentage',
        checked: false
      }
    ];
  }

  evaluateDuplicates(
    items: ParsedProductItem[],
    existingProducts: any[] = [],
    criteria: DuplicateCriterionOption[] = []
  ): { items: ParsedProductItem[]; duplicates: DuplicateMatchInfo[] } {
    const activeCriteria = criteria.filter(c => c.checked);
    const duplicates: DuplicateMatchInfo[] = [];

    // Reset duplicate flags on all items
    items.forEach(item => {
      item.isDuplicate = false;
      item.duplicateMatch = undefined;
    });

    if (activeCriteria.length === 0) {
      return { items, duplicates };
    }

    const seenInFile = new Map<string, ParsedProductItem>();

    const getProp = (obj: any, ...keys: string[]): any => {
      if (!obj) return null;
      for (const k of keys) {
        if (obj[k] !== undefined && obj[k] !== null) return obj[k];
        const lower = k.toLowerCase();
        for (const actualKey of Object.keys(obj)) {
          if (actualKey.toLowerCase() === lower && obj[actualKey] !== undefined && obj[actualKey] !== null) {
            return obj[actualKey];
          }
        }
      }
      return null;
    };

    items.forEach(item => {
      if (!item.isValid) return;

      const p = item.product;
      const reasons: string[] = [];

      // 1. Check against existing catalog products (DB)
      let matchedExisting: any = null;

      for (const existing of existingProducts) {
        let isMatch = true;
        const currentReasons: string[] = [];

        for (const crit of activeCriteria) {
          switch (crit.key) {
            case 'Product_Name': {
              const pName = (p.Product_Name || '').trim().toUpperCase();
              const eName = (getProp(existing, 'Product_Name', 'productName') || '').trim().toUpperCase();
              if (pName && eName && pName === eName) {
                currentReasons.push(`Name Match: "${p.Product_Name}"`);
              } else {
                isMatch = false;
              }
              break;
            }
            case 'Selling_Price': {
              const pPrice = Number(p.Selling_Price || 0);
              const ePrice = Number(getProp(existing, 'Selling_Price', 'sellingPrice') || 0);
              if (pPrice === ePrice) {
                currentReasons.push(`Price: ₹${pPrice}`);
              } else {
                isMatch = false;
              }
              break;
            }
            case 'MRP_Price': {
              const pMrp = Number(p.MRP_Price || 0);
              const eMrp = Number(getProp(existing, 'MRP_Price', 'mrpPrice') || 0);
              if (pMrp === eMrp) {
                currentReasons.push(`MRP: ₹${pMrp}`);
              } else {
                isMatch = false;
              }
              break;
            }
            case 'Barcode': {
              const pBar = (p.Barcode || '').trim();
              const eBar = (getProp(existing, 'Barcode', 'barcode') || '').trim();
              if (pBar && eBar) {
                if (pBar === eBar) {
                  currentReasons.push(`Barcode: ${pBar}`);
                } else {
                  isMatch = false;
                }
              }
              break;
            }
            case 'UOM_Code': {
              const pUom = (p.UOM_Code || '').trim().toUpperCase();
              const pUomN = (p.UOM_Name || '').trim().toUpperCase();
              const eUom = (getProp(existing, 'UOM_Code', 'uomCode') || '').trim().toUpperCase();
              const eUomN = (getProp(existing, 'UOM_Name', 'uomName') || '').trim().toUpperCase();

              const uomMatched = (pUom && eUom && pUom === eUom) ||
                (pUomN && eUomN && pUomN === eUomN) ||
                (pUom && eUomN && pUom === eUomN) ||
                (pUomN && eUom && pUomN === eUom) ||
                (!pUom && !eUom); // both default/empty
              if (uomMatched) {
                currentReasons.push(`Unit: ${p.UOM_Name || p.UOM_Code || 'Match'}`);
              } else {
                isMatch = false;
              }
              break;
            }
            case 'Category_Code': {
              const pCat = (p.Category_Code || '').trim().toUpperCase();
              const pCatN = (p.Category_Name || '').trim().toUpperCase();
              const eCat = (getProp(existing, 'Category_Code', 'categoryCode') || '').trim().toUpperCase();
              const eCatN = (getProp(existing, 'Category_Name', 'categoryName') || '').trim().toUpperCase();

              const catMatched = (pCat && eCat && pCat === eCat) ||
                (pCatN && eCatN && pCatN === eCatN) ||
                (pCat && eCatN && pCat === eCatN) ||
                (pCatN && eCat && pCatN === eCat) ||
                (!pCat && !eCat);
              if (catMatched) {
                currentReasons.push(`Category: ${p.Category_Name || p.Category_Code || 'Match'}`);
              } else {
                isMatch = false;
              }
              break;
            }
            case 'HSN_Code': {
              const pHsn = (p.HSN_Code || '').trim();
              const eHsn = (getProp(existing, 'HSN_Code', 'hsnCode') || '').trim();
              if (pHsn && eHsn) {
                if (pHsn === eHsn) {
                  currentReasons.push(`HSN: ${pHsn}`);
                } else {
                  isMatch = false;
                }
              }
              break;
            }
            case 'GST_Code': {
              const pGst = (p.GST_Code || p.GST_Name || '').trim().toUpperCase();
              const eGst = (getProp(existing, 'GST_Code', 'gstCode', 'GST_Name', 'gstName') || '').trim().toUpperCase();
              if (pGst && eGst) {
                if (pGst === eGst) {
                  currentReasons.push(`GST: ${pGst}`);
                } else {
                  isMatch = false;
                }
              }
              break;
            }
          }

          if (!isMatch) break;
        }

        if (isMatch) {
          matchedExisting = existing;
          reasons.push(...currentReasons);
          break;
        }
      }

      if (matchedExisting) {
        const matchInfo: DuplicateMatchInfo = {
          rowNum: item.rowNum,
          productName: p.Product_Name,
          sellingPrice: p.Selling_Price,
          mrpPrice: p.MRP_Price,
          barcode: p.Barcode || undefined,
          uomName: p.UOM_Name || undefined,
          categoryName: p.Category_Name || undefined,
          matchedProductCode: getProp(matchedExisting, 'Product_Code', 'productCode') || 'EXISTING',
          matchedProductName: getProp(matchedExisting, 'Product_Name', 'productName') || p.Product_Name,
          matchedSellingPrice: getProp(matchedExisting, 'Selling_Price', 'sellingPrice'),
          matchedUom: getProp(matchedExisting, 'UOM_Name', 'uomName'),
          matchedBarcode: getProp(matchedExisting, 'Barcode', 'barcode'),
          matchedReasons: reasons,
          source: 'EXISTING_DB'
        };

        item.isDuplicate = true;
        item.duplicateMatch = matchInfo;
        duplicates.push(matchInfo);
        return;
      }

      // 2. Intra-file duplicate check (same item twice inside uploaded Excel)
      const fileKeyParts = activeCriteria.map(crit => {
        switch (crit.key) {
          case 'Product_Name': return (p.Product_Name || '').trim().toUpperCase();
          case 'Selling_Price': return Number(p.Selling_Price || 0).toString();
          case 'MRP_Price': return Number(p.MRP_Price || 0).toString();
          case 'Barcode': return (p.Barcode || '').trim();
          case 'UOM_Code': return (p.UOM_Code || p.UOM_Name || '').trim().toUpperCase();
          case 'Category_Code': return (p.Category_Code || p.Category_Name || '').trim().toUpperCase();
          case 'HSN_Code': return (p.HSN_Code || '').trim();
          case 'GST_Code': return (p.GST_Code || p.GST_Name || '').trim().toUpperCase();
          default: return '';
        }
      });
      const fileKey = fileKeyParts.join('||');

      if (seenInFile.has(fileKey)) {
        const previousItem = seenInFile.get(fileKey)!;
        const matchInfo: DuplicateMatchInfo = {
          rowNum: item.rowNum,
          productName: p.Product_Name,
          sellingPrice: p.Selling_Price,
          mrpPrice: p.MRP_Price,
          barcode: p.Barcode || undefined,
          uomName: p.UOM_Name || undefined,
          categoryName: p.Category_Name || undefined,
          matchedProductCode: `Row #${previousItem.rowNum}`,
          matchedProductName: previousItem.product.Product_Name,
          matchedSellingPrice: previousItem.product.Selling_Price,
          matchedUom: previousItem.product.UOM_Name || undefined,
          matchedBarcode: previousItem.product.Barcode || undefined,
          matchedReasons: [`Duplicate of Row #${previousItem.rowNum} in this file`],
          source: 'INTRA_FILE'
        };

        item.isDuplicate = true;
        item.duplicateMatch = matchInfo;
        duplicates.push(matchInfo);
      } else {
        seenInFile.set(fileKey, item);
      }
    });

    return { items, duplicates };
  }
}

