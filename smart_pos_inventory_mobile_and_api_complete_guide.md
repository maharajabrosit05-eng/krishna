# 🍽️ Smart POS & Kitchen Inventory — Complete Master Guide & Architecture
**Document Version:** 3.0 (Master Unified Edition)  
**Target Audience:** Mobile App Developer (Flutter/React Native), Backend Engineers, QA Testers  
**Base URL:** `http://localhost:5153`  
**Database:** `ADMIN_BITHOTEL`  
**Test Branch Code:** `B00001` (AARA FOODS)  
**Zero-Frontend Invariant:** All calculations (conversions, ledger balances, recipe BOM deductions, tax, cost updates, and valuations) are executed **100% dynamically in the C# Backend and SQL Stored Procedures**. Mobile and Web frontends ONLY send parameters and render responses.

---

# 📑 TABLE OF CONTENTS
1. [Architecture Overview & Mobile App Invariant](#-1-architecture-overview--mobile-app-invariant)
2. [A Day at AARA FOODS Restaurant (Real-Time Story)](#-2-a-day-at-aara-foods-restaurant-real-time-story)
3. [Plain-Text Mathematical Calculations (6 Core Math Engines)](#-3-plain-text-mathematical-calculations-6-core-math-engines)
4. [UOM Conversion Engine (50 Litres -> 50,000 ML & KG -> Grams)](#-4-uom-conversion-engine-bulk--base-units)
5. [Core Master Reference Codes](#-5-core-master-reference-codes)
6. [Complete Step-by-Step API Testing & SQL Verification Guide (Steps 0 to 10)](#-6-complete-step-by-step-api-testing--sql-verification)

---

# 🏗️ 1. Architecture Overview & Mobile App Invariant

```mermaid
flowchart TD
    subgraph MobileApp["📱 Mobile App (Flutter / Android / iOS UI)"]
        M1["1. Supplier & Item Master Input"]
        M2["2. Purchase Inward (Stock In)"]
        M3["3. Recipe BOM Formula Setup"]
        M4["4. Food Order (KOT) & Billing"]
        M5["5. Kitchen Production & Wastage"]
    end

    subgraph BackendAPI["⚙️ C# ASP.NET Core API (Central Brain)"]
        API1["POST /api/inventory/supplier/save"]
        API2["POST /api/inventory/item/save"]
        API3["POST /api/inventory/purchase/save"]
        API4["POST /api/inventory/recipe/save"]
        API5["POST /api/inventory/production/save"]
        API6["POST /api/kot/SaveBill"]
        API7["POST /api/inventory/wastage/save"]
    end

    subgraph Database["🗄️ SQL Server Database (Live Tables & Stock Ledger)"]
        T1["INV_Supplier_Master"]
        T2["INV_Item_Master"]
        T3["INV_Purchase_Main & Details"]
        T4["INV_Recipe_BOM"]
        T5["INV_Stock_Ledger (Running Balance)"]
        T6["INV_Kitchen_Production"]
        T7["INV_Wastage_Main & Details"]
    end

    M1 --> API1 & API2
    M2 --> API3
    M3 --> API4
    M4 --> API6
    M5 --> API5 & API7

    API1 --> T1
    API2 --> T2
    API3 --> T3 & T5
    API4 --> T4
    API5 --> T6 & T5
    API6 --> T5
    API7 --> T7 & T5
```

---

# 📖 2. A Day at AARA FOODS Restaurant (Real-Time Story)

```mermaid
journey
    title A Day in Restaurant Inventory Life (Real-Time API Journey)
    section 1. Morning Setup (06:00 AM)
      Register Supplier Murugan: 5: Manager
      Register Raw Materials (Tea, Milk, Sugar): 5: Manager
    section 2. Delivery Inward (06:30 AM)
      Stock Purchase Delivery (2kg Tea, 10L Milk, 5kg Sugar): 5: Supplier & Manager
    section 3. Kitchen Recipe (07:00 AM)
      Chef sets 1 Cup Tea Formula (5g + 100ml + 10g): 5: Head Chef
    section 4. Cooking & POS Sale (08:00 AM)
      Kitchen Prep 5 Cups Tea (Stock Auto-minus): 5: Chef
      Customer Bills 2 Cups Tea in POS (Live deduction): 5: Cashier
    section 5. Wastage & Audit (10:00 AM)
      Milk Spillage (200ml Wastage Entry): 4: Helper & Chef
      Physical Sugar Audit (-50g Adjustment): 4: Manager
    section 6. Night Closing (10:00 PM)
      Low Stock Warning Alerts: 5: Mobile App
      Day-End Inventory Valuation & Profit Report: 5: Owner
```

### ⏰ 06:00 AM — Chapter 1: Supplier & Raw Material Registration
Hotel opens. Hotel Manager Karthik opens the mobile app.
1. **Vendor Registration**: Supplier **Sri Murugan Traders** arrives with morning milk and tea supplies. Manager registers them in the app.
   * **API Call:** `POST /api/inventory/supplier/save`
   * **Result:** Backend auto-generates `SUP00001`.
2. **Raw Material Items Setup**: Manager registers 3 essential kitchen ingredients:
   * **API Call:** `POST /api/inventory/item/save`
   * `RAW00001` -> TEA POWDER (Unit: GMS, Base Cost: ₹0.80/g, Alert Level: 500g)
   * `RAW00002` -> MILK (Unit: ML, Base Cost: ₹0.06/ml, Alert Level: 2000ml)
   * `RAW00003` -> SUGAR (Unit: GMS, Base Cost: ₹0.05/g, Alert Level: 500g)

### ⏰ 06:30 AM — Chapter 2: Morning Stock Purchase Inward (Stock In)
Supplier Murugan delivers goods: 2,000g Tea Powder (2 KG), 10,000ml Milk (10 Litres), and 5,000g Sugar (5 KG) with invoice `INV-MURUGAN-991` (Total ₹2,542.50).
* **API Call:** `POST /api/inventory/purchase/save`
* **Behind the Scenes:** Invoice is saved in `INV_Purchase_Main` and Stock Ledger is credited:
  * Tea Powder: +2000g -> Current Stock: **2000 GMS**
  * Milk: +10000ml -> Current Stock: **10000 ML**
  * Sugar: +5000g -> Current Stock: **5000 GMS**

### ⏰ 07:00 AM — Chapter 3: Chef Sets Recipe Formula (BOM)
Head Chef locks the formula for 1 cup of **TEA (`P00044`)**:
* **Formula:** 1 Cup Tea = 5g Tea Powder + 100ml Milk + 10g Sugar
* **API Call:** `POST /api/inventory/recipe/save`
* **Costing Calculation:** (5g x 0.80) + (100ml x 0.06) + (10g x 0.05) = **₹10.50 making cost**. POS selling price is ₹20.00, yielding **₹9.50 profit per cup**.

### ⏰ 07:30 AM — Chapter 4: Kitchen Batch Production (5 Cups Tea Prep)
Chef prepares a batch of 5 cups Tea in a kettle:
* **API Call:** `POST /api/inventory/production/save` (`Produced_Qty: 5`)
* **Stock Auto-Deduction:**
  * Tea: 2000 - (5 x 5g) = **1975 GMS**
  * Milk: 10000 - (5 x 100ml) = **9500 ML**
  * Sugar: 5000 - (5 x 10g) = **4950 GMS**

### ⏰ 08:30 AM — Chapter 5: Customer Billing in POS (Live Sale)
A customer orders 2 cups of tea at Table 4. Cashier places bill:
* **API Call:** `POST /api/kot/SaveBill`
* **Real-time Trigger:** Backend SP `SP_INV_Deduct_Stock_For_Bill` executes automatically and deducts 10g Tea, 200ml Milk, 20g Sugar from the stock ledger.

### ⏰ 10:00 AM — Chapter 6: Accident in Kitchen! (Wastage Entry)
Kitchen helper accidentally slips and spills 200ml of boiled milk.
* **API Call:** `POST /api/inventory/wastage/save` (Item: `RAW00002`, Qty: 200, Reason: "Spillage")
* **Ledger Update:** Milk stock drops from 9500ml - 200ml = **9300 ML**.

### ⏰ 02:00 PM — Chapter 7: Physical Stock Audit & Correction
Manager places sugar container on weighing scale and finds 50g discrepancy:
* **API Call:** `POST /api/inventory/adjustment/save` (Item: `RAW00003`, Type: `DECREASE`, Qty: 50)
* **Ledger Update:** Sugar stock adjusted to exactly **4900 GMS**.

### ⏰ 06:00 PM — Chapter 8: Low Stock Alert Notification
Evening tea rush. Milk drops below 2000ml threshold:
* **API Call:** `GET /api/inventory/alerts/low-stock?branchCode=B00001`
* **Trigger:** Mobile app triggers urgent warning notification: *"⚠️ Low Stock: Milk is below 2,000ml. Reorder now!"*

### ⏰ 10:00 PM — Chapter 9: Day-End Closing & Valuation Report
Hotel closing time. Owner opens Inventory Valuation Report on phone:
* **API Call:** `GET /api/inventory/valuation/summary?branchCode=B00001`
* **Owner Summary Screen:**
  * Closing Tea Powder: 1,975g = ₹1,580.00
  * Closing Milk: 9,300ml = ₹558.00
  * Closing Sugar: 4,900g = ₹245.00
  * **Total Closing Inventory Value in Kitchen: ₹2,383.00**

---

# 🧮 3. Plain-Text Mathematical Calculations (6 Core Math Engines)

---

### 1️⃣ Calculation 1: 1 Gram / 1 ML Base Unit Cost Normalization
* **TEA POWDER (Gram):**
  * 1 KG (1000 Gram) Tea Powder = ₹800
  * 1 Gram Cost = 800 / 1000 = **₹0.80** (80 Paise)
* **MILK (Millilitre):**
  * 1 Litre (1000 ML) Milk = ₹60
  * 1 ML Cost = 60 / 1000 = **₹0.06** (6 Paise)
* **SUGAR (Gram):**
  * 1 KG (1000 Gram) Sugar = ₹50
  * 1 Gram Cost = 50 / 1000 = **₹0.05** (5 Paise)

---

### 2️⃣ Calculation 2: Purchase Inward & GST Calculation
* **Item 1: Tea Powder (2000 Grams @ ₹0.80 + 5% GST):**
  * SubTotal = 2000 x 0.80 = ₹1,600.00
  * GST (5%) = 1600 x 5% = ₹80.00
  * Line Total = 1600 + 80 = **₹1,680.00**
* **Item 2: Milk (10000 ML @ ₹0.06 + 0% GST):**
  * SubTotal = 10000 x 0.06 = ₹600.00
  * GST (0%) = ₹0.00
  * Line Total = **₹600.00**
* **Item 3: Sugar (5000 Grams @ ₹0.05 + 5% GST):**
  * SubTotal = 5000 x 0.05 = ₹250.00
  * GST (5%) = 250 x 5% = ₹12.50
  * Line Total = 250 + 12.50 = **₹262.50**

👉 **Invoice Totals:**
* Sub Total = 1600 + 600 + 250 = **₹2,450.00**
* Total Tax = 80 + 0 + 12.50 = **₹92.50**
* Net Payable Total = **₹2,542.50**

---

### 3️⃣ Calculation 3: Recipe (BOM) Costing & Profit Margin
**1 Cup Tea (P00044) Formula:**
* 5 Gram Tea Powder = 5 x 0.80 = ₹4.00
* 100 ML Milk = 100 x 0.06 = ₹6.00
* 10 Gram Sugar = 10 x 0.05 = ₹0.50
* **Total Making Cost (BOM Cost) = 4.00 + 6.00 + 0.50 = ₹10.50**

**Profit Analysis:**
* POS Selling Price = **₹20.00**
* Net Profit per Cup = 20.00 - 10.50 = **₹9.50**
* Profit Margin % = (9.50 / 20.00) x 100 = **47.50%**

---

### 4️⃣ Calculation 4: Multiplier Recipe Deduction (5 Cups Tea Prep)
* **Tea Powder:** 5 cups x 5g = **25 Grams deducted**
* **Milk:** 5 cups x 100ml = **500 ML deducted**
* **Sugar:** 5 cups x 10g = **50 Grams deducted**

---

### 5️⃣ Calculation 5: Stock Ledger Running Balance (Passbook Math)
**Live Milk (RAW00002) Passbook:**
1. Opening Balance = **0 ML**
2. Purchase Inward (+10,000 ML) = 0 + 10,000 = **10,000 ML**
3. 5 Cups Tea Production (-500 ML) = 10,000 - 500 = **9,500 ML**
4. Milk Spillage Wastage (-200 ML) = 9,500 - 200 = **9,300 ML**
* **Current Available Milk Stock = 9,300 ML (9.3 Litres)**

---

### 6️⃣ Calculation 6: Day-End Closing Stock Valuation (₹)
* **Tea Powder Stock:** 1,975g x ₹0.80 = **₹1,580.00**
* **Milk Stock:** 9,300ml x ₹0.06 = **₹558.00**
* **Sugar Stock:** 4,900g x ₹0.05 = **₹245.00**
* **Total Kitchen Closing Stock Value = 1580 + 558 + 245 = ₹2,383.00**

---

# 📦 4. UOM Conversion Engine (Bulk -> Base Units)

```mermaid
flowchart LR
    A["👤 Manager Types:<br>• Item: MILK<br>• Unit: LTR<br>• Qty: 50<br>• Rate: ₹60/LTR"]
    --> B["⚙️ Backend Multiplier<br>(1 LTR = 1000 ML)"]
    --> C["🗄️ Stock Ledger Live Update:<br>• Stock Inward: +50,000 ML<br>• Base Cost: ₹0.06 / ML<br>• Total Bill: ₹3,000"]
```

### Real-Time Conversion Matrix:
| Scenario | User Enters in UI | Conversion Multiplier | System Auto-Calculation |
|---|---|---|---|
| **🥛 50 Litres Milk** | Qty: 50 LTR, Rate: ₹60/LTR | 1 LTR = 1000 ML | • Inward: 50 x 1000 = **50,000 ML**<br>• Base Cost: 60 / 1000 = **₹0.06/ml**<br>• Total Bill: 50 x 60 = **₹3,000.00** |
| **🍚 25 KG Sugar** | Qty: 25 KG, Rate: ₹50/KG | 1 KG = 1000 GMS | • Inward: 25 x 1000 = **25,000 GMS**<br>• Base Cost: 50 / 1000 = **₹0.05/g**<br>• Total Bill: 25 x 50 = **₹1,250.00** |
| **📦 10 Boxes Biscuits** | Qty: 10 BOX, Rate: ₹240/BOX | 1 BOX = 24 PCS | • Inward: 10 x 24 = **240 PCS**<br>• Base Cost: 240 / 24 = **₹10.00/pc**<br>• Total Bill: 10 x 240 = **₹2,400.00** |

---

# 🗂️ 5. Core Master Reference Codes

| Entity | Code | Name | Base Unit / Role |
|---|---|---|---|
| **Branch** | `B00001` | Main Branch / Head Office | Active POS & Kitchen Branch |
| **UOM 1** | `U00001` | **NOS** | Finished Goods (POS tea cup, meals, egg) |
| **UOM 2** | `U00002` | **GMS** | Kitchen Weight Base Unit (Gram) |
| **UOM 3** | `U00004` | **ML** | Kitchen Liquid Base Unit (Millilitre) |
| **Finished Product** | `P00044` | **TEA** | Menu item sold to customer in POS |
| **Raw Material 1** | `RAW00001` | **TEA POWDER** | Base Cost: ₹0.80/g (₹800/kg), Alert: 500g |
| **Raw Material 2** | `RAW00002` | **MILK** | Base Cost: ₹0.06/ml (₹60/Ltr), Alert: 2000ml |
| **Raw Material 3** | `RAW00003` | **SUGAR** | Base Cost: ₹0.05/g (₹50/kg), Alert: 500g |
| **Supplier** | `SUP00001` | **Sri Murugan Traders** | Dairy & Beverage Raw Material Vendor |

---

# 🚀 6. Complete Step-by-Step API Testing & SQL Verification

---

### 🧹 STEP 0: Clean Test Data Reset (Run in SQL Server)
```sql
USE [ADMIN_BITHOTEL];
GO
DELETE FROM dbo.INV_Purchase_Details;
DELETE FROM dbo.INV_Wastage_Details;
DELETE FROM dbo.INV_Purchase_Main;
DELETE FROM dbo.INV_Wastage_Main;
DELETE FROM dbo.INV_Stock_Ledger;
DELETE FROM dbo.INV_Recipe_BOM;
DELETE FROM dbo.INV_Kitchen_Production;
DELETE FROM dbo.INV_Stock_Adjustment;
DELETE FROM dbo.INV_Item_Master;
DELETE FROM dbo.INV_Supplier_Master;

DBCC CHECKIDENT ('dbo.INV_Purchase_Main',      RESEED, 0) WITH NO_INFOMSGS;
DBCC CHECKIDENT ('dbo.INV_Purchase_Details',   RESEED, 0) WITH NO_INFOMSGS;
DBCC CHECKIDENT ('dbo.INV_Stock_Ledger',       RESEED, 0) WITH NO_INFOMSGS;
DBCC CHECKIDENT ('dbo.INV_Recipe_BOM',         RESEED, 0) WITH NO_INFOMSGS;
DBCC CHECKIDENT ('dbo.INV_Kitchen_Production', RESEED, 0) WITH NO_INFOMSGS;
DBCC CHECKIDENT ('dbo.INV_Wastage_Main',       RESEED, 0) WITH NO_INFOMSGS;
DBCC CHECKIDENT ('dbo.INV_Wastage_Details',    RESEED, 0) WITH NO_INFOMSGS;
DBCC CHECKIDENT ('dbo.INV_Stock_Adjustment',   RESEED, 0) WITH NO_INFOMSGS;
PRINT '✅ Clean reset done!';
```

---

### 1️⃣ STEP 1: Create Supplier (`SUP00001`)
* **Method:** `POST`
* **Endpoint:** `http://localhost:5153/api/inventory/supplier/save`

#### Request Payload:
```json
{
  "Supplier_Code": "",
  "Supplier_Name": "Sri Murugan Tea & Dairy Traders",
  "Contact_Person": "Murugan",
  "Phone": "9876543210",
  "Email": "murugan.traders@gmail.com",
  "Address": "12, Big Bazaar Street, Chennai",
  "City": "Chennai",
  "State": "Tamil Nadu",
  "Pincode": "600001",
  "GST_No": "33ABCDE1234F1Z5",
  "Is_Active": "A",
  "Created_By": "admin"
}
```

#### Expected Response:
```json
{
  "status": true,
  "data": {
    "supplier_Code": "SUP00001",
    "message": "Supplier saved successfully."
  }
}
```

---

### 2️⃣ STEP 2: Create 3 Raw Material Items
* **Method:** `POST`
* **Endpoint:** `http://localhost:5153/api/inventory/item/save`

#### A. Tea Powder (Weight Unit: GMS)
```json
{
  "Item_Code": "",
  "Item_Name": "TEA POWDER",
  "Category_Code": "",
  "UOM_Code": "U00002",
  "Cost_Price": 0.80,
  "Min_Stock_Alert": 500.00,
  "Is_Active": "A",
  "Created_By": "admin"
}
```

#### B. Milk (Liquid Unit: ML)
```json
{
  "Item_Code": "",
  "Item_Name": "MILK",
  "Category_Code": "",
  "UOM_Code": "U00004",
  "Cost_Price": 0.06,
  "Min_Stock_Alert": 2000.00,
  "Is_Active": "A",
  "Created_By": "admin"
}
```

#### C. Sugar (Weight Unit: GMS)
```json
{
  "Item_Code": "",
  "Item_Name": "SUGAR",
  "Category_Code": "",
  "UOM_Code": "U00002",
  "Cost_Price": 0.05,
  "Min_Stock_Alert": 500.00,
  "Is_Active": "A",
  "Created_By": "admin"
}
```

---

### 3️⃣ STEP 3: Stock Purchase Inward (Stock In)
* **Method:** `POST`
* **Endpoint:** `http://localhost:5153/api/inventory/purchase/save`

#### Request Payload:
```json
{
  "Supplier_Code": "SUP00001",
  "Branch_Code": "B00001",
  "Supplier_Invoice_No": "INV-MURUGAN-991",
  "Bill_Date": "2026-09-29",
  "Payment_Mode": "CASH",
  "Payment_Status": "PAID",
  "Notes": "Morning stock delivery",
  "Created_By": "admin",
  "Items": [
    {
      "Item_Code": "RAW00001",
      "Qty": 2000.00,
      "Unit_Cost": 0.80,
      "Tax_Percent": 5.00,
      "Expiry_Date": null
    },
    {
      "Item_Code": "RAW00002",
      "Qty": 10000.00,
      "Unit_Cost": 0.06,
      "Tax_Percent": 0.00,
      "Expiry_Date": null
    },
    {
      "Item_Code": "RAW00003",
      "Qty": 5000.00,
      "Unit_Cost": 0.05,
      "Tax_Percent": 5.00,
      "Expiry_Date": null
    }
  ]
}
```

---

### 4️⃣ STEP 4: Live Stock Balance API Check
* **Method:** `GET`
* **Endpoint:** `http://localhost:5153/api/inventory/stock/current-balance?branchCode=B00001`

#### Expected Output:
```json
{
  "status": true,
  "data": [
    { "item_Code": "RAW00001", "item_Name": "TEA POWDER", "current_Stock": 2000.0, "uoM_Name": "GMS", "cost_Price": 0.8 },
    { "item_Code": "RAW00002", "item_Name": "MILK", "current_Stock": 10000.0, "uoM_Name": "ML", "cost_Price": 0.06 },
    { "item_Code": "RAW00003", "item_Name": "SUGAR", "current_Stock": 5000.0, "uoM_Name": "GMS", "cost_Price": 0.05 }
  ]
}
```

---

### 5️⃣ STEP 5: Define Recipe BOM Formula for TEA (`P00044`)
* **Method:** `POST`
* **Endpoint:** `http://localhost:5153/api/inventory/recipe/save`

#### Request Payload:
```json
{
  "Product_Code": "P00044",
  "Notes": "Standard 1 cup hot tea recipe",
  "Created_By": "admin",
  "Ingredients": [
    {
      "Raw_Item_Code": "RAW00001",
      "Required_Qty": 5.00,
      "UOM_Code": "U00002",
      "Notes": "5g tea powder"
    },
    {
      "Raw_Item_Code": "RAW00002",
      "Required_Qty": 100.00,
      "UOM_Code": "U00004",
      "Notes": "100ml milk"
    },
    {
      "Raw_Item_Code": "RAW00003",
      "Required_Qty": 10.00,
      "UOM_Code": "U00002",
      "Notes": "10g sugar"
    }
  ]
}
```

---

### 6️⃣ STEP 6: Kitchen Batch Production (5 Cups Tea Prep)
* **Method:** `POST`
* **Endpoint:** `http://localhost:5153/api/inventory/production/save`

#### Request Payload:
```json
{
  "Branch_Code": "B00001",
  "Product_Code": "P00044",
  "Produced_Qty": 5.0,
  "Production_Date": "2026-09-29",
  "Remarks": "Morning shift 5 tea cups batch prep",
  "Created_By": "admin"
}
```

---

### 7️⃣ STEP 7: Wastage Entry (Milk Spillage)
* **Method:** `POST`
* **Endpoint:** `http://localhost:5153/api/inventory/wastage/save`

#### Request Payload:
```json
{
  "Branch_Code": "B00001",
  "Wastage_Date": "2026-09-29",
  "Reason": "Spilled during boiling",
  "Notes": "Milk vessel slipped in kitchen",
  "Created_By": "admin",
  "Items": [
    {
      "Item_Code": "RAW00002",
      "Qty": 200.00,
      "Unit_Cost": 0.06,
      "Reason": "Spillage"
    }
  ]
}
```

---

### 8️⃣ STEP 8: Stock Adjustment (Physical Audit)
* **Method:** `POST`
* **Endpoint:** `http://localhost:5153/api/inventory/adjustment/save`

#### Request Payload:
```json
{
  "Branch_Code": "B00001",
  "Item_Code": "RAW00003",
  "Adjustment_Type": "DECREASE",
  "Qty": 50.00,
  "Reason": "Physical Audit Discrepancy",
  "Notes": "Weekly kitchen shelf audit",
  "Created_By": "admin"
}
```

---

### 9️⃣ STEP 9: Low Stock Alerts API
* **Method:** `GET`
* **Endpoint:** `http://localhost:5153/api/inventory/alerts/low-stock?branchCode=B00001`

---

### 🔟 STEP 🔟: Live Inventory Valuation Summary
* **Method:** `GET`
* **Endpoint:** `http://localhost:5153/api/inventory/valuation/summary?branchCode=B00001`
