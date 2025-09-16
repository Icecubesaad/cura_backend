const mongoose = require('mongoose');

const cartItemSchema = new mongoose.Schema({
  productId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true
  },
  pharmacyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref:'Pharmacy',
    required: true
  },
  quantity: {
    type: Number,
    required: true,
    min: 1,
    default: 1
  },
  price: {
    type: Number,
    required: true,
    min: 0
  },
  packagingType: { 
    type: String, 
    enum: ['blister', 'box', 'bottle', 'tube', 'vial', 'ampoule'], 
    default: 'box' 
  },
  pricePerBlister: Number,
  pricePerBox: Number,
  productName: String,
  pharmacyName: String,
  image: String,
  prescription: [{
    prescription: {
      type: mongoose.Schema.Types.ObjectId, 
      ref: "Prescription"
    },
    prescriptionReference: String,
    originalMedicineName: String,
    isAlternative: Boolean,
    prescribedQuantity: Number,
    medicineInstructions: String,
    pharmacistNotes: String,
    prescriptionVerified:Boolean,
  }]
}, { _id: false });

const cartSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true // One cart per user
  },
  items: [cartItemSchema],
  totalItems: {
    type: Number,
    default: 0
  },
  subtotal: {
    type: Number,
    default: 0
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Update totals before saving
cartSchema.pre('save', function(next) {
  this.totalItems = this.items.reduce((sum, item) => sum + item.quantity, 0);
  this.subtotal = this.items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  this.updatedAt = new Date();
  next();
});

// Static method to find or create cart for user
cartSchema.statics.findOrCreateCart = async function(userId) {
  let cart = await this.findOne({ userId });
  if (!cart) {
    cart = new this({ userId, items: [] });
    await cart.save();
  }
  return cart;
};

module.exports = mongoose.model('Cart', cartSchema);