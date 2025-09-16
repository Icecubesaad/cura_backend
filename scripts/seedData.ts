const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// Import models
const User = require('../models/User');
const Pharmacy = require('../models/Pharmacy');
const Vendor = require('../models/Vendor');

// Helper function to hash passwords
const hashPassword = async (password) => {
  return await bcrypt.hash(password, 10);
};

// Helper function to generate referral code
const generateReferralCode = () => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < 8; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

const seedDatabase = async () => {
  try {
    console.log('🌱 Starting database seeding...');

    // Clear existing data
    await Promise.all([
      User.deleteMany({}),
      Pharmacy.deleteMany({}),
      Vendor.deleteMany({})
    ]);
    console.log('🗑️ Cleared existing data');

    // Create Users - Admin, Database Input, Pharmacy, and Vendor
    const hashedPassword = await hashPassword('password123');
    
    const users = await User.create([
      // Admin
      {
        name: 'System Administrator',
        nameAr: 'مدير النظام',
        email: 'admin@cura.com',
        phone: '+201234567897',
        password: hashedPassword,
        role: 'admin',
        referralCode: generateReferralCode(),
        isActive: true,
        isVerified: true
      },
      // Database Manager
      {
        name: 'Database Manager',
        nameAr: 'مدير قاعدة البيانات',
        email: 'database-input@cura.com',
        phone: '+201234567898',
        password: hashedPassword,
        role: 'database-input',
        referralCode: generateReferralCode(),
        isActive: true,
        isVerified: true
      },
      // Pharmacy User
      {
        name: 'Dr. Fatima Hassan',
        nameAr: 'د. فاطمة حسن',
        email: 'pharmacy@cura.com',
        phone: '+201234567891',
        whatsappNumber: '+201234567891',
        password: hashedPassword,
        role: 'pharmacy',
        businessName: 'Al-Shifa Pharmacy',
        businessNameAr: 'صيدلية الشفاء',
        businessType: 'pharmacy',
        licenseNumber: 'PH001-2024',
        taxNumber: 'TAX001-PH',
        cityId: 'ismailia-city',
        governorateId: 'ismailia',
        coordinates: { lat: 30.5965, lng: 32.2715 },
        businessAddress: {
          street: '45 Medical Complex Street',
          area: 'Medical District',
          city: 'Ismailia City',
          governorate: 'Ismailia'
        },
        workingHours: {
          open: '08:00',
          close: '23:00',
          is24Hours: false
        },
        specialties: ['pediatric', 'cardiology', 'diabetes_care'],
        features: ['parking_available', 'wheelchair_accessible', 'online_consultation'],
        commission: 5,
        referralCode: generateReferralCode(),
        isActive: true,
        isVerified: true,
        rating: 4.5,
        reviewCount: 125
      },
      // Vendor User
      {
        name: 'Mahmoud Al-Masry',
        nameAr: 'محمود المصري',
        email: 'vendor@cura.com',
        phone: '+201234567893',
        whatsappNumber: '+201234567893',
        password: hashedPassword,
        role: 'vendor',
        businessName: 'Egyptian Medical Supplies',
        businessNameAr: 'المستلزمات الطبية المصرية',
        businessType: 'distributor',
        licenseNumber: 'VN001-2024',
        taxNumber: 'TAX001-VN',
        cityId: 'ismailia-city',
        governorateId: 'ismailia',
        coordinates: { lat: 30.5945, lng: 32.2695 },
        businessAddress: {
          street: '15 Industrial Zone',
          area: 'Warehouse District',
          city: 'Ismailia City',
          governorate: 'Ismailia'
        },
        workingHours: {
          open: '08:00',
          close: '17:00',
          is24Hours: false
        },
        specialties: ['medical_devices', 'surgical_instruments', 'hospital_supplies'],
        commission: 8,
        referralCode: generateReferralCode(),
        isActive: true,
        isVerified: true,
        rating: 4.1,
        reviewCount: 45
      }
    ]);

    const [admin, databaseManager, pharmacyUser, vendorUser] = users;
    
    console.log('👥 Created Users');

    // Create Pharmacy
    const pharmacy = await Pharmacy.create({
      owner: pharmacyUser._id,
        name: 'Al-Shifa Pharmacy',
        nameAr: 'صيدلية الشفاء',
        licenseNumber: 'PH001-2024',
        cityId: 'ismailia-city',
        cityName: 'Ismailia City',
        governorateId: 'ismailia',
        phone: '+201234567891',
      email: 'pharmacy@cura.com',
      website: 'https://alshifa-pharmacy.com',
        address: {
          street: '45 Medical Complex Street',
          area: 'Medical District',
          city: 'Ismailia City',
          state: 'Ismailia',
          zipCode: '41511',
          country: 'Egypt'
        },
      addressAr: 'شارع المجمع الطبي 45، منطقة طبية، مدينة الإسماعيلية',
        coordinates: { lat: 30.5965, lng: 32.2715 },
        workingHours: { open: '08:00', close: '23:00', is24Hours: false },
        services: ['prescription_filling', 'otc_medicines', 'health_consultation', 'home_delivery'],
        specialties: ['pediatric', 'cardiology', 'diabetes_care'],
      specializations: ['pediatric', 'cardiology', 'diabetes_care'],
        rating: 4.5,
        totalRatings: 125,
        deliveryService: true,
        deliveryTime: '30-45 minutes',
        deliveryFee: 15,
        minOrderAmount: 50,
        commission: 5,
        isActive: true,
        isVerified: true,
      verificationStatus: 'verified',
        verifiedAt: new Date(),
        verifiedBy: admin._id,
        features: ['parking_available', 'wheelchair_accessible', 'online_consultation'],
      returnedOrder: [],
      productStatistics: {
        Inventory: []
      },
      createdBy: admin._id
    });

    console.log('🏥 Created Pharmacy');

    // Create Vendor
    const vendor = await Vendor.create({
        vendorName: 'Egyptian Medical Supplies',
      vendorNameAr: 'المستلزمات الطبية المصرية',
        vendorType: 'distributor',
        businessLicense: 'VN001-2024',
        taxNumber: 'TAX001-VN',
        contactPerson: 'Mahmoud Al-Masry',
      email: 'vendor@cura.com',
        phone: '+201234567893',
        website: 'https://egyptianmedical.com',
        address: {
          street: '15 Industrial Zone',
          area: 'Warehouse District',
          cityId: 'ismailia-city',
          cityName: 'Ismailia City',
          governorateId: 'ismailia',
          governorateName: 'Ismailia',
          postalCode: '41515',
          country: 'Egypt'
        },
        coordinates: { lat: 30.5945, lng: 32.2695 },
        establishedYear: 2018,
        specializations: ['medical_devices', 'surgical_instruments', 'hospital_supplies'],
        certifications: ['ISO 9001', 'GMP'],
        serviceAreas: ['ismailia-city'],
      products: [],
        paymentTerms: 'Net 30',
        minimumOrderValue: 500,
        creditLimit: 50000,
        rating: 4.1,
        reviewCount: 45,
        commission: 8,
        isActive: true,
        isVerified: true,
        verifiedAt: new Date(),
        verifiedBy: admin._id,
        workingHours: {
        monday: { open: '08:00', close: '17:00', isClosed: false },
        tuesday: { open: '08:00', close: '17:00', isClosed: false },
        wednesday: { open: '08:00', close: '17:00', isClosed: false },
        thursday: { open: '08:00', close: '17:00', isClosed: false },
        friday: { open: '08:00', close: '17:00', isClosed: false },
        saturday: { open: '08:00', close: '14:00', isClosed: false },
        sunday: { open: '10:00', close: '16:00', isClosed: true }
        },
        hasOwnDelivery: true,
        deliveryZones: ['ismailia-city']
    });

    console.log('🏪 Created Vendor');

    console.log('\n🎉 Database seeding completed successfully!');
    
    console.log('\n📈 Seeding Summary:');
    console.log(`👥 Users: ${users.length}`);
    console.log(`   - Admin: 1`);
    console.log(`   - Database Input: 1`);
    console.log(`   - Pharmacy: 1`);
    console.log(`   - Vendor: 1`);
    console.log(`🏥 Pharmacies: 1`);
    console.log(`🏪 Vendors: 1`);
    console.log('\n🔐 Login Credentials:');
    console.log('All users have password: password123');
    console.log(`Admin: admin@cura.com (Referral: ${admin.referralCode})`);
    console.log(`Database Input: database-input@cura.com (Referral: ${databaseManager.referralCode})`);
    console.log(`Pharmacy: pharmacy@cura.com (Referral: ${pharmacyUser.referralCode})`);
    console.log(`Vendor: vendor@cura.com (Referral: ${vendorUser.referralCode})`);

  } catch (error) {
    console.error('❌ Error seeding database:', error);
    console.error(error.stack);
    throw error;
  }
};

try {
  const db = mongoose.connect('mongodb+srv://saadqad418:pharmacy@cluster0.unjjgnx.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0', {
    useNewUrlParser: true,
    useUnifiedTopology: true
  });
  if(db){
    seedDatabase();
    console.log('database connected')
  }
} catch (error) {
  console.log(error)
}

module.exports = { seedDatabase };
