const mongoose = require('mongoose');

const subscriptionProductSchema = new mongoose.Schema({
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitType: { type: String, enum: ['box', 'blister'], default: 'box' }
}, { _id: false });

const deliveryHistorySchema = new mongoose.Schema({
    id: { type: String, required: true },
    deliveryDate: { type: Date, required: true },
    status: { type: String, enum: ['pending', 'delivered', 'failed'], required: true },
    trackingNumber: String,
    deliveredBy: String,
    notes: String
}, { _id: false });

const subscriptionPlanSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    nameAr: { type: String, required: true },
    description: { type: String, required: true },
    descriptionAr: { type: String, required: true },
    type: { type: String, enum: ['standard', 'premium'], required: true },
    minOrderValue: { type: Number, required: true },
    features: [String],
    featuresAr: [String],
    monthlyFee: { type: Number, required: true },
    orderDiscount: { type: Number, required: true },
    medicineDiscount: { type: Number, required: true },
    isPopular: { type: Boolean, default: false }
}, {
    timestamps: true
});

const subscriptionSchema = new mongoose.Schema({
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    products: [subscriptionProductSchema],
    frequency: { 
        type: String, 
        enum: ['weekly', 'bi-weekly', 'monthly', 'quarterly'], 
        required: true 
    },
    nextDelivery: { type: Date, required: true },
    isActive: { type: Boolean, default: true },
    totalAmount: { type: Number, required: true },
    deliveryAddress: { type: String, required: true },
    deliveryInstructions: String,
    planId: { type: String, ref: 'SubscriptionPlan' },
    discount: { type: Number, default: 0 },
    status: { 
        type: String, 
        enum: ['active', 'paused', 'cancelled'], 
        default: 'active' 
    },
    pauseReason: String,
    pausedUntil: Date,
    cancelReason: String,
    cancelledAt: Date,
    deliveryHistory: [deliveryHistorySchema],
    updatedAt: Date
}, {
    timestamps: true
});

// Indexes
subscriptionSchema.index({ customerId: 1 });
subscriptionSchema.index({ status: 1 });
subscriptionSchema.index({ isActive: 1 });
subscriptionSchema.index({ nextDelivery: 1 });
subscriptionSchema.index({ planId: 1 });

// Methods
subscriptionSchema.methods.calculateNextDelivery = function(fromDate = new Date()) {
    const nextDelivery = new Date(fromDate);
    
    switch (this.frequency) {
        case 'weekly':
            nextDelivery.setDate(nextDelivery.getDate() + 7);
            break;
        case 'bi-weekly':
            nextDelivery.setDate(nextDelivery.getDate() + 14);
            break;
        case 'monthly':
            nextDelivery.setMonth(nextDelivery.getMonth() + 1);
            break;
        case 'quarterly':
            nextDelivery.setMonth(nextDelivery.getMonth() + 3);
            break;
    }
    
    return nextDelivery;
};

subscriptionSchema.methods.addDelivery = function(deliveryData) {
    const delivery = {
        id: `DEL-${Date.now()}`,
        deliveryDate: new Date(),
        status: 'delivered',
        ...deliveryData
    };
    
    this.deliveryHistory.push(delivery);
    this.nextDelivery = this.calculateNextDelivery();
    this.updatedAt = new Date();
    
    return delivery;
};

subscriptionSchema.methods.pause = function(reason, pauseUntil) {
    this.status = 'paused';
    this.pauseReason = reason;
    this.pausedUntil = pauseUntil;
    this.updatedAt = new Date();
};

subscriptionSchema.methods.resume = function() {
    this.status = 'active';
    this.pauseReason = undefined;
    this.pausedUntil = undefined;
    this.nextDelivery = this.calculateNextDelivery();
    this.updatedAt = new Date();
};

subscriptionSchema.methods.cancel = function(reason) {
    this.isActive = false;
    this.status = 'cancelled';
    this.cancelReason = reason;
    this.cancelledAt = new Date();
    this.updatedAt = new Date();
};

const Subscription = mongoose.model('Subscription', subscriptionSchema);
const SubscriptionPlan = mongoose.model('SubscriptionPlan', subscriptionPlanSchema);

module.exports = { Subscription, SubscriptionPlan };
