export type EstimateType = "Commercial Landscape" | "Residential Landscape";

export type TaxonomyPath = {
  category: string;
  subcategory: string;
  itemGroup: string;
};

export type PlantMasterSeed = {
  commonName: string;
  botanicalName: string;
  cultivar: string | null;
  plantGroup: string;
  classification: string;
  nativeOrPollinator: boolean;
  defaultSizes: string[];
};

export type SupplierSeed = {
  supplierName: string;
  category: string;
  sourceTag: string;
};

export type ProductSeed = {
  manufacturer: string | null;
  productFamily: string;
  productName: string;
  category: string;
  subcategory: string;
  unitOfMeasure: string;
  sizeOrThickness: string | null;
  typicalUse: string;
  supplierName: string | null;
  sourceTag: string;
  needsSpecificationReview: boolean;
  needsPricingReview: boolean;
};

export type PricingSeed = {
  estimateType: EstimateType;
  service: string;
  description: string;
  specification: string;
  unit: string;
  supplier: string;
  manufacturer: string;
  taxonomy: TaxonomyPath;
  sourceTag: string;
  needsPricingReview: boolean;
  needsSpecificationReview: boolean;
  origin: "plant" | "hardscape" | "decorative-material";
};

export type RejectedSeed = {
  sourceArea: "hardscape" | "decorative-material" | "plant";
  reason: string;
  manufacturer: string | null;
  productFamily: string | null;
  productName: string | null;
  notes: string;
};

export type CatalogDataset = {
  sourceTag: string;
  suppliers: SupplierSeed[];
  plantMasters: PlantMasterSeed[];
  products: ProductSeed[];
  pricingRows: PricingSeed[];
  rejectedRows: RejectedSeed[];
};

const LANDSCAPE_TYPES: EstimateType[] = ["Residential Landscape", "Commercial Landscape"];
const SOURCE_TAG = "catalog-expansion-2026-07-21";

const TREE_SIZES = [
  "1.5-inch caliper",
  "2-inch caliper",
  "2.5-inch caliper",
  "3-inch caliper",
  "3.5-inch caliper",
  "4-inch caliper",
] as const;

const EVERGREEN_TREE_SIZES = ["6-7 ft height", "7-8 ft height", "8-10 ft height"] as const;

const PERENNIAL_SIZES = ["Quart", "1 Gallon", "2 Gallon"] as const;
const GROUNDCOVER_SIZES = ["Quart", "Flat", "Tray"] as const;
const GRASS_SIZES = ["1 Gallon", "2 Gallon", "3 Gallon"] as const;

const SUPPLIERS: SupplierSeed[] = [
  { supplierName: "Unassigned", category: "General", sourceTag: SOURCE_TAG },
  { supplierName: "Landscape Materials Supplier", category: "Hardscape", sourceTag: SOURCE_TAG },
  { supplierName: "Regional Nursery", category: "Nursery", sourceTag: SOURCE_TAG },
  { supplierName: "Regional Bulk Yard", category: "Bulk Materials", sourceTag: SOURCE_TAG },
  { supplierName: "Masonry Supply House", category: "Masonry", sourceTag: SOURCE_TAG },
];

const PLANT_MASTERS: PlantMasterSeed[] = [
  { commonName: "Autumn Blaze Maple", botanicalName: "Acer x freemanii", cultivar: "Autumn Blaze", plantGroup: "Shade Trees", classification: "Deciduous Tree", nativeOrPollinator: false, defaultSizes: [...TREE_SIZES] },
  { commonName: "Sugar Maple", botanicalName: "Acer saccharum", cultivar: null, plantGroup: "Shade Trees", classification: "Deciduous Tree", nativeOrPollinator: true, defaultSizes: ["2-inch caliper", "2.5-inch caliper", "3-inch caliper", "3.5-inch caliper"] },
  { commonName: "Red Maple", botanicalName: "Acer rubrum", cultivar: null, plantGroup: "Shade Trees", classification: "Deciduous Tree", nativeOrPollinator: true, defaultSizes: ["1.5-inch caliper", "2-inch caliper", "2.5-inch caliper", "3-inch caliper"] },
  { commonName: "Northern Red Oak", botanicalName: "Quercus rubra", cultivar: null, plantGroup: "Shade Trees", classification: "Deciduous Tree", nativeOrPollinator: true, defaultSizes: ["2-inch caliper", "2.5-inch caliper", "3-inch caliper", "3.5-inch caliper", "4-inch caliper"] },
  { commonName: "Swamp White Oak", botanicalName: "Quercus bicolor", cultivar: null, plantGroup: "Shade Trees", classification: "Deciduous Tree", nativeOrPollinator: true, defaultSizes: ["2-inch caliper", "2.5-inch caliper", "3-inch caliper"] },
  { commonName: "Honeylocust", botanicalName: "Gleditsia triacanthos", cultivar: "Skyline", plantGroup: "Shade Trees", classification: "Deciduous Tree", nativeOrPollinator: true, defaultSizes: ["2-inch caliper", "2.5-inch caliper", "3-inch caliper", "3.5-inch caliper"] },
  { commonName: "Hackberry", botanicalName: "Celtis occidentalis", cultivar: null, plantGroup: "Shade Trees", classification: "Deciduous Tree", nativeOrPollinator: true, defaultSizes: ["1.5-inch caliper", "2-inch caliper", "2.5-inch caliper", "3-inch caliper"] },

  { commonName: "Serviceberry", botanicalName: "Amelanchier x grandiflora", cultivar: "Autumn Brilliance", plantGroup: "Ornamental Trees", classification: "Flowering Tree", nativeOrPollinator: true, defaultSizes: ["1.5-inch caliper", "2-inch caliper", "2.5-inch caliper"] },
  { commonName: "Eastern Redbud", botanicalName: "Cercis canadensis", cultivar: null, plantGroup: "Ornamental Trees", classification: "Flowering Tree", nativeOrPollinator: true, defaultSizes: ["1.5-inch caliper", "2-inch caliper", "2.5-inch caliper"] },
  { commonName: "Flowering Crabapple", botanicalName: "Malus", cultivar: "Prairifire", plantGroup: "Ornamental Trees", classification: "Flowering Tree", nativeOrPollinator: false, defaultSizes: ["1.5-inch caliper", "2-inch caliper", "2.5-inch caliper"] },
  { commonName: "Japanese Tree Lilac", botanicalName: "Syringa reticulata", cultivar: "Ivory Silk", plantGroup: "Ornamental Trees", classification: "Flowering Tree", nativeOrPollinator: false, defaultSizes: ["1.5-inch caliper", "2-inch caliper", "2.5-inch caliper"] },

  { commonName: "Black Hills Spruce", botanicalName: "Picea glauca var. densata", cultivar: null, plantGroup: "Evergreen Trees", classification: "Evergreen Tree", nativeOrPollinator: false, defaultSizes: [...EVERGREEN_TREE_SIZES] },
  { commonName: "Eastern White Pine", botanicalName: "Pinus strobus", cultivar: null, plantGroup: "Evergreen Trees", classification: "Evergreen Tree", nativeOrPollinator: true, defaultSizes: ["6-7 ft height", "7-8 ft height", "8-10 ft height", "10-12 ft height"] },
  { commonName: "Concolor Fir", botanicalName: "Abies concolor", cultivar: null, plantGroup: "Evergreen Trees", classification: "Evergreen Tree", nativeOrPollinator: false, defaultSizes: [...EVERGREEN_TREE_SIZES] },
  { commonName: "Arborvitae", botanicalName: "Thuja occidentalis", cultivar: "Techny", plantGroup: "Evergreen Trees", classification: "Evergreen Tree", nativeOrPollinator: true, defaultSizes: ["5-6 ft height", "6-7 ft height", "7-8 ft height"] },

  { commonName: "Ninebark", botanicalName: "Physocarpus opulifolius", cultivar: "Diabolo", plantGroup: "Deciduous Shrubs", classification: "Deciduous Shrub", nativeOrPollinator: true, defaultSizes: ["2 Gallon", "3 Gallon", "5 Gallon", "7 Gallon"] },
  { commonName: "Redtwig Dogwood", botanicalName: "Cornus sericea", cultivar: null, plantGroup: "Deciduous Shrubs", classification: "Deciduous Shrub", nativeOrPollinator: true, defaultSizes: ["2 Gallon", "3 Gallon", "5 Gallon"] },
  { commonName: "Arrowwood Viburnum", botanicalName: "Viburnum dentatum", cultivar: null, plantGroup: "Deciduous Shrubs", classification: "Deciduous Shrub", nativeOrPollinator: true, defaultSizes: ["2 Gallon", "3 Gallon", "5 Gallon"] },
  { commonName: "Summersweet", botanicalName: "Clethra alnifolia", cultivar: "Hummingbird", plantGroup: "Deciduous Shrubs", classification: "Deciduous Shrub", nativeOrPollinator: true, defaultSizes: ["1 Gallon", "2 Gallon", "3 Gallon"] },

  { commonName: "Boxwood", botanicalName: "Buxus x", cultivar: "Green Velvet", plantGroup: "Evergreen Shrubs", classification: "Evergreen Shrub", nativeOrPollinator: false, defaultSizes: ["1 Gallon", "2 Gallon", "3 Gallon", "5 Gallon"] },
  { commonName: "Yew", botanicalName: "Taxus x media", cultivar: "Densiformis", plantGroup: "Evergreen Shrubs", classification: "Evergreen Shrub", nativeOrPollinator: false, defaultSizes: ["2 Gallon", "3 Gallon", "5 Gallon", "7 Gallon"] },
  { commonName: "Mugo Pine", botanicalName: "Pinus mugo", cultivar: "Pumilio", plantGroup: "Evergreen Shrubs", classification: "Evergreen Shrub", nativeOrPollinator: false, defaultSizes: ["2 Gallon", "3 Gallon", "5 Gallon"] },
  { commonName: "Inkberry Holly", botanicalName: "Ilex glabra", cultivar: "Shamrock", plantGroup: "Evergreen Shrubs", classification: "Evergreen Shrub", nativeOrPollinator: true, defaultSizes: ["2 Gallon", "3 Gallon", "5 Gallon"] },

  { commonName: "Panicle Hydrangea", botanicalName: "Hydrangea paniculata", cultivar: "Limelight", plantGroup: "Flowering Shrubs", classification: "Flowering Shrub", nativeOrPollinator: false, defaultSizes: ["2 Gallon", "3 Gallon", "5 Gallon", "7 Gallon"] },
  { commonName: "Spirea", botanicalName: "Spiraea japonica", cultivar: "Goldmound", plantGroup: "Flowering Shrubs", classification: "Flowering Shrub", nativeOrPollinator: false, defaultSizes: ["1 Gallon", "2 Gallon", "3 Gallon"] },
  { commonName: "Weigela", botanicalName: "Weigela florida", cultivar: "Wine and Roses", plantGroup: "Flowering Shrubs", classification: "Flowering Shrub", nativeOrPollinator: false, defaultSizes: ["2 Gallon", "3 Gallon", "5 Gallon"] },
  { commonName: "Potentilla", botanicalName: "Dasiphora fruticosa", cultivar: "Goldfinger", plantGroup: "Flowering Shrubs", classification: "Flowering Shrub", nativeOrPollinator: true, defaultSizes: ["1 Gallon", "2 Gallon", "3 Gallon"] },
  { commonName: "Shrub Rose", botanicalName: "Rosa", cultivar: "Knock Out", plantGroup: "Flowering Shrubs", classification: "Flowering Shrub", nativeOrPollinator: false, defaultSizes: ["2 Gallon", "3 Gallon", "5 Gallon"] },

  { commonName: "Purple Coneflower", botanicalName: "Echinacea purpurea", cultivar: null, plantGroup: "Perennials", classification: "Perennial", nativeOrPollinator: true, defaultSizes: [...PERENNIAL_SIZES] },
  { commonName: "Black-eyed Susan", botanicalName: "Rudbeckia fulgida", cultivar: "Goldsturm", plantGroup: "Perennials", classification: "Perennial", nativeOrPollinator: true, defaultSizes: [...PERENNIAL_SIZES] },
  { commonName: "Daylily", botanicalName: "Hemerocallis", cultivar: "Stella de Oro", plantGroup: "Perennials", classification: "Perennial", nativeOrPollinator: false, defaultSizes: [...PERENNIAL_SIZES] },
  { commonName: "Hosta", botanicalName: "Hosta", cultivar: "Patriot", plantGroup: "Perennials", classification: "Perennial", nativeOrPollinator: false, defaultSizes: ["Quart", "1 Gallon"] },
  { commonName: "Salvia", botanicalName: "Salvia nemorosa", cultivar: "May Night", plantGroup: "Perennials", classification: "Perennial", nativeOrPollinator: true, defaultSizes: [...PERENNIAL_SIZES] },
  { commonName: "Catmint", botanicalName: "Nepeta x faassenii", cultivar: "Walkers Low", plantGroup: "Perennials", classification: "Perennial", nativeOrPollinator: true, defaultSizes: ["Quart", "1 Gallon"] },

  { commonName: "Pachysandra", botanicalName: "Pachysandra terminalis", cultivar: null, plantGroup: "Groundcovers", classification: "Groundcover", nativeOrPollinator: false, defaultSizes: [...GROUNDCOVER_SIZES] },
  { commonName: "Creeping Juniper", botanicalName: "Juniperus horizontalis", cultivar: "Blue Rug", plantGroup: "Groundcovers", classification: "Groundcover", nativeOrPollinator: true, defaultSizes: ["Quart", "1 Gallon", "2 Gallon"] },
  { commonName: "Ajuga", botanicalName: "Ajuga reptans", cultivar: "Chocolate Chip", plantGroup: "Groundcovers", classification: "Groundcover", nativeOrPollinator: true, defaultSizes: [...GROUNDCOVER_SIZES] },
  { commonName: "Periwinkle", botanicalName: "Vinca minor", cultivar: null, plantGroup: "Groundcovers", classification: "Groundcover", nativeOrPollinator: false, defaultSizes: [...GROUNDCOVER_SIZES] },
  { commonName: "Stonecrop", botanicalName: "Sedum spurium", cultivar: "Dragon Blood", plantGroup: "Groundcovers", classification: "Groundcover", nativeOrPollinator: true, defaultSizes: ["Quart", "Flat", "Tray"] },

  { commonName: "Feather Reed Grass", botanicalName: "Calamagrostis x acutiflora", cultivar: "Karl Foerster", plantGroup: "Ornamental Grasses", classification: "Ornamental Grass", nativeOrPollinator: false, defaultSizes: [...GRASS_SIZES] },
  { commonName: "Little Bluestem", botanicalName: "Schizachyrium scoparium", cultivar: null, plantGroup: "Ornamental Grasses", classification: "Ornamental Grass", nativeOrPollinator: true, defaultSizes: ["1 Gallon", "2 Gallon"] },
  { commonName: "Switchgrass", botanicalName: "Panicum virgatum", cultivar: "Shenandoah", plantGroup: "Ornamental Grasses", classification: "Ornamental Grass", nativeOrPollinator: true, defaultSizes: [...GRASS_SIZES] },
  { commonName: "Prairie Dropseed", botanicalName: "Sporobolus heterolepis", cultivar: null, plantGroup: "Ornamental Grasses", classification: "Ornamental Grass", nativeOrPollinator: true, defaultSizes: ["1 Gallon", "2 Gallon"] },

  { commonName: "Butterfly Milkweed", botanicalName: "Asclepias tuberosa", cultivar: null, plantGroup: "Native and Pollinator", classification: "Perennial", nativeOrPollinator: true, defaultSizes: ["Quart", "1 Gallon", "2 Gallon"] },
  { commonName: "Bee Balm", botanicalName: "Monarda fistulosa", cultivar: null, plantGroup: "Native and Pollinator", classification: "Perennial", nativeOrPollinator: true, defaultSizes: ["Quart", "1 Gallon", "2 Gallon"] },
  { commonName: "Blazing Star", botanicalName: "Liatris spicata", cultivar: null, plantGroup: "Native and Pollinator", classification: "Perennial", nativeOrPollinator: true, defaultSizes: ["Quart", "1 Gallon", "2 Gallon"] },
  { commonName: "Penstemon", botanicalName: "Penstemon digitalis", cultivar: "Husker Red", plantGroup: "Native and Pollinator", classification: "Perennial", nativeOrPollinator: true, defaultSizes: ["Quart", "1 Gallon", "2 Gallon"] },
  { commonName: "New England Aster", botanicalName: "Symphyotrichum novae-angliae", cultivar: null, plantGroup: "Native and Pollinator", classification: "Perennial", nativeOrPollinator: true, defaultSizes: ["Quart", "1 Gallon", "2 Gallon"] },
];

const HARDSCAPE_PRODUCTS: ProductSeed[] = [
  { manufacturer: "Unilock", productFamily: "Pavers", productName: "Concrete Paver - Standard", category: "Hardscape", subcategory: "Pavers", unitOfMeasure: "Square Foot", sizeOrThickness: "60mm", typicalUse: "Patios and walkways", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: "Unilock", productFamily: "Pavers", productName: "Concrete Paver - Driveway", category: "Hardscape", subcategory: "Pavers", unitOfMeasure: "Square Foot", sizeOrThickness: "80mm", typicalUse: "Driveways", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: "Unilock", productFamily: "Retaining Wall", productName: "Retaining Wall Block", category: "Hardscape", subcategory: "Retaining Wall", unitOfMeasure: "Each", sizeOrThickness: null, typicalUse: "Segmental retaining walls", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },

  { manufacturer: "Belgard", productFamily: "Pavers", productName: "Concrete Paver - Standard", category: "Hardscape", subcategory: "Pavers", unitOfMeasure: "Square Foot", sizeOrThickness: "60mm", typicalUse: "Patios and walkways", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: "Belgard", productFamily: "Pavers", productName: "Permeable Paver", category: "Hardscape", subcategory: "Pavers", unitOfMeasure: "Square Foot", sizeOrThickness: "80mm", typicalUse: "Permeable paving areas", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: "Belgard", productFamily: "Retaining Wall", productName: "Retaining Wall Block", category: "Hardscape", subcategory: "Retaining Wall", unitOfMeasure: "Each", sizeOrThickness: null, typicalUse: "Segmental retaining walls", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },

  { manufacturer: "Techo-Bloc", productFamily: "Pavers", productName: "Concrete Paver - Contemporary", category: "Hardscape", subcategory: "Pavers", unitOfMeasure: "Square Foot", sizeOrThickness: "60mm", typicalUse: "Modern patio surfaces", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: "Techo-Bloc", productFamily: "Pavers", productName: "Permeable Paver", category: "Hardscape", subcategory: "Pavers", unitOfMeasure: "Square Foot", sizeOrThickness: "80mm", typicalUse: "Permeable hardscape", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: "Techo-Bloc", productFamily: "Wall Block", productName: "Wall Block", category: "Hardscape", subcategory: "Retaining Wall", unitOfMeasure: "Each", sizeOrThickness: null, typicalUse: "Landscape wall systems", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },

  { manufacturer: "County Materials", productFamily: "Pavers", productName: "Concrete Paver - Standard", category: "Hardscape", subcategory: "Pavers", unitOfMeasure: "Square Foot", sizeOrThickness: "60mm", typicalUse: "Patios and walkways", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: "County Materials", productFamily: "Wall Block", productName: "Retaining Wall Block", category: "Hardscape", subcategory: "Retaining Wall", unitOfMeasure: "Each", sizeOrThickness: null, typicalUse: "Retaining walls", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },

  { manufacturer: "Rosetta", productFamily: "Outcropping Stone", productName: "Outcropping Block", category: "Hardscape", subcategory: "Outcropping Stone", unitOfMeasure: "Each", sizeOrThickness: null, typicalUse: "Feature walls and naturalized outcrops", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: "Rosetta", productFamily: "Wall Stone", productName: "Wall Stone Unit", category: "Hardscape", subcategory: "Wall Stone", unitOfMeasure: "Each", sizeOrThickness: null, typicalUse: "Freestanding and retaining walls", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },

  { manufacturer: "Oaks", productFamily: "Pavers", productName: "Concrete Paver - Standard", category: "Hardscape", subcategory: "Pavers", unitOfMeasure: "Square Foot", sizeOrThickness: "60mm", typicalUse: "Patios and walkways", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: "Oaks", productFamily: "Pavers", productName: "Concrete Paver - Driveway", category: "Hardscape", subcategory: "Pavers", unitOfMeasure: "Square Foot", sizeOrThickness: "80mm", typicalUse: "Driveways", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: "Oaks", productFamily: "Retaining Wall", productName: "Retaining Wall Block", category: "Hardscape", subcategory: "Retaining Wall", unitOfMeasure: "Each", sizeOrThickness: null, typicalUse: "Segmental retaining walls", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },

  { manufacturer: "Regional Clay Brick", productFamily: "Clay Pavers", productName: "Clay Paver - Standard", category: "Hardscape", subcategory: "Clay Brick", unitOfMeasure: "Square Foot", sizeOrThickness: null, typicalUse: "Clay paver patios and walks", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: "Regional Clay Brick", productFamily: "Clay Pavers", productName: "Clay Paver - Edge", category: "Hardscape", subcategory: "Clay Brick", unitOfMeasure: "Each", sizeOrThickness: null, typicalUse: "Edging and soldier course", supplierName: "Masonry Supply House", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
];

const DECORATIVE_MATERIALS: ProductSeed[] = [
  { manufacturer: null, productFamily: "Decorative Gravel", productName: "Decorative Gravel", category: "Bulk Materials", subcategory: "Decorative Stone", unitOfMeasure: "Ton", sizeOrThickness: "3/8 in", typicalUse: "Beds and accents", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: null, productFamily: "River Rock", productName: "River Rock", category: "Bulk Materials", subcategory: "Decorative Stone", unitOfMeasure: "Ton", sizeOrThickness: "1-2 in", typicalUse: "Beds and drainage swales", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Limestone", productName: "Limestone", category: "Bulk Materials", subcategory: "Aggregate", unitOfMeasure: "Ton", sizeOrThickness: "3/4 in", typicalUse: "Drive base and pathways", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Crushed Stone", productName: "Crushed Stone", category: "Bulk Materials", subcategory: "Aggregate", unitOfMeasure: "Ton", sizeOrThickness: "1 in", typicalUse: "Drainage and base", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Washed Stone", productName: "Washed Stone", category: "Bulk Materials", subcategory: "Aggregate", unitOfMeasure: "Ton", sizeOrThickness: "1 in", typicalUse: "Drainage fields", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Granite", productName: "Granite Chips", category: "Bulk Materials", subcategory: "Decorative Stone", unitOfMeasure: "Ton", sizeOrThickness: "1/2 in", typicalUse: "Decorative beds", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: null, productFamily: "Trap Rock", productName: "Trap Rock", category: "Bulk Materials", subcategory: "Decorative Stone", unitOfMeasure: "Ton", sizeOrThickness: "3/4 in", typicalUse: "Contrast decorative beds", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: null, productFamily: "Marble Chips", productName: "Marble Chips", category: "Bulk Materials", subcategory: "Decorative Stone", unitOfMeasure: "Ton", sizeOrThickness: "1 in", typicalUse: "High-contrast decorative beds", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: null, productFamily: "Lava Rock", productName: "Lava Rock", category: "Bulk Materials", subcategory: "Decorative Stone", unitOfMeasure: "Bag", sizeOrThickness: null, typicalUse: "Decorative beds and accent planters", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: null, productFamily: "Cobble", productName: "Cobble", category: "Bulk Materials", subcategory: "Decorative Stone", unitOfMeasure: "Ton", sizeOrThickness: "4-8 in", typicalUse: "Naturalized borders and swales", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Boulders", productName: "Landscape Boulder", category: "Bulk Materials", subcategory: "Boulders", unitOfMeasure: "Each", sizeOrThickness: null, typicalUse: "Feature accents", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Outcropping Stone", productName: "Outcropping Stone", category: "Bulk Materials", subcategory: "Outcropping Stone", unitOfMeasure: "Each", sizeOrThickness: null, typicalUse: "Naturalized retaining features", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Flagstone", productName: "Flagstone", category: "Bulk Materials", subcategory: "Natural Stone", unitOfMeasure: "Square Foot", sizeOrThickness: "1.5 in nominal", typicalUse: "Stepping surfaces and patios", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: null, productFamily: "Steppers", productName: "Natural Stone Stepper", category: "Bulk Materials", subcategory: "Natural Stone", unitOfMeasure: "Each", sizeOrThickness: null, typicalUse: "Garden stepping paths", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: null, productFamily: "Wall Stone", productName: "Wall Stone", category: "Bulk Materials", subcategory: "Natural Stone", unitOfMeasure: "Ton", sizeOrThickness: null, typicalUse: "Dry stack walls", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: true, needsPricingReview: true },
  { manufacturer: null, productFamily: "Screenings", productName: "Limestone Screenings", category: "Bulk Materials", subcategory: "Base Aggregate", unitOfMeasure: "Ton", sizeOrThickness: null, typicalUse: "Jointing and leveling", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Base Aggregate", productName: "Dense Grade Aggregate", category: "Bulk Materials", subcategory: "Base Aggregate", unitOfMeasure: "Ton", sizeOrThickness: null, typicalUse: "Compacted base courses", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Sand", productName: "Concrete Sand", category: "Bulk Materials", subcategory: "Sand", unitOfMeasure: "Ton", sizeOrThickness: null, typicalUse: "Bedding layer for pavers", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Sand", productName: "Mason Sand", category: "Bulk Materials", subcategory: "Sand", unitOfMeasure: "Ton", sizeOrThickness: null, typicalUse: "Joint and leveling work", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Topsoil", productName: "Screened Topsoil", category: "Bulk Materials", subcategory: "Soil", unitOfMeasure: "Cubic Yard", sizeOrThickness: null, typicalUse: "Final grade and seeding", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Soil Blends", productName: "Planting Soil Blend", category: "Bulk Materials", subcategory: "Soil", unitOfMeasure: "Cubic Yard", sizeOrThickness: null, typicalUse: "Plant installation", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Mulch", productName: "Hardwood Mulch", category: "Bulk Materials", subcategory: "Mulch", unitOfMeasure: "Cubic Yard", sizeOrThickness: null, typicalUse: "General bed mulch", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Mulch", productName: "Dyed Brown Mulch", category: "Bulk Materials", subcategory: "Mulch", unitOfMeasure: "Cubic Yard", sizeOrThickness: null, typicalUse: "Decorative bed mulch", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Mulch", productName: "Dyed Black Mulch", category: "Bulk Materials", subcategory: "Mulch", unitOfMeasure: "Cubic Yard", sizeOrThickness: null, typicalUse: "Decorative bed mulch", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
  { manufacturer: null, productFamily: "Mulch", productName: "Cedar Mulch", category: "Bulk Materials", subcategory: "Mulch", unitOfMeasure: "Cubic Yard", sizeOrThickness: null, typicalUse: "Longer-lasting aromatic mulch", supplierName: "Regional Bulk Yard", sourceTag: SOURCE_TAG, needsSpecificationReview: false, needsPricingReview: true },
];

const REJECTED_ROWS: RejectedSeed[] = [
  {
    sourceArea: "hardscape",
    reason: "unverified-family-name",
    manufacturer: "Unilock",
    productFamily: "Specific branded family names",
    productName: null,
    notes: "Skipped branded family-level records because no verifiable source dataset is bundled in this repository.",
  },
  {
    sourceArea: "hardscape",
    reason: "unverified-product-code",
    manufacturer: "Belgard",
    productFamily: null,
    productName: null,
    notes: "Skipped SKU-level and pallet-quantity records due unsupported source certainty.",
  },
  {
    sourceArea: "decorative-material",
    reason: "missing-density-conversion",
    manufacturer: null,
    productFamily: "Bulk conversion",
    productName: null,
    notes: "Skipped ton-to-yard conversion factors where no source-backed density data exists.",
  },
];

function normalizeText(value: string | null | undefined) {
  return String(value || "").trim().replace(/\s+/g, " ");
}

function unitForPlantSize(size: string) {
  const normalized = size.toLowerCase();
  if (normalized.includes("flat")) return "Flat";
  if (normalized.includes("tray")) return "Tray";
  return "Each";
}

function taxonomyForPlantGroup(group: string): TaxonomyPath {
  if (group.includes("Tree")) {
    return { category: "Plants", subcategory: "Trees", itemGroup: "Trees" };
  }
  if (group.includes("Shrub")) {
    return { category: "Plants", subcategory: "Shrubs", itemGroup: "Shrubs" };
  }
  if (group.includes("Groundcover")) {
    return { category: "Plants", subcategory: "Groundcovers", itemGroup: "Groundcovers" };
  }
  if (group.includes("Grass")) {
    return { category: "Plants", subcategory: "Ornamental Grasses", itemGroup: "Ornamental Grasses" };
  }
  return { category: "Plants", subcategory: "Perennials", itemGroup: "Perennials" };
}

function buildPlantPricingRows(): PricingSeed[] {
  const rows: PricingSeed[] = [];

  PLANT_MASTERS.forEach((plant) => {
    const taxonomy = taxonomyForPlantGroup(plant.plantGroup);
    plant.defaultSizes.forEach((size) => {
      const baseDescription = [
        plant.commonName,
        `(${plant.botanicalName}${plant.cultivar ? ` '${plant.cultivar}'` : ""})`,
        plant.classification,
        plant.nativeOrPollinator ? "Native/Pollinator" : "Landscape Standard",
      ].join(" - ");

      LANDSCAPE_TYPES.forEach((estimateType) => {
        rows.push({
          estimateType,
          service: plant.commonName,
          description: normalizeText(baseDescription),
          specification: size,
          unit: unitForPlantSize(size),
          supplier: "Regional Nursery",
          manufacturer: "Regional Nursery",
          taxonomy,
          sourceTag: SOURCE_TAG,
          needsPricingReview: true,
          needsSpecificationReview: false,
          origin: "plant",
        });
      });
    });
  });

  return rows;
}

function taxonomyForHardscape(product: ProductSeed): TaxonomyPath {
  const subcategory = product.subcategory;
  if (subcategory === "Pavers") {
    return { category: "Hardscape", subcategory: "Pavers", itemGroup: "Pavers" };
  }
  if (subcategory === "Retaining Wall") {
    return { category: "Hardscape", subcategory: "Retaining Walls", itemGroup: "Retaining Wall Block" };
  }
  if (subcategory === "Clay Brick") {
    return { category: "Hardscape", subcategory: "Clay Brick", itemGroup: "Clay Brick Pavers" };
  }
  if (subcategory === "Wall Stone") {
    return { category: "Hardscape", subcategory: "Wall Stone", itemGroup: "Wall Stone" };
  }
  return { category: "Hardscape", subcategory: "Natural Stone", itemGroup: "Outcropping Stone" };
}

function taxonomyForDecorative(product: ProductSeed): TaxonomyPath {
  if (product.subcategory === "Mulch") {
    return { category: "Bulk Materials", subcategory: "Mulch", itemGroup: "Mulch" };
  }
  if (product.subcategory === "Soil") {
    return { category: "Bulk Materials", subcategory: "Soil", itemGroup: "Topsoil and Blends" };
  }
  if (product.subcategory === "Sand") {
    return { category: "Bulk Materials", subcategory: "Sand", itemGroup: "Sand" };
  }
  if (product.subcategory === "Base Aggregate") {
    return { category: "Bulk Materials", subcategory: "Base Aggregate", itemGroup: "Base Aggregate" };
  }
  if (product.subcategory === "Boulders") {
    return { category: "Bulk Materials", subcategory: "Boulders", itemGroup: "Boulders" };
  }
  if (product.subcategory === "Outcropping Stone") {
    return { category: "Bulk Materials", subcategory: "Natural Stone", itemGroup: "Outcropping Stone" };
  }
  if (product.subcategory === "Natural Stone") {
    return { category: "Bulk Materials", subcategory: "Natural Stone", itemGroup: "Flagstone and Steppers" };
  }
  return { category: "Bulk Materials", subcategory: "Decorative Stone", itemGroup: "Decorative Stone" };
}

function buildProductPricingRows(productSeeds: ProductSeed[], origin: "hardscape" | "decorative-material"): PricingSeed[] {
  const rows: PricingSeed[] = [];

  productSeeds.forEach((product) => {
    const taxonomy = origin === "hardscape" ? taxonomyForHardscape(product) : taxonomyForDecorative(product);
    const details: string[] = [];
    details.push(product.productName);
    details.push(`Family: ${product.productFamily}`);
    details.push(`Use: ${product.typicalUse}`);
    if (product.sizeOrThickness) {
      details.push(`Nominal: ${product.sizeOrThickness}`);
    }
    if (origin === "decorative-material") {
      const alias = product.productFamily !== product.productName ? `Alias: ${product.productFamily}` : null;
      if (alias) details.push(alias);
    }

    LANDSCAPE_TYPES.forEach((estimateType) => {
      rows.push({
        estimateType,
        service: origin === "hardscape" ? product.productFamily : product.productName,
        description: details.join(" | "),
        specification: product.sizeOrThickness || "Specification Needed",
        unit: product.unitOfMeasure,
        supplier: product.supplierName || "Unassigned",
        manufacturer: product.manufacturer || "Generic",
        taxonomy,
        sourceTag: product.sourceTag,
        needsPricingReview: product.needsPricingReview,
        needsSpecificationReview: product.needsSpecificationReview || !product.sizeOrThickness,
        origin,
      });
    });
  });

  return rows;
}

function normalizedSeedToken(value: string | null | undefined) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function pricingSeedMergeKey(row: PricingSeed) {
  return [
    normalizedSeedToken(row.estimateType),
    normalizedSeedToken(row.service),
    normalizedSeedToken(row.description),
    normalizedSeedToken(row.manufacturer),
    normalizedSeedToken(row.specification),
    normalizedSeedToken(row.unit),
    normalizedSeedToken(row.taxonomy.category),
    normalizedSeedToken(row.taxonomy.subcategory),
  ].join("||");
}

function pricingSeedCompletenessScore(row: PricingSeed) {
  let score = 0;
  if (normalizedSeedToken(row.service)) score += 2;
  if (normalizedSeedToken(row.description)) score += 2;
  if (normalizedSeedToken(row.specification) && normalizedSeedToken(row.specification) !== "specification needed") score += 2;
  if (normalizedSeedToken(row.manufacturer) && normalizedSeedToken(row.manufacturer) !== "generic") score += 2;
  if (normalizedSeedToken(row.supplier) && normalizedSeedToken(row.supplier) !== "unassigned") score += 1;
  if (normalizedSeedToken(row.taxonomy.category)) score += 1;
  if (normalizedSeedToken(row.taxonomy.subcategory)) score += 1;
  if (normalizedSeedToken(row.taxonomy.itemGroup)) score += 1;
  if (!row.needsSpecificationReview) score += 1;
  return score;
}

function dedupePricingSeeds(rows: PricingSeed[]) {
  const winnerByKey = new Map<string, PricingSeed>();

  rows.forEach((row) => {
    const key = pricingSeedMergeKey(row);
    const current = winnerByKey.get(key);
    if (!current) {
      winnerByKey.set(key, row);
      return;
    }

    const currentScore = pricingSeedCompletenessScore(current);
    const nextScore = pricingSeedCompletenessScore(row);
    if (nextScore > currentScore) {
      winnerByKey.set(key, row);
      return;
    }

    if (nextScore === currentScore) {
      const currentDescriptionLength = String(current.description || "").length;
      const nextDescriptionLength = String(row.description || "").length;
      if (nextDescriptionLength > currentDescriptionLength) {
        winnerByKey.set(key, row);
      }
    }
  });

  return Array.from(winnerByKey.values());
}

export function buildExpandedCatalogDataset(): CatalogDataset {
  const plantPricing = buildPlantPricingRows();
  const hardscapePricing = buildProductPricingRows(HARDSCAPE_PRODUCTS, "hardscape");
  const decorativePricing = buildProductPricingRows(DECORATIVE_MATERIALS, "decorative-material");
  const pricingRows = dedupePricingSeeds([...plantPricing, ...hardscapePricing, ...decorativePricing]);

  return {
    sourceTag: SOURCE_TAG,
    suppliers: SUPPLIERS,
    plantMasters: PLANT_MASTERS,
    products: [...HARDSCAPE_PRODUCTS, ...DECORATIVE_MATERIALS],
    pricingRows,
    rejectedRows: REJECTED_ROWS,
  };
}
