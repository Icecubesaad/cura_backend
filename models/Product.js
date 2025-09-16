const mongoose = require('mongoose');

const packagingOptionSchema = new mongoose.Schema({
    type: { type: String, enum: ['blister', 'box', 'bottle', 'tube', 'vial', 'ampoule'], required: true },
    name: { type: String, required: true },
    nameAr: String,
    unitsPerPackage: { type: Number, required: true },
    description: String,
    descriptionAr: String,
    price: { type: Number, required: true }
}, { _id: false });

const alternativeSchema = new mongoose.Schema({
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    name: { type: String, required: true },
    nameAr: String,
    genericName: String,
    activeIngredient: String,
    activeIngredientAr: String,
    strength: String,
    form: String,
    manufacturer: String,
    manufacturerAr: String,
    description: String,
    descriptionAr: String,
    advantages: [String],
    considerations: [String],
    equivalentDose: String,
    priceRange: {
        min: Number,
        max: Number
    },
    averagePrice: Number,
    pharmacyCount: Number,
    availability: { type: String, enum: ['in-stock', 'low-stock', 'out-of-stock'] },
    image: String
}, { _id: false });

const pharmacyStockSchema = new mongoose.Schema({
    providerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    providerName: String,
    providerType: String,
    pharmacyNameAr: String,
    id: String,
    inStock: { type: Boolean, default: false },
    stockLevel: { 
        type: String, 
        enum: ['high', 'medium', 'low', 'critical', 'out'],
        default: 'out'
    },
    stockQuantity: { type: Number, default: 0 },
    price: { type: Number, required: true },
    pricePerBlister: Number,
    pricePerBox: Number,
    originalPrice: Number,
    discount: Number,
    lastUpdated: { type: Date, default: Date.now },
    reorderLevel: Number,
    maxStock: Number,
    supplier: String,
    batchNumber: String,
    expiryDate: Date,
    bulkPricing: [{
        quantity: Number,
        price: Number
    }],
    deliveryAvailable: { type: Boolean, default: true },
    deliveryTime: { type: String, default: '30-60 minutes' },
    deliveryFee: { type: Number, default: 0 }
}, { _id: false });

const vendorStockSchema = new mongoose.Schema({
    providerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    providerName: String,
    providerType: String,
    vendorNameAr: String,
    id: String,
    inStock: { type: Boolean, default: false },
    stockQuantity: { type: Number, default: 0 },
    price: { type: Number, required: true },
    pricePerBlister: Number,
    pricePerBox: Number,
    originalPrice: Number,
    discount: Number,
    minimumOrderQuantity: { type: Number, default: 1 },
    maximumOrderQuantity: Number,
    deliveryTime: { type: String, default: '1-2 days' },
    deliveryFee: { type: Number, default: 0 },
    bulkPricing: [{
        quantity: Number,
        price: Number,
        discountPercentage: Number
    }],
    specialOffers: [String],
    lastUpdated: { type: Date, default: Date.now },
    supplier: String,
    batchNumber: String,
    expiryDate: Date,
    isActive: { type: Boolean, default: true }
}, { _id: false });

const productSchema = new mongoose.Schema({
    // Basic Information
    name: { type: String, required: true },
    nameAr: String,
    genericName: String,
    
    // Medical Information
    activeIngredient: { type: String, required: true },
    activeIngredientAr: String,
    strength: String,
    form: String,
    formAr: String, // Added from interface
    dosage: String,
    dosageAr: String,
    route: String,
    
    // Classification
    category: { type: String, required: true },
    subcategory: String,
    therapeuticClass: String,
    
    // Interface fields for brand
    brand: String,
    brandAr: String,
    
    // Prescription Information
    requiresPrescription: { type: Boolean, default: false },
    prescriptionRequired: { type: Boolean, default: false }, // Added from interface
    prescriptionClass: { type: String, enum: ['A', 'B', 'C'] },
    controlledSubstance: { type: Boolean, default: false },
    
    // Product Details
    manufacturer: { type: String, required: true },
    manufacturerAr: String,
    packSize: String,
    packSizeAr: String,
    unit: String,
    unitAr: String, // Added from interface
    barcode: String,
    registrationNumber: String,
    
    // Interface specific fields
    volumeWeight: String,
    volumeWeightAr: String,
    pillsPerBlister: String,
    pillsPerBlisterAr: String,
    blistersPerBox: String,
    blistersPerBoxAr: String,
    
    // Medical Information
    indication: [String],
    frequency: String,
    duration: String,
    instructions: String,
    timing: [String],
    foodInstructions: String,
    specialInstructions: [String],
    warnings: [String],
    sideEffects: [String],
    contraindications: [String],
    drugInteractions: [String],
    storageInstructions: String,
    storageConditions: String, // Added from interface
    storageConditionsAr: String, // Added from interface
    
    // Interface specific uses/indications
    usesIndications: String, // Added from interface (maps to indication)
    
    // Content and Media
    description: String,
    descriptionAr: String,
    
    // Interface specific descriptions
    descriptionShort: String,
    descriptionDetailed: String,
    descriptionArabicShort: String,
    descriptionArabicDetailed: String,
    
    // Images
    images: [{
        url: { type: String },
        key: { type: String },
        filename: { type: String },
        originalName: { type: String },
        type: { type: String },
        size: { type: Number },
        uploadedAt: { type: Date }
    }],
    
    // Stocks
    pharmacyStocks: [pharmacyStockSchema],
    vendorStocks: [vendorStockSchema],
    
    // Alternatives
    alternatives: [alternativeSchema],
    genericAlternatives: [alternativeSchema],
    brandAlternatives: [alternativeSchema],
    strengthAlternatives: [alternativeSchema],
    
    // Packaging
    packagingOptions: [packagingOptionSchema],
    
    // Search and Classification
    keywords: [String],
    tags: [String],
    searchTerms: [String],
    
    // Pricing fields
    pharmacyAveragePrice: Number,
    pharmacyLowestPrice: Number,
    pharmacyHighestPrice: Number,
    totalPharmacies: { type: Number, default: 0 },
    pharmacyAvailabilityPercentage: Number,
    
    vendorAveragePrice: Number,
    vendorLowestPrice: Number,
    vendorHighestPrice: Number,
    totalVendors: { type: Number, default: 0 },
    vendorAvailabilityPercentage: Number,
    
    overallAveragePrice: Number,
    overallLowestPrice: Number,
    overallHighestPrice: Number,
    overallAvailabilityPercentage: Number,
    overallAvailability: { 
        type: String, 
        enum: ['in-stock', 'low-stock', 'out-of-stock'],
        default: 'out-of-stock'
    },
    
    // Interface specific pricing
    price: String,
    priceReference: Number,
    pricePerBlister: Number,
    pricePerBox: Number,
    currency: { type: String, default: 'EGP' },
    
    // Product Type
    productType: {
        type: String,
        required: true
    },
    
    // Interface specific fields
    ageGroup: String,
    pregnancyCategory: String,
    
    // Eligibility flags from interface
    pharmacyEligible: { type: Boolean, default: false },
    vendorEligible: { type: Boolean, default: false },
    
    // Product Status
    isActive: { type: Boolean, default: true },
    isPopular: { type: Boolean, default: false },
    salesRank: Number,
    approvalDate: Date,
    expiryDate: Date, // Added from interface
    expiryWarningDays: { type: Number, default: 90 },
    
    // Master Database Management
    masterDatabaseId: { type: String, unique: true },
    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    isGloballyAvailable: { type: Boolean, default: true },
    approvalStatus: { 
        type: String, 
        enum: ['pending', 'approved', 'rejected'],
        default: 'approved' 
    },
    
    // Ratings and Reviews
    rating: { type: Number, default: 0 },
    reviewCount: { type: Number, default: 0 },
    
    // Location Association
    cityId: String,
    cityName: String,
    governorateId: String
}, {
    timestamps: true
});

// Indexes
productSchema.index({ name: 1 });
productSchema.index({ nameAr: 1 });
productSchema.index({ category: 1 });
productSchema.index({ activeIngredient: 1 });
productSchema.index({ manufacturer: 1 });
productSchema.index({ barcode: 1 }, { unique: true, sparse: true });
productSchema.index({ requiresPrescription: 1 });
productSchema.index({ tags: 1 });
productSchema.index({ keywords: 1 });
productSchema.index({ isActive: 1 });
productSchema.index({ masterDatabaseId: 1 }, { unique: true, sparse: true });
productSchema.index({ addedBy: 1 });
productSchema.index({ approvalStatus: 1 });
productSchema.index({ 'pharmacyStocks.pharmacyId': 1 });
productSchema.index({ 'pharmacyStocks.inStock': 1 });
productSchema.index({ 'vendorStocks.vendorId': 1 });
productSchema.index({ 'vendorStocks.inStock': 1 });
productSchema.index({ category: 1, requiresPrescription: 1 });
productSchema.index({ isActive: 1, approvalStatus: 1 });

// Methods
productSchema.methods.updatePricingSummary = function() {
    const inStockPharmacies = this.pharmacyStocks.filter(stock => stock.inStock);
    if (inStockPharmacies.length === 0) {
        this.pharmacyAveragePrice = 0;
        this.pharmacyLowestPrice = 0;
        this.pharmacyHighestPrice = 0;
        this.pharmacyAvailabilityPercentage = 0;
    } else {
        const pharmacyPrices = inStockPharmacies.map(stock => stock.price);
        this.pharmacyAveragePrice = pharmacyPrices.reduce((sum, price) => sum + price, 0) / pharmacyPrices.length;
        this.pharmacyLowestPrice = Math.min(...pharmacyPrices);
        this.pharmacyHighestPrice = Math.max(...pharmacyPrices);
        this.pharmacyAvailabilityPercentage = (inStockPharmacies.length / this.pharmacyStocks.length) * 100;
    }
    this.totalPharmacies = this.pharmacyStocks.length;
    
    const inStockVendors = this.vendorStocks.filter(stock => stock.inStock && stock.isActive);
    if (inStockVendors.length === 0) {
        this.vendorAveragePrice = 0;
        this.vendorLowestPrice = 0;
        this.vendorHighestPrice = 0;
        this.vendorAvailabilityPercentage = 0;
    } else {
        const vendorPrices = inStockVendors.map(stock => stock.price);
        this.vendorAveragePrice = vendorPrices.reduce((sum, price) => sum + price, 0) / vendorPrices.length;
        this.vendorLowestPrice = Math.min(...vendorPrices);
        this.vendorHighestPrice = Math.max(...vendorPrices);
        this.vendorAvailabilityPercentage = (inStockVendors.length / this.vendorStocks.length) * 100;
    }
    this.totalVendors = this.vendorStocks.length;
    
    const allPrices = [
        ...inStockPharmacies.map(s => s.price),
        ...inStockVendors.map(s => s.price)
    ];
    
    if (allPrices.length === 0) {
        this.overallAveragePrice = 0;
        this.overallLowestPrice = 0;
        this.overallHighestPrice = 0;
        this.overallAvailabilityPercentage = 0;
        this.overallAvailability = 'out-of-stock';
    } else {
        this.overallAveragePrice = allPrices.reduce((sum, price) => sum + price, 0) / allPrices.length;
        this.overallLowestPrice = Math.min(...allPrices);
        this.overallHighestPrice = Math.max(...allPrices);
        
        const totalStocks = this.pharmacyStocks.length + this.vendorStocks.length;
        const inStockCount = inStockPharmacies.length + inStockVendors.length;
        this.overallAvailabilityPercentage = totalStocks > 0 ? (inStockCount / totalStocks) * 100 : 0;
        
        if (this.overallAvailabilityPercentage === 0) {
            this.overallAvailability = 'out-of-stock';
        } else if (this.overallAvailabilityPercentage < 30) {
            this.overallAvailability = 'low-stock';
        } else {
            this.overallAvailability = 'in-stock';
        }
    }
};

productSchema.methods.addPharmacyStock = function(pharmacyData) {
    const existingIndex = this.pharmacyStocks.findIndex(
        stock => stock.pharmacyId.toString() === pharmacyData.pharmacyId.toString()
    );
    
    if (existingIndex >= 0) {
        this.pharmacyStocks[existingIndex] = {
            ...this.pharmacyStocks[existingIndex].toObject(),
            ...pharmacyData,
            lastUpdated: new Date()
        };
    } else {
        this.pharmacyStocks.push({
            ...pharmacyData,
            lastUpdated: new Date()
        });
    }
    
    this.updatePricingSummary();
};

productSchema.methods.addVendorStock = function(vendorData) {
    const existingIndex = this.vendorStocks.findIndex(
        stock => stock.vendorId.toString() === vendorData.vendorId.toString()
    );
    
    if (existingIndex >= 0) {
        this.vendorStocks[existingIndex] = {
            ...this.vendorStocks[existingIndex].toObject(),
            ...vendorData,
            lastUpdated: new Date()
        };
    } else {
        this.vendorStocks.push({
            ...vendorData,
            lastUpdated: new Date()
        });
    }
    
    this.updatePricingSummary();
};

productSchema.methods.removePharmacyStock = function(pharmacyId) {
    this.pharmacyStocks = this.pharmacyStocks.filter(
        stock => stock.pharmacyId.toString() !== pharmacyId.toString()
    );
    this.updatePricingSummary();
};

productSchema.methods.removeVendorStock = function(vendorId) {
    this.vendorStocks = this.vendorStocks.filter(
        stock => stock.vendorId.toString() !== vendorId.toString()
    );
    this.updatePricingSummary();
};

productSchema.methods.getAvailabilityForLocation = function(cityId, governorateId) {
    const localPharmacyStocks = this.pharmacyStocks.filter(stock => {
        return stock.inStock;
    });
    
    const localVendorStocks = this.vendorStocks.filter(stock => {
        return stock.inStock && stock.isActive;
    });
    
    return {
        pharmacyStocks: localPharmacyStocks,
        vendorStocks: localVendorStocks,
        totalAvailable: localPharmacyStocks.length + localVendorStocks.length,
        lowestPrice: Math.min(
            ...localPharmacyStocks.map(s => s.price),
            ...localVendorStocks.map(s => s.price)
        )
    };
};

productSchema.pre('save', function() {
    this.updatePricingSummary();
    
    if (this.isNew && !this.masterDatabaseId) {
        this.masterDatabaseId = `MED${Date.now()}${Math.random().toString(36).substr(2, 9).toUpperCase()}`;
    }
});

productSchema.pre('save', async function(next) {
    if (this.isNew && !this.masterDatabaseId) {
        const count = await mongoose.model('Product').countDocuments();
        this.masterDatabaseId = `MED${new Date().getFullYear()}${String(count + 1).padStart(6, '0')}`;
    }
    next();
});

productSchema.virtual('pharmacyMapping').get(function() {
    return {
        medicineId: this._id,
        pharmacyStocks: this.pharmacyStocks,
        vendorStocks: this.vendorStocks,
        totalPharmacies: this.totalPharmacies,
        totalVendors: this.totalVendors,
        averagePrice: this.overallAveragePrice,
        lowestPrice: this.overallLowestPrice,
        highestPrice: this.overallHighestPrice,
        availabilityPercentage: this.overallAvailabilityPercentage,
        lastPriceUpdate: this.updatedAt
    };
});

module.exports = mongoose.model('Product', productSchema);