const { ApolloServer, gql } = require('apollo-server');
const { buildSubgraphSchema } = require('@apollo/subgraph');

const PORT = process.env.PORT || 4003;

// Данные промокодов. base — базовая скидка (как хранилась в БД бронирований),
// boosted — актуальное значение после проверки акции. Чтобы @override был
// заметен, у SUMMER boosted больше базы: 20% -> 25%.
const PROMOS = {
  SUMMER: {
    base: 20,
    boosted: 25,
    description: 'Летняя акция: скидка повышена до 25%',
    expiresAt: '2026-12-31T23:59:59Z',
    applicableHotels: ['h1', 'h2'],
  },
  TESTCODE1: {
    base: 10,
    boosted: 10,
    description: 'Скидка 10%',
    expiresAt: '2026-12-31T23:59:59Z',
    applicableHotels: ['h1', 'h2'],
  },
  'TESTCODE-VIP': {
    base: 15,
    boosted: 30,
    description: 'VIP-акция: скидка 30%',
    expiresAt: '2026-12-31T23:59:59Z',
    applicableHotels: [],
  },
  'TESTCODE-OLD': {
    base: 5,
    boosted: 5,
    description: 'Истёкший промокод',
    expiresAt: '2026-01-01T00:00:00Z',
    applicableHotels: [],
  },
};

const typeDefs = gql`
  schema
    @link(url: "https://specs.apollo.dev/federation/v2.3",
          import: ["@key", "@external", "@override", "@requires"])
  {
    query: Query
  }

  type DiscountInfo {
    isValid: Boolean!
    originalDiscount: Float!
    finalDiscount: Float!
    description: String
    expiresAt: String
    applicableHotels: [ID!]!
  }

  extend type Booking @key(fields: "id") {
    id: ID! @external
    promoCode: String @external
    discountPercent: Float @override(from: "booking-subgraph")
    discountInfo: DiscountInfo @requires(fields: "promoCode")
  }

  type Query {
    validatePromoCode(code: String!, hotelId: ID): DiscountInfo!
    activePromoCodes: [DiscountInfo!]!
  }
`;

function promoInfo(code) {
  const p = PROMOS[code];
  if (!p) {
    return {
      isValid: false,
      originalDiscount: 0,
      finalDiscount: 0,
      description: `Промокод ${code} не найден`,
      expiresAt: null,
      applicableHotels: [],
    };
  }
  const valid = new Date(p.expiresAt) > new Date();
  return {
    isValid: valid,
    originalDiscount: p.base,
    finalDiscount: valid ? p.boosted : p.base,
    description: p.description,
    expiresAt: p.expiresAt,
    applicableHotels: p.applicableHotels,
  };
}

const resolvers = {
  Booking: {
    // Поле переопределено (@override) — теперь резолвится здесь, а не в booking-subgraph
    discountPercent: (booking) => (booking.promoCode ? promoInfo(booking.promoCode).finalDiscount : null),
    discountInfo: (booking) => promoInfo(booking.promoCode ?? ''),
  },
  Query: {
    validatePromoCode: (_, { code, hotelId }) => {
      const info = promoInfo(code);
      if (hotelId && info.applicableHotels.length > 0 && !info.applicableHotels.includes(hotelId)) {
        return { ...info, isValid: false, description: `Промокод не применим к отелю ${hotelId}` };
      }
      return info;
    },
    activePromoCodes: () =>
      Object.entries(PROMOS)
        .filter(([, p]) => new Date(p.expiresAt) > new Date())
        .map(([code, p]) => ({
          isValid: true,
          originalDiscount: p.base,
          finalDiscount: p.boosted,
          description: `${code}: ${p.description}`,
          expiresAt: p.expiresAt,
          applicableHotels: p.applicableHotels,
        })),
  },
};

const server = new ApolloServer({
  schema: buildSubgraphSchema([{ typeDefs, resolvers }]),
});

server.listen({ port: PORT }).then(({ url }) => console.log(`promocode-subgraph готов: ${url}`));
