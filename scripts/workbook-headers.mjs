import xlsx from "xlsx";

const workbookPath = "C:/Users/johns/OneDrive/Desktop/LandscapeOS_Complete_Seed_Catalog_v1 (1).xlsx";
const workbook = xlsx.readFile(workbookPath);

for (const sheetName of ["Bulk_Materials", "Hardscape", "Irrigation", "Lighting", "Equipment", "Labor_Activities", "Taxonomy", "Pricing_Library_Import"]) {
  const rows = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, raw: false });
  console.log(`=== ${sheetName} ===`);
  console.log(JSON.stringify(rows[0] || []));
  console.log(JSON.stringify(rows[1] || []));
}
