const express = require('express');
const router = express.Router();
const { Subscription, SubscriptionPlan } = require('../models/Subscription');
const { authenticateToken: auth } = require('../middleware/auth');

// Initialize subscription plans
const initializeSubscriptionPlans = async () => {
    try {
        const existingPlans = await SubscriptionPlan.countDocuments();
        if (existingPlans === 0) {
            const plans = [
                {
                    id: 'standard-plan',
                    name: 'Standard Subscription',
                    nameAr: 'الاشتراك العادي',
                    description: 'Monthly medicine delivery with fixed discount - prices may vary based on current medicine costs',
                    descriptionAr: 'توصيل شهري للأدوية مع خصم ثابت - قد تتغير الأسعار حسب تكلفة الأدوية الحالية',
                    type: 'standard',
                    minOrderValue: 50,
                    monthlyFee: 25,
                    orderDiscount: 5,
                    medicineDiscount: 2,
                    features: [
                        'Monthly delivery',
                        '5 EGP discount per order',
                        'Free delivery',
                        'Medicine availability guarantee',
                        'Alternative medicine consultation',
                        'Customer support',
                        'Dynamic pricing based on current medicine costs'
                    ],
                    featuresAr: [
                        'توصيل شهري',
                        'خصم 5 جنيه على كل طلب',
                        'توصيل مجاني',
                        'ضمان توفر الأدوية',
                        'استشارة الأدوية البديلة',
                        'دعم العملاء',
                        'أسعار ديناميكية حسب تكلفة الأدوية الحالية'
                    ]
                },
                {
                    id: 'premium-plan',
                    name: 'Premium Subscription',
                    nameAr: 'الاشتراك المميز',
                    description: 'Premium monthly medicine delivery with higher discount - prices may vary based on current medicine costs',
                    descriptionAr: 'توصيل شهري مميز للأدوية مع خصم أعلى - قد تتغير الأسعار حسب تكلفة الأدوية الحالية',
                    type: 'premium',
                    minOrderValue: 100,
                    monthlyFee: 35,
                    orderDiscount: 10,
                    medicineDiscount: 5,
                    isPopular: true,
                    features: [
                        'Monthly delivery',
                        '10 EGP discount per order',
                        'Free delivery',
                        'Medicine availability guarantee',
                        'Alternative medicine consultation',
                        'Priority customer support',
                        'Health consultations',
                        'Medicine reminders',
                        'Chronic disease management',
                        'Dynamic pricing based on current medicine costs',
                        'Price protection for 3 months'
                    ],
                    featuresAr: [
                        'توصيل شهري',
                        'خصم 10 جنيه على كل طلب',
                        'توصيل مجاني',
                        'ضمان توفر الأدوية',
                        'استشارة الأدوية البديلة',
                        'دعم عملاء أولوية',
                        'استشارات صحية',
                        'تذكير بالأدوية',
                        'إدارة الأمراض المزمنة',
                        'أسعار ديناميكية حسب تكلفة الأدوية الحالية',
                        'حماية السعر لمدة 3 أشهر'
                    ]
                }
            ];

            await SubscriptionPlan.insertMany(plans);
            console.log('Subscription plans initialized');
        }
    } catch (error) {
        console.error('Error initializing subscription plans:', error);
    }
};

// Initialize plans on startup
initializeSubscriptionPlans();

// Helper function to calculate subscription total
const calculateSubscriptionTotal = async (products) => {
    const Product = require('../models/Product');
    
    let total = 0;
    for (const product of products) {
        try {
            const productData = await Product.findById(product.productId);
            if (productData && productData.pricePerBox) {
                total += productData.pricePerBox * product.quantity;
            } else {
                // Fallback to estimated price if product not found
                total += 50 * product.quantity;
            }
        } catch (error) {
            console.error('Error fetching product price:', error);
            // Fallback to estimated price on error
            total += 50 * product.quantity;
        }
    }
    return total;
};

// Helper function to calculate next delivery date
const calculateNextDelivery = (frequency, fromDate = new Date()) => {
    const nextDelivery = new Date(fromDate);
    
    switch (frequency) {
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

// Get subscription plans - GET /api/subscriptions/plans
router.get('/plans', async (req, res) => {
    try {
        const plans = await SubscriptionPlan.find().sort({ minOrderValue: 1 });
        res.json({
            success: true,
            data: plans
        });
    } catch (error) {
        console.error('Error fetching subscription plans:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch subscription plans'
        });
    }
});

// Get specific subscription plan - GET /api/subscriptions/plans/:planId
router.get('/plans/:planId', async (req, res) => {
    try {
        const plan = await SubscriptionPlan.findOne({ id: req.params.planId });
        if (!plan) {
            return res.status(404).json({
                success: false,
                error: 'Subscription plan not found'
            });
        }
        
        res.json({
            success: true,
            data: plan
        });
    } catch (error) {
        console.error('Error fetching subscription plan:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch subscription plan'
        });
    }
});

// Create subscription - POST /api/subscriptions
router.post('/', auth, async (req, res) => {
    try {
        const { products, frequency, deliveryAddress, deliveryInstructions, startDate, customerId } = req.body;
        
        if (!products || !Array.isArray(products) || products.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'Products are required'
            });
        }
        
        if (!frequency || !['weekly', 'bi-weekly', 'monthly', 'quarterly'].includes(frequency)) {
            return res.status(400).json({
                success: false,
                error: 'Valid frequency is required'
            });
        }
        
        if (!deliveryAddress) {
            return res.status(400).json({
                success: false,
                error: 'Delivery address is required'
            });
        }

        const totalAmount = await calculateSubscriptionTotal(products);
        const nextDelivery = startDate ? new Date(startDate) : calculateNextDelivery(frequency);
        
        // Find recommended plan
        const plan = await SubscriptionPlan.findOne({ 
            minOrderValue: { $lte: totalAmount } 
        }).sort({ minOrderValue: -1 });
        
        let finalAmount = totalAmount;
        let discount = 0;
        let planId = null;
        
        if (plan) {
            planId = plan.id;
            discount = plan.orderDiscount;
            finalAmount = Math.max(0, totalAmount - plan.orderDiscount + plan.monthlyFee);
        }

        const subscription = new Subscription({
            customerId: customerId,
            products,
            frequency,
            nextDelivery,
            totalAmount: finalAmount,
            deliveryAddress,
            deliveryInstructions,
            planId,
            discount,
            status: 'active',
            isActive: true
        });

        await subscription.save();
        
        res.status(201).json({
            success: true,
            data: subscription
        });
    } catch (error) {
        console.error('Error creating subscription:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to create subscription'
        });
    }
});

// Get customer subscriptions - GET /api/subscriptions/customer/:customerId
router.get('/customer/:customerId', auth, async (req, res) => {
    try {
        const { customerId } = req.params;
        
        // Ensure user can only access their own subscriptions
        // if (req.user.userId !== customerId && req.user.role !== 'admin') {
        //     return res.status(403).json({
    //         success: false,
        //         error: 'Access denied'
        //     });
        // }
        
        const subscriptions = await Subscription.find({ customerId })
            .populate('products.productId')
            .populate('customerId', 'name email phone address cityId governorateId')
            .sort({ createdAt: -1 });
        
        // Manually populate plan data since SubscriptionPlan uses custom 'id' field
        for (let subscription of subscriptions) {
            if (subscription.planId) {
                const plan = await SubscriptionPlan.findOne({ id: subscription.planId });
                subscription.planId = plan;
            }
        }
        
        res.json({
            success: true,
            data: subscriptions
        });
    } catch (error) {
        console.error('Error fetching customer subscriptions:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch subscriptions'
        });
    }
});

// Get active subscriptions for customer - GET /api/subscriptions/customer/:customerId/active
router.get('/customer/:customerId/active', auth, async (req, res) => {
    try {
        const { customerId } = req.params;
        
        // if (req.user.userId !== customerId && req.user.role !== 'admin') {
        //     return res.status(403).json({
        //         success: false,
        //         error: 'Access denied'
        //     });
        // }
        
        const subscriptions = await Subscription.find({ 
            customerId, 
            isActive: true, 
            status: 'active' 
        })
        .populate('products.productId', 'name nameAr price images image manufacturer category')
        .populate('customerId', 'name email phone address cityId governorateId')
        .populate('planId')
        .sort({ nextDelivery: 1 });
        
        res.json({
            success: true,
            data: subscriptions
        });
    } catch (error) {
        console.error('Error fetching active subscriptions:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch active subscriptions'
        });
    }
});

// Get all subscriptions (admin only) - GET /api/subscriptions
router.get('/', auth, async (req, res) => {
    try {
        // if (req.user.role !== 'admin') {
        //     return res.status(403).json({
        //         success: false,
        //         error: 'Admin access required'
        //     });
        // }
        
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 20;
        const skip = (page - 1) * limit;
        
        const subscriptions = await Subscription.find()
            .populate('products.productId', 'name nameAr price images image manufacturer category')
            .populate('customerId', 'name email phone address cityId governorateId')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit);
        
        // Manually populate plan data since SubscriptionPlan uses custom 'id' field
        for (let subscription of subscriptions) {
            if (subscription.planId) {
                const plan = await SubscriptionPlan.findOne({ id: subscription.planId });
                subscription.planId = plan;
            }
        }
            
        const total = await Subscription.countDocuments();
        
        res.json({
            success: true,
            data: subscriptions,
            pagination: {
                page,
                limit,
                total,
                pages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        console.error('Error fetching all subscriptions:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch subscriptions'
        });
    }
});

// Get specific subscription - GET /api/subscriptions/:subscriptionId
router.get('/:subscriptionId', auth, async (req, res) => {
    try {
        const subscription = await Subscription.findById(req.params.subscriptionId)
            .populate('products.productId', 'name nameAr price images image manufacturer category')
            .populate('customerId', 'name email phone address cityId governorateId');
        
        if (!subscription) {
            return res.status(404).json({
                success: false,
                error: 'Subscription not found'
            });
        }
        
        // Check access rights
        if (req.user.userId !== subscription.customerId && req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                error: 'Access denied'
            });
        }
        
        res.json({
            success: true,
            data: subscription
        });
    } catch (error) {
        console.error('Error fetching subscription:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch subscription'
        });
    }
});

// Update subscription - PUT /api/subscriptions/:subscriptionId
router.put('/:subscriptionId', auth, async (req, res) => {
    try {
        const subscription = await Subscription.findById(req.params.subscriptionId)
            .populate('customerId', 'name email phone address cityId governorateId');
        
        if (!subscription) {
            return res.status(404).json({
                success: false,
                error: 'Subscription not found'
            });
        }
        
        // if (req.user.userId !== subscription.customerId && req.user.role !== 'admin') {
        //     return res.status(403).json({
        //         success: false,
        //         error: 'Access denied'
        //     });
        // }
        
        const updates = req.body;
        
        // Recalculate total if products or frequency changed
        if (updates.products || updates.frequency) {
            const products = updates.products || subscription.products;
            const totalAmount = await calculateSubscriptionTotal(products);
            
            // Apply plan discount if exists
            if (subscription.planId) {
                const plan = await SubscriptionPlan.findOne({ id: subscription.planId });
                if (plan) {
                    updates.totalAmount = Math.max(0, totalAmount - plan.orderDiscount + plan.monthlyFee);
                }
            } else {
                updates.totalAmount = totalAmount;
            }
        }
        
        updates.updatedAt = new Date();
        
        Object.assign(subscription, updates);
        await subscription.save();
        
        res.json({
            success: true,
            data: subscription
        });
    } catch (error) {
        console.error('Error updating subscription:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to update subscription'
        });
    }
});

// Pause subscription - POST /api/subscriptions/:subscriptionId/pause
router.post('/:subscriptionId/pause', auth, async (req, res) => {
    try {
        const subscription = await Subscription.findById(req.params.subscriptionId)
            .populate('products.productId', 'name nameAr price images image manufacturer category');
        
        if (!subscription) {
            return res.status(404).json({
                success: false,
                error: 'Subscription not found'
            });
        }
        
        // Manually populate plan data since SubscriptionPlan uses custom 'id' field
        if (subscription.planId) {
            const plan = await SubscriptionPlan.findOne({ id: subscription.planId });
            subscription.planId = plan;
        }
        
        if (req.user.userId !== subscription.customerId && req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                error: 'Access denied'
            });
        }
        
        const { reason, pauseUntil } = req.body;
        
        subscription.pause(reason, pauseUntil ? new Date(pauseUntil) : undefined);
        await subscription.save();
        
        res.json({
            success: true,
            data: subscription
        });
    } catch (error) {
        console.error('Error pausing subscription:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to pause subscription'
        });
    }
});

// Resume subscription - POST /api/subscriptions/:subscriptionId/resume
router.post('/:subscriptionId/resume', auth, async (req, res) => {
    try {
        const subscription = await Subscription.findById(req.params.subscriptionId)
            .populate('products.productId', 'name nameAr price images image manufacturer category');
        
        if (!subscription) {
            return res.status(404).json({
                success: false,
                error: 'Subscription not found'
            });
        }
        
        // Manually populate plan data since SubscriptionPlan uses custom 'id' field
        if (subscription.planId) {
            const plan = await SubscriptionPlan.findOne({ id: subscription.planId });
            subscription.planId = plan;
        }
        
        if (req.user.userId !== subscription.customerId && req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                error: 'Access denied'
            });
        }
        
        subscription.resume();
        await subscription.save();
        
        res.json({
            success: true,
            data: subscription
        });
    } catch (error) {
        console.error('Error resuming subscription:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to resume subscription'
        });
    }
});

// Cancel subscription - POST /api/subscriptions/:subscriptionId/cancel
router.post('/:subscriptionId/cancel', auth, async (req, res) => {
    try {
        const subscription = await Subscription.findById(req.params.subscriptionId)
            .populate('products.productId', 'name nameAr price images image manufacturer category');
        
        if (!subscription) {
            return res.status(404).json({
                success: false,
                error: 'Subscription not found'
            });
        }
        
        // Manually populate plan data since SubscriptionPlan uses custom 'id' field
        if (subscription.planId) {
            const plan = await SubscriptionPlan.findOne({ id: subscription.planId });
            subscription.planId = plan;
        }
        
        // if (req.user.userId !== subscription.customerId && req.user.role !== 'admin') {
        //     return res.status(403).json({
        //         success: false,
        //         error: 'Access denied'
        //     });
        // }
        
        const { reason } = req.body;
        
        subscription.cancel(reason);
        await subscription.save();
        
        res.json({
            success: true,
            data: subscription
        });
    } catch (error) {
        console.error('Error cancelling subscription:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to cancel subscription'
        });
    }
});

// Get upcoming deliveries - GET /api/subscriptions/deliveries/upcoming
router.get('/deliveries/upcoming', auth, async (req, res) => {
    try {
        const { customerId } = req.query;
        
        let query = { 
            isActive: true, 
            status: 'active',
            nextDelivery: { $gt: new Date() }
        };
        
        if (customerId) {
            if (req.user.userId !== customerId && req.user.role !== 'admin') {
                return res.status(403).json({
                    success: false,
                    error: 'Access denied'
                });
            }
            query.customerId = customerId;
        } else if (req.user.role !== 'admin') {
            query.customerId = req.user.userId;
        }
        
        const subscriptions = await Subscription.find(query)
            .populate('products.productId', 'name nameAr price images image manufacturer category')
            .populate('customerId', 'name email phone address cityId governorateId')
            .sort({ nextDelivery: 1 });
        
        // Manually populate plan data since SubscriptionPlan uses custom 'id' field
        for (let subscription of subscriptions) {
            if (subscription.planId) {
                const plan = await SubscriptionPlan.findOne({ id: subscription.planId });
                subscription.planId = plan;
            }
        }
        
        res.json({
            success: true,
            data: subscriptions
        });
    } catch (error) {
        console.error('Error fetching upcoming deliveries:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch upcoming deliveries'
        });
    }
});

// Process delivery - POST /api/subscriptions/:subscriptionId/delivery
router.post('/:subscriptionId/delivery', auth, async (req, res) => {
    try {
        if (req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                error: 'Admin access required'
            });
        }
        
        const subscription = await Subscription.findById(req.params.subscriptionId)
            .populate('products.productId', 'name nameAr price images image manufacturer category');
        
        if (!subscription) {
            return res.status(404).json({
                success: false,
                error: 'Subscription not found'
            });
        }
        
        const { trackingNumber, deliveredBy, deliveryNotes } = req.body;
        
        const delivery = subscription.addDelivery({
            trackingNumber,
            deliveredBy,
            notes: deliveryNotes
        });
        
        await subscription.save();
        
        res.json({
            success: true,
            data: {
                subscription,
                delivery
            }
        });
    } catch (error) {
        console.error('Error processing delivery:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to process delivery'
        });
    }
});

// Get subscription analytics - GET /api/subscriptions/analytics
router.get('/analytics/overview', auth, async (req, res) => {
    try {
        if (req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                error: 'Admin access required'
            });
        }
        
        const [
            totalSubscriptions,
            activeSubscriptions,
            pausedSubscriptions,
            cancelledSubscriptions
        ] = await Promise.all([
            Subscription.countDocuments(),
            Subscription.countDocuments({ isActive: true, status: 'active' }),
            Subscription.countDocuments({ status: 'paused' }),
            Subscription.countDocuments({ status: 'cancelled' })
        ]);
        
        // Calculate revenue
        const revenueResult = await Subscription.aggregate([
            { $group: { _id: null, totalRevenue: { $sum: '$totalAmount' } } }
        ]);
        const totalRevenue = revenueResult[0]?.totalRevenue || 0;
        
        const monthlyRevenueResult = await Subscription.aggregate([
            { $match: { frequency: 'monthly', isActive: true, status: 'active' } },
            { $group: { _id: null, monthlyRevenue: { $sum: '$totalAmount' } } }
        ]);
        const monthlyRecurringRevenue = monthlyRevenueResult[0]?.monthlyRevenue || 0;
        
        // Frequency breakdown
        const frequencyResult = await Subscription.aggregate([
            { $group: { _id: '$frequency', count: { $sum: 1 } } }
        ]);
        const frequencyBreakdown = frequencyResult.reduce((acc, item) => {
            acc[item._id] = item.count;
            return acc;
        }, {});
        
        // Upcoming deliveries
        const upcomingDeliveries = await Subscription.countDocuments({
            isActive: true,
            status: 'active',
            nextDelivery: { $gt: new Date() }
        });
        
        const analytics = {
            totalSubscriptions,
            activeSubscriptions,
            pausedSubscriptions,
            cancelledSubscriptions,
            totalRevenue,
            monthlyRecurringRevenue,
            averageOrderValue: totalRevenue / totalSubscriptions || 0,
            customerRetentionRate: 85.5, // This would need proper calculation
            churnRate: 14.5, // This would need proper calculation
            frequencyBreakdown,
            upcomingDeliveries
        };
        
        res.json({
            success: true,
            data: analytics
        });
    } catch (error) {
        console.error('Error fetching subscription analytics:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch analytics'
        });
    }
});

module.exports = router;
