// models/Pharmacy.js
const mongoose = require('mongoose');

const bulkPricingSchema = new mongoose.Schema({
  quantity: { type: Number, required: true },
  price: { type: Number, required: true },
  discountPercentage: Number
}, { _id: false });

const pharmacyProductSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true },
  sku: String,
  price: { type: Number, required: true },
  pricePerBlister: Number,
  pricePerBox: Number,
  originalPrice: Number,
  inStock: { type: Boolean, default: true },
  stockQuantity: { type: Number, default: 0 },
  minimumOrderQuantity: { type: Number, default: 1 },
  maximumOrderQuantity: Number,
  bulkPricing: [bulkPricingSchema],
  deliveryTime: String, // e.g., "1-2 days"
  deliveryFee: { type: Number, default: 0 },
  specialOffers: [String],
  expiryDate: { type: Date },
  batchNumber: String,
  lastUpdated: { type: Date, default: Date.now },
  isActive: { type: Boolean, default: true }
}, { _id: true });

const pharmacySchema = new mongoose.Schema({
  // Owner information
  owner: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User', 
    required: true,
    index: true
  },
  
  // Basic Information
  name: { 
    type: String, 
    required: true,
    trim: true,
    index: true
  },
  
  nameAr: { 
    type: String, 
    trim: true,
    index: true
  },
  
  licenseNumber: { 
    type: String, 
    required: true, 
    unique: true,
    trim: true,
    uppercase: true
  },
  
  // Location Information
  cityId: {
    type: String,
    required: true,
  },
  
  cityName: {
    type: String,
    required: true,
    trim: true,
    index: true
  },
  
  governorateId: {
    type: String,
    required: true,
    index: true
  },
  
  // Contact Information
  phone: { 
    type: String, 
    required: true,
    trim: true
  },
  
  email: { 
    type: String, 
    required: true,
    lowercase: true,
    trim: true
  },

  website: {
    type: String,
    trim: true
  },
  
  // Address Information
  address: {
    street: { 
      type: String, 
      required: true,
      trim: true
    },
    area: {
      type: String,
      trim: true
    },
    city: { 
      type: String, 
      required: true,
      trim: true,
      index: true
    },
    state: { 
      type: String, 
      required: true,
      trim: true,
      index: true
    },
    zipCode: { 
      type: String, 
      trim: true
    },
    country: { 
      type: String, 
      required: true,
      default: 'Egypt',
      trim: true
    }
  },
  
  addressAr: {
    type: String,
    trim: true
  },
  
  // Coordinates
  coordinates: {
    lat: {
      type: Number,
      min: -90,
      max: 90,
      required: true
    },
    lng: {
      type: Number,
      min: -180,
      max: 180,
      required: true
    }
  },
  
  // Operating Hours (simplified version matching frontend)
  workingHours: {
    open: {
      type: String,
      default: '09:00'
    },
    close: {
      type: String,
      default: '22:00'
    },
    is24Hours: {
      type: Boolean,
      default: false
    }
  },
  
  // Detailed Operating Hours (keeping the original structure)
  operatingHours: {
    monday: { 
      isOpen: { type: Boolean, default: true },
      open: { type: String, default: '09:00' }, 
      close: { type: String, default: '22:00' },
      breakTime: {
        start: String,
        end: String
      }
    },
    tuesday: { 
      isOpen: { type: Boolean, default: true },
      open: { type: String, default: '09:00' }, 
      close: { type: String, default: '22:00' },
      breakTime: {
        start: String,
        end: String
      }
    },
    wednesday: { 
      isOpen: { type: Boolean, default: true },
      open: { type: String, default: '09:00' }, 
      close: { type: String, default: '22:00' },
      breakTime: {
        start: String,
        end: String
      }
    },
    thursday: { 
      isOpen: { type: Boolean, default: true },
      open: { type: String, default: '09:00' }, 
      close: { type: String, default: '22:00' },
      breakTime: {
        start: String,
        end: String
      }
    },
    friday: { 
      isOpen: { type: Boolean, default: true },
      open: { type: String, default: '09:00' }, 
      close: { type: String, default: '22:00' },
      breakTime: {
        start: String,
        end: String
      }
    },
    saturday: { 
      isOpen: { type: Boolean, default: true },
      open: { type: String, default: '09:00' }, 
      close: { type: String, default: '22:00' },
      breakTime: {
        start: String,
        end: String
      }
    },
    sunday: { 
      isOpen: { type: Boolean, default: false },
      open: { type: String, default: '10:00' }, 
      close: { type: String, default: '20:00' },
      breakTime: {
        start: String,
        end: String
      }
    }
  },

  // Returned Orders (Critical for order returns functionality)
  returnedOrder: [{
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    status: String,
    returnId: String,
    requestedAt: Date,
    refundAmount: Number
  }],
  
  // Services offered
  services: [{
    type: String,
    enum: [
      'prescription_filling', 'otc_medicines', 'health_consultation',
      'blood_pressure_check', 'diabetes_monitoring', 'vaccination',
      'home_delivery', 'online_ordering', 'medication_review',
      'health_screening', 'first_aid', 'medical_devices', 'child_friendly'
    ]
  }],
  
  // Specialties
  specialties: [{
    type: String,
    enum: [
      'pediatric', 'geriatric', 'oncology', 'cardiology',
      'diabetes_care', 'mental_health', 'dermatology',
      'pain_management', 'women_health', 'chronic_disease', 'family_medicine'
    ]
  }],
  
  // Specializations (keeping original structure for frontend compatibility)
  specializations: [{
    type: String,
    enum: [
      'pediatric', 'geriatric', 'oncology', 'cardiology',
      'diabetes_care', 'mental_health', 'dermatology',
      'pain_management', 'women_health', 'chronic_disease', 'family_medicine'
    ]
  }],
  
  // Rating and Reviews
  rating: { 
    type: Number, 
    default: 0, 
    min: 0, 
    max: 5,
    index: true
  },
  
  totalRatings: { 
    type: Number, 
    default: 0
  },
  
  reviewCount: { 
    type: Number, 
    default: 0
  },
  
  // Delivery Information
  deliveryService: {
    type: Boolean,
    default: false
  },
  
  deliveryTime: {
    type: String,
    default: '30-60 minutes'
  },
  
  deliveryFee: {
    type: Number,
    default: 0
  },
  
  minOrderAmount: {
    type: Number,
    default: 0
  },
  
  // Commission
  commission: {
    type: Number,
    default: 0,
    min: 0,
    max: 100
  },
  
  // Status and Verification
  isActive: { 
    type: Boolean, 
    default: true,
    index: true
  },
  
  isVerified: { 
    type: Boolean, 
    default: false,
    index: true
  },
  
  verificationStatus: {
    type: String,
    enum: ['pending', 'in_review', 'verified', 'rejected', 'suspended'],
    default: 'pending'
  },
  
  verifiedAt: Date,
  
  verifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  
  // Product Statistics
  productStatistics: {
    totalProducts: {
      type: Number,
      default: 0
    },
    inStockProducts: {
      type: Number,
      default: 0
    },
    Inventory: [pharmacyProductSchema],
    averageRating: {
      type: Number,
      default: 0
    },
    categoryCount: {
      type: Number,
      default: 0
    }
  },
  
  // Business Metrics
  metrics: {
    totalOrders: {
      type: Number,
      default: 0
    },
    completedOrders: {
      type: Number,
      default: 0
    },
    cancelledOrders: {
      type: Number,
      default: 0
    },
    averageOrderValue: {
      type: Number,
      default: 0
    },
    totalRevenue: {
      type: Number,
      default: 0
    },
    customerCount: {
      type: Number,
      default: 0
    },
    repeatCustomers: {
      type: Number,
      default: 0
    }
  },
  
  // Features and Amenities
  features: [{
    type: String,
    enum: [
      'parking_available', 'wheelchair_accessible', 'drive_through',
      '24_hours', 'online_consultation', 'prescription_reminder',
      'loyalty_program', 'senior_discount', 'student_discount',
      'insurance_billing', 'compounding_service', 'medical_equipment_rental', 
      'child_friendly', 'family_discount'
    ]
  }],
  
  // Administrative
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true,
  indexes: [
    { owner: 1 },
    { cityId: 1, governorateId: 1 },
    { 'address.city': 1, 'address.state': 1 },
    { isActive: 1, isVerified: 1 },
    { rating: -1 },
    { coordinates: '2dsphere' },
    { licenseNumber: 1 },
    { services: 1 },
    { specialties: 1 }
  ]
});

// Text index for search functionality
pharmacySchema.index({
  name: 'text',
  nameAr: 'text',
  'address.street': 'text',
  'address.area': 'text',
  'address.city': 'text',
  addressAr: 'text',
  services: 'text',
  specialties: 'text',
  specializations: 'text'
});

// Geospatial index for location-based searches
pharmacySchema.index({ coordinates: '2dsphere' });

// Virtual for full address
pharmacySchema.virtual('fullAddress').get(function() {
  const addr = this.address;
  return `${addr.street}${addr.area ? ', ' + addr.area : ''}, ${addr.city}, ${addr.state} ${addr.zipCode || ''}`;
});

// Virtual for current operating status
pharmacySchema.virtual('isCurrentlyOpen').get(function() {
  if (!this.isActive) return false;
  
  if (this.workingHours && this.workingHours.is24Hours) return true;
  
  const now = new Date();
  const currentDay = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][now.getDay()];
  const currentTime = now.toTimeString().slice(0, 5);
  
  // Check detailed operating hours first
  if (this.operatingHours && this.operatingHours[currentDay]) {
    const todayHours = this.operatingHours[currentDay];
    if (!todayHours.isOpen) return false;
    return currentTime >= todayHours.open && currentTime <= todayHours.close;
  }
  
  // Fallback to simple working hours
  return currentTime >= this.workingHours.open && currentTime <= this.workingHours.close;
});

// Pre-save middleware to sync fields
pharmacySchema.pre('save', function(next) {
  // Sync delivery information
  if (this.deliveryDetails) {
    this.deliveryService = this.deliveryDetails.available;
    this.deliveryTime = this.deliveryDetails.estimatedTime;
    this.deliveryFee = this.deliveryDetails.fee;
    this.minOrderAmount = this.deliveryDetails.freeDeliveryThreshold;
  }
  
  // Ensure specialties and specializations are synced
  if (this.specializations && this.specializations.length > 0 && (!this.specialties || this.specialties.length === 0)) {
    this.specialties = this.specializations;
  }
  
  next();
});

// Instance method to update metrics
pharmacySchema.methods.updateMetrics = function(orderData) {
  if (orderData.type === 'completed') {
    this.metrics.completedOrders++;
    this.metrics.totalRevenue += orderData.amount;
    this.metrics.averageOrderValue = this.metrics.totalRevenue / this.metrics.completedOrders;
  } else if (orderData.type === 'cancelled') {
    this.metrics.cancelledOrders++;
  }
  
  this.metrics.totalOrders = this.metrics.completedOrders + this.metrics.cancelledOrders;
  
  return this.save();
};

// Instance method to update product statistics
pharmacySchema.methods.updateProductStatistics = function(stats) {
  this.productStatistics = { ...this.productStatistics, ...stats };
  
  return this.save();
};

// Static method to find nearby pharmacies
pharmacySchema.statics.findNearby = function(lat, lng, maxDistance = 10000) {
  return this.find({
    coordinates: {
      $near: {
        $geometry: {
          type: 'Point',
          coordinates: [lng, lat]
        },
        $maxDistance: maxDistance
      }
    },
    isActive: true,
    isVerified: true
  });
};

// Static method to find pharmacies by city
pharmacySchema.statics.findByCity = function(cityId) {
  return this.find({
    cityId: cityId,
    isActive: true,
    isVerified: true
  }).sort({ rating: -1 });
};

// Transform function for API responses
pharmacySchema.methods.toJSON = function() {
  const pharmacy = this.toObject({ virtuals: true });
  
  // Transform _id to id for frontend compatibility
  if (pharmacy._id) {
    pharmacy.id = pharmacy._id.toString();
    delete pharmacy._id;
  }
  
  return pharmacy;
};

// Ensure virtuals are included in JSON output
pharmacySchema.set('toJSON', { virtuals: true });
pharmacySchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Pharmacy', pharmacySchema);