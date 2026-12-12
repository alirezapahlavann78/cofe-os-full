import { PrismaClient, UserRole, OrderStatus, PaymentMethod, Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting deterministic seed...');

  // Clean existing data (only in development)
  if (process.env.NODE_ENV !== 'production') {
    await cleanDatabase();
  }

  const passwordHash = await bcrypt.hash('password123', 12);

  // Create users
  const users = await Promise.all([
    prisma.user.upsert({
      where: { email: 'owner@cafe-a.com' },
      update: {},
      create: {
        email: 'owner@cafe-a.com',
        passwordHash,
        name: 'Alice Owner',
        phone: '+15551110001',
        globalRole: UserRole.CAFE_OWNER,
        externalId: 'ext-user-owner-a',
      },
    }),
    prisma.user.upsert({
      where: { email: 'manager@cafe-a.com' },
      update: {},
      create: {
        email: 'manager@cafe-a.com',
        passwordHash,
        name: 'Bob Manager',
        phone: '+15551110002',
        globalRole: UserRole.CAFE_MANAGER,
        externalId: 'ext-user-manager-a',
      },
    }),
    prisma.user.upsert({
      where: { email: 'barista@cafe-a.com' },
      update: {},
      create: {
        email: 'barista@cafe-a.com',
        passwordHash,
        name: 'Carol Barista',
        phone: '+15551110003',
        globalRole: UserRole.BARISTA,
        externalId: 'ext-user-barista-a',
      },
    }),
    prisma.user.upsert({
      where: { email: 'staff@cafe-a.com' },
      update: {},
      create: {
        email: 'staff@cafe-a.com',
        passwordHash,
        name: 'Dave Staff',
        phone: '+15551110004',
        globalRole: UserRole.CAFE_STAFF,
        externalId: 'ext-user-staff-a',
      },
    }),
    prisma.user.upsert({
      where: { email: 'owner@cafe-b.com' },
      update: {},
      create: {
        email: 'owner@cafe-b.com',
        passwordHash,
        name: 'Eve Owner',
        phone: '+15552220001',
        globalRole: UserRole.CAFE_OWNER,
        externalId: 'ext-user-owner-b',
      },
    }),
    prisma.user.upsert({
      where: { email: 'customer@test.com' },
      update: {},
      create: {
        email: 'customer@test.com',
        passwordHash,
        name: 'Test Customer',
        phone: '+15559990001',
        globalRole: UserRole.CUSTOMER,
        externalId: 'ext-user-customer',
      },
    }),
  ]);

  const [ownerA, managerA, baristaA, staffA, ownerB, customer] = users;

  // Create cafes
  const cafes = await Promise.all([
    prisma.cafe.upsert({
      where: { slug: 'cafe-a' },
      update: {},
      create: {
        name: 'Cafe Alpha',
        slug: 'cafe-a',
        description: 'Premium coffee shop in downtown',
        address: '123 Main St, Downtown',
        latitude: new Prisma.Decimal('40.7128'),
        longitude: new Prisma.Decimal('-74.0060'),
        phone: '+15551110000',
        email: 'hello@cafe-alpha.com',
        openingHours: {
          mon: { open: '07:00', close: '20:00' },
          tue: { open: '07:00', close: '20:00' },
          wed: { open: '07:00', close: '20:00' },
          thu: { open: '07:00', close: '20:00' },
          fri: { open: '07:00', close: '21:00' },
          sat: { open: '08:00', close: '22:00' },
          sun: { open: '08:00', close: '18:00' },
        },
      },
    }),
    prisma.cafe.upsert({
      where: { slug: 'cafe-b' },
      update: {},
      create: {
        name: 'Cafe Beta',
        slug: 'cafe-b',
        description: 'Cozy neighborhood cafe',
        address: '456 Oak Ave, Uptown',
        latitude: new Prisma.Decimal('40.7580'),
        longitude: new Prisma.Decimal('-73.9855'),
        phone: '+15552220000',
        email: 'hello@cafe-beta.com',
        openingHours: {
          mon: { open: '08:00', close: '18:00' },
          tue: { open: '08:00', close: '18:00' },
          wed: { open: '08:00', close: '18:00' },
          thu: { open: '08:00', close: '18:00' },
          fri: { open: '08:00', close: '20:00' },
          sat: { open: '09:00', close: '20:00' },
          sun: { open: '09:00', close: '16:00' },
        },
      },
    }),
  ]);

  const [cafeA, cafeB] = cafes;

  // Create cafe memberships
  await Promise.all([
    // Cafe A memberships
    prisma.cafeMembership.upsert({
      where: { userId_cafeId: { userId: ownerA.id, cafeId: cafeA.id } },
      update: { role: UserRole.CAFE_OWNER, isActive: true },
      create: { userId: ownerA.id, cafeId: cafeA.id, role: UserRole.CAFE_OWNER },
    }),
    prisma.cafeMembership.upsert({
      where: { userId_cafeId: { userId: managerA.id, cafeId: cafeA.id } },
      update: { role: UserRole.CAFE_MANAGER, isActive: true },
      create: { userId: managerA.id, cafeId: cafeA.id, role: UserRole.CAFE_MANAGER },
    }),
    prisma.cafeMembership.upsert({
      where: { userId_cafeId: { userId: baristaA.id, cafeId: cafeA.id } },
      update: { role: UserRole.BARISTA, isActive: true },
      create: { userId: baristaA.id, cafeId: cafeA.id, role: UserRole.BARISTA },
    }),
    prisma.cafeMembership.upsert({
      where: { userId_cafeId: { userId: staffA.id, cafeId: cafeA.id } },
      update: { role: UserRole.CAFE_STAFF, isActive: true },
      create: { userId: staffA.id, cafeId: cafeA.id, role: UserRole.CAFE_STAFF },
    }),
    // Cafe B memberships
    prisma.cafeMembership.upsert({
      where: { userId_cafeId: { userId: ownerB.id, cafeId: cafeB.id } },
      update: { role: UserRole.CAFE_OWNER, isActive: true },
      create: { userId: ownerB.id, cafeId: cafeB.id, role: UserRole.CAFE_OWNER },
    }),
  ]);

  // Create products for Cafe A
  const productsA = await Promise.all([
    prisma.product.upsert({
      where: { id: 'prod-a-espresso' },
      update: {},
      create: {
        id: 'prod-a-espresso',
        cafeId: cafeA.id,
        name: 'Espresso',
        description: 'Classic Italian espresso',
        basePrice: new Prisma.Decimal('3.50'),
        category: 'COFFEE',
        preparationTime: 2,
        sortOrder: 1,
      },
    }),
    prisma.product.upsert({
      where: { id: 'prod-a-latte' },
      update: {},
      create: {
        id: 'prod-a-latte',
        cafeId: cafeA.id,
        name: 'Latte',
        description: 'Espresso with steamed milk',
        basePrice: new Prisma.Decimal('5.00'),
        category: 'COFFEE',
        preparationTime: 3,
        sortOrder: 2,
      },
    }),
    prisma.product.upsert({
      where: { id: 'prod-a-cappuccino' },
      update: {},
      create: {
        id: 'prod-a-cappuccino',
        cafeId: cafeA.id,
        name: 'Cappuccino',
        description: 'Espresso with foamed milk',
        basePrice: new Prisma.Decimal('4.50'),
        category: 'COFFEE',
        preparationTime: 3,
        sortOrder: 3,
      },
    }),
    prisma.product.upsert({
      where: { id: 'prod-a-croissant' },
      update: {},
      create: {
        id: 'prod-a-croissant',
        cafeId: cafeA.id,
        name: 'Butter Croissant',
        description: 'Freshly baked butter croissant',
        basePrice: new Prisma.Decimal('4.00'),
        category: 'PASTRY',
        preparationTime: 1,
        sortOrder: 10,
      },
    }),
  ]);

  // Create products for Cafe B
  const productsB = await Promise.all([
    prisma.product.upsert({
      where: { id: 'prod-b-americano' },
      update: {},
      create: {
        id: 'prod-b-americano',
        cafeId: cafeB.id,
        name: 'Americano',
        description: 'Espresso with hot water',
        basePrice: new Prisma.Decimal('3.00'),
        category: 'COFFEE',
        preparationTime: 2,
        sortOrder: 1,
      },
    }),
    prisma.product.upsert({
      where: { id: 'prod-b-mocha' },
      update: {},
      create: {
        id: 'prod-b-mocha',
        cafeId: cafeB.id,
        name: 'Mocha',
        description: 'Espresso with chocolate and steamed milk',
        basePrice: new Prisma.Decimal('5.50'),
        category: 'COFFEE',
        preparationTime: 4,
        sortOrder: 2,
      },
    }),
    prisma.product.upsert({
      where: { id: 'prod-b-muffin' },
      update: {},
      create: {
        id: 'prod-b-muffin',
        cafeId: cafeB.id,
        name: 'Blueberry Muffin',
        description: 'Fresh blueberry muffin',
        basePrice: new Prisma.Decimal('3.50'),
        category: 'PASTRY',
        preparationTime: 1,
        sortOrder: 10,
      },
    }),
  ]);

  const [espressoA, latteA, cappuccinoA, croissantA] = productsA;
  const [americanoB, mochaB, muffinB] = productsB;

  // Create orders for Cafe A with different statuses
  const now = new Date();
  const ordersData = [
    // PENDING
    {
      userId: customer.id,
      cafeId: cafeA.id,
      status: OrderStatus.PENDING,
      subtotal: new Prisma.Decimal('8.50'),
      discount: new Prisma.Decimal('0.00'),
      deliveryFee: new Prisma.Decimal('2.00'),
      total: new Prisma.Decimal('10.50'),
      currency: 'USD',
      paymentMethod: PaymentMethod.ONLINE,
      customerNote: 'Extra hot please',
      estimatedPreparationTime: 5,
      items: [
        { productId: espressoA.id, productNameSnapshot: 'Espresso', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('3.50'), quantity: 1, modifiersSnapshot: [], subtotal: new Prisma.Decimal('3.50') },
        { productId: latteA.id, productNameSnapshot: 'Latte', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('5.00'), quantity: 1, modifiersSnapshot: [], subtotal: new Prisma.Decimal('5.00') },
      ],
    },
    // CONFIRMED
    {
      userId: customer.id,
      cafeId: cafeA.id,
      status: OrderStatus.CONFIRMED,
      subtotal: new Prisma.Decimal('13.00'),
      discount: new Prisma.Decimal('1.00'),
      deliveryFee: new Prisma.Decimal('2.00'),
      total: new Prisma.Decimal('14.00'),
      currency: 'USD',
      paymentMethod: PaymentMethod.CASH,
      customerNote: null,
      estimatedPreparationTime: 8,
      items: [
        { productId: latteA.id, productNameSnapshot: 'Latte', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('5.00'), quantity: 2, modifiersSnapshot: [], subtotal: new Prisma.Decimal('10.00') },
        { productId: croissantA.id, productNameSnapshot: 'Butter Croissant', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('4.00'), quantity: 1, modifiersSnapshot: [], subtotal: new Prisma.Decimal('4.00') },
      ],
    },
    // PREPARING
    {
      userId: customer.id,
      cafeId: cafeA.id,
      status: OrderStatus.PREPARING,
      subtotal: new Prisma.Decimal('4.50'),
      discount: new Prisma.Decimal('0.00'),
      deliveryFee: new Prisma.Decimal('0.00'),
      total: new Prisma.Decimal('4.50'),
      currency: 'USD',
      paymentMethod: PaymentMethod.WALLET,
      customerNote: 'For here',
      estimatedPreparationTime: 3,
      items: [
        { productId: cappuccinoA.id, productNameSnapshot: 'Cappuccino', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('4.50'), quantity: 1, modifiersSnapshot: [], subtotal: new Prisma.Decimal('4.50') },
      ],
    },
    // READY
    {
      userId: customer.id,
      cafeId: cafeA.id,
      status: OrderStatus.READY,
      subtotal: new Prisma.Decimal('12.50'),
      discount: new Prisma.Decimal('0.00'),
      deliveryFee: new Prisma.Decimal('3.00'),
      total: new Prisma.Decimal('15.50'),
      currency: 'USD',
      paymentMethod: PaymentMethod.ONLINE,
      customerNote: 'Leave at door',
      estimatedPreparationTime: 10,
      items: [
        { productId: espressoA.id, productNameSnapshot: 'Espresso', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('3.50'), quantity: 1, modifiersSnapshot: [], subtotal: new Prisma.Decimal('3.50') },
        { productId: latteA.id, productNameSnapshot: 'Latte', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('5.00'), quantity: 1, modifiersSnapshot: [], subtotal: new Prisma.Decimal('5.00') },
        { productId: croissantA.id, productNameSnapshot: 'Butter Croissant', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('4.00'), quantity: 1, modifiersSnapshot: [], subtotal: new Prisma.Decimal('4.00') },
      ],
    },
    // OUT_FOR_DELIVERY
    {
      userId: customer.id,
      cafeId: cafeA.id,
      status: OrderStatus.OUT_FOR_DELIVERY,
      subtotal: new Prisma.Decimal('9.00'),
      discount: new Prisma.Decimal('0.00'),
      deliveryFee: new Prisma.Decimal('2.50'),
      total: new Prisma.Decimal('11.50'),
      currency: 'USD',
      paymentMethod: PaymentMethod.SNAPP_PAY,
      customerNote: 'Call on arrival',
      estimatedPreparationTime: 0,
      items: [
        { productId: latteA.id, productNameSnapshot: 'Latte', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('5.00'), quantity: 1, modifiersSnapshot: [], subtotal: new Prisma.Decimal('5.00') },
        { productId: croissantA.id, productNameSnapshot: 'Butter Croissant', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('4.00'), quantity: 1, modifiersSnapshot: [], subtotal: new Prisma.Decimal('4.00') },
      ],
    },
    // DELIVERED
    {
      userId: customer.id,
      cafeId: cafeA.id,
      status: OrderStatus.DELIVERED,
      subtotal: new Prisma.Decimal('7.00'),
      discount: new Prisma.Decimal('0.00'),
      deliveryFee: new Prisma.Decimal('2.00'),
      total: new Prisma.Decimal('9.00'),
      currency: 'USD',
      paymentMethod: PaymentMethod.CASH,
      customerNote: null,
      estimatedPreparationTime: 0,
      items: [
        { productId: espressoA.id, productNameSnapshot: 'Espresso', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('3.50'), quantity: 2, modifiersSnapshot: [], subtotal: new Prisma.Decimal('7.00') },
      ],
    },
    // COMPLETED
    {
      userId: customer.id,
      cafeId: cafeA.id,
      status: OrderStatus.COMPLETED,
      subtotal: new Prisma.Decimal('15.00'),
      discount: new Prisma.Decimal('2.00'),
      deliveryFee: new Prisma.Decimal('2.00'),
      total: new Prisma.Decimal('15.00'),
      currency: 'USD',
      paymentMethod: PaymentMethod.TARA,
      customerNote: 'Regular customer',
      estimatedPreparationTime: 0,
      items: [
        { productId: latteA.id, productNameSnapshot: 'Latte', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('5.00'), quantity: 3, modifiersSnapshot: [], subtotal: new Prisma.Decimal('15.00') },
      ],
    },
    // CANCELLED
    {
      userId: customer.id,
      cafeId: cafeA.id,
      status: OrderStatus.CANCELLED,
      subtotal: new Prisma.Decimal('5.00'),
      discount: new Prisma.Decimal('0.00'),
      deliveryFee: new Prisma.Decimal('2.00'),
      total: new Prisma.Decimal('7.00'),
      currency: 'USD',
      paymentMethod: PaymentMethod.ONLINE,
      customerNote: 'Customer cancelled',
      estimatedPreparationTime: 3,
      items: [
        { productId: latteA.id, productNameSnapshot: 'Latte', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('5.00'), quantity: 1, modifiersSnapshot: [], subtotal: new Prisma.Decimal('5.00') },
      ],
    },
    // REJECTED
    {
      userId: customer.id,
      cafeId: cafeA.id,
      status: OrderStatus.REJECTED,
      subtotal: new Prisma.Decimal('8.00'),
      discount: new Prisma.Decimal('0.00'),
      deliveryFee: new Prisma.Decimal('2.00'),
      total: new Prisma.Decimal('10.00'),
      currency: 'USD',
      paymentMethod: PaymentMethod.OTHER,
      customerNote: 'Out of stock',
      estimatedPreparationTime: 5,
      items: [
        { productId: espressoA.id, productNameSnapshot: 'Espresso', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('3.50'), quantity: 1, modifiersSnapshot: [], subtotal: new Prisma.Decimal('3.50') },
        { productId: croissantA.id, productNameSnapshot: 'Butter Croissant', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('4.00'), quantity: 1, modifiersSnapshot: [], subtotal: new Prisma.Decimal('4.00') },
      ],
    },
  ];

  // Create orders for Cafe B (to test cross-cafe isolation)
  const cafeBOrdersData = [
    {
      userId: customer.id,
      cafeId: cafeB.id,
      status: OrderStatus.PENDING,
      subtotal: new Prisma.Decimal('8.50'),
      discount: new Prisma.Decimal('0.00'),
      deliveryFee: new Prisma.Decimal('2.00'),
      total: new Prisma.Decimal('10.50'),
      currency: 'USD',
      paymentMethod: PaymentMethod.ONLINE,
      customerNote: 'Cafe B order',
      estimatedPreparationTime: 5,
      items: [
        { productId: americanoB.id, productNameSnapshot: 'Americano', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('3.00'), quantity: 1, modifiersSnapshot: [], subtotal: new Prisma.Decimal('3.00') },
        { productId: mochaB.id, productNameSnapshot: 'Mocha', productImageSnapshot: null, unitPriceSnapshot: new Prisma.Decimal('5.50'), quantity: 1, modifiersSnapshot: [], subtotal: new Prisma.Decimal('5.50') },
      ],
    },
  ];

  // Insert all orders
  for (const orderData of ordersData) {
    await prisma.order.create({
      data: {
        userId: orderData.userId,
        cafeId: orderData.cafeId,
        status: orderData.status,
        subtotal: orderData.subtotal,
        discount: orderData.discount,
        deliveryFee: orderData.deliveryFee,
        total: orderData.total,
        currency: orderData.currency,
        paymentMethod: orderData.paymentMethod,
        customerNote: orderData.customerNote,
        estimatedPreparationTime: orderData.estimatedPreparationTime,
        items: { create: orderData.items },
      },
    });
  }

  for (const orderData of cafeBOrdersData) {
    await prisma.order.create({
      data: {
        userId: orderData.userId,
        cafeId: orderData.cafeId,
        status: orderData.status,
        subtotal: orderData.subtotal,
        discount: orderData.discount,
        deliveryFee: orderData.deliveryFee,
        total: orderData.total,
        currency: orderData.currency,
        paymentMethod: orderData.paymentMethod,
        customerNote: orderData.customerNote,
        estimatedPreparationTime: orderData.estimatedPreparationTime,
        items: { create: orderData.items },
      },
    });
  }

  console.log('✅ Seed completed successfully!');
  console.log(`   Users: ${users.length}`);
  console.log(`   Cafes: ${cafes.length}`);
  console.log(`   Products: ${productsA.length + productsB.length}`);
  console.log(`   Orders: ${ordersData.length + cafeBOrdersData.length}`);
}

async function cleanDatabase() {
  console.log('🧹 Cleaning database...');
  const models = ['OrderItem', 'Order', 'Product', 'CafeMembership', 'Cafe', 'User'];
  for (const model of models) {
    if (typeof (prisma as any)[model.toLowerCase()]?.deleteMany === 'function') {
      await (prisma as any)[model.toLowerCase()].deleteMany();
    }
  }
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });