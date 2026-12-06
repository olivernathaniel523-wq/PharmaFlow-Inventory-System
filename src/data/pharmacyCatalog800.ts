import { InventoryItem, InventoryStage } from '../types/pharmacy';

interface DrugTemplate {
  brand: string;
  generic: string;
  category: string;
  forms: string[];
  strengths: string[];
  baseCost: number;
}

const CATEGORIES = [
  'Antibiotics',
  'Cardiovascular',
  'Pain & Fever',
  'Diabetes & Endocrine',
  'Respiratory',
  'Gastrointestinal',
  'Vitamins & Supplements',
  'Dermatology',
  'Ophthalmology',
  'Allergy & Immunology',
  'Neurological',
  'Medical Supplies',
] as const;

const MANUFACTURERS = [
  'Novartis Pharma',
  'Pfizer Laboratories',
  'Sanofi Aventis',
  'GSK Healthcare',
  'AstraZeneca Rx',
  'Merck Clinical',
  'Roche Diagnostics',
  'Teva Generics',
  'Abbott Labs',
  'Bayer Health',
  'Sandoz Medical',
  'Johnson Clinical',
] as const;

const DRUG_TEMPLATES: DrugTemplate[] = [
  { brand: 'Amoxil', generic: 'Amoxicillin', category: 'Antibiotics', forms: ['Capsules', 'Oral Suspension', 'Tablets'], strengths: ['250mg', '500mg', '875mg', '125mg/5mL'], baseCost: 6.5 },
  { brand: 'Augmentin', generic: 'Amoxicillin / Clavulanate', category: 'Antibiotics', forms: ['Film-Coated Tablets', 'Suspension'], strengths: ['500/125mg', '875/125mg', '400/57mg'], baseCost: 11.2 },
  { brand: 'Zithromax', generic: 'Azithromycin', category: 'Antibiotics', forms: ['Tablets', 'Oral Suspension'], strengths: ['250mg', '500mg', '200mg/5mL'], baseCost: 9.4 },
  { brand: 'Cipro', generic: 'Ciprofloxacin', category: 'Antibiotics', forms: ['Tablets', 'Eye Drops'], strengths: ['250mg', '500mg', '750mg', '0.3%'], baseCost: 7.8 },
  { brand: 'Keflex', generic: 'Cephalexin', category: 'Antibiotics', forms: ['Capsules', 'Suspension'], strengths: ['250mg', '500mg', '250mg/5mL'], baseCost: 5.9 },
  { brand: 'Vibramycin', generic: 'Doxycycline', category: 'Antibiotics', forms: ['Capsules', 'Tablets'], strengths: ['50mg', '100mg'], baseCost: 8.1 },
  { brand: 'Norvasc', generic: 'Amlodipine', category: 'Cardiovascular', forms: ['Tablets'], strengths: ['2.5mg', '5mg', '10mg'], baseCost: 4.2 },
  { brand: 'Lipitor', generic: 'Atorvastatin', category: 'Cardiovascular', forms: ['Tablets'], strengths: ['10mg', '20mg', '40mg', '80mg'], baseCost: 5.5 },
  { brand: 'Prinivil', generic: 'Lisinopril', category: 'Cardiovascular', forms: ['Tablets'], strengths: ['5mg', '10mg', '20mg', '40mg'], baseCost: 3.8 },
  { brand: 'Cozaar', generic: 'Losartan Potassium', category: 'Cardiovascular', forms: ['Tablets'], strengths: ['25mg', '50mg', '100mg'], baseCost: 4.9 },
  { brand: 'Lopressor', generic: 'Metoprolol Tartrate', category: 'Cardiovascular', forms: ['Tablets', 'ER Tablets'], strengths: ['25mg', '50mg', '100mg'], baseCost: 4.6 },
  { brand: 'Plavix', generic: 'Clopidogrel', category: 'Cardiovascular', forms: ['Tablets'], strengths: ['75mg', '300mg'], baseCost: 8.7 },
  { brand: 'Lasix', generic: 'Furosemide', category: 'Cardiovascular', forms: ['Tablets', 'Oral Solution'], strengths: ['20mg', '40mg', '80mg'], baseCost: 3.2 },
  { brand: 'Panadol', generic: 'Acetaminophen', category: 'Pain & Fever', forms: ['Caplets', 'Tablets', 'Syrup', 'Suppositories'], strengths: ['325mg', '500mg', '650mg', '160mg/5mL'], baseCost: 2.4 },
  { brand: 'Advil', generic: 'Ibuprofen', category: 'Pain & Fever', forms: ['Softgels', 'Tablets', 'Suspension'], strengths: ['200mg', '400mg', '600mg', '100mg/5mL'], baseCost: 3.1 },
  { brand: 'Aleve', generic: 'Naproxen Sodium', category: 'Pain & Fever', forms: ['Caplets', 'Tablets'], strengths: ['220mg', '500mg'], baseCost: 4.3 },
  { brand: 'Celebrex', generic: 'Celecoxib', category: 'Pain & Fever', forms: ['Capsules'], strengths: ['100mg', '200mg'], baseCost: 12.6 },
  { brand: 'Voltaren', generic: 'Diclofenac Sodium', category: 'Pain & Fever', forms: ['Topical Gel', 'DR Tablets'], strengths: ['1%', '50mg', '75mg'], baseCost: 7.4 },
  { brand: 'Glucophage', generic: 'Metformin HCl', category: 'Diabetes & Endocrine', forms: ['Tablets', 'XR Tablets'], strengths: ['500mg', '850mg', '1000mg'], baseCost: 3.5 },
  { brand: 'Januvia', generic: 'Sitagliptin', category: 'Diabetes & Endocrine', forms: ['Tablets'], strengths: ['25mg', '50mg', '100mg'], baseCost: 28.0 },
  { brand: 'Jardiance', generic: 'Empagliflozin', category: 'Diabetes & Endocrine', forms: ['Tablets'], strengths: ['10mg', '25mg'], baseCost: 34.5 },
  { brand: 'Synthroid', generic: 'Levothyroxine Sodium', category: 'Diabetes & Endocrine', forms: ['Tablets'], strengths: ['25mcg', '50mcg', '75mcg', '100mcg', '125mcg'], baseCost: 6.1 },
  { brand: 'Lantus', generic: 'Insulin Glargine', category: 'Diabetes & Endocrine', forms: ['SoloStar Pen', 'Vial'], strengths: ['100 Units/mL'], baseCost: 42.0 },
  { brand: 'Ventolin', generic: 'Albuterol Sulfate', category: 'Respiratory', forms: ['HFA Inhaler', 'Nebulizer Solution'], strengths: ['90mcg/act', '2.5mg/3mL'], baseCost: 16.5 },
  { brand: 'Symbicort', generic: 'Budesonide / Formoterol', category: 'Respiratory', forms: ['Inhaler'], strengths: ['80/4.5mcg', '160/4.5mcg'], baseCost: 38.0 },
  { brand: 'Singulair', generic: 'Montelukast Sodium', category: 'Respiratory', forms: ['Tablets', 'Chewable'], strengths: ['4mg', '5mg', '10mg'], baseCost: 7.2 },
  { brand: 'Flonase', generic: 'Fluticasone Propionate', category: 'Respiratory', forms: ['Nasal Spray'], strengths: ['50mcg/spray'], baseCost: 11.5 },
  { brand: 'Prilosec', generic: 'Omeprazole', category: 'Gastrointestinal', forms: ['DR Capsules', 'Tablets'], strengths: ['20mg', '40mg'], baseCost: 4.8 },
  { brand: 'Protonix', generic: 'Pantoprazole Sodium', category: 'Gastrointestinal', forms: ['DR Tablets'], strengths: ['20mg', '40mg'], baseCost: 5.4 },
  { brand: 'Pepcid', generic: 'Famotidine', category: 'Gastrointestinal', forms: ['Tablets'], strengths: ['10mg', '20mg', '40mg'], baseCost: 3.6 },
  { brand: 'Zofran', generic: 'Ondansetron', category: 'Gastrointestinal', forms: ['ODT Tablets', 'Tablets'], strengths: ['4mg', '8mg'], baseCost: 9.8 },
  { brand: 'Imodium', generic: 'Loperamide HCl', category: 'Gastrointestinal', forms: ['Caplets', 'Liquid'], strengths: ['2mg', '1mg/7.5mL'], baseCost: 4.1 },
  { brand: 'D3-Clinical', generic: 'Cholecalciferol (Vitamin D3)', category: 'Vitamins & Supplements', forms: ['Softgels', 'Drops'], strengths: ['1000 IU', '2000 IU', '5000 IU'], baseCost: 4.5 },
  { brand: 'B12-Plus', generic: 'Cyanocobalamin', category: 'Vitamins & Supplements', forms: ['Sublingual Tablets', 'Tablets'], strengths: ['500mcg', '1000mcg'], baseCost: 5.0 },
  { brand: 'FerroGrad', generic: 'Ferrous Sulfate', category: 'Vitamins & Supplements', forms: ['Tablets', 'Elixir'], strengths: ['325mg', '65mg Fe'], baseCost: 3.9 },
  { brand: 'Caltrate', generic: 'Calcium Carbonate + D3', category: 'Vitamins & Supplements', forms: ['Tablets', 'Chews'], strengths: ['600mg/400IU'], baseCost: 5.2 },
  { brand: 'Hydrocort', generic: 'Hydrocortisone', category: 'Dermatology', forms: ['Cream', 'Ointment'], strengths: ['0.5%', '1%', '2.5%'], baseCost: 4.4 },
  { brand: 'Bactroban', generic: 'Mupirocin', category: 'Dermatology', forms: ['Ointment', 'Cream'], strengths: ['2%'], baseCost: 11.8 },
  { brand: 'Lotrimin', generic: 'Clotrimazole', category: 'Dermatology', forms: ['Topical Cream', 'Solution'], strengths: ['1%'], baseCost: 6.3 },
  { brand: 'Systane', generic: 'Polyethylene Glycol Lubricant', category: 'Ophthalmology', forms: ['Eye Drops', 'Gel Drops'], strengths: ['0.4%/0.3%', '10mL'], baseCost: 9.5 },
  { brand: 'Pataday', generic: 'Olopatadine HCl', category: 'Ophthalmology', forms: ['Ophthalmic Solution'], strengths: ['0.1%', '0.2%', '0.7%'], baseCost: 14.2 },
  { brand: 'Zyrtec', generic: 'Cetirizine HCl', category: 'Allergy & Immunology', forms: ['Tablets', 'Syrup'], strengths: ['5mg', '10mg', '5mg/5mL'], baseCost: 4.7 },
  { brand: 'Claritin', generic: 'Loratadine', category: 'Allergy & Immunology', forms: ['Tablets', 'RediTabs'], strengths: ['10mg'], baseCost: 4.5 },
  { brand: 'Allegra', generic: 'Fexofenadine HCl', category: 'Allergy & Immunology', forms: ['Tablets'], strengths: ['60mg', '180mg'], baseCost: 6.9 },
  { brand: 'Neurontin', generic: 'Gabapentin', category: 'Neurological', forms: ['Capsules', 'Tablets'], strengths: ['100mg', '300mg', '600mg'], baseCost: 6.2 },
  { brand: 'Lexapro', generic: 'Escitalopram', category: 'Neurological', forms: ['Tablets'], strengths: ['5mg', '10mg', '20mg'], baseCost: 7.5 },
  { brand: 'Zoloft', generic: 'Sertraline HCl', category: 'Neurological', forms: ['Tablets'], strengths: ['25mg', '50mg', '100mg'], baseCost: 5.8 },
  { brand: 'Medisafe', generic: 'Sterile Gauze & Dressing Pack', category: 'Medical Supplies', forms: ['Sterile Pack', 'Box of 50'], strengths: ['4x4 in', '2x2 in'], baseCost: 4.0 },
  { brand: 'BD-Care', generic: 'Insulin Safety Syringes', category: 'Medical Supplies', forms: ['Box of 100'], strengths: ['31G 1mL', '30G 0.5mL'], baseCost: 13.5 },
  { brand: 'AccuCheck', generic: 'Blood Glucose Test Strips', category: 'Medical Supplies', forms: ['Vial of 50'], strengths: ['Standard'], baseCost: 18.0 },
];

const PACK_SIZES = ['30ct', '60ct', '90ct', '100ct', '15mL', '120mL', '1 Box'];
const AISLES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

function computeStage(warehouseQty: number, shelfQty: number, minThreshold: number): InventoryStage {
  if (shelfQty === 0 && warehouseQty === 0) return 'out_of_stock';
  if (shelfQty === 0 && warehouseQty > 0) return 'imported';
  if (shelfQty > 0 && shelfQty <= minThreshold) return 'low_stock';
  if (shelfQty > minThreshold) return 'on_shelf';
  return 'catalog';
}

export interface ProductImagePreset {
  id: string;
  label: string;
  url: string;
}

export const PHARMA_IMAGE_PRESETS: ProductImagePreset[] = [
  {
    id: 'capsules',
    label: 'Capsules & Bottle',
    url: '/src/assets/images/pharma_capsules_bottle_1796552370812.jpg',
  },
  {
    id: 'tablets',
    label: 'Tablets & Blister Pack',
    url: '/src/assets/images/pharma_tablets_blister_1796552371801.jpg',
  },
  {
    id: 'syrup',
    label: 'Oral Syrup & Suspension',
    url: '/src/assets/images/pharma_oral_syrup_1796552372016.jpg',
  },
  {
    id: 'inhaler',
    label: 'Inhaler & Nasal Spray',
    url: '/src/assets/images/pharma_inhaler_spray_1796552371643.jpg',
  },
  {
    id: 'cream_drops',
    label: 'Topical Cream & Drops',
    url: '/src/assets/images/pharma_cream_drops_1796552372425.jpg',
  },
  {
    id: 'supplies',
    label: 'Medical Supplies & Vials',
    url: '/src/assets/images/pharma_medical_supplies_1796552373245.jpg',
  },
];

export function resolveDefaultProductImage(dosageForm: string, category: string): string {
  const form = dosageForm.toLowerCase();
  const cat = category.toLowerCase();

  if (form.includes('inhaler') || form.includes('spray') || form.includes('nebulizer')) {
    return PHARMA_IMAGE_PRESETS[3].url;
  }
  if (
    form.includes('syrup') ||
    form.includes('suspension') ||
    form.includes('liquid') ||
    form.includes('elixir') ||
    form.includes('oral solution')
  ) {
    return PHARMA_IMAGE_PRESETS[2].url;
  }
  if (
    form.includes('cream') ||
    form.includes('ointment') ||
    form.includes('gel') ||
    form.includes('drop') ||
    form.includes('ophthalmic')
  ) {
    return PHARMA_IMAGE_PRESETS[4].url;
  }
  if (
    cat.includes('medical supplies') ||
    form.includes('box') ||
    form.includes('vial') ||
    form.includes('pen') ||
    form.includes('sterile')
  ) {
    return PHARMA_IMAGE_PRESETS[5].url;
  }
  if (form.includes('capsule') || form.includes('softgel')) {
    return PHARMA_IMAGE_PRESETS[0].url;
  }
  return PHARMA_IMAGE_PRESETS[1].url;
}

function generate800Items(): InventoryItem[] {
  const items: InventoryItem[] = [];
  const totalCount = 800;

  for (let idx = 0; idx < totalCount; idx++) {
    const num = idx + 1;
    const padded = String(num).padStart(4, '0');
    const itemId = `MED-${padded}`;
    const barcode = `89010000${padded}`; // 12-digit numeric barcode

    const tpl = DRUG_TEMPLATES[idx % DRUG_TEMPLATES.length];
    const variantCycle = Math.floor(idx / DRUG_TEMPLATES.length);
    const form = tpl.forms[variantCycle % tpl.forms.length];
    const strength = tpl.strengths[(variantCycle + idx) % tpl.strengths.length];
    const pack = PACK_SIZES[(idx * 3 + variantCycle) % PACK_SIZES.length];
    const manufacturer = MANUFACTURERS[(idx + variantCycle) % MANUFACTURERS.length];

    const aisle = AISLES[CATEGORIES.indexOf(tpl.category as (typeof CATEGORIES)[number]) % AISLES.length];
    const bin = String(((idx * 7) % 24) + 1).padStart(2, '0');
    const shelfLocation = `${aisle}-${bin}`;

    const unitCost = Number((tpl.baseCost + (variantCycle % 4) * 1.45).toFixed(2));
    const unitPrice = Number((unitCost * 1.42).toFixed(2));
    const minThreshold = 12 + (idx % 4) * 4;

    // Distribute realistic initial states across the 800 pre-registered items,
    // making Item #1 (MED-0001) an active ready-to-import/shelve/sell item!
    let warehouseQty = 0;
    let shelfQty = 0;
    let soldQty = 0;

    if (num === 1) {
      // Item #1 explicitly prepared to highlight Indicate Import -> Put on Shelves -> Sell
      warehouseQty = 40;
      shelfQty = 24;
      soldQty = 12;
    } else if (num <= 18) {
      // Low stock alert examples
      warehouseQty = num % 3 === 0 ? 20 : 0;
      shelfQty = (num % 7) + 2;
      soldQty = 25 + num;
    } else if (num <= 30) {
      // Recently imported, awaiting shelf placement
      warehouseQty = 45 + (num % 5) * 15;
      shelfQty = 0;
      soldQty = 0;
    } else if (num <= 240) {
      // Actively stocked on shelves
      warehouseQty = (num % 4) * 15;
      shelfQty = 20 + (num % 6) * 12;
      soldQty = (num % 9) * 3;
    } else {
      // Remaining pre-registered catalog items ready to be imported, shelved, and sold
      warehouseQty = 0;
      shelfQty = 0;
      soldQty = 0;
    }

    const expYear = num <= 12 && num % 4 === 0 ? 2027 : 2027 + ((idx % 3) + 1);
    const expMonth = String(((idx * 5) % 12) + 1).padStart(2, '0');
    const expiryDate = `${expYear}-${expMonth}`;
    const batchNumber = `LOT-${String(2600 + ((idx * 13) % 900))}`;

    const stage =
      warehouseQty === 0 && shelfQty === 0 && soldQty === 0
        ? 'catalog'
        : computeStage(warehouseQty, shelfQty, minThreshold);

    const imageUrl = resolveDefaultProductImage(form, tpl.category);

    items.push({
      itemId,
      barcode,
      name: `${tpl.brand} ${strength} ${form} (${pack})`,
      genericName: tpl.generic,
      category: tpl.category,
      dosageForm: form,
      strength,
      manufacturer,
      imageUrl,
      shelfLocation,
      warehouseQty,
      shelfQty,
      soldQty,
      minThreshold,
      unitCost,
      unitPrice,
      batchNumber,
      expiryDate,
      stage,
      workspaceId: 'main-pharmacy',
      updatedByUid: 'catalog-seed',
      isSyncedToCloud: false,
    });
  }

  return items;
}

export const PRE_REGISTERED_800_CATALOG: InventoryItem[] = generate800Items();
export const CATALOG_CATEGORIES: string[] = ['All Categories', ...CATEGORIES];

export function computeInventoryStage(
  warehouseQty: number,
  shelfQty: number,
  minThreshold: number,
  hasActivity: boolean
): InventoryStage {
  if (!hasActivity && warehouseQty === 0 && shelfQty === 0) return 'catalog';
  return computeStage(warehouseQty, shelfQty, minThreshold);
}
