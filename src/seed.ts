import { defaultTemplates, today, type Data } from './types';
export function seed(): Data {
  const date = today();
  const stamp = (offset = 0) => {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    return d.toISOString();
  };
  const names = [
    ['Rahul Sharma', '9876543210', 'Talwandi, Kota'],
    ['Amit Verma', '9829012345', 'Dadabari, Kota'],
    ['Vikram Singh', '9414123456', 'Mahaveer Nagar, Kota'],
    ['Sanjay Mehta', '9785012345', 'Gumanpura, Kota'],
    ['Arjun Patel', '9928012345', 'Vigyan Nagar, Kota'],
    ['Rohit Gupta', '9828123456', 'Borkhera, Kota'],
    ['Manish Jain', '9414012345', 'Kunhari, Kota'],
    ['Deepak Soni', '9785123456', 'Keshavpura, Kota'],
  ];
  const customers = names.map(([name, phone, address], i) => ({
    id: `CUS-${String(1001 + i)}`,
    name,
    phone,
    address,
    notes: i === 0 ? 'Prefers a comfortable fit. Regular customer.' : '',
    createdAt: stamp(i < 3 ? 0 : i - 2),
    updatedAt: stamp(i < 3 ? 0 : i - 2),
  }));
  const measurements = customers.map((c, i) => ({
    id: `MSR-${2001 + i}`,
    customerId: c.id,
    garmentType: i % 3 === 1 ? 'Pant' : 'Shirt',
    unit: 'in' as const,
    date,
    fields: defaultTemplates[i % 3 === 1 ? 1 : 0].fields.map((f, j) => ({
      ...f,
      value: String((i % 3 === 1 ? [40, 42, 34, 38, 30, 22, 16] : [30, 40, 38, 34, 17, 24, 16])[j]),
    })),
    notes:
      i === 0
        ? 'Blue fabric, custom collar. Add a front pocket.'
        : 'Regular fit. Match the provided fabric.',
    createdAt: stamp(i < 3 ? 0 : i - 2),
    updatedAt: stamp(i < 3 ? 0 : i - 2),
  }));
  const tailors = [
    {
      id: 'TLR-101',
      name: 'Ramesh Kumar',
      phone: '9876500101',
      specialty: 'Shirts & kurtas',
      createdAt: stamp(20),
      updatedAt: stamp(20),
    },
    {
      id: 'TLR-102',
      name: 'Salim Khan',
      phone: '9876500102',
      specialty: 'Suits & blazers',
      createdAt: stamp(20),
      updatedAt: stamp(20),
    },
    {
      id: 'TLR-103',
      name: 'Mohan Lal',
      phone: '9876500103',
      specialty: 'Pants & alterations',
      createdAt: stamp(20),
      updatedAt: stamp(20),
    },
  ];
  const states = [
    'Stitching in Progress',
    'Ready',
    'New',
    'Sent to Tailor',
    'Measurements Completed',
    'Ready',
    'Delivered',
    'Stitching in Progress',
  ] as const;
  const orders = customers.map((c, i) => ({
    id: `ORD-${1042 - i}`,
    customerId: c.id,
    measurementId: measurements[i].id,
    garmentType: measurements[i].garmentType,
    tailorId: tailors[i % 3].id,
    status: states[i],
    orderDate: stamp(i),
    deliveryDate: new Date(Date.now() + (i < 2 ? 0 : i - 1) * 86400000).toLocaleDateString('en-CA'),
    instructions: measurements[i].notes,
    createdAt: stamp(i),
    updatedAt: stamp(i),
  }));
  return {
    customers,
    measurements,
    orders,
    tailors,
    settings: [
      {
        id: 'business',
        businessName: 'KotaLabs',
        templates: defaultTemplates,
        createdAt: stamp(),
        updatedAt: stamp(),
      },
    ],
  };
}
