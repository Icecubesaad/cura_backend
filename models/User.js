const mongoose = require('mongoose');

const addressSchema = new mongoose.Schema({
    street: String,
    city: String,
    governorate:String,
}, { _id: false });

const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    nameAr: String,
    email: { type: String, required: true, unique: true },
    phone: { type: String, required: true },
    whatsappNumber: String,
    password: { type: String, required: true },
    role: { 
        type: String, 
        enum: ['customer', 'pharmacy', 'vendor', 'admin', 'prescription-reader', 'database-input', 'doctor'],
        required: true 
    },
    
    // Customer specific fields
    dateOfBirth: Date,
    gender: { type: String },
    addresses: [addressSchema],
    preferredLanguage: { type: String, enum: ['en', 'ar'], default: 'en' },
    credit: { type: Number, default: 0 }, // User credits for refunds and rewards
    
    // Pharmacy/Vendor specific fields
    businessName: String,
    businessNameAr: String,
    businessType: {
        type: String,
        enum: ['manufacturer', 'distributor', 'wholesaler', 'importer', 'retailer', 'pharmacy', 'clinic']
    },
    licenseNumber: String,
    taxNumber: String,
    cityId: String,
    governorateId: String,
    coordinates: {
        lat: Number,
        lng: Number
    },
    businessAddress: addressSchema,
    workingHours: {
        open: String,
        close: String,
        is24Hours: { type: Boolean, default: false }
    },
    order:[{ type: mongoose.Schema.Types.ObjectId, ref: 'Order' }],
    cart:[{type:mongoose.Schema.Types.ObjectId, ref:'Cart'}],
    specialties: [String],
    features: [String],
    commission: { type: Number, default: 0 },

    // Prescription Reader Metrics
    processedPrescriptions: { type: Number, default: 0 },
    currentPrescriptions: { type: Number, default: 0 },

    // Referral System
    referralCode: { type: String, unique: true, sparse: true },

    // Common fields
    isActive: { type: Boolean, default: true },
    isVerified: { type: Boolean, default: false },
    currentStatus: { 
        type: String, 
        enum: ['active', 'pending', 'suspended', 'blocked'],
        default: 'pending'
    },
    rating: { type: Number, default: 0 },
    reviewCount: { type: Number, default: 0 },
    profileImage: String,
    lastLoginAt: Date,
    emailVerifiedAt: Date,
    phoneVerifiedAt: Date
}, {
    timestamps: true
});

// Indexes
userSchema.index({ email: 1 });
userSchema.index({ phone: 1 });
userSchema.index({ role: 1 });
userSchema.index({ cityId: 1 });
userSchema.index({ businessType: 1 });
userSchema.index({ isActive: 1 });
userSchema.index({ currentStatus: 1 });
userSchema.index({ referralCode: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('User', userSchema);