# SmartPOS Accounting Guide: Phase 1 Concepts & Real-World Flows (Tanglish Guide)

> **Yaarukellam Intha Guide?** Developers, POS Cashiers, Hotel Managers, matrum Accounting pathi mun-anubavam illatha yaaraaga irunthaalum elithil puriyum vagaiyil Tanglish-il ezhuthappattullathu.  
> **Mukkiya Nokkam (Objective):** Restaurant & Retail POS-la Double-entry accounting epdi work aaguthu, Phase 1-la namma enna database tables create pannom, panam eppadi ovvoru transaction-layum balance aaguthu, matrum real-world hotel-la nadakkura 5 sambavangal (scenarios) vazhiyaaga puriya vaippathe intha doc-in latchiyam.

---

## 1. Accounting Basics (Zero-Knowledge Foundation)

### 1.1 Simple "Varavu - Selavu" Yen Oru Real Hotel Business-la Pothathu?

Oru chinna personal dairyla namma ippadi ezhuthaalaam:
- *Innaikku Cash Vanthathu:* ₹5,000
- *Innaikku Selavu:* ₹2,000
- *Meethi Panam:* ₹3,000

Aana oru nijamana Hotel, Supermarket, allathu Restaurant-la intha chinna calculation work aagaathu. Yen theriyuma?

1. **Cash vs Bank (Enga Panam Irukku?):** Sila customer Cash-ah tharuvanga (Cash Drawer), sila per Google Pay / PhonePe-la scan pannuvanga (Bank Account), sila per Credit Card swipe pannuvanga. Ippo unga hotel-oda panam drawer-la evalavu irukku, bank-la evalavu irukku-nu thனிthaniya theriyanum.
2. **Kadanukku Saapiduvor (Credit Sales):** Oru company party vandhu ₹10,000-ku biryani saapitu, "Bill-ah monthly ledger-la potukonga, 15 days kazhichu tharom" nu solvaanga. Innaikku sale nadanthatha? Aam. Aana cash vanthutha? Illai.
3. **Kadanukku Sarakku Vaanguthal (Credit Purchases):** Supplier kitta irunthu 50 kg Chicken ₹12,000-ku kadanukku vaangureenga. Chicken-ah samachu vithachu, aana supplier-ku innum kaasu tharala.
4. **Government Tax (GST):** Customer kitta irunthu bill-la 5% GST tax vaangureenga. **Antha GST panam unga hotel-oda varumaanam (income) kidayathu!** Neenga government-kaga collect panni vachirukkeenga, maasa kadaisila atha government-ku kattanum (Liability / Kadan).
5. **Sothu (Asset) vs Selavu (Expense):** ₹500-ku thakkali vaangina athu innaikku mudinju pora selavu (Expense). Aana ₹45,000-ku Fridge vaangina athu 10 varusham hotel-la irukkum namma sothu (Asset).

Ithanaalathaan 500 varushangallukku munnadiye **Double-Entry Bookkeeping** kandupidikka pattathu. Tally, SAP, ERPNext, Cheran Supermarket mudhal nammudaiya SmartPOS varai ulagame intha double-entry muraiyil thaan iyangugirathu.

---

### 1.2 The Golden Law of Accounting: Double-Entry (Debit = Credit)

> **Golden Rule:** Panam kaathula irunthu varaathu, aaviyaagi pogaathu!  
> Oru business-la nadakkura ovvoru panap-parimaattrathukum (Financial Event) kandippa **2 PAKKANGAL (Two Sides)** irukkum:
> 1. **PANAM ENGA POCHU? (The Destination / Receiver)** ➡️ **DEBIT (DR)**
> 2. **PANAM ENGIRUNTHU VANTHATHU? (The Source / Giver)** ➡️ **CREDIT (CR)**

Ovvoru transaction mudivulayum intha calculation kandippa match aaganum:
$$\sum \text{Debit (DR)} = \sum \text{Credit (CR)}$$

Debit-um Credit-um equal-ah illana, antha transaction thavaru (invalid) enru accounting software reject pannividum.

---

### 1.3 The 5 Primary Account Natures (Anthu Mukkiya Kudumbangal)

Ulagathula ulla ethanai laksham accounts irunthaalum, athu intha 5 kudumbangalukku ulle thaan adangum:

```
                          ┌───────────────────────────────────────┐
                          │    The 5 Primary Account Natures      │
                          └───────────────────┬───────────────────┘
                                              │
         ┌──────────────────┬─────────────────┼─────────────────┬──────────────────┐
         ▼                  ▼                 ▼                 ▼                  ▼
   1. ASSET (DR)     2. EXPENSE (DR)   3. LIABILITY (CR) 4. INCOME (CR)     5. EQUITY (CR)
    (Namma Sothu)     (Namma Selavu)     (Namma Kadan)    (Namma Varumaanam) (Muthaleedu)
    • Cash Drawer     • Vegetables       • Vendor Bills    • Food Sales      • Owner Capital
    • HDFC Bank A/c   • Chicken / Meat   • GST Payable     • Beverage Sales  • Retained Profits
    • Customer Dues   • Staff Salary     • Bank Loans      • Delivery Income
```

| Nature | Plain Tanglish Meaning | Normal Nilai | Athigam Aanal (+ Increase) | Kuraivanal (- Decrease) |
|---|---|---|---|---|
| **ASSET** | **Namma Sothu** (Hotel-oda cash, bank balance, fridge, computer, customer kitta vara vendiya panam) | **DEBIT (DR)** | **DEBIT (+DR)** | **CREDIT (-DR)** |
| **EXPENSE** | **Namma Selavu** (Hotel nadatha aagura selavugal: veggies, chicken, gas, rent, EB, salary) | **DEBIT (DR)** | **DEBIT (+DR)** | **CREDIT (-DR)** |
| **LIABILITY** | **Namma Kadan** (Mathavangalukku namma thara vendiya panam: supplier dues, GST tax) | **CREDIT (CR)** | **CREDIT (+CR)** | **DEBIT (-CR)** |
| **INCOME** | **Namma Varumaanam** (Saapadu, juice, parcel vithu hotel-ku vantha revenue) | **CREDIT (CR)** | **CREDIT (+CR)** | **DEBIT (-CR)** |
| **EQUITY** | **Muthaleedu** (Owner hotel thuvanga potta capital + accumulated laabam) | **CREDIT (CR)** | **CREDIT (+CR)** | **DEBIT (-CR)** |

---

## 2. Phase 1-la Namma Enna Ready Pannom? (Core Master Tables)

Oru automated robot vanthu kanakkugalai sariyaga pottu vekka vendum endral, atharkku mudalil **peritta files matrum drawers (labelled folders)** thevai.  
**Phase 1-la namma antha folders matrum masters-ai thaan database-la ready pannom.**

```
📁 ACC_Account_Group (14 Main Folders)
   ├── 📁 CURRENT_ASSETS
   │    ├── 📄 CASH_ON_HAND (Ledger in ACC_Ledger_Master)
   │    └── 📄 BANK_ACCOUNTS (Ledger in ACC_Ledger_Master) ◄── Linked to ACC_Bank_Account (HDFC, ICICI)
   ├── 📁 SALES_ACCOUNTS
   │    └── 📄 FOOD_SALES (Ledger in ACC_Ledger_Master)
   └── 📁 DUTIES_AND_TAXES
        ├── 📄 OUTPUT_CGST (Ledger in ACC_Ledger_Master)
        └── 📄 OUTPUT_SGST (Ledger in ACC_Ledger_Master)
```

---

### 2.1 Table 1: `ACC_Account_Group` (14 Standard Indian Groups)
Accounts-ai group seiya India accounting standard-in padi 14 main groups create seithom:
1. `CAPITAL_ACCOUNT` (Equity - Owner muthaleedu)
2. `CURRENT_ASSETS` (Asset - Current sothugal)
3. `CASH` (Asset - Physical cash)
4. `BANK_ACCOUNTS` (Asset - Bank accounts)
5. `SUNDRY_DEBTORS` (Asset - Customer kitta vara vendiya kadan)
6. `CURRENT_LIABILITIES` (Liability - Kadan)
7. `SUNDRY_CREDITORS` (Liability - Supplier-ku thara vendiya kadan)
8. `DUTIES_AND_TAXES` (Liability - Government-ku katta vendiya GST)
9. `SALES_ACCOUNTS` (Income - Food, Beverage sales)
10. `DIRECT_INCOMES` (Income - நேரடி வருமானம்)
11. `INDIRECT_INCOMES` (Income - மறைமுக வருமானம்)
12. `DIRECT_EXPENSES` (Expense - Raw materials, kitchen cooking gas)
13. `INDIRECT_EXPENSES` (Expense - Kadai vaadagai, current bill)
14. `COST_OF_GOODS_SOLD` (Expense - Sarakku moolap-porutkalin selavu)

---

### 2.2 Table 2: `ACC_Ledger_Master` (Thani Thani Kanakku Eadugal)
Ovvoru transaction-um oru specific Ledger-la thaan register aagum. Phase 1-la 26 system accounts seed pannom:
- `CASH_ON_HAND`: Cashier drawer-la irukkura physical currency.
- `BANK_ACCOUNTS`: General bank balance.
- `FOOD_SALES`: Food virpanai moolam vantha revenue.
- `BEVERAGE_SALES`: Tea, coffee, cool drinks virpanai revenue.
- `OUTPUT_CGST`: Customer-kitta irunthu collect panna 2.5% Central GST tax.
- `OUTPUT_SGST`: Customer-kitta irunthu collect panna 2.5% State GST tax.
- `ROUND_OFF`: Paisa mathippugalai round panna varum adjust ledger (e.g. ₹0.35).
- `DISCOUNT_ALLOWED`: Bill-la cashier tharum discount thogai.
- `CASH_SHORT_EXCESS`: Iravu cash tally pannum bothu kuraivo athigamo vanthal ezhuthum ledger.

---

### 2.3 Table 3: `ACC_Bank_Account` (Hotel-in Vangi Kanakkugal)
Hotel-oda nijamana bank vivarangal:
- `Bank_Code`: `HDFC01`
- `Bank_Name`: `HDFC Bank Current Account`
- `Account_Number`: `50200012345678`
- `IFSC_Code`: `HDFC0001234`
- `Ledger_Code`: `BANK_ACCOUNTS` (`ACC_Ledger_Master`-oda link aagum)

Customer QR code / UPI scan panni pay pannina, antha panam intha HDFC bank ledger-kulla automatic-ah pogum.

---

### 2.4 Table 4: `Tender_Master.Ledger_Code` (The Magic Bridge)
POS Cashier screen-layum Accounting Engine-layum connect panra **mukkiya paalam (Bridge)** ithuthan:

| Tender_Code | Tender_Name | Mapped Ledger_Code | Arththam (Meaning) |
|---|---|---|---|
| `1` | **Cash** | `CASH_ON_HAND` | Panam cashier-in physical cash drawer-kulla poiduchu. |
| `2` | **UPI** | `BANK_ACCOUNTS` | Panam digital-ah direct-ah bank account-kulla poiduchu. |
| `3` | **Credit Card** | `BANK_ACCOUNTS` | Card swipe panrathu direct-ah bank account-kulla pogum. |
| `4` | **Split** | Multi-mapped | System `Tender_Entry` table-ai paathu Cash evalavu, UPI evalavunu pirithu podum! |

---

## 3. Real-World Walkthrough: 5 Restaurant Scenarios

Ippo namma oru hotel-la daily nadakkura 5 sambavangalai (scenarios) vachu, panam eppadi move aaguthu, math calculation epdi match aaguthu, entha database table-la enna vizhuthunu paarpom.

---

### Scenario A: Cash Sale of Chicken Biryani (₹315 Total Bill)

#### 1. POS Counter-la Enna Nadakuthu?
- Table 4-la customer Chicken Biryani saapitu bill kekkuraaru.
- Total Bill Amount: **₹315.00**
  - Biryani Base Price: **₹300.00**
  - CGST (2.5%): **₹7.50**
  - SGST (2.5%): **₹7.50**
  - Grand Total: **₹315.00**
- Customer ₹500 note tharaaru. Cashier ₹185 change tharaaru. Net cash collected = **₹315.00**.

#### 2. Accounting-la Enna Nadakuthu?
Intha ₹315 enga pochu, engirunthu vanthathu?
- **Enga Pochu?** Cashier-oda cash drawer-kulla (`CASH_ON_HAND` - Asset aeri irukku) ➡️ **DEBIT (DR ₹315.00)**.
- **Engirunthu Vanthathu?**
  - ₹300.00 biryani vithu vanthathu (`FOOD_SALES` - Income) ➡️ **CREDIT (CR ₹300.00)**.
  - ₹7.50 Central GST tax collect pannom (`OUTPUT_CGST` - Govt Liability) ➡️ **CREDIT (CR ₹7.50)**.
  - ₹7.50 State GST tax collect pannom (`OUTPUT_SGST` - Govt Liability) ➡️ **CREDIT (CR ₹7.50)**.

#### 3. Mathematical Double-Entry Voucher
$$\text{Total DR } (₹315.00) = \text{Total CR } (₹300.00 + ₹7.50 + ₹7.50 = ₹315.00)$$

```
Dr. CASH_ON_HAND          ₹315.00
    Cr. FOOD_SALES                    ₹300.00
    Cr. OUTPUT_CGST                    ₹7.50
    Cr. OUTPUT_SGST                    ₹7.50
```

#### 4. Entha Database Table-la Enna Vizhum?

```mermaid
sequenceDiagram
    participant POS as Cashier POS
    participant BM as Bill_Main
    participant TE as Tender_Entry
    participant JM as ACC_Journal_Main
    participant JD as ACC_Journal_Details
    participant LM as ACC_Ledger_Master

    POS->>BM: Insert Bill (Bill_No='B101', Net=315, Mode='CASH')
    POS->>TE: Insert Tender (Bill_No='B101', Mode='CASH', Amount=315)
    Note over BM,TE: Normal POS Sales Path (100% Untouched)
    
    POS->>JM: Insert Voucher (Voucher_No='JV-B101', Type='SALES', Amount=315)
    POS->>JD: Row 1: DR CASH_ON_HAND = ₹315.00
    POS->>JD: Row 2: CR FOOD_SALES = ₹300.00
    POS->>JD: Row 3: CR OUTPUT_CGST = ₹7.50
    POS->>JD: Row 4: CR OUTPUT_SGST = ₹7.50
    
    JD->>LM: CASH_ON_HAND Current_Balance += ₹315.00
    JD->>LM: FOOD_SALES Current_Balance += ₹300.00
    JD->>LM: OUTPUT_CGST Current_Balance += ₹7.50
    JD->>LM: OUTPUT_SGST Current_Balance += ₹7.50
```

---

### Scenario B: UPI / GPay Sale (₹520 Total)

#### 1. Real-World Sambavam
- Oru family dinner saapituranga. Bill: **₹520.00**.
- Customer table-la ulla QR code scan panni Google Pay-la pay panranga.
- Panam direct-ah hotel-oda HDFC Bank account-kulla poiduchu.

#### 2. Accounting Rule
- Cashier drawer-la panam aerucha? **Illai! Drawer-la ₹0 kooda varala.**
- Bank balance aeriduchu! `BANK_ACCOUNTS` (Asset) aeri irukku ➡️ **DEBIT (DR ₹520.00)**.
- Food sales (Income) aeri irukku ➡️ **CREDIT (CR ₹495.24)**.
- GST tax (Liability) aeri irukku ➡️ **CREDIT (CR ₹12.38 + ₹12.38)**.

#### 3. Mathematical Double-Entry Voucher
```
Dr. BANK_ACCOUNTS         ₹520.00
    Cr. FOOD_SALES                    ₹495.24
    Cr. OUTPUT_CGST                    ₹12.38
    Cr. OUTPUT_SGST                    ₹12.38
```
- Total Debit: **₹520.00**
- Total Credit: **₹495.24 + ₹12.38 + ₹12.38 = ₹520.00**
- **100% Equal-ah match aayiduchu!**

---

### Scenario C: SPLIT Bill (₹200 Cash + ₹300 GPay on ₹500 Bill)

#### 1. Real-World Sambavam
- Customer kitta cash ₹200 mattum thaan irukku, meethi ₹300-ah PhonePe-la scan panni pay panraaru.
- `Tender_Entry` table-la 2 rows vizhum:
  - Row 1: `Payment_Mode='CASH'`, `Amount=200`
  - Row 2: `Payment_Mode='UPI'`, `Amount=300`

#### 2. Posting Engine Epdi Split Pannum?
`Tender_Master` moolam `CASH` ➡️ `CASH_ON_HAND` matrum `UPI` ➡️ `BANK_ACCOUNTS`-ku link aagi iruppathal:

```
Dr. CASH_ON_HAND          ₹200.00   (Drawer-la ₹200 varuthu)
Dr. BANK_ACCOUNTS         ₹300.00   (Bank-la ₹300 varuthu)
    Cr. FOOD_SALES                    ₹476.19  (Sales revenue)
    Cr. OUTPUT_CGST                    ₹11.90  (CGST 2.5%)
    Cr. OUTPUT_SGST                    ₹11.90  (SGST 2.5%)
    Cr. ROUND_OFF                       ₹0.01  (Rounding adjustment)
```
- **Total Debits:** ₹200.00 + ₹300.00 = **₹500.00**
- **Total Credits:** ₹476.19 + ₹11.90 + ₹11.90 + ₹0.01 = **₹500.00**
- Drawer cash-um, Bank balance-um oru paisa kooda maaramal correct-ah register aagum!

---

### Scenario D: Chef Market-la Kaikari Vaanguthal (₹1,500 Cash Selavu)

#### 1. Real-World Sambavam
- Kaalai 6:00 AM-kku Chef cash drawer-la irunthu ₹1,500 eduthu market poi kothamalli, venkaayam, thakkali vaanguraaru.
- Manager SmartPOS-la oru **Payment Voucher** create panraaru.

#### 2. Accounting Rule
- Panam enga pochu? Kitchen Kaikari selavukku (`DIRECT_EXPENSES` - Expense increase) ➡️ **DEBIT (DR ₹1,500)**.
- Panam engirunthu pochu? Cashier drawer-la irunthu eduthom (`CASH_ON_HAND` - Asset decrease) ➡️ **CREDIT (CR ₹1,500)**.

#### 3. Mathematical Double-Entry Voucher
```
Dr. DIRECT_EXPENSES (Vegetables)    ₹1,500.00
    Cr. CASH_ON_HAND                                    ₹1,500.00
```
- Cash Drawer effect: Drawer-in `Current_Balance` ₹1,500 kuraiyum.
- Hotel P&L effect: Innaiki motha selavugal ₹1,500 aerum.

---

### Scenario E: Athiga Cash-ai Bank-la Deposit Seithal (Contra Transfer ₹10,000)

#### 1. Real-World Sambavam
- Maalai 3:00 PM-kku cash drawer-la ₹25,000 sernthuvittathu.
- Cash athigama drawer-la vachiruka koodathunu manager **₹10,000 cash-ai** eduthu pakkatthula ulla HDFC Bank-la deposit panraaru.
- Itharku peyar **CONTRA VOUCHER** (Sondha cash-kukum sondha bank-kukum naduvil matram).

#### 2. Accounting Rule
- Hotel-ku pudhusa panam vanthatha? **Illai.**
- Hotel-ku selavu aacha? **Illai.**
- Panam **Sattai Pai (Drawer)**-la irunthu **Pant Pai (Bank)**-kku maari irukku!
- Receiver: HDFC Bank (`BANK_ACCOUNTS` - Asset increase) ➡️ **DEBIT (DR ₹10,000)**.
- Giver: Cash Drawer (`CASH_ON_HAND` - Asset decrease) ➡️ **CREDIT (CR ₹10,000)**.

#### 3. Mathematical Double-Entry Voucher
```
Dr. BANK_ACCOUNTS         ₹10,000.00
    Cr. CASH_ON_HAND                   ₹10,000.00
```
- Hotel-oda motha sothu mathippu (Net Worth) thuli kooda maarathu, athae alavu irukkum!

---

## 4. Night 11:30 PM Kadai Moodumpothu Reports Eppadi Connect Aagum?

Iravu 11:30 PM-kku cashier kadaiyai moodum pothu intha flow nadakkum:

```
[Innaikku nadantha ella Vouchers in ACC_Journal_Main]
                   │
                   ▼
     ┌───────────────────────────┐
     │   Day Book (Journal Feed) │  <-- Innaikku nadantha ovvoru entry varisaiyaaga kaattum
     └─────────────┬─────────────┘
                   │
         ┌─────────┴─────────┐
         ▼                   ▼
┌──────────────────┐  ┌──────────────────┐
│  Trial Balance   │  │ Cash Settlement  │  <-- Cash drawer-la ulla physical cash-ai count seithu
│  (Total DR = CR) │  │ (Excess/Shortage)│      system-oda tally seithal
└────────┬─────────┘  └──────────────────┘
         │
    ┌────┴────────────────────────┐
    ▼                             ▼
┌───────────────────────┐   ┌───────────────────────┐
│ Profit & Loss Account │   │     Balance Sheet     │
│  Food Sales           │   │  Assets (Sothugal):   │
│ - Raw Material (COGS) │   │   Cash in Drawer      │
│ - Operating Expenses  │   │   Money in Bank       │
│ = Net Profit Today!   │   │  Liabilities (Kadan): │
│                       │   │   GST to Pay to Govt  │
│                       │   │   Vendor Dues         │
└───────────────────────┘   └───────────────────────┘
```

---

## 5. Phase 1 vs Phase 2 Summary

| Layer | Phase 1 (Namma Ippo Mudithullathu) | Phase 2 (Aduthathaaga Seiya Povathu) |
|---|---|---|
| **Database** | Foundation tables (`ACC_Account_Group`, `ACC_Ledger_Master`, `ACC_Bank_Account`, `Tender_Master.Ledger_Code`). | Transaction tables (`ACC_Journal_Main`, `ACC_Journal_Details`) & Auto-posting Stored Procedure. |
| **Backend API** | Master CRUD endpoints (`api/accounting/masters/...`). | Posting Engine hook inside `SaveBill` + `api/accounting/daybook` API. |
| **Frontend UI** | Accounting Hub, Chart of Accounts tree, Ledger Master, Bank Accounts, Tender Mapping. | Live Day Book screen: POS-la bill adikkum pothu real-time DR/CR entries automatic-ah inge display aagum. |
| **Safety Rule** | Existing POS cashiering, KOT, and printing 100% safe & untouched. | Bill save aagum pothu background transaction-la posting nadakkum; cashier billing-la entha delay-um irukkathu. |
