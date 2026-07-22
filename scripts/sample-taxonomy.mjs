import xlsx from "xlsx";

const workbookPath = "C:/Users/johns/OneDrive/Desktop/LandscapeOS_Complete_Seed_Catalog_v1 (1).xlsx";
const workbook = xlsx.readFile(workbookPath);
const rows = xlsx.utils.sheet_to_json(workbook.Sheets.Taxonomy, { defval: "", raw: false });
console.log(JSON.stringify(rows.slice(0, 30), null, 2));
