import xlsx from "xlsx";

const workbookPath = "C:/Users/johns/OneDrive/Desktop/LandscapeOS_Complete_Seed_Catalog_v1 (1).xlsx";
const workbook = xlsx.readFile(workbookPath);

for (const sheetName of workbook.SheetNames) {
  const rows = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, raw: false });
  console.log(`${sheetName}:${Math.max(rows.length - 1, 0)}`);
}
