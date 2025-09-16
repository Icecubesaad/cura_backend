const express = require('express');
const router = express.Router();
const Vendor = require('../models/Vendor');
const Product = require('../models/Product');
const Order = require('../models/Order');
const User = require('../models/User');
const mongoose = require('mongoose');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

// GET all vendors with filters
router.get('/', async (req, res) => {
  try {
    const { 
      vendorType, 
      cityId, 
      governorateId,
      isActive = 'true',
      isVerified,
      page = 1, 
      limit = 20,
      search 
    } = req.query;
    
    let query = {};
    
    if (isActive !== undefined) query.isActive = isActive === 'true';
    if (isVerified !== undefined) query.isVerified = isVerified === 'true';
    if (vendorType) query.vendorType = vendorType;
    if (cityId) query['address.cityId'] = cityId;
    if (governorateId) query['address.governorateId'] = governorateId;
    
    if (search) {
      const searchRegex = new RegExp(search, 'i');
      query.$or = [
        { vendorName: searchRegex },
        { vendorNameAr: searchRegex },
        { vendorCode: searchRegex },
        { phone: searchRegex },
        { email: searchRegex }
      ];
    }

    const vendors = await Vendor.find(query)
      .sort({ rating: -1, vendorName: 1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Vendor.countDocuments(query);

    res.json({
      success: true,
      data: vendors,
      pagination: {
        current: parseInt(page),
        total: Math.ceil(total / limit),
        count: vendors.length,
        totalRecords: total
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET vendor by ID
router.get('/:id', async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.params.id)
      .populate('products.productId');
    
    if (!vendor) {
      return res.status(404).json({ success: false, error: 'Vendor not found' });
    }

    res.json({ success: true, data: vendor });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET vendors by product
router.get('/product/:productName', async (req, res) => {
  try {
    const { productName } = req.params;
    const { cityId } = req.query;
    
    let query = {
      isActive: true,
      isVerified: true,
      'products.productName': new RegExp(productName, 'i'),
      'products.inStock': true
    };

    if (cityId) {
      query['address.cityId'] = cityId;
    }

    const vendors = await Vendor.find(query).sort({ rating: -1 });
    
    // Filter and format vendor data to include only the requested product
    const vendorProductInfo = vendors.map(vendor => {
      const product = vendor.products.find(p => 
        p.productName.toLowerCase().includes(productName.toLowerCase()) && 
        p.inStock && p.isActive
      );
      
      if (!product) return null;
      
      return {
        vendorId: vendor._id,
        vendorName: vendor.vendorName,
        vendorNameAr: vendor.vendorNameAr,
        vendorType: vendor.vendorType,
        cityId: vendor.address.cityId,
        cityName: vendor.address.cityName,
        governorateId: vendor.address.governorateId,
        price: product.price,
        originalPrice: product.originalPrice,
        inStock: product.inStock,
        deliveryTime: product.deliveryTime,
        deliveryFee: product.deliveryFee,
        minimumOrderQuantity: product.minimumOrderQuantity,
        bulkPricing: product.bulkPricing,
        rating: vendor.rating,
        reviewCount: vendor.reviewCount,
        specialOffers: product.specialOffers
      };
    }).filter(Boolean);

    res.json({ success: true, data: vendorProductInfo });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET vendors by city
router.get('/city/:cityId', async (req, res) => {
  try {
    const vendors = await Vendor.find({
      'address.cityId': req.params.cityId,
      isActive: true,
      isVerified: true
    }).sort({ rating: -1 });

    res.json({ success: true, data: vendors });
  } catch (error) {
    res.status(500).json({ success2: false, error: error.message });
  }
});

// GET vendors by type
router.get('/type/:vendorType', async (req, res) => {
  try {
    const vendors = await Vendor.find({
      vendorType: req.params.vendorType,
      isActive: true,
      isVerified: true
    }).sort({ rating: -1 });

    res.json({ success: true, data: vendors });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET best price vendor for a product
router.get('/best-price/:productName', async (req, res) => {
  try {
    const { productName } = req.params;
    const { cityId } = req.query;
    
    let query = {
      isActive: true,
      isVerified: true,
      'products.productName': new RegExp(productName, 'i'),
      'products.inStock': true
    };

    if (cityId) {
      query['address.cityId'] = cityId;
    }

    const vendors = await Vendor.find(query);
    
    let bestVendor = null;
    let bestPrice = Infinity;
    
    vendors.forEach(vendor => {
      const product = vendor.products.find(p => 
        p.productName.toLowerCase().includes(productName.toLowerCase()) && 
        p.inStock && p.isActive
      );
      
      if (product && product.price < bestPrice) {
        bestPrice = product.price;
        bestVendor = {
          vendorId: vendor._id,
          vendorName: vendor.vendorName,
          vendorType: vendor.vendorType,
          cityId: vendor.address.cityId,
          cityName: vendor.address.cityName,
          price: product.price,
          deliveryTime: product.deliveryTime,
          deliveryFee: product.deliveryFee,
          rating: vendor.rating
        };
      }
    });

    if (!bestVendor) {
      return res.status(404).json({ 
        success: false, 
        error: 'No vendors found for this product' 
      });
    }

    res.json({ success: true, data: bestVendor });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET vendor statistics
router.get('/stats/summary', async (req, res) => {
  try {
    const totalVendors = await Vendor.countDocuments();
    const activeVendors = await Vendor.countDocuments({ isActive: true });
    
    const [ratingStats, typeStats, cityStats] = await Promise.all([
      Vendor.aggregate([
        { $match: { isActive: true } },
        { $group: { _id: null, averageRating: { $avg: '$rating' } } }
      ]),
      Vendor.aggregate([
        { $group: { _id: '$vendorType', count: { $sum: 1 } } }
      ]),
      Vendor.aggregate([
        { $group: { _id: '$address.cityName', count: { $sum: 1 } } }
      ])
    ]);

    // Count total products across all vendors
    const totalProducts = await Vendor.aggregate([
      { $project: { productCount: { $size: '$products' } } },
      { $group: { _id: null, totalProducts: { $sum: '$productCount' } } }
    ]);

    const stats = {
      totalVendors,
      activeVendors,
      averageRating: ratingStats[0]?.averageRating || 0,
      totalProducts: totalProducts[0]?.totalProducts || 0,
      byType: typeStats.reduce((acc, item) => {
        acc[item._id] = item.count;
        return acc;
      }, {}),
      byCity: cityStats.reduce((acc, item) => {
        acc[item._id] = item.count;
        return acc;
      }, {})
    };

    res.json({ success: true, data: stats });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Vendor management routes (require authentication)

// POST create vendor (admin only)
router.post('/', authenticateToken, authorizeRoles(['admin']), async (req, res) => {
  try {
    const vendor = new Vendor(req.body);
    await vendor.save();

    res.status(201).json({ success: true, data: vendor });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update vendor (vendor owner or admin)
router.put('/update/:id', authenticateToken, authorizeRoles(['vendor', 'admin']), async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.params.id);
    
    if (!vendor) {
      return res.status(404).json({ success: false, error: 'Vendor not found' });
    }

    // Check ownership (vendors can only update their own data)
    // if (req.user.role === 'vendor' && vendor.owner?.toString() !== req.user.id) {
    //   return res.status(403).json({ 
    //     success: false, 
    //     error: 'Not authorized to update this vendor' 
    //   });
    // }

    const updatedVendor = await Vendor.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    );

    res.json({ success: true, data: updatedVendor });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});
router.post('/add-product/:id', authenticateToken, authorizeRoles(['vendor', 'admin']), async (req, res) => {
  try {
    const vendorId = req.params.id;
    const {
      productId,
      productName,
      sku,
      price,
      pricePerBlister,
      pricePerBox,
      originalPrice,
      stockQuantity,
      minimumOrderQuantity = 1,
      maximumOrderQuantity,
      deliveryTime = '1-2 days',
      deliveryFee = 0,
      specialOffers = [],
      bulkPricing = [],
      reorderLevel,
      maxStock,
      supplier,
      batchNumber,
      expiryDate
    } = req.body;

    console.log('adding product, ', req.body);

    const vendor = await Vendor.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({
        success: false,
        error: 'Vendor not found'
      });
    }

    // Check ownership
    if (req.user.role === 'vendor' && vendor.owner && vendor.owner.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: 'Not authorized to add products to this vendor'
      });
    }

    if (!productId || !productName || !price || stockQuantity === undefined) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: productId, productName, price, and stockQuantity are required'
      });
    }

    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({
        success: false,
        error: 'Product not found in database'
      });
    }

    // Helper function to determine stock level
    const getStockLevel = (quantity, reorderLevel, maxStock) => {
      if (quantity === 0) return 'out';
      if (reorderLevel && quantity <= reorderLevel) return 'critical';
      if (maxStock) {
        const ratio = quantity / maxStock;
        if (ratio >= 0.7) return 'high';
        if (ratio >= 0.3) return 'medium';
        return 'low';
      }
      // Default logic when maxStock is not provided
      if (quantity >= 100) return 'high';
      if (quantity >= 50) return 'medium';
      if (quantity >= 10) return 'low';
      return 'critical';
    };

    const existingProductIndex = vendor.products.findIndex(
      item => item.productId.toString() === productId.toString()
    );

    const productData = {
      productId,
      productName,
      sku,
      price: parseFloat(price),
      pricePerBlister: pricePerBlister ? parseFloat(pricePerBlister) : undefined,
      pricePerBox: pricePerBox ? parseFloat(pricePerBox) : parseFloat(price),
      originalPrice: originalPrice ? parseFloat(originalPrice) : undefined,
      inStock: stockQuantity > 0,
      stockQuantity: parseInt(stockQuantity),
      minimumOrderQuantity: parseInt(minimumOrderQuantity),
      maximumOrderQuantity: maximumOrderQuantity ? parseInt(maximumOrderQuantity) : undefined,
      bulkPricing,
      deliveryTime,
      deliveryFee: parseFloat(deliveryFee),
      specialOffers,
      expiryDate: expiryDate ? new Date(expiryDate) : undefined,
      batchNumber,
      lastUpdated: new Date(),
      isActive: true
    };

    if (existingProductIndex !== -1) {
      vendor.products[existingProductIndex] = {
        ...vendor.products[existingProductIndex].toObject(),
        ...productData
      };
    } else {
      vendor.products.push(productData);
    }
    
    await vendor.save();

    const vendorStockData = {
      providerId: vendor._id,
      providerName: vendor.vendorName,
      providerType: 'vendor',
      vendorNameAr: vendor.vendorNameAr || vendor.vendorName,
      id: vendor._id.toString(),
      inStock: stockQuantity > 0,
      stockLevel: getStockLevel(parseInt(stockQuantity), reorderLevel, maxStock),
      stockQuantity: parseInt(stockQuantity),
      price: parseFloat(price),
      pricePerBlister: pricePerBlister ? parseFloat(pricePerBlister) : undefined,
      pricePerBox: pricePerBox ? parseFloat(pricePerBox) : undefined,
      originalPrice: originalPrice ? parseFloat(originalPrice) : undefined,
      discount: originalPrice ? Math.round(((originalPrice - price) / originalPrice) * 100) : undefined,
      lastUpdated: new Date(),
      reorderLevel: reorderLevel ? parseInt(reorderLevel) : undefined,
      maxStock: maxStock ? parseInt(maxStock) : undefined,
      supplier,
      batchNumber,
      expiryDate: expiryDate ? new Date(expiryDate) : undefined,
      bulkPricing,
      deliveryAvailable: true,
      deliveryTime,
      deliveryFee: parseFloat(deliveryFee)
    };

    const existingStockIndex = product.vendorStocks.findIndex(
      stock => stock.id === vendor._id.toString()
    );

    if (existingStockIndex !== -1) {
      product.vendorStocks[existingStockIndex] = vendorStockData;
    } else {
      console.log('else block')
      product.vendorStocks.push(vendorStockData);
    }
    console.log(vendorStockData, 'storing product to vendor')
    console.log(product, 'product')
    await product.save();

    await vendor.populate('products.productId', 'name nameAr manufacturer category');

    res.status(201).json({
      success: true,
      message: existingProductIndex !== -1 ? 'Product updated in inventory' : 'Product added to inventory',
      data: {
        vendor: {
          id: vendor._id,
          name: vendor.vendorName
        },
        inventory: vendor.products,
        inventoryCount: vendor.products.length
      }
    });

  } catch (error) {
    console.error('Error adding product to vendor inventory:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to add product to inventory'
    });
  }
});

// PUT update vendor product
router.put('/update-products/:id', authenticateToken, authorizeRoles(['vendor', 'admin']), async (req, res) => {
  try {
    const vendorId = req.params.id;
    const { updates } = req.body;

    if (!Array.isArray(updates) || updates.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Updates array is required and must not be empty'
      });
    }

    const vendor = await Vendor.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({
        success: false,
        error: 'Vendor not found'
      });
    }

    // if (req.user.role === 'vendor' && vendor.owner?.toString() !== req.user.id) {
    //   return res.status(403).json({
    //     success: false,
    //     error: 'Not authorized to update products in this vendor'
    //   });
    // }

    const updatedProducts = [];
    const notFoundProducts = [];

    const getStockLevel = (quantity, reorderLevel, maxStock) => {
      if (quantity === 0) return 'out';
      if (reorderLevel && quantity <= reorderLevel) return 'critical';
      if (maxStock) {
        const ratio = quantity / maxStock;
        if (ratio >= 0.7) return 'high';
        if (ratio >= 0.3) return 'medium';
        return 'low';
      }
      if (quantity >= 100) return 'high';
      if (quantity >= 50) return 'medium';
      if (quantity >= 10) return 'low';
      return 'critical';
    };

    for (const update of updates) {
      const productId = update.productId || update._id;
      const updateData = update.updates || update;
      if (!productId) continue; // Skip if no productId
      const productIndex = vendor.products.findIndex(item => item._id && item._id.toString() === productId.toString());

      if (productIndex !== -1) {
        const currentProduct = vendor.products[productIndex];
        const updatedProductData = {
          ...currentProduct.toObject(),
          lastUpdated: new Date()
        };

        Object.keys(updateData).forEach(key => {
          if (updateData[key] !== undefined) {
            if (['price', 'pricePerBlister', 'pricePerBox', 'originalPrice', 'deliveryFee'].includes(key)) {
              updatedProductData[key] = parseFloat(updateData[key]);
            } else if (['stockQuantity', 'minimumOrderQuantity', 'maximumOrderQuantity', 'reorderLevel', 'maxStock'].includes(key)) {
              updatedProductData[key] = parseInt(updateData[key]);
            } else {
              updatedProductData[key] = updateData[key];
            }
          }
        });

        if (updateData.stockQuantity !== undefined) {
          updatedProductData.inStock = updatedProductData.stockQuantity > 0;
        }

        vendor.products[productIndex] = updatedProductData;

        updatedProducts.push({
          productId,
          productName: updatedProductData.productName
        });

        // The productId from frontend is the vendor product _id, we need the actual Product _id
        const actualProductId = updatedProductData.productId || updatedProductData._id;
        console.log('Looking for Product with ID:', actualProductId, 'not vendor product ID:', productId);
        const product = await Product.findById(actualProductId);
        if (product) {
          const stockIndex = product.vendorStocks.findIndex(stock => stock.id === vendor._id.toString());
          if (stockIndex !== -1) {
            console.log('Updating vendorStocks for product:', productId, 'with data:', updateData);
            
            // Update the existing stock entry with new data
            Object.keys(updateData).forEach(key => {
              if (updateData[key] !== undefined && key !== '_id' && key !== 'productId') {
                console.log(`Updating ${key} from ${product.vendorStocks[stockIndex][key]} to ${updateData[key]}`);
                
                if (key === 'stockQuantity' || key === 'stock') {
                  const newQuantity = parseInt(updateData[key]);
                  product.vendorStocks[stockIndex].stockQuantity = newQuantity;
                  product.vendorStocks[stockIndex].inStock = newQuantity > 0;
                  product.vendorStocks[stockIndex].stockLevel = getStockLevel(
                    newQuantity,
                    product.vendorStocks[stockIndex].reorderLevel,
                    product.vendorStocks[stockIndex].maxStock
                  );
                } else if (['price', 'pricePerBlister', 'pricePerBox', 'originalPrice', 'deliveryFee'].includes(key)) {
                  product.vendorStocks[stockIndex][key] = parseFloat(updateData[key]);
                } else if (['reorderLevel', 'maxStock', 'minimumOrderQuantity', 'maximumOrderQuantity'].includes(key)) {
                  product.vendorStocks[stockIndex][key] = parseInt(updateData[key]);
                } else if (key === 'expiryDate') {
                  product.vendorStocks[stockIndex][key] = updateData[key] ? new Date(updateData[key]) : undefined;
                } else {
                  product.vendorStocks[stockIndex][key] = updateData[key];
                }
              }
            });
            
            // Update discount calculation if originalPrice or price changed
            if (updateData.originalPrice !== undefined || updateData.price !== undefined) {
              const originalPrice = product.vendorStocks[stockIndex].originalPrice;
              const price = product.vendorStocks[stockIndex].price;
              product.vendorStocks[stockIndex].discount = originalPrice && price ?
                Math.round(((originalPrice - price) / originalPrice) * 100) : undefined;
            }
            
            product.vendorStocks[stockIndex].lastUpdated = new Date();
            console.log('Saving product with updated vendorStocks');
            await product.save();
          } else {
            console.log('Stock index not found for vendor:', vendor._id.toString());
          }
        } else {
          console.log('Product not found:', productId);
        }
      } else {
        notFoundProducts.push(productId);
      }
    }

    await vendor.save();
    await vendor.populate('products.productId', 'name nameAr manufacturer category');

    res.status(200).json({
      success: true,
      message: `Successfully updated ${updatedProducts.length} products`,
      data: {
        vendor: {
          id: vendor._id,
          name: vendor.vendorName
        },
        updatedProducts,
        notFoundProducts,
        inventory: vendor.products,
        inventoryCount: vendor.products.length
      }
    });

  } catch (error) {
    console.error('Error bulk updating products:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to update products'
    });
  }
});

// DELETE remove product from vendor
router.delete('/delete-products/:id', authenticateToken, authorizeRoles(['vendor', 'admin']), async (req, res) => {
  try {
    const vendorId = req.params.id;
    const { productIds } = req.body;

    if (!Array.isArray(productIds) || productIds.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'ProductIds array is required and must not be empty'
      });
    }

    const vendor = await Vendor.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({
        success: false,
        error: 'Vendor not found'
      });
    }

    // if (req.user.role === 'vendor' && vendor.owner?.toString() !== req.user.id) {
    //   return res.status(403).json({
    //     success: false,
    //     error: 'Not authorized to delete products from this vendor'
    //   });
    // }

    const deletedProducts = [];
    const notFoundProducts = [];

    for (const productId of productIds) {
      const productIndex = vendor.products.findIndex(item => item._id.toString() === productId.toString());

      if (productIndex !== -1) {
        const deletedProduct = vendor.products[productIndex];
        vendor.products.splice(productIndex, 1);
        deletedProducts.push({
          productId: deletedProduct.productId,
          productName: deletedProduct.productName
        });

        const product = await Product.findById(deletedProduct.productId);
        if (product) {
          const stockIndex = product.vendorStocks.findIndex(stock => stock.id === vendor._id.toString());
          if (stockIndex !== -1) {
            product.vendorStocks.splice(stockIndex, 1);
            await product.save();
          }
        }
      } else {
        notFoundProducts.push(productId);
      }
    }

    await vendor.save();
    await vendor.populate('products.productId', 'name nameAr manufacturer category');

    res.status(200).json({
      success: true,
      message: `Successfully deleted ${deletedProducts.length} products from inventory`,
      data: {
        vendor: {
          id: vendor._id,
          name: vendor.vendorName
        },
        deletedProducts,
        notFoundProducts,
        inventory: vendor.products,
        inventoryCount: vendor.products.length
      }
    });

  } catch (error) {
    console.error('Error bulk deleting products from vendor inventory:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to delete products from inventory'
    });
  }
});

// GET vendor's active products
router.get('/:id/products/active', async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.params.id);
    
    if (!vendor) {
      return res.status(404).json({ success: false, error: 'Vendor not found' });
    }

    const activeProducts = vendor.getActiveProducts();
    res.json({ success: true, data: activeProducts });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update vendor performance metrics (internal use)
router.put('/:id/metrics', authenticateToken, authorizeRoles(['admin']), async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.params.id);
    
    if (!vendor) {
      return res.status(404).json({ success: false, error: 'Vendor not found' });
    }

    vendor.updatePerformanceMetrics(req.body);
    vendor.onTimeDeliveryRate = vendor.calculateOnTimeDeliveryRate();
    
    await vendor.save();

    res.json({ success: true, data: vendor });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE vendor (admin only)
router.delete('/:id', authenticateToken, authorizeRoles(['admin']), async (req, res) => {
  try {
    const vendor = await Vendor.findByIdAndDelete(req.params.id);
    
    if (!vendor) {
      return res.status(404).json({ success: false, error: 'Vendor not found' });
    }

    res.json({ success: true, message: 'Vendor deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Vendor Return Management Endpoints

// POST create return request for vendor order
router.post('/return', authenticateToken, async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const {
      orderId,
      returnItems,
      reason,
      description,
      customerNotes
    } = req.body;

    console.log('Processing return request for vendor order:', orderId);

    // Validate required fields
    if (!returnItems || returnItems.length === 0 || !returnItems[0].reason) {
      console.log('Validation error: Return reason and items are required');
      return res.status(400).json({
        success: false,
        error: 'Return reason and items are required'
      });
    }

    // Find the order with populated fields
    const order = await Order.findById(orderId)
      .populate('customerId', 'name phone email credit')
      .session(session);

    if (!order) {
      console.log('Order not found:', orderId);
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({
        success: false,
        error: 'Order not found'
      });
    }

    // Check if user is authorized (customer owns the order)
    if (req.user.role === 'customer' && order.customerId._id.toString() !== req.user.id) {
      console.log('Authorization error: User does not own the order');
      await session.abortTransaction();
      session.endSession();
      return res.status(403).json({
        success: false,
        error: 'Not authorized to return this order'
      });
    }

    // Check if order is eligible for return
    const orderDate = new Date(order.createdAt);
    const daysSinceOrder = Math.floor((Date.now() - orderDate.getTime()) / (1000 * 60 * 60 * 24));
    const maxReturnDays = 2; // Vendor policy
    console.log('Days since order:', daysSinceOrder, 'Max return days:', maxReturnDays);

    if (daysSinceOrder > maxReturnDays) {
      console.log('Return window expired');
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({
        success: false,
        error: `Return window expired. Orders can only be returned within ${maxReturnDays} days.`
      });
    }

    console.log('Order status check:', order.status);
    if (order.status !== 'delivered') {
      console.log('Order not in delivered status');
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({
        success: false,
        error: 'Order must be delivered before it can be returned.'
      });
    }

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
    console.log('Calculated total refund:', totalRefund);

    // Create return record with unique ID
    const returnId = `RET-${Date.now()}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;

    const returnRecord = {
      id: returnId,
      orderId: order._id,
      customerId: order.customerId._id,
      reason,
      description: description || '',
      status: 'return-requested',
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

    await order.save({ session });
    console.log('Order updated with return info');

    // Update vendor returnedOrders with object structure
    if (order.vendorId) {
      try {
        const VendorModel = require('../models/Vendor');
        
        // First get the vendor user to find the vendor name
        const vendorUser = await User.findById(order.vendorId).session(session);
        console.log('Looking for vendor user with ID:', order.vendorId);
        console.log('Vendor user found:', !!vendorUser);
        
        if (vendorUser) {
          // Find the actual vendor document using contactPerson
          const vendor = await VendorModel.findOne({ contactPerson: vendorUser.name }).session(session);
          console.log('Looking for vendor with contactPerson:', vendorUser.name);
          console.log('Vendor found:', !!vendor);

          if (vendor) {
            console.log('Vendor returnedOrder before initialization:', vendor.returnedOrder);

            // Initialize returnedOrder if it doesn't exist
            if (!vendor.returnedOrder) {
              vendor.returnedOrder = [];
              console.log('Initialized returnedOrder array');
            }

            console.log('Vendor returnedOrder length before adding:', vendor.returnedOrder.length);

            // Create return order object with orderId and status
            const returnOrderObj = {
              orderId: order._id,
              status: 'return-requested',
              returnId: returnId,
              requestedAt: new Date(),
              refundAmount: totalRefund
            };

            console.log('Created returnOrderObj:', returnOrderObj);

            // Check if this order is already in returnedOrder
            const existingReturnIndex = vendor.returnedOrder.findIndex(
              ret => ret.orderId && ret.orderId.toString() === order._id.toString()
            );

            console.log('Existing return index:', existingReturnIndex);

            if (existingReturnIndex !== -1) {
              // Update existing return
              vendor.returnedOrder[existingReturnIndex] = returnOrderObj;
              console.log('Updated existing return at index:', existingReturnIndex);
            } else {
              // Add new return
              vendor.returnedOrder.push(returnOrderObj);
              console.log('Added new return to array');
            }

            console.log('Vendor returnedOrder length after operation:', vendor.returnedOrder.length);
            console.log('Saving vendor...');

            await vendor.save({ session });
            console.log('Vendor saved successfully');

            // Verify the save worked
            const updatedVendor = await VendorModel.findById(vendor._id).session(session);
            console.log('Verification: returnedOrder length after save:', updatedVendor.returnedOrder.length);
          } else {
            console.log('Vendor not found with contactPerson:', vendorUser.name);
          }
        } else {
          console.log('Vendor user not found with ID:', order.vendorId);
        }
      } catch (vendorError) {
        console.error('Error updating vendor returnedOrder:', vendorError);
        console.error('Error details:', vendorError.message);
        console.error('Error stack:', vendorError.stack);
      }
    } else {
      console.log('No vendorId found in order');
    }

    await session.commitTransaction();
    session.endSession();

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
    await session.abortTransaction();
    session.endSession();
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to submit return request'
    });
  }
});

// PUT process return request (approve/reject) for vendors
router.put('/return/:returnId/process', authenticateToken, authorizeRoles(['vendor', 'admin']), async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  console.log('🔄 Starting return processing for returnId:', req.params.returnId);
  console.log('📝 Request body:', { action: req.body.action, adminNotes: req.body.adminNotes });
  console.log('👤 User:', { id: req.user.id, role: req.user.role });

  try {
    const { action, adminNotes } = req.body;
    const returnId = req.params.returnId;

    console.log('✅ Validating action:', action);

    if (!['approved', 'reject'].includes(action)) {
      console.log('❌ Invalid action provided:', action);
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({ success: false, error: 'Invalid action. Must be "approved" or "reject"' });
    }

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

    // Check if vendor owns this order
    if (req.user.role === 'vendor' && order.vendorId?.toString() !== req.user.id) {
      console.log('❌ Authorization error: Vendor does not own this order');
      await session.abortTransaction();
      session.endSession();
      return res.status(403).json({ success: false, error: 'Not authorized to process this return' });
    }

    if (order.returnInfo.status !== 'return-requested') {
      console.log('⚠️ Return request already processed:', order.returnInfo.status);
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({ success: false, error: 'Return request has already been processed' });
    }

    const newStatus = action === 'approved' ? 'approved' : 'rejected';
    const orderStatus = action === 'approved' ? 'returned' : 'delivered';

    console.log('🔄 Processing return with action:', action);
    console.log('📊 New statuses:', { returnStatus: newStatus, orderStatus });

    // Update Order document
    order.returnInfo.status = newStatus;
    order.returnInfo.processedAt = new Date();
    order.returnInfo.processedBy = req.user.id;
    order.returnInfo.adminNotes = adminNotes || '';
    order.status = orderStatus;
    order.addStatusUpdate(orderStatus, req.user.id, `Return ${action}d: ${adminNotes || ''}`);
    await order.save({ session });

    console.log('💾 Order updated successfully');

    // NOTE: Customer credit update is handled in the separate refund endpoint
    // to prevent double crediting. Only update status here.
    if (action === 'approved') {
      console.log('✅ Return approved - credit will be processed in refund endpoint');
    }

    // Update vendor returnedOrders
    const VendorModel = require('../models/Vendor');
    const User = require('../models/User');

    console.log('🏪 Updating vendor for vendorId:', order.vendorId);

    if (order.vendorId) {
      // First get the vendor user to find the vendor name
      const vendorUser = await User.findById(order.vendorId).session(session);
      if (vendorUser) {
        // Find the actual vendor document using contactPerson
        const vendor = await VendorModel.findOne({ contactPerson: vendorUser.name }).session(session);
        if (vendor) {
          console.log('🏢 Found vendor:', vendor.vendorName);

          const returnOrderIndex = vendor.returnedOrder?.findIndex(ret => ret.orderId && ret.orderId.toString() === order._id.toString());

          console.log('🔍 Return order index in vendor:', returnOrderIndex);

          if (returnOrderIndex !== -1) {
            const update = {
              status: newStatus,
              processedAt: new Date(),
              processedBy: req.user.id,
            };

            console.log('📝 Updating vendor returnedOrder with:', update);

            // Use Mongoose's update operators for better performance and consistency
            await VendorModel.updateOne(
              { '_id': vendor._id, 'returnedOrder.orderId': order._id },
              {
                '$set': {
                  'returnedOrder.$.status': newStatus,
                  'returnedOrder.$.processedAt': update.processedAt,
                  'returnedOrder.$.processedBy': update.processedBy,
                }
              },
              { session }
            );

            console.log('✅ Vendor returnedOrder updated successfully');
          } else {
            console.log('⚠️ Return order not found in vendor returnedOrder array');
          }
        } else {
          console.log('❌ Vendor not found with contactPerson:', vendorUser.name);
        }
      } else {
        console.log('❌ Vendor user not found with ID:', order.vendorId);
      }
    } else {
      console.log('ℹ️ No vendor to update');
    }

    console.log('🔄 Committing transaction...');
    await session.commitTransaction();
    session.endSession();

    console.log('✅ Return processing completed successfully');

    res.json({
      success: true,
      data: order,
      message: `Return request ${action}d successfully`
    });

  } catch (error) {
    console.error('❌ Error processing return request:', error);
    console.error('🔍 Error details:', error.message);
    console.error('📋 Error stack:', error.stack);

    await session.abortTransaction();
    session.endSession();

    res.status(500).json({ success: false, error: 'Internal server error during refund processing' });
  }
});

// PUT process refund for approved returns
router.put('/return/:returnId/refund', authenticateToken, authorizeRoles(['vendor', 'admin']), async (req, res) => {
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

    // Check if vendor owns this order
    if (req.user.role === 'vendor' && order.vendorId?.toString() !== req.user.id) {
      console.log('❌ Authorization error: Vendor does not own this order');
      await session.abortTransaction();
      session.endSession();
      return res.status(403).json({ success: false, error: 'Not authorized to process this return' });
    }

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
    // const User = require('../models/User');
    const customer = await User.findById(order.customerId._id).session(session);

    if (customer) {
      const oldCredit = customer.credit || 0;
      customer.credit = oldCredit + order.returnInfo.refundAmount;
      await customer.save({ session });
      console.log('💳 Customer credit updated:', { oldCredit, newCredit: customer.credit });
    } else {
      console.log('⚠️ Customer not found for credit update');
    }

    // Update vendor returnedOrders
    const VendorModel = require('../models/Vendor');
    const User = require('../models/User');

    console.log('🏪 Updating vendor for vendorId:', order.vendorId);

    if (order.vendorId) {
      // First get the vendor user to find the vendor name
      const vendorUser = await User.findById(order.vendorId).session(session);
      if (vendorUser) {
        // Find the actual vendor document using contactPerson
        const vendor = await VendorModel.findOne({ contactPerson: vendorUser.name }).session(session);
        if (vendor) {
          console.log('🏢 Found vendor:', vendor.vendorName);

          const returnOrderIndex = vendor.returnedOrder?.findIndex(ret => ret.orderId && ret.orderId.toString() === order._id.toString());

          console.log('🔍 Return order index in vendor:', returnOrderIndex);

          if (returnOrderIndex !== -1) {
            const update = {
              status: 'refunded',
              refundedAt: new Date(),
              refundedBy: req.user.id,
            };

            console.log('📝 Updating vendor returnedOrder to refunded:', update);

            // Use Mongoose's update operators for better performance and consistency
            await VendorModel.updateOne(
              { '_id': vendor._id, 'returnedOrder.orderId': order._id },
              {
                '$set': {
                  'returnedOrder.$.status': 'refunded',
                  'returnedOrder.$.refundedAt': update.refundedAt,
                  'returnedOrder.$.refundedBy': update.refundedBy,
                }
              },
              { session }
            );

            console.log('✅ Vendor returnedOrder updated to refunded');
          } else {
            console.log('⚠️ Return order not found in vendor returnedOrder array');
          }
        } else {
          console.log('❌ Vendor not found with contactPerson:', vendorUser.name);
        }
      } else {
        console.log('❌ Vendor user not found with ID:', order.vendorId);
      }
    } else {
      console.log('ℹ️ No vendor to update');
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

// GET vendor returns
router.get('/returns', authenticateToken, authorizeRoles(['vendor', 'admin']), async (req, res) => {
  try {
    const { page = 1, limit = 10, status } = req.query;

    let query = {
      returnInfo: { $exists: true }
    };

    // Vendor can only see their own orders
    if (req.user.role === 'vendor') {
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
    console.error('Error fetching vendor returns:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch returns'
    });
  }
});

// GET vendor returned orders (similar to pharmacy implementation)
router.get('/:id/returned-orders', authenticateToken, async (req, res) => {
  try {
    console.log('getting returned orders for vendor ID:', req.params.id);

    // Validate ObjectId format
    if (!req.params.id || !require('mongoose').Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid vendor ID format'
      });
    }

    const vendorId = req.params.id;
    const { page = 1, limit = 10, status } = req.query;

    console.log('Querying vendor with ID:', vendorId);

    // Find the vendor and populate returned orders
    const vendor = await Vendor.findById(vendorId)
      .populate('returnedOrder.orderId');

    if (!vendor) {
      console.log('Vendor not found with ID:', vendorId);
      return res.status(404).json({
        success: false,
        error: 'Vendor not found'
      });
    }

    console.log('Vendor found:', vendor.vendorName, 'returnedOrder length:', vendor.returnedOrder?.length || 0);

    // // Check ownership for vendor role
    // if (req.user.role === 'vendor' && vendor.owner?.toString() !== req.user.id) {
    //   return res.status(403).json({
    //     success: false,
    //     error: 'Not authorized to view returned orders for this vendor'
    //   });
    // }

    // Get returned orders
    let returnedOrders = vendor.returnedOrder || [];

    console.log('Total returned orders before filtering:', returnedOrders.length);

    // Filter by status if provided
    if (status) {
      returnedOrders = returnedOrders.filter(order => order.status === status);
      console.log('After status filter:', returnedOrders.length, 'orders with status:', status);
    }

    // Sort by requestedAt (most recent first)
    returnedOrders.sort((a, b) => new Date(b.requestedAt) - new Date(a.requestedAt));

    // Pagination
    const startIndex = (parseInt(page) - 1) * parseInt(limit);
    const endIndex = startIndex + parseInt(limit);
    const paginatedOrders = returnedOrders.slice(startIndex, endIndex);

    console.log('Pagination: page', page, 'limit', limit, 'showing', paginatedOrders.length, 'of', returnedOrders.length);

    // Calculate summary statistics
    const totalReturnedOrders = returnedOrders.length;
    const pendingOrders = returnedOrders.filter(order => order.status === 'requested').length;
    const approvedOrders = returnedOrders.filter(order => order.status === 'approved').length;
    const rejectedOrders = returnedOrders.filter(order => order.status === 'rejected').length;
    const totalRefundAmount = returnedOrders
      .filter(order => order.status === 'approved')
      .reduce((sum, order) => sum + (order.refundAmount || 0), 0);

    console.log('Summary stats - Total:', totalReturnedOrders, 'Pending:', pendingOrders, 'Approved:', approvedOrders, 'Rejected:', rejectedOrders);

    res.json({
      success: true,
      data: {
        vendor: {
          id: vendor._id,
          name: vendor.vendorName,
          returnedOrderCount: totalReturnedOrders
        },
        returnedOrders: paginatedOrders,
        summary: {
          total: totalReturnedOrders,
          pending: pendingOrders,
          approved: approvedOrders,
          rejected: rejectedOrders,
          totalRefundAmount: Math.round(totalRefundAmount * 100) / 100
        },
        pagination: {
          current: parseInt(page),
          total: Math.ceil(totalReturnedOrders / parseInt(limit)),
          count: paginatedOrders.length,
          totalRecords: totalReturnedOrders
        }
      }
    });
  } catch (error) {
    console.error('Error fetching vendor returned orders:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch returned orders'
    });
  }
});

// POST add review to vendor
router.post('/:id/reviews', authenticateToken, authorizeRoles(['customer']), async (req, res) => {
  try {
    const { rating, comment, aspects } = req.body;
    const vendor = await Vendor.findById(req.params.id);
    
    if (!vendor) {
      return res.status(404).json({ success: false, error: 'Vendor not found' });
    }

    // Check if user already reviewed this vendor
    const existingReview = vendor.reviews?.find(
      review => review.user.toString() === req.user.id
    );

    if (existingReview) {
      return res.status(400).json({ 
        success: false, 
        error: 'You have already reviewed this vendor' 
      });
    }

    // Initialize reviews array if it doesn't exist
    if (!vendor.reviews) {
      vendor.reviews = [];
    }

    // Add review
    const review = {
      user: req.user.id,
      rating: rating,
      comment: comment || '',
      aspects: aspects || {},
      createdAt: new Date()
    };

    vendor.reviews.push(review);

    // Update vendor rating and review count
    const totalRating = vendor.reviews.reduce((sum, rev) => sum + rev.rating, 0);
    vendor.rating = Math.round((totalRating / vendor.reviews.length) * 10) / 10;
    vendor.reviewCount = vendor.reviews.length;

    await vendor.save();

    res.status(201).json({ 
      success: true, 
      message: 'Review added successfully',
      data: { rating: vendor.rating, reviewCount: vendor.reviewCount }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET vendor by ID with populated inventory (similar to pharmacy searchPharmacyById)
router.get('/searchVendorById/:id', async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.params.id)
      .populate('products.productId', 'name nameAr manufacturer category');

    if (!vendor) {
      return res.status(404).json({ success: false, error: 'Vendor not found' });
    }

    res.json({
      success: true,
      data: {
        id: vendor._id,
        name: vendor.vendorName,
        vendorType: vendor.vendorType,
        products: vendor.products, // FULLY POPULATED
        productCount: vendor.products.length
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET vendors by governorate
router.get('/governorate/:governorateId', async (req, res) => {
  try {
    const vendors = await Vendor.find({
      'address.governorateId': req.params.governorateId,
      isActive: true,
      isVerified: true
    }).sort({ rating: -1 });

    res.json({ success: true, data: vendors });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET vendors for customer location
router.get('/customer-location/available', async (req, res) => {
  try {
    const { cityId, governorateId } = req.query;
    
    if (!cityId && !governorateId) {
      return res.json({ success: true, data: [] });
    }

    let query = { isActive: true, isVerified: true };
    
    if (cityId) {
      query['address.cityId'] = cityId;
    } else if (governorateId) {
      query['address.governorateId'] = governorateId;
    }

    const vendors = await Vendor.find(query)
      .sort({ rating: -1, vendorName: 1 });

    res.json({ success: true, data: vendors });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET enhanced search vendors
router.get('/search', async (req, res) => {
  try {
    console.log('getting vendors', req.query);
    const { search, vendorType, cityId, governorateId } = req.query;
    
    let query = { isActive: true };
    
    if (vendorType) {
      query.vendorType = vendorType;
    }
    
    if (cityId) {
      query['address.cityId'] = cityId;
    }
    
    if (governorateId) {
      query['address.governorateId'] = governorateId;
    }
    
    if (search) {
      const searchRegex = new RegExp(search, 'i');
      query.$or = [
        { vendorName: searchRegex },
        { vendorNameAr: searchRegex },
        { vendorCode: searchRegex },
        { 'address.cityName': searchRegex },
        { 'address.governorateName': searchRegex }
      ];
    }

    const vendors = await Vendor.find(query)
      .sort({ rating: -1, vendorName: 1 });
      
    if (vendors) {
      res.json({ success: true, data: vendors });
    } else {
      console.log('couldnt find any vendors in', query);
      res.status(200).json({ success: true, data: [] });
    }
  } catch (error) {
    console.log(error);
    res.status(500).json({ success: false, error });
  }
});

module.exports = router;