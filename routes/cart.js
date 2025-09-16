const express = require('express');
const router = express.Router();
const Cart = require('../models/Cart');
const User = require('../models/User'); // Add User model import
const {authenticateToken, authorizeRoles} = require('../middleware/auth'); // Your auth middleware

// GET /api/cart - Get user's cart
router.get('/', authenticateToken, async (req, res) => {
  try {
    // First, find or create the cart
    const cart = await Cart.findOrCreateCart(req.user.id);
    
    // Then, fetch the cart with populated fields
    const populatedCart = await Cart.findById(cart._id)
      .populate('items.productId', 'name nameAr images category')
      .populate('items.pharmacyId');
    
    res.json({
      success: true,
      data: populatedCart
    });
  } catch (error) {
    console.error('Get cart error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch cart'
    });
  }
});
// ===== CART ROUTE (api/carts/add) =====
router.post('/add', authenticateToken, async (req, res) => {
  try {
    let { 
      productId, 
      pharmacyId, 
      quantity, 
      price,
      productName,
      pharmacyName,
      image,
      // Add packaging fields
      packagingType,
      pricePerBlister,
      pricePerBox,
      // Add prescription fields
      prescriptionId,
      prescriptionReference,
      originalMedicineName,
      isAlternative,
      prescribedQuantity,
      medicineInstructions,
      pharmacistNotes
    } = req.body;
    console.log(req.body, 'adding in cart')
    // Validation
    if(!quantity || quantity == 0){
      quantity = 1;
    }
    if (!productId || !pharmacyId || !price) {
      return res.status(400).json({
        success: false,
        message: 'Product ID, pharmacy ID, and price are required'
      });
    }
    
    const cart = await Cart.findOrCreateCart(req.user.id);
    
    // Check if item already exists
    const existingItemIndex = cart.items.findIndex(
      item => item.productId.toString() === productId.toString() && 
              item.pharmacyId.toString() === pharmacyId.toString() &&
              // Also check prescription ID to avoid merging different prescription items
              (!prescriptionId || (item.prescription && 
               item.prescription.some(p => p.prescription.toString() === prescriptionId.toString())))
    );

    if (existingItemIndex > -1 && !prescriptionId) {
      // Update existing non-prescription item quantity
      cart.items[existingItemIndex].quantity += quantity;
    } else {
      // Create new cart item
      const newItem = {
        productId,
        pharmacyId,
        quantity,
        price,
        productName,
        pharmacyName,
        image: image,
        packagingType: packagingType || 'box',
        pricePerBlister,
        pricePerBox
      };

      // Add prescription array if this is a prescription item
      if (prescriptionId) {
        newItem.prescription = [{
          prescription: prescriptionId,
          prescriptionReference,
          originalMedicineName,
          isAlternative,
          prescribedQuantity,
          medicineInstructions,
          pharmacistNotes
        }];
      }

      cart.items.push(newItem);
    }

    await cart.save();

    // Update User model - add cart reference if not exists
    await User.findByIdAndUpdate(
      req.user.id,
      { $addToSet: { cart: cart._id } },
      { new: true }
    );

    res.json({
      success: true,
      message: 'Item added to cart',
      data: cart
    });
  } catch (error) {
    console.error('Add to cart error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to add item to cart',
      error: error.message
    });
  }
});

// ===== BULK ADD TO CART (for prescription items) =====
router.post('/add-prescription-items', authenticateToken, async (req, res) => {
  try {
    const { items, prescriptionId } = req.body;
    
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Items array is required'
      });
    }

    const cart = await Cart.findOrCreateCart(req.user.id);
    
    // Process each prescription item
    for (const item of items) {
      const newItem = {
        productId: item.productId || item.medicineId,
        pharmacyId: item.pharmacyId,
        quantity: item.quantity,
        price: item.price,
        productName: item.name || item.productName,
        pharmacyName: item.pharmacy || item.pharmacyName,
        image: (item.productId.images && item.productId.images[0]?.url) || (item.productId.images && item.productId.images[0]) || item.image?.url || item.image
      };

      // Add prescription details
      if (prescriptionId || item.prescriptionId) {
        newItem.prescription = [{
          prescription: prescriptionId || item.prescriptionId,
          prescriptionReference: item.prescriptionReference,
          originalMedicineName: item.originalMedicineName,
          isAlternative: item.isAlternative,
          prescribedQuantity: item.prescribedQuantity,
          medicineInstructions: item.medicineInstructions,
          pharmacistNotes: item.pharmacistNotes
        }];
      }

      cart.items.push(newItem);
    }

    await cart.save();

    res.json({
      success: true,
      message: `${items.length} prescription items added to cart`,
      data: cart
    });
  } catch (error) {
    console.error('Add prescription items error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to add prescription items',
      error: error.message
    });
  }
});

// ===== ORDER ROUTE (api/orders/) =====
router.post('/', authenticateToken, authorizeRoles(['customer']), async (req, res) => {
  try {
    const {
      items,
      deliveryAddress,
      vendorId,
      prescriptionId,
      prescriptionMetadata, // New field for prescription-specific data
      priority = 'normal',
      deliveryInstructions,
      orderType = 'regular',
    } = req.body;
    
    console.log('Creating order with prescription:', { prescriptionId, itemCount: items.length });
    
    // Calculate totals and process items
    let subtotal = 0;
    const processedItems = [];
    const pharmacyGroups = {}; // Group items by pharmacy
    
    for (const item of items) {
      // Handle both medicineId and productId
      const productId = item.medicineId || item.productId;
      const product = await Product.findById(productId);
      
      if (!product) {
        return res.status(400).json({ 
          success: false, 
          error: `Product ${productId} not found` 
        });
      }

      const totalPrice = item.quantity * item.price;
      subtotal += totalPrice;
      
      // Group by pharmacy for multi-pharmacy orders
      if (!pharmacyGroups[item.pharmacyId]) {
        pharmacyGroups[item.pharmacyId] = {
          pharmacyId: item.pharmacyId,
          pharmacyName: item.pharmacyName || item.pharmacy,
          items: []
        };
      }
      
      const processedItem = {
        productId: productId,
        productName: product.name,
        productNameAr: product.nameAr,
        quantity: item.quantity,
        unitPrice: item.price,
        totalPrice,
        category: product.category,
        manufacturer: product.manufacturer,
        image: (product.images && product.images[0]?.url) || (product.images && product.images[0]),
        activeIngredient: product.activeIngredient,
        prescription: item.prescription || product.requiresPrescription,
        pharmacyId: item.pharmacyId,
        vendorId: vendorId || null
      };

      // Add prescription reference if this is a prescription item
      if (prescriptionId || item.prescriptionId) {
        processedItem.prescription = [{
          prescription: prescriptionId || item.prescriptionId,
          prescriptionReference: item.prescriptionReference,
          originalMedicineName: item.originalMedicineName,
          isAlternative: item.isAlternative,
          prescribedQuantity: item.prescribedQuantity,
          medicineInstructions: item.medicineInstructions,
          pharmacistNotes: item.pharmacistNotes
        }];
      }
      
      processedItems.push(processedItem);
      pharmacyGroups[item.pharmacyId].items.push(processedItem);
    }

    // Calculate delivery fee
    const uniquePharmacies = Object.keys(pharmacyGroups).length;
    const baseDeliveryFee = subtotal >= 200 ? 0 : 15;
    const deliveryFee = baseDeliveryFee * uniquePharmacies; // Multiply by number of pharmacies
    
    const taxAmount = subtotal * 0.14; // 14% VAT
    const totalAmount = subtotal + deliveryFee + taxAmount;
    const paymentMethod = 'cash';
    
    // Handle multi-pharmacy orders
    let primaryPharmacy = null;
    if (uniquePharmacies === 1) {
      // Single pharmacy order
      const pharmacyData = Object.values(pharmacyGroups)[0];
      primaryPharmacy = {
        id: pharmacyData.pharmacyId,
        name: pharmacyData.pharmacyName
      };
    } else {
      // Multi-pharmacy order - find pharmacy with most items
      const largestPharmacy = Object.values(pharmacyGroups).reduce((prev, current) => 
        current.items.length > prev.items.length ? current : prev
      );
      primaryPharmacy = {
        id: largestPharmacy.pharmacyId,
        name: largestPharmacy.pharmacyName
      };
    }
    
    const orderData = {
      customerId: req.user._id.toString(),
      customerName: req.user.name,
      customerPhone: req.user.phone,
      customerEmail: req.user.email,
      orderNumber: `ORD-${Date.now()}-${Math.random().toString(36).substr(2, 9).toUpperCase()}`,
      items: processedItems,
      subtotal,
      deliveryFee,
      taxAmount,
      totalAmount,
      deliveryAddress,
      paymentMethod,
      pharmacyId: primaryPharmacy.id,
      pharmacyName: primaryPharmacy.name,
      vendorId,
      prescriptionId,
      priority,
      deliveryInstructions,
      orderType: prescriptionId ? 'prescription' : orderType,
      cityId: deliveryAddress.city,
      cityName: deliveryAddress.cityName || deliveryAddress.city,
      governorateId: deliveryAddress.governorate,
      governorateName: deliveryAddress.governorateName || deliveryAddress.governorate,
      prescriptionRequired: !!prescriptionId || processedItems.some(item => item.prescription === true || item.requiresPrescription === true),
      prescriptionVerified: prescriptionId ? undefined : (processedItems.some(item => item.prescription === true || item.requiresPrescription === true) ? undefined : false),
      isAssigned: true,
      estimatedDeliveryTime: prescriptionMetadata?.estimatedDeliveryTime || '30-60 mins',
      notes: prescriptionMetadata?.specialInstructions?.join('; ') || '',
      // Store multi-pharmacy info in notes if needed
      internalNotes: uniquePharmacies > 1 ? 
        `Multi-pharmacy order (${uniquePharmacies} pharmacies): ${Object.values(pharmacyGroups).map(p => p.pharmacyName).join(', ')}` : ''
    };

    // Add initial status history
    orderData.statusHistory = [{
      status: 'pending',
      timestamp: new Date(),
      updatedByName: 'System',
      userRole: 'customer',
      notes: prescriptionId ? 'Prescription order created - pending verification' : 'Order created'
    }];

    const order = new Order(orderData);
    await order.save();

    // Clear cart after successful order
    await Cart.findOneAndUpdate(
      { userId: req.user._id },
      { $set: { items: [], totalItems: 0, subtotal: 0 } }
    );

    // Populate for response
    await order.populate([
      { path: 'customerId', select: 'name phone email' },
      { path: 'items.productId', select: 'name images' },
      { path: 'prescriptionId', select: 'prescriptionNumber patientName' }
    ]);

    res.status(201).json({ 
      success: true, 
      data: order,
      message: prescriptionId ? 
        'Prescription order created successfully. Awaiting pharmacist verification.' : 
        'Order created successfully'
    });
  } catch (error) {
    console.error('Order creation error:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// PUT /api/cart/update - Update item quantity
router.put('/update', authenticateToken, async (req, res) => {
  try {
    const { productId, quantity } = req.body;
    
    console.log('🔄 [BACKEND] Cart update request:', { productId, quantity, userId: req.user.id });

    if (!productId || quantity === undefined) {
      console.log('❌ [BACKEND] Validation failed:', { productId: !!productId, quantity });
      return res.status(400).json({
        success: false,
        message: 'Product ID and quantity are required'
      });
    }

    const cart = await Cart.findOne({ userId: req.user.id });
    console.log('🛍️ [BACKEND] Cart lookup result:', { found: !!cart, userId: req.user.id });
    
    if (!cart) {
      console.log('❌ [BACKEND] Cart not found for user:', req.user.id);
      return res.status(404).json({
        success: false,
        message: 'Cart not found'
      });
    }

    console.log('🛍️ [BACKEND] Cart items before update:', cart.items.map(i => ({ 
      productId: i.productId.toString(), 
      quantity: i.quantity 
    })));

    const itemIndex = cart.items.findIndex(
      item => item.productId.toString() === productId
    );
    console.log('🔍 [BACKEND] Item search result:', { itemIndex, searchingFor: { productId } });

    if (itemIndex === -1) {
      console.log('❌ [BACKEND] Item not found in cart:', { 
        searchingFor: { productId },
        availableItems: cart.items.map(i => ({ 
          productId: i.productId.toString()
        }))
      });
      return res.status(404).json({
        success: false,
        message: 'Item not found in cart'
      });
    }

    console.log('✅ [BACKEND] Found item to update:', { itemIndex, currentQuantity: cart.items[itemIndex].quantity, newQuantity: quantity });

    if (quantity <= 0) {
      // Remove item if quantity is 0 or less
      cart.items.splice(itemIndex, 1);
    } else {
      // Update quantity
      cart.items[itemIndex].quantity = quantity;
    }

    await cart.save();
    console.log('✅ [BACKEND] Cart saved successfully');

    // If cart is now empty, remove cart reference from user
    if (cart.items.length === 0) {
      await User.findByIdAndUpdate(
        req.user.id,
        { $pull: { cart: cart._id } },
        { new: true }
      );
      console.log('🗑️ [BACKEND] Removed empty cart reference from user');
    }

    console.log('✅ [BACKEND] Cart update completed successfully');
    res.json({
      success: true,
      message: 'Cart updated successfully',
      data: cart
    });
  } catch (error) {
    console.error('Update cart error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update cart'
    });
  }
});

// DELETE /api/cart/remove - Remove item from cart
router.delete('/remove', authenticateToken, async (req, res) => {
  try {
    const { productId, pharmacyId } = req.body;

    if (!productId || !pharmacyId) {
      return res.status(400).json({
        success: false,
        message: 'Product ID and pharmacy ID are required'
      });
    }

    const cart = await Cart.findOne({ userId: req.user.id });
    
    if (!cart) {
      return res.status(404).json({
        success: false,
        message: 'Cart not found'
      });
    }

    const itemIndex = cart.items.findIndex(
      item => item.productId.toString() === productId && item.pharmacyId.toString() === pharmacyId
    );

    if (itemIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Item not found in cart'
      });
    }

    cart.items.splice(itemIndex, 1);
    await cart.save();

    // If cart is now empty, remove cart reference from user
    if (cart.items.length === 0) {
      await User.findByIdAndUpdate(
        req.user.id,
        { $pull: { cart: cart._id } },
        { new: true }
      );
    }

    res.json({
      success: true,
      message: 'Item removed from cart',
      data: cart
    });
  } catch (error) {
    console.error('Remove from cart error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to remove item from cart'
    });
  }
});

// DELETE /api/cart/clear - Clear entire cart
router.delete('/clear', authenticateToken, async (req, res) => {
  try {
    const cart = await Cart.findOne({ userId: req.user.id });
    
    if (!cart) {
      return res.status(404).json({
        success: false,
        message: 'Cart not found'
      });
    }

    cart.items = [];
    await cart.save();

    // Remove cart reference from user since cart is now empty
    await User.findByIdAndUpdate(
      req.user.id,
      { $pull: { cart: cart._id } },
      { new: true }
    );

    res.json({
      success: true,
      message: 'Cart cleared successfully',
      data: cart
    });
  } catch (error) {
    console.error('Clear cart error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to clear cart'
    });
  }
});

module.exports = router;