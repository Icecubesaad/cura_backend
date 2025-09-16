const express = require('express');
const router = express.Router();
const Prescription = require('../models/Prescription');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const User = require("../models/User")
const multer = require('multer');
const { S3Client, PutObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { v4: uuidv4 } = require('uuid');
const path = require('path');


// Configure AWS SDK v3 for Cloudflare R2
const r2Client = new S3Client({
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  region: 'auto',
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY,
    secretAccessKey: process.env.R2_SECRET_KEY,
  },
  forcePathStyle: true,
});

const BUCKET_NAME = process.env.R2_BUCKET_NAME;

// Configure multer for memory storage (since we're uploading to Cloudflare R2)
const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter: (req, file, cb) => {
    console.log('Multer fileFilter - Processing file:', {
      originalname: file.originalname,
      mimetype: file.mimetype,
      fieldname: file.fieldname
    });
    
    if (file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf') {
      console.log('File accepted by filter');
      cb(null, true);
    } else {
      console.log('File rejected by filter - invalid type');
      cb(new Error('Only images and PDFs are allowed'), false);
    }
  },
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// Helper function to upload file to Cloudflare R2
const uploadToR2 = async (file) => {
  if (!BUCKET_NAME) {
    throw new Error('R2_BUCKET_NAME environment variable is not set');
  }
  
  const fileExtension = path.extname(file.originalname);
  const fileName = `prescriptions/${uuidv4()}${fileExtension}`;
  
  console.log('Uploading to Cloudflare R2:', {
    bucketName: BUCKET_NAME,
    fileName: fileName,
    originalName: file.originalname,
    size: file.size,
    mimetype: file.mimetype
  });
  
  const uploadCommand = new PutObjectCommand({
    Bucket: BUCKET_NAME,
    Key: fileName,
    Body: file.buffer,
    ContentType: file.mimetype,
    Metadata: {
      'original-name': file.originalname,
      'upload-date': new Date().toISOString()
    }
  });

  try {
    const result = await r2Client.send(uploadCommand);
    
    // Construct the public URL for Cloudflare R2
    const url = process.env.R2_PUBLIC_URL ? 
      `${process.env.R2_PUBLIC_URL}/${fileName}` : 
      `https://${BUCKET_NAME}.${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${fileName}`;
    
    console.log('Upload successful:', {
      url: url,
      fileName: fileName,
      etag: result.ETag
    });
    
    return {
      url,
      key: fileName,
      filename: file.originalname,
      originalName: file.originalname, // Added back originalName as schema requires it
      type: file.mimetype.startsWith('image/') ? 'image' : 'pdf',
      size: file.size,
      uploadedAt: new Date()
    };
  } catch (error) {
    console.error('Cloudflare R2 upload error:', error);
    throw new Error(`Failed to upload file to Cloudflare R2: ${error.message}`);
  }
};

// Helper function to delete file from Cloudflare R2
const deleteFromR2 = async (fileKey) => {
  const deleteCommand = new DeleteObjectCommand({
    Bucket: BUCKET_NAME,
    Key: fileKey
  });

  try {
    await r2Client.send(deleteCommand);
    console.log(`File deleted from Cloudflare R2: ${fileKey}`);
  } catch (error) {
    console.error('Cloudflare R2 delete error:', error);
    // Don't throw error here to avoid breaking the main operation
  }
};

// Workflow configuration
const PRESCRIPTION_WORKFLOW_STEPS = {
  submitted: {
    status: 'submitted',
    title: 'Prescription Submitted',
    allowedRoles: ['customer'],
    nextSteps: ['reviewing', 'approved', 'cancelled', 'suspended'],
    estimatedDuration: 0,
  },
  reviewing: {
    status: 'reviewing',
    title: 'Under Review',
    allowedRoles: ['prescription-reader', 'pharmacy', 'admin'],
    nextSteps: ['approved', 'rejected', 'suspended'],
    estimatedDuration: 2,
  },
  approved: {
    status: 'approved',
    title: 'Prescription Approved',
    allowedRoles: ['prescription-reader', 'pharmacy', 'admin'],
    nextSteps: ['cancelled'],
    estimatedDuration: 0,
  },
  rejected: {
    status: 'rejected',
    title: 'Prescription Rejected',
    allowedRoles: ['prescription-reader', 'pharmacy', 'admin'],
    nextSteps: ['submitted'],
    estimatedDuration: 0,
  },
  cancelled: {
    status: 'cancelled',
    title: 'Cancelled',
    allowedRoles: ['customer', 'pharmacy', 'admin'],
    nextSteps: [],
    estimatedDuration: 0,
  },
  suspended: {
    status: 'suspended',
    title: 'Suspended',
    allowedRoles: ['prescription-reader', 'pharmacy', 'admin'],
    nextSteps: ['reviewing', 'approved', 'rejected'],
    estimatedDuration: 4,
  }
};

const URGENCY_TIME_MULTIPLIERS = {
  routine: 1.5,
  normal: 1.0,
  urgent: 0.5
};

// Helper functions
const calculateEstimatedCompletion = (currentStatus, urgency, startTime = new Date()) => {
  const step = PRESCRIPTION_WORKFLOW_STEPS[currentStatus];
  const baseHours = step.estimatedDuration;
  const multiplier = URGENCY_TIME_MULTIPLIERS[urgency];
  const adjustedHours = baseHours * multiplier;

  const completion = new Date(startTime);
  completion.setHours(completion.getHours() + adjustedHours);
  return completion;
};

const canTransitionTo = (currentStatus, newStatus, userRole) => {
  const currentStep = PRESCRIPTION_WORKFLOW_STEPS[currentStatus];
  const newStep = PRESCRIPTION_WORKFLOW_STEPS[newStatus];

  return currentStep.nextSteps.includes(newStatus) && 
         newStep.allowedRoles.includes(userRole);
};

// Add a test route to check if multer is working
router.post('/test-upload', authenticateToken, upload.array('files', 5), async (req, res) => {
  console.log('=== TEST UPLOAD ===');
  console.log('req.files:', req.files);
  console.log('req.body:', req.body);
  console.log('Headers:', req.headers);
  
  res.json({
    success: true,
    filesReceived: req.files ? req.files.length : 0,
    files: req.files ? req.files.map(f => ({
      originalname: f.originalname,
      mimetype: f.mimetype,
      size: f.size
    })) : [],
    body: req.body
  });
});

// GET all prescriptions
router.get('/',authenticateToken,  async (req, res) => {
  try {
    const { status, urgency, customerId, assignedReaderId, page = 1, limit = 20 } = req.query;
    
    let query = {};
    
    // Role-based filtering
    if (req.user.role === 'customer') {
      query.customerId = req.user._id;
    } else if (req.user.role === 'prescription-reader') {
      query.assignedReaderId = req.user._id;
    } else if (req.user.role === 'pharmacy') {
      query.assignedPharmacyId = req.user._id;
    }

    // Apply filters
    if (status) query.currentStatus = status;
    if (urgency) query.urgency = urgency;
    if (customerId && ['admin', 'prescription-reader'].includes(req.user.role)) {
      query.customerId = customerId;
    }
    if (assignedReaderId && req.user.role === 'admin') {
      query.assignedReaderId = assignedReaderId;
    }

    console.log(query)
    const prescriptions = await Prescription.find(query).populate("customerId").populate("medications.id")
  
    const total = await Prescription.countDocuments();
    res.json({
      success: true,
      data: prescriptions,
      pagination: {
        current: parseInt(page),
        total: Math.ceil(total / limit),
        count: prescriptions.length,
        totalRecords: total
      }
    });
  } catch (error) {
    console.log(error)
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET prescription by ID
router.get('/search/:id', authenticateToken, async (req, res) => {
  try {
    console.log(`Getting prescription by ID: ${req.params.id} for user: ${req.user._id} (${req.user.role})`);
    
    const prescription = await Prescription.findById(req.params.id)
      .populate('customerId', 'name phone email')
      .populate('assignedPharmacyId', 'businessName phone')
      .populate('assignedReaderId', 'name')
      .populate('medications.id');

    if (!prescription) {
      console.log(`Prescription not found: ${req.params.id}`);
      return res.status(404).json({ success: false, error: 'Prescription not found' });
    }

    console.log(`Prescription found: ${prescription._id}, customerId: ${prescription.customerId._id}`);

    // Check authorization with enhanced logging
    const isAuthorized = 
      req.user.role === 'admin' ||
      prescription.customerId._id.toString() === req.user._id.toString() ||
      prescription.assignedPharmacyId?.toString() === req.user._id.toString() ||
      prescription.assignedReaderId?.toString() === req.user._id.toString();
    
    console.log('Authorization check:', {
      userRole: req.user.role,
      userId: req.user._id.toString(),
      prescriptionCustomerId: prescription.customerId._id.toString(),
      isAuthorized
    });

    if (!isAuthorized) {
      console.log('Authorization denied for prescription access');
      return res.status(403).json({ success: false, error: 'Not authorized to view this prescription' });
    }

    console.log('Prescription access authorized, returning data');
    res.json({ success: true, data: prescription });
  } catch (error) {
    console.error('Error getting prescription by ID:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET prescriptions by customer ID
router.get('/customer/:customerId', authenticateToken, authorizeRoles(['admin', 'prescription-reader','user']), async (req, res) => {
  try {
    
    const prescriptions = await Prescription.find({ customerId: req.params.customerId })
      .populate('assignedPharmacyId', 'businessName')
      .sort({ createdAt: -1 });

    res.json({ success: true, data: prescriptions });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET prescriptions by status
router.get('/status/:status', authenticateToken, async (req, res) => {
  try {
    let query = { currentStatus: req.params.status };

    // Apply role-based filtering
    if (req.user.role === 'customer') {
      query.customerId = req.user._id;
    } else if (req.user.role === 'prescription-reader') {
      query.assignedReaderId = req.user._id;
    } else if (req.user.role === 'pharmacy') {
      query.assignedPharmacyId = req.user._id;
    }

    const prescriptions = await Prescription.find(query)
      .populate('customerId', 'name phone')
      .populate('assignedPharmacyId', 'businessName')
      .sort({ createdAt: -1 });

    res.json({ success: true, data: prescriptions });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/', authenticateToken, authorizeRoles(['customer']), upload.array('files', 5), async (req, res) => {
  let uploadedFiles = [];
  
  try {
    // DEBUG: Log what we received
    console.log('=== PRESCRIPTION CREATION DEBUG ===');
    console.log('req.files:', req.files);
    console.log('req.files length:', req.files ? req.files.length : 0);
    console.log('req.body keys:', Object.keys(req.body));
    console.log('Content-Type:', req.headers['content-type']);
    console.log('=================================');

    // Find prescription readers and assign to the one with least workload
    console.log('Finding available prescription readers...');
    const prescriptionReaders = await User.find({ role: 'prescription-reader' });
    
    if (!prescriptionReaders || prescriptionReaders.length === 0) {
      throw new Error('No prescription readers available');
    }

    // Find the reader with the minimum totalAssigned
    const assignedReader = prescriptionReaders.reduce((minReader, currentReader) => {
      const minAssigned = minReader.totalAssigned || 0;
      const currentAssigned = currentReader.totalAssigned || 0;
      return currentAssigned < minAssigned ? currentReader : minReader;
    });

    console.log(`Selected prescription reader: ${assignedReader.name} (ID: ${assignedReader._id}) with ${assignedReader.totalAssigned || 0} assigned prescriptions`);

    // Upload files to Cloudflare R2
    if (req.files && req.files.length > 0) {
      console.log(`Processing ${req.files.length} files for upload`);
      
      uploadedFiles = await Promise.all(
        req.files.map(async (file, index) => {
          console.log(`Uploading file ${index + 1}:`, {
            originalname: file.originalname,
            mimetype: file.mimetype,
            size: file.size
          });
          
          try {
            const result = await uploadToR2(file);
            console.log(`File ${index + 1} uploaded successfully`);
            return result;
          } catch (error) {
            console.error(`Failed to upload file ${index + 1}:`, error);
            throw error;
          }
        })
      );
    } else {
      console.log('No files received for upload');
    }

    const prescriptionData = {
      ...req.body,
      customerId: req.user._id,
      customerName: req.user.name,
      customerPhone: req.user.phone,
      files: uploadedFiles,
      assignedReaderId: assignedReader._id,
      assignedReaderName: assignedReader.name,
      currentStatus: 'submitted',
      estimatedCompletion: calculateEstimatedCompletion('submitted', req.body.urgency || 'normal')
    };
    
    console.log('Final prescription data files:', uploadedFiles.map(f => ({ url: f.url, filename: f.filename, originalName: f.originalName })));
    
    // Create and save prescription
    const prescription = new Prescription(prescriptionData);
    await prescription.save();

    // Increment the totalAssigned count and currentPrescriptions for the selected reader
    await User.findByIdAndUpdate(
      assignedReader._id,
      { $inc: { totalAssigned: 1, currentPrescriptions: 1 } },
      { new: true }
    );

    console.log(`Prescription saved successfully with ${uploadedFiles.length} files and assigned to reader ${assignedReader.name}`);
    console.log(`Reader ${assignedReader.name} now has ${(assignedReader.totalAssigned || 0) + 1} assigned prescriptions`);

    res.status(201).json({ 
      success: true, 
      data: prescription,
      assignedTo: {
        readerId: assignedReader._id,
        readerName: assignedReader.name,
        previousAssignedCount: assignedReader.totalAssigned || 0
      }
    });
    
  } catch (error) {
    console.error('Prescription creation error:', error);
    
    // Clean up uploaded files if prescription creation fails
    if (uploadedFiles.length > 0) {
      console.log('Cleaning up uploaded files due to error...');
      await Promise.all(
        uploadedFiles.map(file => deleteFromR2(file.key))
      );
    }
    
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update prescription files - New route for updating files
router.put('/:id/files', authenticateToken, authorizeRoles(['customer', 'admin']), upload.array('files', 5), async (req, res) => {
  let uploadedFiles = [];
  
  try {
    const prescription = await Prescription.findById(req.params.id);
    if (!prescription) {
      return res.status(404).json({ success: false, error: 'Prescription not found' });
    }

    // Check authorization for customers
    if (req.user.role === 'customer' && prescription.customerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, error: 'Not authorized to update this prescription' });
    }

    // Store old files for potential cleanup
    const oldFiles = prescription.files || [];

    // Upload new files to Cloudflare R2
    if (req.files && req.files.length > 0) {
      uploadedFiles = await Promise.all(
        req.files.map(file => uploadToR2(file))
      );
    }

    // Update prescription with new files
    const { replaceAll } = req.body;
    if (replaceAll === 'true') {
      prescription.files = uploadedFiles;
    } else {
      prescription.files = [...oldFiles, ...uploadedFiles];
    }

    await prescription.save();

    // Clean up old files if replacing all
    if (replaceAll === 'true' && oldFiles.length > 0) {
      await Promise.all(
        oldFiles.map(file => deleteFromR2(file.key))
      );
    }

    res.json({ success: true, data: prescription });
  } catch (error) {
    // Clean up uploaded files if update fails
    if (uploadedFiles.length > 0) {
      await Promise.all(
        uploadedFiles.map(file => deleteFromR2(file.key))
      );
    }
    
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE specific file from prescription
router.delete('/:id/files/:fileKey', authenticateToken, authorizeRoles(['customer', 'admin']), async (req, res) => {
  try {
    const prescription = await Prescription.findById(req.params.id);
    if (!prescription) {
      return res.status(404).json({ success: false, error: 'Prescription not found' });
    }

    // Check authorization for customers
    if (req.user.role === 'customer' && prescription.customerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, error: 'Not authorized to modify this prescription' });
    }

    const fileKey = decodeURIComponent(req.params.fileKey);
    const fileIndex = prescription.files.findIndex(file => file.key === fileKey);
    
    if (fileIndex === -1) {
      return res.status(404).json({ success: false, error: 'File not found' });
    }

    // Remove file from database
    prescription.files.splice(fileIndex, 1);
    await prescription.save();

    // Delete file from Cloudflare R2
    await deleteFromR2(fileKey);

    res.json({ success: true, message: 'File deleted successfully', data: prescription });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update prescription status
router.put('/:id/status', authenticateToken, async (req, res) => {
  try {
    const { newStatus, notes, processedMedicines } = req.body;
    console.log('customer approved', req.body, req.params)
    const prescription = await Prescription.findById(req.params.id);

    if (!prescription) {
      return res.status(404).json({ success: false, error: 'Prescription not found' });
    }
    // Check if transition is allowed
    if (!canTransitionTo(prescription.currentStatus, newStatus, req.user.role)) {
      return res.status(400).json({ 
        success: false, 
        error: `Cannot transition from ${prescription.currentStatus} to ${newStatus} with role ${req.user.role}` 
      });
    }

    // Update status
    prescription.currentStatus = newStatus;
    prescription.statusHistory.push({
      status: newStatus,
      timestamp: new Date(),
      userId: req.user._id,
      userRole: req.user.role,
      userName: req.user.name,
      notes: notes || `Status updated to ${newStatus}`
    });
    // Only add processed medicines when prescription is approved
    if (newStatus === 'approved' && processedMedicines && processedMedicines.length > 0) {
    processedMedicines.map((medicine)=>{
        // Map ProcessedMedicine fields to medicationSchema fields
        const medicationData = {
          id: medicine.productId,
          name: medicine.productName, // Map productName to name
          dosage: medicine.dosage || '',
          frequency: medicine.frequency || '',
          duration: medicine.duration || '',
          instructions: medicine.instructions || '',
          quantity: medicine.quantity || 1,
          notes: medicine.notes || '',
          packagingUnit: medicine.packagingUnit || '',
          image: medicine.image || ''
        };
        prescription.medications.push(medicationData)
      })
    }


    
    // Update estimated completion if needed
    if (['reviewing', 'submitted'].includes(newStatus)) {
      prescription.estimatedCompletion = calculateEstimatedCompletion(
        newStatus,
        prescription.urgency
      );
    }

    if (newStatus === 'approved') {
      prescription.actualCompletion = new Date();
      
      // Update prescription-reader metrics when approved
      if (prescription.assignedReaderId) {
        await User.findByIdAndUpdate(
          prescription.assignedReaderId,
          { 
            $inc: { 
              processedPrescriptions: 1, 
              currentPrescriptions: -1 
            } 
          }
        );
      }
      
      // Update associated order's prescriptionVerified field
      if (prescription.orderId) {
        const Order = require('../models/Order');
        await Order.findByIdAndUpdate(
          prescription.orderId,
          { prescriptionVerified: true }
        );
      }
    }
    
    // Handle rejected/cancelled prescriptions - decrement currentPrescriptions
    if (['rejected', 'cancelled'].includes(newStatus) && prescription.assignedReaderId) {
      await User.findByIdAndUpdate(
        prescription.assignedReaderId,
        { 
          $inc: { 
            currentPrescriptions: -1 
          } 
        }
      );
    }
    
    // Handle when prescription moves to reviewing status - increment currentPrescriptions
    if (newStatus === 'reviewing' && prescription.assignedReaderId && 
        !['reviewing', 'approved', 'rejected'].includes(prescription.currentStatus)) {
      await User.findByIdAndUpdate(
        prescription.assignedReaderId,
        { 
          $inc: { 
            currentPrescriptions: 1 
          } 
        }
      );
    }
    
    console.log(prescription, 'final prescription')
    await prescription.save();

    res.json({ success: true, data: prescription });
  } catch (error) {
    console.log(error, 'error')
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT assign prescription to pharmacy/reader
router.put('/:id/assign', authenticateToken, authorizeRoles(['admin', 'prescription-reader']), async (req, res) => {
  try {
    const { assignedPharmacyId, assignedReaderId, assignedPharmacistId } = req.body;
    
    const prescription = await Prescription.findById(req.params.id);
    if (!prescription) {
      return res.status(404).json({ success: false, error: 'Prescription not found' });
    }

    if (assignedPharmacyId) prescription.assignedPharmacyId = assignedPharmacyId;
    if (assignedReaderId) prescription.assignedReaderId = assignedReaderId;
    if (assignedPharmacistId) prescription.assignedPharmacistId = assignedPharmacistId;

    prescription.statusHistory.push({
      status: prescription.currentStatus,
      timestamp: new Date(),
      userId: req.user._id,
      userRole: req.user.role,
      userName: req.user.name,
      notes: 'Prescription assigned'
    });

    await prescription.save();

    res.json({ success: true, data: prescription });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT add processed medicines
router.put('/:id/medicines', authenticateToken, authorizeRoles(['prescription-reader', 'pharmacy', 'admin']), async (req, res) => {
  try {
    const { processedMedicines } = req.body;
    
    const prescription = await Prescription.findById(req.params.id);
    if (!prescription) {
      return res.status(404).json({ success: false, error: 'Prescription not found' });
    }

    prescription.processedMedicines = processedMedicines;
    prescription.totalAmount = processedMedicines.reduce((sum, med) => sum + (med.price * med.quantity), 0);

    await prescription.save();

    res.json({ success: true, data: prescription });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST search prescriptions
router.post('/search', authenticateToken, async (req, res) => {
  try {
    const { query } = req.body;
    let searchQuery = {};

    // Role-based base query
    if (req.user.role === 'customer') {
      searchQuery.customerId = req.user._id;
    } else if (req.user.role === 'prescription-reader') {
      searchQuery.assignedReaderId = req.user._id;
    } else if (req.user.role === 'pharmacy') {
      searchQuery.assignedPharmacyId = req.user._id;
    }

    // Add search criteria
    if (query) {
      const searchRegex = new RegExp(query, 'i');
      searchQuery.$or = [
        { prescriptionNumber: searchRegex },
        { customerName: searchRegex },
        { customerPhone: searchRegex },
        { patientName: searchRegex },
        { doctorName: searchRegex },
        { hospitalClinic: searchRegex }
      ];
    }

    const prescriptions = await Prescription.find(searchQuery)
      .populate('customerId', 'name phone')
      .populate('assignedPharmacyId', 'businessName')
      .sort({ createdAt: -1 });

    res.json({ success: true, data: prescriptions });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET prescription analytics
router.get('/analytics/summary', authenticateToken, authorizeRoles(['admin', 'prescription-reader']), async (req, res) => {
  try {
    const total = await Prescription.countDocuments();
    
    const statusCounts = await Prescription.aggregate([
      { $group: { _id: '$currentStatus', count: { $sum: 1 } } }
    ]);

    const urgencyCounts = await Prescription.aggregate([
      { $group: { _id: '$urgency', count: { $sum: 1 } } }
    ]);

    const completedPrescriptions = await Prescription.find({ 
      currentStatus: 'approved',
      actualCompletion: { $exists: true }
    });

    let averageProcessingTime = 0;
    if (completedPrescriptions.length > 0) {
      const totalTime = completedPrescriptions.reduce((sum, prescription) => {
        const start = new Date(prescription.createdAt).getTime();
        const end = new Date(prescription.actualCompletion).getTime();
        return sum + (end - start);
      }, 0);
      averageProcessingTime = totalTime / completedPrescriptions.length / (1000 * 60 * 60); // Convert to hours
    }

    const approvedCount = await Prescription.countDocuments({ currentStatus: 'approved' });
    const completionRate = total > 0 ? (approvedCount / total) * 100 : 0;

    const analytics = {
      total,
      statusCounts: statusCounts.reduce((acc, item) => {
        acc[item._id] = item.count;
        return acc;
      }, {}),
      urgencyCounts: urgencyCounts.reduce((acc, item) => {
        acc[item._id] = item.count;
        return acc;
      }, {}),
      averageProcessingTime,
      completionRate
    };

    res.json({ success: true, data: analytics });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE prescription (admin only) - Updated to clean up Cloudflare R2 files
router.delete('/:id', authenticateToken, authorizeRoles(['admin']), async (req, res) => {
  try {
    const prescription = await Prescription.findById(req.params.id);
    if (!prescription) {
      return res.status(404).json({ success: false, error: 'Prescription not found' });
    }

    // Delete associated files from Cloudflare R2
    if (prescription.files && prescription.files.length > 0) {
      await Promise.all(
        prescription.files.map(file => deleteFromR2(file.key))
      );
    }

    // Delete prescription from database
    await Prescription.findByIdAndDelete(req.params.id);

    res.json({ success: true, message: 'Prescription and associated files deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;