const mongoose = require('mongoose');

const promoCodeSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true,
    uppercase: true,
    trim: true,
    maxlength: 20
  },
  discount: {
    type: Number,
    required: true,
    min: 0,
    max: 100 // Percentage discount
  },
  minimumOrder: {
    type: Number,
    required: true,
    min: 0,
    default: 0
  },
  enabled: {
    type: Boolean,
    default: true
  },
  usageCount: {
    type: Number,
    default: 0
  },
  maxUsage: {
    type: Number,
    default: null // null means unlimited
  },
  validFrom: {
    type: Date,
    default: Date.now
  },
  validUntil: {
    type: Date,
    default: null // null means no expiry
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  }
}, {
  timestamps: true
});

// Index for efficient queries
promoCodeSchema.index({ name: 1 });
promoCodeSchema.index({ enabled: 1 });

// Method to check if promo code is valid
promoCodeSchema.methods.isValid = function(orderTotal) {
  const now = new Date();
  
  // Check if enabled
  if (!this.enabled) {
    return { valid: false, reason: 'Promo code is disabled' };
  }
  
  // Check if expired
  if (this.validUntil && now > this.validUntil) {
    return { valid: false, reason: 'Promo code has expired' };
  }
  
  // Check if not yet valid
  if (this.validFrom && now < this.validFrom) {
    return { valid: false, reason: 'Promo code is not yet valid' };
  }
  
  // Check minimum order amount
  if (orderTotal < this.minimumOrder) {
    return { valid: false, reason: `Minimum order amount is EGP ${this.minimumOrder}` };
  }
  
  // Check usage limit
  if (this.maxUsage && this.usageCount >= this.maxUsage) {
    return { valid: false, reason: 'Promo code usage limit reached' };
  }
  
  return { valid: true };
};

// Method to calculate discount amount
promoCodeSchema.methods.calculateDiscount = function(orderTotal) {
  const validation = this.isValid(orderTotal);
  if (!validation.valid) {
    return { discount: 0, error: validation.reason };
  }
  
  const discountAmount = (orderTotal * this.discount) / 100;
  return { discount: discountAmount };
};

module.exports = mongoose.model('PromoCode', promoCodeSchema);
