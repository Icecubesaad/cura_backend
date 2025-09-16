const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const Product = require('../models/Product');
const Pharmacy = require('../models/Pharmacy');
const Vendor = require('../models/Vendor');
const User = require('../models/User');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const mongoose = require('mongoose');
const { updateOrderMetrics, updateReturnMetrics } = require('../utils/metricsUpdater');

// GET all orders with filters
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { 
      status, 
      priority, 
      paymentMethod, 
      paymentStatus,
      orderType,
      page = 1, 
      limit = 20,
      startDate,
      endDate 
    } = req.query;
    
    let query = {};
    // Role-based filtering
    if (req.user.role === 'customer') {
      query.customerId = req.user.id;
    } else if (req.user.role === 'pharmacy') {
      query.pharmacyId = req.user.id;
    } else if (req.user.role === 'vendor') {
      query.pharmacyId = req.user.id;
    }

    // Apply filters
    if (status) query.status = status;
    if (priority) query.priority = priority;
    if (paymentMethod) query.paymentMethod = paymentMethod;
    if (paymentStatus) query.paymentStatus = paymentStatus;
    if (orderType) query.orderType = orderType;

    // Date range filter
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }
    console.log(query, 'query')
    const orders = await Order.find(query)
      .populate('customerId', 'name phone email')
      .populate('pharmacyId', 'businessName phone')
      .populate('vendorId', 'vendorName phone')
      .populate('items.productId', 'name images category')
      .populate('items.prescription.prescription')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Order.countDocuments(query);

    res.json({
      success: true,
      data: orders,
      pagination: {
        current: parseInt(page),
        total: Math.ceil(total / limit),
        count: orders.length,
        totalRecords: total
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET orders assigned to a specific pharmacy - FIXED
router.get('/pharmacy', authenticateToken, async (req, res) => {
  try {
    const { 
      status, 
      assignedTo,
      priority, 
      paymentMethod, 
      paymentStatus,
      orderType,
      page = 1, 
      limit = 20,
      startDate,
      endDate 
    } = req.query;
    


    const assignedToId = new mongoose.Types.ObjectId(assignedTo);
  let query = { pharmacyId: assignedToId };
    
    // Apply filters - handle arrays for status and priority
    if (status) {
      query.status = Array.isArray(status) ? { $in: status } : status;
    }
    if (priority) {
      query.priority = Array.isArray(priority) ? { $in: priority } : priority;
    }
    if (paymentMethod) query.paymentMethod = paymentMethod;
    if (paymentStatus) query.paymentStatus = paymentStatus;
    if (orderType) query.orderType = orderType;

    // Date range filter
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }
    // console.log(query, 'query')
    const orders = await Order.find(query)
      .populate('customerId', 'name phone email')
      .populate('pharmacyId', 'businessName phone')
      .populate('vendorId', 'vendorName phone')
      .populate('items.productId', 'name images category')
      .populate('items.prescription.prescription')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);
    const total = await Order.countDocuments(query);

    res.json({
      success: true,
      data: orders,
      pagination: {
        current: parseInt(page),
        total: Math.ceil(total / limit),
        count: orders.length,
        totalRecords: total
      }
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET orders assigned to a specific vendor
router.get('/vendor', authenticateToken, async (req, res) => {
  try {
    const { assignedTo } = req.query;
    const { 
      status, 
      priority, 
      paymentMethod, 
      paymentStatus,
      orderType,
      page = 1, 
      limit = 20,
      startDate,
      endDate 
    } = req.query;
    
    const assignedToId = new mongoose.Types.ObjectId(assignedTo);
    let query = { vendorId: assignedToId };
    // Apply filters - handle arrays for status and priority
    if (status) {
      query.status = Array.isArray(status) ? { $in: status } : status;
    }
    if (priority) {
      query.priority = Array.isArray(priority) ? { $in: priority } : priority;
    }
    if (paymentMethod) query.paymentMethod = paymentMethod;
    if (paymentStatus) query.paymentStatus = paymentStatus;
    if (orderType) query.orderType = orderType;

    // Date range filter
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }
    // console.log(query)
    console.log('query', query)
    const orders = await Order.find({vendorId:assignedToId})
      .populate('customerId', 'name phone email')
      .populate('pharmacyId', 'businessName phone')
      .populate('vendorId', 'vendorName phone')
      .populate('items.productId', 'name images category')
      .populate('items.prescription.prescription')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Order.countDocuments(query);
    console.log(orders.length, 'order')
    res.json({
      success: true,
      data: orders,
      pagination: {
        current: parseInt(page),
        total: Math.ceil(total / limit),
        count: orders.length,
        totalRecords: total
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET order by ID
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('customerId', 'name phone email addresses')
      .populate('pharmacyId', 'businessName phone address')
      .populate('vendorId', 'vendorName phone address')
      .populate('items.productId', 'name images category manufacturer')
      .populate('items.prescription.prescription')
      .populate('prescriptionId');

    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found' });
    }

    // Check authorization
    const isAuthorized = 
      req.user.role === 'admin' ||
      order.customerId._id.toString() === req.user.id ||
      order.pharmacyId?.toString() === req.user.id ||
      order.vendorId?.toString() === req.user.id;

    if (!isAuthorized) {
      return res.status(403).json({ success: false, error: 'Not authorized to view this order' });
    }

    res.json({ success: true, data: order });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET orders by customer
router.get('/customer/:customerId', authenticateToken, authorizeRoles(['admin', 'pharmacy', 'vendor']), async (req, res) => {
  try {
    let query = { customerId: req.params.customerId };

    // Additional role-based filtering
    if (req.user.role === 'pharmacy') {
      query.pharmacyId = req.user.id;
    } else if (req.user.role === 'vendor') {
      query.vendorId = req.user.id;
    }

    const orders = await Order.find(query)
      .populate('pharmacyId', 'businessName')
      .populate('vendorId', 'vendorName')
      .sort({ createdAt: -1 });

    res.json({ success: true, data: orders });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET pending orders (for assignment)
router.get('/pending/unassigned', authenticateToken, authorizeRoles(['pharmacy', 'vendor', 'admin']), async (req, res) => {
  try {
    let query = {
      status: 'pending',
      isAssigned: false
    };

    // Filter by city for pharmacy/vendor
    if (req.user.role !== 'admin') {
      query.cityId = req.user.cityId;
    }

    const orders = await Order.find(query)
      .populate('customerId', 'name phone')
      .populate('items.productId', 'name images category')
      .populate('items.prescription.prescription')
      .sort({ priority: -1, createdAt: 1 });

    res.json({ success: true, data: orders });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST create new order (customer only)
router.post('/', authenticateToken, authorizeRoles(['customer']), async (req, res) => {
  try {
    const {
      items,
      deliveryAddress,
      vendorId: rawVendorId,
      prescriptionId,
      prescriptionMetadata = {},
      priority = 'normal',
      deliveryInstructions,
      orderType = 'regular',
      appliedPromo,
      discount = 0,
      totalAmount: frontendTotalAmount,
      subtotal: frontendSubtotal,
      deliveryFee: frontendDeliveryFee
    } = req.body;
    
    // Extract vendorId as string, handling both string and object cases
    const vendorId = rawVendorId ? 
      (typeof rawVendorId === 'string' ? rawVendorId : 
       (rawVendorId._id || rawVendorId.toString())) : null;
    
    
    console.log('Order creation request:', req.body);

    if (!items || items.length === 0) {
      return res.status(400).json({ 
        success: false, 
        error: 'No items provided' 
      });
    }

    if (!deliveryAddress) {
      return res.status(400).json({ 
        success: false, 
        error: 'Delivery address is required' 
      });
    }

    // Calculate totals
    let subtotal = 0;
    let pharmacyId = null, pharmacyName = null;
    const processedItems = [];
    
    console.log('Processing order items:', JSON.stringify(items, null, 2));
    
    for (const item of items) {
      // Handle both medicineId and productId
      const productIdToFind = item.medicineId || item.productId;
      
      if (!productIdToFind) {
        return res.status(400).json({ 
          success: false, 
          error: 'Product ID is required for each item' 
        });
      }

      const product = await Product.findById(productIdToFind);
      if (!product) {
        return res.status(400).json({ 
          success: false, 
          error: `Product ${productIdToFind} not found` 
        });
      }

      const totalPrice = item.quantity * item.price;
      subtotal += totalPrice;
      
      // Get pharmacy info from item - ensure we extract string IDs
      pharmacyName = item.pharmacy || item.pharmacyName;
      
      // Extract pharmacyId as string, handling both string and object cases
      if (item.pharmacyId !== null && item.pharmacyId !== undefined) {
        if (typeof item.pharmacyId === 'string' && item.pharmacyId.length > 0) {
          pharmacyId = item.pharmacyId;
        } else if (typeof item.pharmacyId === 'object' && item.pharmacyId._id) {
          pharmacyId = item.pharmacyId._id.toString();
        } else if (typeof item.pharmacyId === 'object' && item.pharmacyId.toString() !== '[object Object]') {
          pharmacyId = item.pharmacyId.toString();
        } else {
          console.error('Invalid pharmacyId format:', item.pharmacyId);
          // Don't set to null, keep existing pharmacyId if available
        }
      }
      
      console.log('Extracted pharmacyId:', pharmacyId, 'from item.pharmacyId:', item.pharmacyId);
      
      // Process prescription data if present
      let prescriptionData = null;
      if (item.prescription && Array.isArray(item.prescription) && item.prescription.length > 0) {
        prescriptionData = item.prescription[0]; // Take first prescription data
      }
      
      processedItems.push({
        productId: productIdToFind,
        medicineId: productIdToFind, // Keep both for compatibility
        productName: product.name,
        productNameAr: product.nameAr,
        name: item.name || product.name,
        nameAr: item.nameAr || product.nameAr,
        quantity: item.quantity,
        unitPrice: item.price,
        price: item.price,
        totalPrice,
        category: product.category || item.category,
        subcategory: product.subcategory || item.subcategory,
        manufacturer: product.manufacturer || item.manufacturer,
        image: (product.images && product.images[0]) || item.image,
        activeIngredient: product.activeIngredient || item.activeIngredient,
        dosage: product.dosage || item.dosage,
        strength: product.strength || item.strength,
        form: product.form || item.form,
        packSize: product.packSize || item.packSize,
        unit: product.unit || item.unit,
        barcode: product.barcode || item.barcode,
        requiresPrescription: product.requiresPrescription || product.prescriptionRequired || item.requiresPrescription || 
          ['medical_supplies', 'medicine', 'prescription', 'pharmaceuticals'].includes(product.category) ||
          ['pain-relief', 'antibiotics', 'chronic-disease', 'emergency-medicine'].includes(product.subcategory),
        prescription: item.prescription || product.requiresPrescription || product.prescriptionRequired ||
          ['medical_supplies', 'medicine', 'prescription', 'pharmaceuticals'].includes(product.category) ||
          ['pain-relief', 'antibiotics', 'chronic-disease', 'emergency-medicine'].includes(product.subcategory),
        pharmacyId: pharmacyId || null,
        pharmacyName: pharmacyName,
        vendorId: vendorId || null,
        cityId: item.cityId || deliveryAddress.city,
        governorateId: item.governorateId || deliveryAddress.governorate,
        deliveryFee: item.deliveryFee || 0,
        estimatedDeliveryTime: item.estimatedDeliveryTime || '2-3 hours',
        inStock: item.inStock !== undefined ? item.inStock : true,
        maxQuantity: item.maxQuantity || 99,
        originalPrice: item.originalPrice,
        
        // Prescription-specific fields
        ...(prescriptionData && {
          prescriptionId: prescriptionData.prescription || prescriptionId,
          prescriptionReference: prescriptionData.prescriptionReference,
          originalMedicineName: prescriptionData.originalMedicineName,
          isAlternative: prescriptionData.isAlternative || false,
          prescribedQuantity: prescriptionData.prescribedQuantity,
          medicineInstructions: prescriptionData.medicineInstructions || '',
          pharmacistNotes: prescriptionData.pharmacistNotes || ''
        })
      });
    }

    // Apply promo code discount if provided
    let discountAmount = 0;
    let promoCodeData = null;
    
    if (appliedPromo && appliedPromo.code) {
      // Validate promo code again on backend
      const PromoCode = require('../models/PromoCode');
      const promo = await PromoCode.findOne({ 
        name: appliedPromo.code.toUpperCase(),
        enabled: true 
      });
      
      if (promo) {
        const validation = promo.isValid(subtotal);
        if (validation.valid) {
          const discountResult = promo.calculateDiscount(subtotal);
          discountAmount = discountResult.discount;
          
          // Increment usage count
          promo.usageCount += 1;
          await promo.save();
          
          promoCodeData = {
            code: promo.name,
            discount: promo.discount,
            discountAmount: discountAmount,
            description: appliedPromo.description || `${promo.discount}% off`
          };
        }
      }
    }
    
    // Use provided discount if no promo code or fallback
    if (discountAmount === 0 && discount) {
      discountAmount = discount;
    }
    
    const discountedSubtotal = subtotal - discountAmount;

    // Use frontend values if provided, otherwise calculate
    const deliveryFee = frontendDeliveryFee !== undefined ? frontendDeliveryFee : 
                       (req.body.deliveryFee !== undefined ? req.body.deliveryFee : 
                       (discountedSubtotal >= 200 ? 0 : 15));
    
    // Calculate tax (set to 0)
    const taxAmount = 0;
    
    // Use frontend total if provided, otherwise calculate
    const totalAmount = frontendTotalAmount !== undefined ? frontendTotalAmount : 
                       (discountedSubtotal + deliveryFee);
    
    const paymentMethod = req.body.paymentMethod || 'cash';
    
    // Generate order number
    const orderNumber = `ORD-${Date.now()}-${Math.random().toString(36).substr(2, 9).toUpperCase()}`;
    console.log(processedItems, 'processedItems')
    // Calculate prescription requirements for order
    const orderPrescriptionRequired = !!prescriptionId || processedItems.some(item => 
      (item.prescription && Array.isArray(item.prescription) && item.prescription.length > 0) 
    );
    const orderPrescriptionVerified = true; // Always set to true as requested
    const orderData = {
      customerId: req.user._id.toString(),
      customerName: req.user.name,
      customerPhone: req.user.phone,
      customerEmail: req.user.email,
      orderNumber,
      items: processedItems,
      subtotal,
      discount: discountAmount,
      discountedSubtotal,
      deliveryFee,
      taxAmount,
      totalAmount,
      deliveryAddress,
      paymentMethod,
      pharmacyId: pharmacyId || null,
      pharmacyName: pharmacyName,
      vendorId: vendorId || null,
      appliedPromo: promoCodeData || (appliedPromo ? {
        code: appliedPromo.code,
        discount: appliedPromo.discount,
        discountAmount: discountAmount,
        description: appliedPromo.description
      } : null),
      prescriptionId,
      prescriptionMetadata,
      priority,
      deliveryInstructions,
      orderType,
      cityId: deliveryAddress.city,
      governorateId: deliveryAddress.governorate,
      prescriptionRequired: orderPrescriptionRequired,
      prescriptionVerified: orderPrescriptionVerified,
      isAssigned: !!(pharmacyId || vendorId),
      status: 'pending',
      orderDate: new Date(),
      
      // Additional metadata for prescription orders
      ...(prescriptionId && {
        isPrescriptionOrder: true,
        requiresPharmacistConsultation: prescriptionMetadata.requiresPharmacistConsultation || false,
        hasAlternatives: prescriptionMetadata.hasAlternatives || false,
        specialInstructions: prescriptionMetadata.specialInstructions || []
      })
    };
    
    console.log('Processed order data:', JSON.stringify(orderData, null, 2));
    
    const order = new Order(orderData);
    console.log('finalorder', order)
    await order.save();

    // Emit real-time update for metrics
    const io = req.app.get('io');
    if (io) {
      io.emit('order_created', {
        orderId: order._id,
        totalAmount: order.totalAmount,
        pharmacyId: order.pharmacyId,
        vendorId: order.vendorId,
        timestamp: new Date()
      });
    }

    // Populate for response
    await order.populate([
      { path: 'customerId', select: 'name phone email' },
      { path: 'items.productId', select: 'name nameAr images category' }
    ]);
    
    console.log('Order created successfully:', order._id);
    
    res.status(201).json({ 
      success: true, 
      data: order,
      message: 'Order created successfully'
    });
    
  } catch (error) {
    console.error('Order creation error:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message,
      details: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

// PUT update order status - FIXED
router.put('/:id/status', authenticateToken, async (req, res) => {
  try {
    const { status, notes } = req.body;
    const order = await Order.findById(req.params.id);
    console.log(req.body, 'getting orders')
    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found' });
    }
    console.log(order)
    // Check authorization
    // const canUpdate = 
    //   req.user.role === 'admin' ||
    //   (req.user.role === 'customer' && order.customerId.toString() === req.user.id && ['cancelled'].includes(status)) ||
    //   (req.user.role === 'pharmacy' && order.pharmacyId?.toString() === req.user.id) ||
    //   (req.user.role === 'vendor' && order.vendorId?.toString() === req.user.id);

    // if (!canUpdate) {
    //   return res.status(403).json({ success: false, error: 'Not authorized to update this order' });
    // }

    // Validate status transition
    // const validTransitions = {
    //   'pending': ['confirmed', 'cancelled'],
    //   'confirmed': ['preparing', 'cancelled'],
    //   'preparing': ['ready', 'cancelled'],
    //   'ready': ['out-for-delivery'],
    //   'out-for-delivery': ['delivered'],
    //   'delivered': ['refunded'],
    //   'cancelled': [],
    //   'refunded': []
    // };

    // if (!validTransitions[order.status]?.includes(status)) {
    //   return res.status(400).json({ 
    //     success: false, 
    //     error: `Cannot transition from ${order.status} to ${status}` 
    //   });
    // }

    // Check prescription verification for confirmed status
    if (status === 'confirmed' && order.prescriptionRequired && !order.prescriptionVerified) {
      return res.status(400).json({
        success: false,
        error: 'Cannot confirm order with unverified prescription'
      });
    }

    
    // Store previous status for metrics tracking
    const previousStatus = order.status;
    
    // Set timestamps and handle status progression
    console.log(`🔄 Processing status update for Order ${order.orderNumber} (${order._id})`);
    console.log(`📊 Current Status: ${order.status} → Requested Status: ${status}`);
    console.log(`👤 Updated by: ${req.user.name} (${req.user.role}) - ID: ${req.user.id}`);
    
    order.addStatusUpdate(status, req.user.id, notes);
    // Check if status is already the same as requested
    if (order.status === status) {
      console.log(`ℹ️ Order ${order.orderNumber} is already in status: ${status}. No changes made.`);
      console.log(`🎉 Status update completed. Status remains: ${order.status}`);
      console.log(`📝 Status update notes: ${notes || 'No notes provided'}`);
    } else {
      // Handle status progression only when status is different
      if (status === 'delivered') {
        order.actualDeliveryTime = new Date();
        console.log(`✅ Order ${order.orderNumber} marked as DELIVERED at ${order.actualDeliveryTime.toISOString()}`);
      } else if (status === 'confirmed') {
        order.acceptedAt = new Date();
        order.isAssigned = true;
        console.log(`✅ Order ${order.orderNumber} CONFIRMED at ${order.acceptedAt.toISOString()}`);

        // Add order ID to user's order array when confirmed
        console.log(`👥 Adding order ${order._id} to user ${order.customerId} order history`);
        const User = require('../models/User');
        await User.findByIdAndUpdate(
          order.customerId,
          { $addToSet: { order: order._id } }, // $addToSet prevents duplicates
          { new: true }
        );
        console.log(`✅ Order added to user order history successfully`);

        // Decrease stock quantity when order is confirmed (only once per order)
        console.log(`📦 Initiating stock deduction for confirmed order`);
        await decreaseStockQuantity(order);
        console.log(`✅ Stock deduction completed for order ${order.orderNumber}`);
      } else if (status === 'preparing') {
        // Set status to preparing (don't auto-progress to ready)
        order.status = 'preparing';
        order.preparedAt = new Date();
        console.log(`👨‍🍳 Order ${order.orderNumber} set to PREPARING at ${order.preparedAt.toISOString()}`);
      } else if (status === 'ready') {
        // Set status to ready (don't auto-progress to out-for-delivery)
        order.status = 'ready';
        order.readyAt = new Date();
        console.log(`✅ Order ${order.orderNumber} set to READY at ${order.readyAt.toISOString()}`);
      } else if (status === 'out-for-delivery') {
        // Set status to out-for-delivery (don't auto-progress to delivered)
        order.status = 'out-for-delivery';
        order.outForDeliveryAt = new Date();
        console.log(`🚚 Order ${order.orderNumber} set to OUT-FOR-DELIVERY at ${order.outForDeliveryAt.toISOString()}`);
      }

      console.log(`🎉 Status update completed. Final Status: ${order.status}`);
      console.log(`📝 Status update notes: ${notes || 'No notes provided'}`);
    }

    // Save the order to persist all changes to database
    await order.save();
    console.log(`💾 Order ${order.orderNumber} saved successfully to database`);

    // Update pharmacy and vendor metrics after successful status change
    if (previousStatus !== order.status) {
      await updateOrderMetrics(order, status, previousStatus);
    }

    const io = req.app.get('io');
    if (io && status === 'delivered') {
      io.emit('order_delivered', {
        orderId: order._id,
        totalAmount: order.totalAmount,
        pharmacyId: order.pharmacyId,
        vendorId: order.vendorId,
        timestamp: new Date()
      });
    }

    res.json({ success: true, data: order });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT assign order to pharmacy/vendor - FIXED
router.put('/:id/assign', authenticateToken, authorizeRoles(['pharmacy', 'vendor', 'admin']), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found' });
    }

    // For orders that are already assigned to the current user, just confirm assignment
    if (order.isAssigned && 
        ((req.user.role === 'pharmacy' && order.pharmacyId?.toString() === req.user.id) ||
         (req.user.role === 'vendor' && order.vendorId?.toString() === req.user.id))) {
      
      order.isAssigned = true;
      order.assignedAt = new Date();
      order.assignedTo = req.user.id;
      
      order.addStatusUpdate('confirmed', req.user.id, 'Order assignment confirmed');

      // Add order ID to user's order array when assignment is confirmed
      console.log('Adding order to user order array on assignment confirmation:', order._id);
      const User = require('../models/User');
      await User.findByIdAndUpdate(
        order.customerId,
        { $addToSet: { order: order._id } }, // $addToSet prevents duplicates
        { new: true }
      );

      // NOTE: Stock deduction happens only in status confirmation, not assignment
      // to prevent double deduction

      await order.save();
      return res.json({ success: true, data: order });
    }

    if (order.isAssigned && order.status !== 'pending') {
      return res.status(400).json({ success: false, error: 'Order is already assigned and processed' });
    }

    const assigneeId = req.user.role === 'admin' ? req.body.assigneeId : req.user.id;
    const assigneeName = req.user.role === 'admin' ? req.body.assigneeName : req.user.businessName || req.user.name;

    order.isAssigned = true;
    order.assignedAt = new Date();
    order.assignedTo = assigneeId;

    order.addStatusUpdate('confirmed', req.user.id, 'Order assigned and confirmed');

    // Add order ID to user's order array when order is assigned and confirmed
    console.log('Adding order to user order array on assignment:', order._id);
    const User = require('../models/User');
    await User.findByIdAndUpdate(
      order.customerId,
      { $addToSet: { order: order._id } }, // $addToSet prevents duplicates
      { new: true }
    );

    // NOTE: Stock deduction happens only in status confirmation, not assignment
    // to prevent double deduction

    await order.save();

    // Update pharmacy metrics when order is assigned
    if (req.user.role === 'pharmacy') {
      const Pharmacy = require('../models/Pharmacy');
      await Pharmacy.findByIdAndUpdate(
        req.user.id,
        { $inc: { 'metrics.totalOrders': 1 } },
        { new: true }
      );
    }

    res.json({ success: true, data: order });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update order items (pharmacy/vendor only, before preparing)
router.put('/:id/items', authenticateToken, authorizeRoles(['pharmacy', 'vendor', 'admin']), async (req, res) => {
  try {
    const { items } = req.body;
    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found' });
    }

    // Check authorization
    const canUpdate = 
      req.user.role === 'admin' ||
      order.pharmacyId?.toString() === req.user.id ||
      order.vendorId?.toString() === req.user.id;

    if (!canUpdate) {
      return res.status(403).json({ success: false, error: 'Not authorized to update this order' });
    }

    // Only allow updates before preparing
    if (!['pending', 'confirmed'].includes(order.status)) {
      return res.status(400).json({ 
        success: false, 
        error: 'Cannot update items after order preparation has started' 
      });
    }

    // Recalculate totals
    let subtotal = 0;
    const processedItems = items.map(item => {
      const totalPrice = item.quantity * item.unitPrice;
      subtotal += totalPrice;
      return { ...item, totalPrice };
    });

    const deliveryFee = subtotal >= 200 ? 0 : 15;
    const taxAmount = 0;
    const totalAmount = subtotal + deliveryFee;

    order.items = processedItems;
    order.subtotal = subtotal;
    order.deliveryFee = deliveryFee;
    order.taxAmount = taxAmount;
    order.totalAmount = totalAmount;

    order.addStatusUpdate(order.status, req.user.id, 'Order items updated');

    await order.save();

    res.json({ success: true, data: order });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT cancel order
router.put('/:id/cancel', authenticateToken, async (req, res) => {
  try {
    const { reason } = req.body;
    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found' });
    }

    // Check if order can be cancelled
    if (!order.canBeCancelled()) {
      return res.status(400).json({ 
        success: false, 
        error: 'Order cannot be cancelled at this stage' 
      });
    }

    // Check authorization
    const canCancel = 
      req.user.role === 'admin' ||
      order.customerId.toString() === req.user.id ||
      order.pharmacyId?.toString() === req.user.id ||
      order.vendorId?.toString() === req.user.id;

    if (!canCancel) {
      return res.status(403).json({ success: false, error: 'Not authorized to cancel this order' });
    }

    order.status = 'cancelled';
    order.cancelReason = reason;
    order.cancelledBy = req.user.id;
    order.addStatusUpdate('cancelled', req.user.id, reason || 'Order cancelled');

    await order.save();

    res.json({ success: true, data: order });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT verify prescription - NEW ENDPOINT
router.put('/:id/prescription/verify', authenticateToken, authorizeRoles(['pharmacy', 'admin']), async (req, res) => {
  try {
    const { verified, notes } = req.body;
    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found' });
    }

    // Check authorization
    const canVerify = 
      req.user.role === 'admin' ||
      order.pharmacyId?.toString() === req.user.id;

    if (!canVerify) {
      return res.status(403).json({ success: false, error: 'Not authorized to verify prescription for this order' });
    }

    if (!order.prescriptionRequired) {
      return res.status(400).json({ success: false, error: 'This order does not require prescription verification' });
    }

    order.prescriptionVerified = verified;
    order.addStatusUpdate(order.status, req.user.id, `Prescription ${verified ? 'verified' : 'rejected'}: ${notes || ''}`);

    await order.save();

    res.json({ success: true, data: order });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET order analytics
router.get('/analytics/summary', authenticateToken, authorizeRoles(['admin', 'pharmacy', 'vendor']), async (req, res) => {
  try {
    let matchQuery = {};

    // Role-based filtering
    if (req.user.role === 'pharmacy') {
      matchQuery.pharmacyId = req.user.id;
    } else if (req.user.role === 'vendor') {
      matchQuery.vendorId = req.user.id;
    }

    const analytics = await Order.aggregate([
      { $match: matchQuery },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          totalRevenue: { $sum: '$totalAmount' },
          averageOrderValue: { $avg: '$totalAmount' },
          completedOrders: {
            $sum: { $cond: [{ $eq: ['$status', 'delivered'] }, 1, 0] }
          },
          cancelledOrders: {
            $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] }
          },
          pendingOrders: {
            $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] }
          }
        }
      }
    ]);

    const statusBreakdown = await Order.aggregate([
      { $match: matchQuery },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);

    const paymentBreakdown = await Order.aggregate([
      { $match: matchQuery },
      { $group: { _id: '$paymentMethod', count: { $sum: 1 }, revenue: { $sum: '$totalAmount' } } }
    ]);

    const result = {
      summary: analytics[0] || {
        totalOrders: 0,
        totalRevenue: 0,
        averageOrderValue: 0,
        completedOrders: 0,
        cancelledOrders: 0,
        pendingOrders: 0
      },
      statusBreakdown: statusBreakdown.reduce((acc, item) => {
        acc[item._id] = item.count;
        return acc;
      }, {}),
      paymentBreakdown: paymentBreakdown.reduce((acc, item) => {
        acc[item._id] = { count: item.count, revenue: item.revenue };
        return acc;
      }, {})
    };

    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE order (admin only)
router.delete('/:id', authenticateToken, authorizeRoles(['admin']), async (req, res) => {
  try {
    const order = await Order.findByIdAndDelete(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found' });
    }

    res.json({ success: true, message: 'Order deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});
// Add this to your orders route file

// POST create return order request
// POST create return order request - FIXED VERSION
router.post('/:id/return', authenticateToken, async (req, res) => {
  try {
    const { 
      reason, 
      description, 
      returnItems, 
      customerNotes 
    } = req.body;
    const orderId = req.params.id;
    console.log('returning', req.body, req.params.id)
    // Validate required fields
    if (!returnItems || returnItems.length === 0 || !returnItems[0].reason) {
      console.log('error')
      return res.status(400).json({
        success: false,
        error: 'Return reason and items are required'
      });
    }

    // Find the order with populated fields
    const order = await Order.findById(orderId)
      .populate('customerId', 'name phone email credit')

    if (!order) {
      return res.status(404).json({ 
        success: false, 
        error: 'Order not found' 
      });
    }

    // Check if user is authorized (customer owns the order)
    if (req.user.role === 'customer' && order.customerId._id.toString() !== req.user.id) {
      return res.status(403).json({ 
        success: false, 
        error: 'Not authorized to return this order' 
      });
    }

    // Check if order is eligible for return
    const orderDate = new Date(order.createdAt);
    const daysSinceOrder = Math.floor((Date.now() - orderDate.getTime()) / (1000 * 60 * 60 * 24));
    const maxReturnDays = 2; // Your policy
    console.log(daysSinceOrder, maxReturnDays)
    if (daysSinceOrder > maxReturnDays) {
      return res.status(400).json({
        success: false,
        error: `Return window expired. Orders can only be returned within ${maxReturnDays} days.`
      });
    }
    console.log(order.status)
    if (order.status !== 'delivered') {
      return res.status(400).json({
        success: false,
        error: 'Order must be delivered before it can be returned.'
      });
    }
    // console.log(order.returnInfo)
    // if (order.returnInfo && order.returnInfo.status !== 'rejected') {
    //   console.log('error here returnInfo')
    //   return res.status(400).json({
    //     success: false,
    //     error: 'This order has already been returned or has a pending return request.'
    //   });
    // }

    // Calculate refund amount based on return policy
    const refundPercentages = {
      unopened: 100,
      opened: 80,
      damaged: 50,
      expired: 100
    };

    let totalRefund = 0;
    const processedReturnItems = returnItems.map(returnItem => {
      const orderItem = order.items.find(item => 
        item.productId.toString() === returnItem.productId
      );
      
      if (orderItem) {
        const itemTotal = orderItem.unitPrice * returnItem.quantity;
        const refundPercentage = refundPercentages[returnItem.condition] || 0;
        const itemRefund = (itemTotal * refundPercentage) / 100;
        totalRefund += itemRefund;
        
        return {
          ...returnItem,
          refundAmount: Math.round(itemRefund * 100) / 100
        };
      }
      return returnItem;
    });

    totalRefund = Math.round(totalRefund * 100) / 100;

    // Create return record with unique ID
    const returnId = `RET-${Date.now()}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
    
    const returnRecord = {
      id: returnId,
      orderId: order._id,
      customerId: order.customerId._id,
      reason,
      description: description || '',
      status: 'return-requested', // This matches your status requirements
      requestedAt: new Date(),
      refundAmount: totalRefund,
      refundMethod: 'wallet',
      returnItems: processedReturnItems,
      customerNotes: customerNotes || ''
    };

    // Update order with return info
    order.returnInfo = returnRecord;
    order.status = 'return-requested';
    order.addStatusUpdate('return-requested', req.user.id, `Return requested: ${reason}`);

    await order.save();
    console.log(order)
    // Update pharmacy/vendor returnedOrders with object structure
    // Search both Pharmacy and Vendor models using pharmacyId
    const pharmacyId = order.pharmacyId;
    
    if (pharmacyId) {
      try {
        console.log('Looking for provider with pharmacyId:', pharmacyId);
        
        // First try to find in Pharmacy model
        const Pharmacy = require('../models/Pharmacy');
        let provider = await Pharmacy.findById(pharmacyId);
        let providerType = 'Pharmacy';
        
        // If not found in Pharmacy, try Vendor model
        if (!provider) {
          const Vendor = require('../models/Vendor');
          provider = await Vendor.findById(pharmacyId);
          providerType = 'Vendor';
        }
        
        console.log('Provider found:', !!provider, 'Type:', providerType);

        if (provider) {
          console.log('Provider returnedOrder before initialization:', provider.returnedOrder);

          // Initialize returnedOrder if it doesn't exist
          if (!provider.returnedOrder) {
            provider.returnedOrder = [];
            console.log('Initialized returnedOrder array');
          }

          console.log('Provider returnedOrder length before adding:', provider.returnedOrder.length);

          // Create return order object with orderId and status
          const returnOrderObj = {
            orderId: order._id,
            status: 'return-requested', // Initial status
            returnId: returnId,
            requestedAt: new Date(),
            refundAmount: totalRefund
          };

          console.log('Created returnOrderObj:', returnOrderObj);

          // Check if this order is already in returnedOrder
          const existingReturnIndex = provider.returnedOrder.findIndex(
            ret => ret.orderId && ret.orderId.toString() === order._id.toString()
          );

          console.log('Existing return index:', existingReturnIndex);

          if (existingReturnIndex !== -1) {
            // Update existing return
            provider.returnedOrder[existingReturnIndex] = returnOrderObj;
            console.log('Updated existing return at index:', existingReturnIndex);
          } else {
            // Add new return
            provider.returnedOrder.push(returnOrderObj);
            console.log('Added new return to array');
          }

          console.log('Provider returnedOrder length after operation:', provider.returnedOrder.length);
          console.log('Saving provider...');

          await provider.save();
          console.log('Provider saved successfully');

          // Verify the save worked
          const updatedProvider = providerType === 'Pharmacy' 
            ? await Pharmacy.findById(pharmacyId)
            : await Vendor.findById(pharmacyId);
          console.log('Verification: returnedOrder length after save:', updatedProvider.returnedOrder.length);
        } else {
          console.log('Provider not found with pharmacyId:', pharmacyId, 'in either Pharmacy or Vendor models');
        }
      } catch (providerError) {
        console.error('Error updating provider returnedOrder:', providerError);
        console.error('Error details:', providerError.message);
        console.error('Error stack:', providerError.stack);
      }
    } else {
      console.log('pharmacyId missing from order');
    }
    
    res.status(201).json({
      success: true,
      data: {
        returnId: returnRecord.id,
        order: order,
        refundAmount: totalRefund
      },
      message: 'Return request submitted successfully'
    });

  } catch (error) {
    console.error('Return request error:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to submit return request'
    });
  }
});

// PUT process return request (approve/reject) - UPDATED VERSION
router.put('/return/:returnId/process', authenticateToken, authorizeRoles(['pharmacy', 'vendor', 'admin']), async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  console.log(' Starting return processing for returnId:', req.params.returnId);
  console.log(' Request body:', { action: req.body.action, adminNotes: req.body.adminNotes });
  console.log(' User:', { id: req.user.id, role: req.user.role });

  try {
    const { action, adminNotes } = req.body;
    const returnId = req.params.returnId;

    console.log(' Validating action:', action);

    if (!['approved', 'reject','return-requested'].includes(action)) {
      console.log(' Invalid action provided:', action);
      return res.status(400).json({ success: false, error: 'Invalid action. Must be "approve" or "reject"' });
    }

    console.log(' Looking for order with returnId:', returnId);
    const order = await Order.findOne({ 'returnInfo.id': returnId }).session(session);

    if (!order || !order.returnInfo) {
      console.log(' Order or returnInfo not found for returnId:', returnId);
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ success: false, error: 'Return request not found' });
    }

    console.log(' Found order:', {
      orderId: order._id,
      orderNumber: order.orderNumber,
      currentStatus: order.returnInfo.status,
      refundAmount: order.returnInfo.refundAmount
    });

    if (order.returnInfo.status !== 'return-requested') {
      console.log(' Return request already processed:', order.returnInfo.status);
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({ success: false, error: 'Return request has already been processed' });
    }

    const newStatus = action === 'approved' ? 'approved' : 'rejected';
    const orderStatus = action === 'approved' ? 'returned' : 'delivered';

    console.log(' Processing return with action:', action);
    console.log(' New statuses:', { returnStatus: newStatus, orderStatus });

    // Update Order document
    order.returnInfo.status = newStatus;
    order.returnInfo.processedAt = new Date();
    order.returnInfo.processedBy = req.user.id;
    order.returnInfo.adminNotes = adminNotes || '';
    order.status = orderStatus;
    order.addStatusUpdate(orderStatus, req.user.id, `Return ${action}d: ${adminNotes || ''}`);
    await order.save({ session });

    console.log(' Order updated successfully');

    // NOTE: Customer credit update is handled in the separate refund endpoint
    // to prevent double crediting. Only update status here.
    if (action === 'approved') {
      console.log(' Return approved - credit will be processed in refund endpoint');
    }

    // Update pharmacy or vendor returnedOrders
    const providerModel = order.pharmacyId ? require('../models/Pharmacy') : (order.vendorId ? require('../models/Vendor') : null);
    const providerId = order.pharmacyId || order.vendorId;

    console.log(' Updating provider:', {
      providerType: providerModel ? providerModel.modelName : 'None',
      providerId: providerId
    });

    if (providerModel && providerId) {
      const provider = await providerModel.findById(providerId).session(session);
      if (provider) {
        console.log(' Found provider:', provider.name || provider.vendorName);

        const returnOrderIndex = provider.returnedOrder?.findIndex(ret => ret.orderId && ret.orderId.toString() === order._id.toString());

        console.log(' Return order index in provider:', returnOrderIndex);

        if (returnOrderIndex !== -1) {
          const update = {
            status: newStatus,
            processedAt: new Date(),
            processedBy: req.user.id,
          };

          console.log(' Updating provider returnedOrder with:', update);

          // Use Mongoose's update operators for better performance and consistency
          await providerModel.updateOne(
            { '_id': providerId, 'returnedOrder.orderId': order._id },
            {
              '$set': {
                'returnedOrder.$.status': newStatus,
                'returnedOrder.$.processedAt': update.processedAt,
                'returnedOrder.$.processedBy': update.processedBy,
              }
            },
            { session }
          );

          console.log(' Provider returnedOrder updated successfully');
        } else {
          console.log(' Return order not found in provider returnedOrder array');
        }
      } else {
        console.log(' Provider not found with ID:', providerId);
      }
    } else {
      console.log(' No provider to update (neither pharmacy nor vendor)');
    }

    // Update metrics for return processing
    if (action === 'approved') {
      await updateReturnMetrics(order, 'approved');
    }

    console.log(' Committing transaction...');
    await session.commitTransaction();
    session.endSession();

    console.log(' Return processing completed successfully');

    res.json({
      success: true,
      data: order,
      message: `Return request ${action}d successfully`
    });

  } catch (error) {
    console.error(' Error processing return request:', error);
    console.error(' Error details:', error.message);
    console.error(' Error stack:', error.stack);

    await session.abortTransaction();
    session.endSession();

    res.status(500).json({ success: false, error: 'Internal server error during refund processing' });
  }
});

// PUT process refund for approved returns
router.put('/return/:returnId/refund', authenticateToken, authorizeRoles(['pharmacy', 'vendor', 'admin']), async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  console.log('💰 Starting refund processing for returnId:', req.params.returnId);
  console.log('📝 Request body:', req.body);
  console.log('👤 User:', { id: req.user.id, role: req.user.role });

  try {
    const { refundNotes } = req.body;
    const returnId = req.params.returnId;

    console.log('🔍 Looking for order with returnId:', returnId);
    const order = await Order.findOne({ 'returnInfo.id': returnId }).session(session);

    if (!order || !order.returnInfo) {
      console.log('❌ Order or returnInfo not found for returnId:', returnId);
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ success: false, error: 'Return request not found' });
    }

    console.log('📋 Found order:', {
      orderId: order._id,
      orderNumber: order.orderNumber,
      currentStatus: order.returnInfo.status,
      refundAmount: order.returnInfo.refundAmount
    });

    // Check if return is approved and not already refunded
    if (order.returnInfo.status !== 'approved') {
      console.log('⚠️ Return is not in approved status:', order.returnInfo.status);
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({
        success: false,
        error: `Cannot refund return with status '${order.returnInfo.status}'. Only approved returns can be refunded.`
      });
    }

    console.log('💸 Processing refund for approved return');

    // Update Order document
    order.returnInfo.status = 'refunded';
    order.returnInfo.refundedAt = new Date();
    order.returnInfo.refundedBy = req.user.id;
    order.returnInfo.refundNotes = refundNotes || '';
    order.status = 'refunded';
    order.addStatusUpdate('refunded', req.user.id, `Refund processed: ${refundNotes || ''}`);
    await order.save({ session });

    console.log('💾 Order updated to refunded status');

    // Update customer credit
    console.log('💳 Processing customer refund for amount:', order.returnInfo.refundAmount);
    const User = require('../models/User');
    const customer = await User.findById(order.customerId._id).session(session);

    if (customer) {
      const oldCredit = customer.credit || 0;
      customer.credit = oldCredit + order.returnInfo.refundAmount;
      await customer.save({ session });
      console.log('💳 Customer credit updated:', { oldCredit, newCredit: customer.credit });
    } else {
      console.log('⚠️ Customer not found for credit update');
    }

    // Update pharmacy or vendor returnedOrders
    const providerModel = order.pharmacyId ? require('../models/Pharmacy') : (order.vendorId ? require('../models/Vendor') : null);
    const providerId = order.pharmacyId || order.vendorId;

    console.log('🏪 Updating provider:', {
      providerType: providerModel ? providerModel.modelName : 'None',
      providerId: providerId
    });

    if (providerModel && providerId) {
      const provider = await providerModel.findById(providerId).session(session);
      if (provider) {
        console.log('🏢 Found provider:', provider.name || provider.vendorName);

        const returnOrderIndex = provider.returnedOrder?.findIndex(ret => ret.orderId && ret.orderId.toString() === order._id.toString());

        console.log('🔍 Return order index in provider:', returnOrderIndex);

        if (returnOrderIndex !== -1) {
          console.log('📝 Removing refunded order from provider returnedOrder array');

          // Remove the refunded order from the returnedOrder array
          await providerModel.updateOne(
            { '_id': providerId },
            {
              '$pull': {
                'returnedOrder': { 'orderId': order._id }
              }
            },
            { session }
          );

          console.log('✅ Provider returnedOrder - refunded order removed from array');
        } else {
          console.log('⚠️ Return order not found in provider returnedOrder array');
        }
      } else {
        console.log('❌ Provider not found with ID:', providerId);
      }
    } else {
      console.log('ℹ️ No provider to update (neither pharmacy nor vendor)');
    }

    console.log('🔄 Committing refund transaction...');
    await session.commitTransaction();
    session.endSession();

    console.log('✅ Refund processing completed successfully');

    res.json({
      success: true,
      data: order,
      message: `Refund of EGP ${order.returnInfo.refundAmount} processed successfully`
    });

  } catch (error) {
    console.error('❌ Error processing refund:', error);
    console.error('🔍 Error details:', error.message);
    console.error('📋 Error stack:', error.stack);

    await session.abortTransaction();
    session.endSession();

    res.status(500).json({ success: false, error: 'Internal server error during refund processing' });
  }
});

// GET customer returns - ENHANCED VERSION
router.get('/customer/returns', authenticateToken, authorizeRoles(['customer']), async (req, res) => {
  try {
    const { page = 1, limit = 10, status } = req.query;

    let query = {
      customerId: req.user.id,
      returnInfo: { $exists: true }
    };

    // Filter by status if provided
    if (status) {
      query['returnInfo.status'] = status;
    }

    const orders = await Order.find(query)
      .populate('items.productId', 'name nameAr images category')
      .populate('pharmacyId', 'businessName')
      .populate('vendorId', 'vendorName')
      .sort({ 'returnInfo.requestedAt': -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Order.countDocuments(query);

    const returns = orders.map(order => ({
      ...order.returnInfo.toObject(),
      orderNumber: order.orderNumber,
      pharmacyName: order.pharmacyId?.businessName || order.vendorId?.vendorName,
      items: order.items
    }));

    res.json({
      success: true,
      data: returns,
      pagination: {
        current: parseInt(page),
        total: Math.ceil(total / limit),
        count: returns.length,
        totalRecords: total
      }
    });
  } catch (error) {
    console.error('Error fetching customer returns:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch returns'
    });
  }
});

// GET pharmacy/vendor returns - NEW ENDPOINT
router.get('/provider/returns', authenticateToken, authorizeRoles(['pharmacy', 'vendor']), async (req, res) => {
  try {
    const { page = 1, limit = 10, status } = req.query;
    
    let query = {
      returnInfo: { $exists: true }
    };

    // Role-based filtering
    if (req.user.role === 'pharmacy') {
      query.pharmacyId = req.user.id;
    } else if (req.user.role === 'vendor') {
      query.vendorId = req.user.id;
    }

    // Filter by status if provided
    if (status) {
      query['returnInfo.status'] = status;
    }

    const orders = await Order.find(query)
      .populate('customerId', 'name phone email')
      .populate('items.productId', 'name nameAr images category')
      .sort({ 'returnInfo.requestedAt': -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Order.countDocuments(query);

    const returns = orders.map(order => ({
      ...order.returnInfo.toObject(),
      orderNumber: order.orderNumber,
      customerName: order.customerId?.name,
      customerPhone: order.customerId?.phone,
      items: order.items
    }));

    res.json({
      success: true,
      data: returns,
      pagination: {
        current: parseInt(page),
        total: Math.ceil(total / limit),
        count: returns.length,
        totalRecords: total
      }
    });
  } catch (error) {
    console.error('Error fetching provider returns:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch returns'
    });
  }
});
// GET metrics endpoint
router.get('/metrics/dashboard', authenticateToken, async (req, res) => {
  try {
    let query = {};
    
    // Role-based filtering
    if (req.user.role === 'pharmacy') {
      query.pharmacyId = req.user.id;
    } else if (req.user.role === 'vendor') {
      query.vendorId = req.user.id;
    }

    // Get basic counts
    const totalOrders = await Order.countDocuments(query);
    const pendingOrders = await Order.countDocuments({ ...query, status: 'pending' });
    const deliveredOrders = await Order.countDocuments({ ...query, status: 'delivered' });
    const cancelledOrders = await Order.countDocuments({ ...query, status: 'cancelled' });

    // Calculate revenue (only from delivered orders)
    const revenueResult = await Order.aggregate([
      { $match: { ...query, status: 'delivered' } },
      { $group: { _id: null, totalRevenue: { $sum: '$totalAmount' } } }
    ]);
    const totalRevenue = revenueResult.length > 0 ? revenueResult[0].totalRevenue : 0;

    // Get today's metrics
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const todayQuery = { ...query, createdAt: { $gte: today, $lt: tomorrow } };
    const todayOrders = await Order.countDocuments(todayQuery);
    const todayRevenueResult = await Order.aggregate([
      { $match: { ...todayQuery, status: 'delivered' } },
      { $group: { _id: null, todayRevenue: { $sum: '$totalAmount' } } }
    ]);
    const todayRevenue = todayRevenueResult.length > 0 ? todayRevenueResult[0].todayRevenue : 0;

    // Calculate average order value
    const averageOrderValue = deliveredOrders > 0 ? totalRevenue / deliveredOrders : 0;

    res.json({
      success: true,
      data: {
        totalOrders,
        pendingOrders,
        deliveredOrders,
        cancelledOrders,
        totalRevenue: Math.round(totalRevenue * 100) / 100,
        todayOrders,
        todayRevenue: Math.round(todayRevenue * 100) / 100,
        averageOrderValue: Math.round(averageOrderValue * 100) / 100,
        lastUpdated: new Date()
      }
    });
  } catch (error) {
    console.error('Metrics error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;

// Helper function to decrease stock quantity when order is confirmed/accepted
async function decreaseStockQuantity(order) {
  try {
    console.log('🔄 Starting stock decrease for order:', order._id);

    // Determine if it's pharmacy or vendor order
    const isPharmacyOrder = !!order.pharmacyId;
    const isVendorOrder = !!order.vendorId;

    if (!isPharmacyOrder && !isVendorOrder) {
      console.log('⚠️ Order has no pharmacy or vendor assigned');
      return;
    }

    const providerId = order.pharmacyId || order.vendorId;
    const ProviderModel = order.pharmacyId ? require('../models/Pharmacy') : require('../models/Vendor');

    console.log('🏪 Processing stock decrease for provider:', providerId, 'Type:', ProviderModel.modelName);

    // Get the provider (pharmacy or vendor)
    const provider = await ProviderModel.findById(providerId);

    if (!provider) {
      console.log('❌ Provider not found:', providerId);
      return;
    }

    // Process each item in the order
    for (const orderItem of order.items) {
      const productId = orderItem.productId || orderItem.medicineId;

      if (!productId) {
        console.log('⚠️ Order item missing productId:', orderItem);
        continue;
      }

      console.log('📦 Processing item:', productId, 'Quantity:', orderItem.quantity);

      // For Pharmacy - update productStatistics.Inventory array
      if (isPharmacyOrder) {
        const productIndex = provider.productStatistics.Inventory.findIndex(p =>
          p.productId && p.productId.toString() === productId.toString()
        );

        if (productIndex !== -1) {
          const currentStock = provider.productStatistics.Inventory[productIndex].stockQuantity || 0;

          if (currentStock < orderItem.quantity) {
            console.log('❌ Insufficient stock for product:', productId, 'Available:', currentStock, 'Required:', orderItem.quantity);
            throw new Error(`Insufficient stock for product ${productId}`);
          }

          // Decrease stock quantity
          provider.productStatistics.Inventory[productIndex].stockQuantity = currentStock - orderItem.quantity;

          // Update inStock status
          provider.productStatistics.Inventory[productIndex].inStock = provider.productStatistics.Inventory[productIndex].stockQuantity > 0;

          console.log('✅ Pharmacy stock updated for product:', productId, 'New stock:', provider.productStatistics.Inventory[productIndex].stockQuantity);
        } else {
          console.log('⚠️ Product not found in pharmacy inventory:', productId);
        }
      }

      // For Vendor - update products array
      else if (isVendorOrder) {
        const productIndex = provider.products.findIndex(p =>
          p.productId && p.productId.toString() === productId.toString()
        );

        if (productIndex !== -1) {
          const currentStock = provider.products[productIndex].stockQuantity || 0;

          if (currentStock < orderItem.quantity) {
            console.log('❌ Insufficient stock for product:', productId, 'Available:', currentStock, 'Required:', orderItem.quantity);
            throw new Error(`Insufficient stock for product ${productId}`);
          }

          // Decrease stock quantity
          provider.products[productIndex].stockQuantity = currentStock - orderItem.quantity;

          // Update inStock status
          provider.products[productIndex].inStock = provider.products[productIndex].stockQuantity > 0;

          console.log('✅ Vendor stock updated for product:', productId, 'New stock:', provider.products[productIndex].stockQuantity);
        } else {
          console.log('⚠️ Product not found in vendor inventory:', productId);
        }
      }
    }

    // Save the updated provider
    await provider.save();
    console.log('💾 Provider inventory saved successfully');

    // Update Product model stock if needed (optional - depends on your business logic)
    // You might want to update the global product stock as well
    for (const orderItem of order.items) {
      const productId = orderItem.productId || orderItem.medicineId;

      if (productId) {
        // Find the product and decrease its stock
        const Product = require('../models/Product');
        const product = await Product.findById(productId);

        if (product) {
          // Find the provider stock entry
          const stockIndex = product.vendorStocks.findIndex(stock =>
            stock.id === providerId.toString()
          );

          if (stockIndex !== -1) {
            const currentStock = product.vendorStocks[stockIndex].stockQuantity || 0;

            if (currentStock >= orderItem.quantity) {
              product.vendorStocks[stockIndex].stockQuantity = currentStock - orderItem.quantity;
              product.vendorStocks[stockIndex].inStock = product.vendorStocks[stockIndex].stockQuantity > 0;
              product.vendorStocks[stockIndex].lastUpdated = new Date();

              await product.save();
              console.log('📦 Global product stock updated for:', productId);
            }
          }
        }
      }
    }

    console.log('✅ Stock decrease completed successfully for order:', order._id);

  } catch (error) {
    console.error('❌ Error decreasing stock quantity:', error);
    console.error('🔍 Error details:', error.message);
    throw error; // Re-throw to handle in calling function
  }
}